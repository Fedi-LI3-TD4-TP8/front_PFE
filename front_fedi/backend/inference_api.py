from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
from typing import Any, Dict

import numpy as np
import pandas as pd
import pyodbc
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from joblib import load
from pydantic import BaseModel, Field

from credit_risk_models import (
    BEHAVIORAL_CATEGORICAL_FEATURES,
    BEHAVIORAL_NUMERIC_FEATURES,
    DELAY_CATEGORICAL_FEATURES,
    DELAY_NUMERIC_FEATURES,
    OCTROI_CATEGORICAL_FEATURES,
    OCTROI_NUMERIC_FEATURES,
)

# ---------------------------------------------------------------------------
# Configuration SQL Server
# ---------------------------------------------------------------------------

_DB_SERVER = r"localhost\SQLEXPRESS"
_DB_DATABASE = "SA_Scoring"
_DB_CONNECTION_STRING = (
    f"DRIVER={{ODBC Driver 17 for SQL Server}};"
    f"SERVER={_DB_SERVER};"
    f"DATABASE={_DB_DATABASE};"
    "Trusted_Connection=yes;"
)


def get_db_connection() -> pyodbc.Connection:
    """Retourne une connexion pyodbc active vers SA_Scoring."""
    try:
        conn = pyodbc.connect(_DB_CONNECTION_STRING, timeout=10)
        return conn
    except pyodbc.Error as e:
        raise ConnectionError(
            f"[DB] Impossible de se connecter à {_DB_SERVER}/{_DB_DATABASE}. "
            f"Vérifiez que SQL Server Express est démarré et que le driver ODBC 17 est installé.\n"
            f"Détail : {e}"
        )


# ---------------------------------------------------------------------------
# Fonctions SQL client
# ---------------------------------------------------------------------------

def get_client_info(pk_client: int) -> Dict[str, Any]:
    """
    Retourne les informations descriptives du client depuis DIM_Client
    avec les labels des tables de dimension.

    Raises:
        HTTPException 404 si le client n'existe pas.
        HTTPException 500 en cas d'erreur SQL.
    """
    sql = """
        SELECT 
            c.PK_Client,
            c.ClientCode,
            c.Genre,
            c.Age,
            c.Possede_Voiture,
            c.Possede_Immobilier,
            c.Nb_Enfants,
            c.Nb_Membres_Famille,
            c.Type_Organisation,
            sf.Situation_Familiale,
            tr.Type_Revenu,
            pr.Profession,
            ne.Niveau_Education,
            tl.Type_Logement
        FROM dbo.DIM_Client c
        LEFT JOIN dbo.DIM_Situation_Familiale sf ON c.FK_Situation_Familiale = sf.PK_Situation_Familiale
        LEFT JOIN dbo.DIM_Type_Revenu tr ON c.FK_Type_Revenu = tr.PK_Type_Revenu
        LEFT JOIN dbo.DIM_Profession pr ON c.FK_Profession = pr.PK_Profession
        LEFT JOIN dbo.Dim_Niveau_Education ne ON c.FK_Niveau_Education = ne.PK_Niveau_Education
        LEFT JOIN dbo.Type_Logement tl ON c.FK_TypeLogement = tl.PK_TypeLogement
        WHERE c.PK_Client = ?
        """
    try:
        with get_db_connection() as conn:
            cursor = conn.cursor()
            cursor.execute(sql, pk_client)
            row = cursor.fetchone()
            if row is None:
                raise HTTPException(
                    status_code=404,
                    detail=f"Client PK={pk_client} introuvable dans DIM_Client."
                )
            columns = [col[0] for col in cursor.description]
            return dict(zip(columns, row))
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(
            status_code=500,
            detail=f"[DB] Erreur lors de la récupération du client {pk_client} : {e}"
        )


def get_behavioral_data(pk_client: int) -> Dict[str, Any]:
    """
    Retourne les features comportementales agrégées pour le modèle behavioral.
    Source : dbo.vw_ml_behavioral filtrée directement par FK_Client.

    Raises:
        HTTPException 404 si aucune donnée comportementale trouvée.
        HTTPException 500 en cas d'erreur SQL.
    """
    sql = """
        SELECT * FROM dbo.vw_ml_behavioral WHERE FK_Client = ?
    """
    try:
        with get_db_connection() as conn:
            cursor = conn.cursor()
            cursor.execute(sql, pk_client)
            row = cursor.fetchone()
            if row is None:
                raise HTTPException(
                    status_code=404,
                    detail=f"Aucune donnée comportementale trouvée pour le client PK={pk_client}."
                )
            columns = [col[0] for col in cursor.description]
            return dict(zip(columns, row))
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(
            status_code=500,
            detail=f"[DB] Erreur behavioral pour le client {pk_client} : {e}"
        )


def get_retard_data(pk_client: int) -> dict:
    conn = pyodbc.connect(
        "DRIVER={ODBC Driver 17 for SQL Server};"
        "SERVER=localhost\\SQLEXPRESS;"
        "DATABASE=SA_Scoring;"
        "Trusted_Connection=yes;"
    )
    cursor = conn.cursor()
    try:
        # Installments — Id_Demande = pk_client directement
        cursor.execute("""
            SELECT Id_Demande, Numero_Echeance, Montant_Echeance, Montant_Paye,
                   Date_Echeance_Prevue, Date_Paiement_Reel
            FROM dbo.vw_ml_retard_installments
            WHERE Id_Demande = ?
        """, pk_client)
        installments = cursor.fetchall()

        # POS — Id_Demande = pk_client directement
        cursor.execute("""
            SELECT Id_Demande, Nb_Echeances, Nb_Echeances_Restantes,
                   Jours_Retard, Jours_Retard_Defaut
            FROM dbo.vw_ml_retard_pos
            WHERE Id_Demande = ?
        """, pk_client)
        pos = cursor.fetchall()

        # Cards — Id_Demande = pk_client directement
        cursor.execute("""
            SELECT Id_Demande, Solde, Plafond_Credit_Actuel, Total_Retraits,
                   Paiement_Total_Courant, Total_A_Recevoir,
                   Jours_Retard, Jours_Retard_Defaut
            FROM dbo.vw_ml_retard_cards
            WHERE Id_Demande = ?
        """, pk_client)
        cards = cursor.fetchall()

        # --- Agrégation installments ---
        if installments:
            montants_echeance = [r[2] for r in installments if r[2] is not None]
            montants_payes = [r[3] for r in installments if r[3] is not None]
            ecarts = []
            for r in installments:
                if r[4] and r[5]:
                    try:
                        delta = (r[5] - r[4]).days
                        ecarts.append(delta)
                    except:
                        pass
            Nb_Echeances_Hist = len(installments)
            Montant_Echeance_Hist_Total = sum(montants_echeance)
            Montant_Paye_Hist_Total = sum(montants_payes)
            Montant_Impayes_Hist_Total = Montant_Echeance_Hist_Total - Montant_Paye_Hist_Total
            Ecart_Paiement_Hist_Moyen = sum(ecarts) / len(ecarts) if ecarts else 0
            retards = [e for e in ecarts if e > 0]
            Retard_Hist_Moyen = sum(retards) / len(retards) if retards else 0
            Retard_Hist_Max = max(retards) if retards else 0
            Nb_Retards_Hist = len(retards)
            Nb_Retards_30j_Hist = sum(1 for e in retards if e >= 30)
            Taux_Paiement_Hist = Montant_Paye_Hist_Total / Montant_Echeance_Hist_Total if Montant_Echeance_Hist_Total > 0 else 0
        else:
            Nb_Echeances_Hist = 0
            Montant_Echeance_Hist_Total = 0
            Montant_Paye_Hist_Total = 0
            Montant_Impayes_Hist_Total = 0
            Ecart_Paiement_Hist_Moyen = 0
            Retard_Hist_Moyen = 0
            Retard_Hist_Max = 0
            Nb_Retards_Hist = 0
            Nb_Retards_30j_Hist = 0
            Taux_Paiement_Hist = 0

        # --- Agrégation POS ---
        if pos:
            POS_Nb_Echeances_Moyen = sum(r[1] for r in pos if r[1] is not None) / len(pos)
            POS_Nb_Echeances_Restantes_Moyen = sum(r[2] for r in pos if r[2] is not None) / len(pos)
            POS_Jours_Retard_Max = max((r[3] for r in pos if r[3] is not None), default=0)
            POS_Jours_Retard_Defaut_Max = max((r[4] for r in pos if r[4] is not None), default=0)
        else:
            POS_Nb_Echeances_Moyen = 0
            POS_Nb_Echeances_Restantes_Moyen = 0
            POS_Jours_Retard_Max = 0
            POS_Jours_Retard_Defaut_Max = 0

        # --- Agrégation Cards ---
        if cards:
            CARD_Solde_Moyen = sum(r[1] for r in cards if r[1] is not None) / len(cards)
            CARD_Plafond_Moyen = sum(r[2] for r in cards if r[2] is not None) / len(cards)
            CARD_Total_Retraits_Moyen = sum(r[3] for r in cards if r[3] is not None) / len(cards)
            CARD_Paiement_Total_Moyen = sum(r[4] for r in cards if r[4] is not None) / len(cards)
            CARD_Total_A_Recevoir_Moyen = sum(r[5] for r in cards if r[5] is not None) / len(cards)
            CARD_Jours_Retard_Max = max((r[6] for r in cards if r[6] is not None), default=0)
            CARD_Jours_Retard_Defaut_Max = max((r[7] for r in cards if r[7] is not None), default=0)
            utilisations = [r[1]/r[2] for r in cards if r[1] is not None and r[2] and r[2] > 0]
            CARD_Taux_Utilisation_Moyen = sum(utilisations) / len(utilisations) if utilisations else 0
        else:
            CARD_Solde_Moyen = 0
            CARD_Plafond_Moyen = 0
            CARD_Total_Retraits_Moyen = 0
            CARD_Paiement_Total_Moyen = 0
            CARD_Total_A_Recevoir_Moyen = 0
            CARD_Jours_Retard_Max = 0
            CARD_Jours_Retard_Defaut_Max = 0
            CARD_Taux_Utilisation_Moyen = 0

        return {
            "Nb_Echeances_Hist": Nb_Echeances_Hist,
            "Montant_Echeance_Hist_Total": Montant_Echeance_Hist_Total,
            "Montant_Paye_Hist_Total": Montant_Paye_Hist_Total,
            "Montant_Impayes_Hist_Total": Montant_Impayes_Hist_Total,
            "Ecart_Paiement_Hist_Moyen": Ecart_Paiement_Hist_Moyen,
            "Retard_Hist_Moyen": Retard_Hist_Moyen,
            "Retard_Hist_Max": Retard_Hist_Max,
            "Nb_Retards_Hist": Nb_Retards_Hist,
            "Nb_Retards_30j_Hist": Nb_Retards_30j_Hist,
            "Taux_Paiement_Hist": Taux_Paiement_Hist,
            "POS_Nb_Echeances_Moyen": POS_Nb_Echeances_Moyen,
            "POS_Nb_Echeances_Restantes_Moyen": POS_Nb_Echeances_Restantes_Moyen,
            "POS_Jours_Retard_Max": POS_Jours_Retard_Max,
            "POS_Jours_Retard_Defaut_Max": POS_Jours_Retard_Defaut_Max,
            "CARD_Solde_Moyen": CARD_Solde_Moyen,
            "CARD_Plafond_Moyen": CARD_Plafond_Moyen,
            "CARD_Total_Retraits_Moyen": CARD_Total_Retraits_Moyen,
            "CARD_Paiement_Total_Moyen": CARD_Paiement_Total_Moyen,
            "CARD_Total_A_Recevoir_Moyen": CARD_Total_A_Recevoir_Moyen,
            "CARD_Jours_Retard_Max": CARD_Jours_Retard_Max,
            "CARD_Jours_Retard_Defaut_Max": CARD_Jours_Retard_Defaut_Max,
            "CARD_Taux_Utilisation_Moyen": CARD_Taux_Utilisation_Moyen,
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"[DB] Erreur retard pour le client {pk_client} : {e}")
    finally:
        cursor.close()
        conn.close()


def get_octroi_data(pk_client: int) -> Dict[str, Any]:
    """
    Retourne les features socio-démographiques et financières pour le modèle d'octroi.
    Source : dbo.vw_ml_octroi filtrée via JOIN dbo.Fait_Demande WHERE FK_Client = pk_client.

    Raises:
        HTTPException 404 si le client n'existe pas.
        HTTPException 500 en cas d'erreur SQL.
    """
    sql = """
        SELECT v.*
        FROM dbo.vw_ml_octroi v
        JOIN dbo.Fait_Demande fd
            ON v.Id_Demande = fd.Id_Demande
        WHERE fd.FK_Client = ?
    """
    try:
        with get_db_connection() as conn:
            cursor = conn.cursor()
            cursor.execute(sql, pk_client)
            row = cursor.fetchone()
            if row is None:
                raise HTTPException(
                    status_code=404,
                    detail=f"Client PK={pk_client} introuvable (octroi)."
                )
            columns = [col[0] for col in cursor.description]
            return dict(zip(columns, row))
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(
            status_code=500,
            detail=f"[DB] Erreur octroi pour le client {pk_client} : {e}"
        )


# ---------------------------------------------------------------------------
# Constantes modèles
# ---------------------------------------------------------------------------

MODEL_LABELS = {
    "octroi": "Scoring d'Octroi",
    "behavioral": "Scoring Comportemental",
    "retard": "Prediction de Retard",
}

DEFAULT_MODEL_CANDIDATES = {
    "octroi": ["best_octroi_model.joblib"],
    "behavioral": ["best_behavioral_model.joblib"],
    "retard": ["best_retard_model.joblib", "best_delay_model.joblib"],
}

KNOWN_NUMERIC_FIELDS = set(
    OCTROI_NUMERIC_FEATURES
    + BEHAVIORAL_NUMERIC_FEATURES
    + DELAY_NUMERIC_FEATURES
    + [
        "Heure_Demande",
        "Anciennete_Emploi_Jours",
        "Annee_Demande",
        "Mois_Demande",
        "Jour_Demande",
    ]
)

KNOWN_CATEGORICAL_FIELDS = set(
    OCTROI_CATEGORICAL_FEATURES
    + BEHAVIORAL_CATEGORICAL_FEATURES
    + DELAY_CATEGORICAL_FEATURES
    + [
        "Jour_Semaine_Demande",
        "Type_Canal",
        "Secteur_Vendeur",
    ]
)


# ---------------------------------------------------------------------------
# Modèles Pydantic / dataclasses
# ---------------------------------------------------------------------------

class PredictRequest(BaseModel):
    values: dict[str, Any] = Field(default_factory=dict)


@dataclass
class FieldSpec:
    name: str
    kind: str
    placeholder: str
    control: str = "input"
    options: list[str] | None = None
    section: str = "general"
    helper: str | None = None

    def to_dict(self) -> dict[str, Any]:
        payload: dict[str, Any] = {
            "name": self.name,
            "kind": self.kind,
            "placeholder": self.placeholder,
            "control": self.control,
            "section": self.section,
        }
        if self.options is not None:
            payload["options"] = self.options
        if self.helper is not None:
            payload["helper"] = self.helper
        return payload


@dataclass
class LoadedModel:
    model_id: str
    label: str
    path: Path
    model: Any
    feature_names: list[str]
    field_specs: list[FieldSpec]


# ---------------------------------------------------------------------------
# UI hints
# ---------------------------------------------------------------------------

FIELD_UI_HINTS: dict[str, dict[str, Any]] = {
    "Genre": {
        "control": "segmented",
        "options": ["M", "F"],
        "section": "profil",
        "helper": "Selection rapide du genre client.",
    },
    "Possede_Voiture": {
        "control": "segmented",
        "options": ["Y", "N"],
        "section": "profil",
        "helper": "Le client possede-t-il une voiture ?",
    },
    "Possede_Immobilier": {
        "control": "segmented",
        "options": ["Y", "N"],
        "section": "profil",
        "helper": "Le client possede-t-il un bien immobilier ?",
    },
    "Assure_A_Approbation": {
        "control": "segmented",
        "options": ["Y", "N"],
        "section": "comportement",
        "helper": "Presence d'assurance a l'approbation.",
    },
    "Type_Contrat": {
        "section": "credit",
    },
    "Type_Revenu": {
        "section": "profil",
    },
    "Profession": {
        "section": "profil",
    },
    "Niveau_Education": {
        "section": "profil",
    },
    "Situation_Familiale": {
        "section": "profil",
    },
    "Type_Logement": {
        "section": "profil",
    },
    "Accompagnateur": {
        "section": "profil",
    },
    "Portefeuille": {
        "section": "contrat",
    },
    "Statut_Contrat": {
        "section": "contrat",
    },
    "Type_Paiement": {
        "section": "contrat",
    },
    "Canal_Distribution": {
        "section": "distribution",
    },
    "Groupe_Rendement": {
        "section": "distribution",
    },
    "Combinaison_Produit": {
        "section": "distribution",
    },
    "Categorie_Bien": {
        "section": "distribution",
    },
    "Objet_Pret": {
        "section": "credit",
    },
}


# ---------------------------------------------------------------------------
# Helpers inférence
# ---------------------------------------------------------------------------

def _default_placeholder(name: str, kind: str) -> str:
    if kind == "number":
        return "Ex: 25000"
    return f"Ex: valeur pour {name}"


def infer_field_kind(field_name: str) -> str:
    if field_name in KNOWN_CATEGORICAL_FIELDS:
        return "text"
    if field_name in KNOWN_NUMERIC_FIELDS:
        return "number"

    numeric_tokens = (
        "montant",
        "score",
        "revenu",
        "prix",
        "taux",
        "jours",
        "jour",
        "age",
        "heure",
        "nb_",
        "nombre",
        "densite",
        "note",
        "solde",
        "plafond",
        "total",
        "moyen",
        "max",
        "ratio",
        "mensualite",
    )
    lowered = field_name.lower()
    if any(token in lowered for token in numeric_tokens):
        return "number"
    return "text"


def build_field_specs(feature_names: list[str]) -> list[FieldSpec]:
    field_specs: list[FieldSpec] = []
    for feature_name in feature_names:
        kind = infer_field_kind(feature_name)
        ui_hints = FIELD_UI_HINTS.get(feature_name, {})
        field_specs.append(
            FieldSpec(
                name=feature_name,
                kind=kind,
                placeholder=_default_placeholder(feature_name, kind),
                control=ui_hints.get("control", "input"),
                options=ui_hints.get("options"),
                section=ui_hints.get("section", "general"),
                helper=ui_hints.get("helper"),
            )
        )
    return field_specs


def _coerce_number(value: Any, field_name: str) -> float | None:
    if value in ("", None):
        return None
    try:
        return float(value)
    except (TypeError, ValueError) as exc:
        raise ValueError(f"Le champ '{field_name}' doit etre numerique.") from exc


def build_input_frame(field_specs: list[FieldSpec], values: dict[str, Any]) -> pd.DataFrame:
    row: dict[str, Any] = {}

    for field in field_specs:
        raw_value = values.get(field.name)
        if field.kind == "number":
            row[field.name] = _coerce_number(raw_value, field.name)
        else:
            row[field.name] = None if raw_value in ("", None) else str(raw_value).strip()

    ordered_columns = [field.name for field in field_specs]
    return pd.DataFrame([row], columns=ordered_columns)


def _risk_label(probability: float) -> str:
    if probability < 0.30:
        return "Faible risque"
    if probability < 0.60:
        return "Risque moyen"
    return "Risque eleve"


def _positive_probability(model: Any, frame: pd.DataFrame) -> float:
    if hasattr(model, "predict_proba"):
        probabilities = model.predict_proba(frame)[0]
        if len(probabilities) == 1:
            return float(probabilities[0])
        return float(probabilities[1])

    if hasattr(model, "decision_function"):
        raw_score = float(model.decision_function(frame)[0])
        return 1.0 / (1.0 + np.exp(-raw_score))

    prediction = float(model.predict(frame)[0])
    return prediction


# ---------------------------------------------------------------------------
# Service de prédiction
# ---------------------------------------------------------------------------

class PredictionService:
    def __init__(
        self,
        base_dir: str | Path | None = None,
        model_paths: dict[str, str | Path] | None = None,
    ) -> None:
        self.base_dir = Path(base_dir) if base_dir is not None else Path(__file__).resolve().parent
        self.model_paths = {
            model_id: Path(path) for model_id, path in (model_paths or {}).items()
        }
        self._cache: dict[str, LoadedModel] = {}

    def _resolve_model_path(self, model_id: str) -> Path:
        if model_id in self.model_paths:
            return self.model_paths[model_id]

        for candidate in DEFAULT_MODEL_CANDIDATES.get(model_id, []):
            candidate_path = self.base_dir / candidate
            if candidate_path.exists():
                return candidate_path

            nested_candidate = self.base_dir / "models" / candidate
            if nested_candidate.exists():
                return nested_candidate

        raise FileNotFoundError(
            f"Modele introuvable pour '{model_id}'. "
            f"Place le fichier .joblib dans '{self.base_dir}' ou '{self.base_dir / 'models'}'."
        )

    def _load_model(self, model_id: str) -> LoadedModel:
        if model_id in self._cache:
            return self._cache[model_id]

        if model_id not in MODEL_LABELS:
            raise KeyError(model_id)

        model_path = self._resolve_model_path(model_id)
        model = load(model_path)

        raw_features = getattr(model, "feature_names_in_", None)
        if raw_features is None:
            raise ValueError(
                f"Le modele '{model_id}' ne contient pas feature_names_in_. "
                "Re-entraine le modele avec un DataFrame pandas."
            )

        feature_names = [str(feature_name) for feature_name in raw_features.tolist()]
        loaded_model = LoadedModel(
            model_id=model_id,
            label=MODEL_LABELS[model_id],
            path=model_path,
            model=model,
            feature_names=feature_names,
            field_specs=build_field_specs(feature_names),
        )
        self._cache[model_id] = loaded_model
        return loaded_model

    def list_models(self) -> dict[str, list[dict[str, Any]]]:
        models = []
        for model_id, label in MODEL_LABELS.items():
            try:
                loaded_model = self._load_model(model_id)
                models.append(
                    {
                        "model_id": model_id,
                        "label": label,
                        "available": True,
                        "feature_count": len(loaded_model.feature_names),
                        "path": str(loaded_model.path),
                    }
                )
            except Exception as exc:  # pragma: no cover - exercised indirectly via frontend use
                models.append(
                    {
                        "model_id": model_id,
                        "label": label,
                        "available": False,
                        "feature_count": 0,
                        "path": None,
                        "error": str(exc),
                    }
                )
        return {"models": models}

    def get_model_schema(self, model_id: str) -> dict[str, Any]:
        try:
            loaded_model = self._load_model(model_id)
        except FileNotFoundError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
        except KeyError as exc:
            raise HTTPException(status_code=404, detail=f"Modele inconnu: {model_id}") from exc

        return {
            "model_id": loaded_model.model_id,
            "label": loaded_model.label,
            "fields": [field.to_dict() for field in loaded_model.field_specs],
            "path": str(loaded_model.path),
        }

    def predict(self, model_id: str, values: dict[str, Any]) -> dict[str, Any]:
        try:
            loaded_model = self._load_model(model_id)
        except FileNotFoundError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
        except KeyError as exc:
            raise HTTPException(status_code=404, detail=f"Modele inconnu: {model_id}") from exc

        try:
            input_frame = build_input_frame(loaded_model.field_specs, values)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

        prediction = int(loaded_model.model.predict(input_frame)[0])
        probability = round(_positive_probability(loaded_model.model, input_frame), 4)

        return {
            "model_id": loaded_model.model_id,
            "label": loaded_model.label,
            "prediction": prediction,
            "probability": probability,
            "risk_label": _risk_label(probability),
            "used_values": input_frame.iloc[0].replace({np.nan: None}).to_dict(),
        }


# ---------------------------------------------------------------------------
# Factory FastAPI
# ---------------------------------------------------------------------------

def create_app(service: PredictionService | None = None) -> FastAPI:
    prediction_service = service or PredictionService()

    app = FastAPI(title="Credit Risk Prediction API", version="1.0.0")
    app.add_middleware(
        CORSMiddleware,
        allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    # ── Endpoints originaux ──────────────────────────────────────────────────

    @app.get("/api/health")
    def health() -> dict[str, str]:
        return {"status": "ok"}

    @app.get("/api/models")
    def list_models() -> dict[str, list[dict[str, Any]]]:
        return prediction_service.list_models()

    @app.get("/api/models/{model_id}/schema")
    def model_schema(model_id: str) -> dict[str, Any]:
        return prediction_service.get_model_schema(model_id)

    @app.post("/api/models/{model_id}/predict")
    def predict_model(model_id: str, request: PredictRequest) -> dict[str, Any]:
        return prediction_service.predict(model_id, request.values)

    # ── Nouveaux endpoints client ────────────────────────────────────────────

    @app.get(
        "/api/client/{pk_client}",
        summary="Informations de base du client",
        response_description="Données descriptives du client avec labels de dimension",
        tags=["Client Lookup"],
    )
    def endpoint_client_info(pk_client: int) -> Dict[str, Any]:
        """
        Retourne les informations de base du client (DIM_Client + dimensions).
        Utile pour vérifier l'existence du client avant de lancer une inférence.
        """
        return get_client_info(pk_client)

    @app.get(
        "/api/client/{pk_client}/behavioral",
        summary="Features comportementales du client",
        response_description="Agrégats SA_InstallmentPayment, POS_CASH_Balance, credit_card_balance_final",
        tags=["Client Lookup"],
    )
    def endpoint_behavioral(pk_client: int) -> Dict[str, Any]:
        """
        Retourne les features comportementales agrégées mappées au modèle behavioral.
        """
        return get_behavioral_data(pk_client)

    @app.get(
        "/api/client/{pk_client}/retard",
        summary="Features retard du client",
        response_description="22 features vw_ml_retard_* agrégées par client pour le modèle retard",
        tags=["Client Lookup"],
    )
    def endpoint_retard(pk_client: int) -> Dict[str, Any]:
        """
        Retourne les 22 features pour le modèle de prédiction de retard de paiement.
        Sources : vw_ml_retard_installments, vw_ml_retard_pos, vw_ml_retard_cards.
        """
        return get_retard_data(pk_client)

    @app.get(
        "/api/client/{pk_client}/octroi",
        summary="Features octroi du client",
        response_description="Données socio-démographiques et financières pour le modèle d'octroi",
        tags=["Client Lookup"],
    )
    def endpoint_octroi(pk_client: int) -> Dict[str, Any]:
        """
        Retourne les features pour le modèle d'octroi de crédit.
        Source : DIM_Client avec labels des tables de dimension.
        """
        return get_octroi_data(pk_client)

    return app


# ---------------------------------------------------------------------------
# Point d'entrée
# ---------------------------------------------------------------------------

app = create_app()

if __name__ == "__main__":
    import uvicorn

    uvicorn.run("inference_api:app", host="127.0.0.1", port=8000, reload=True)