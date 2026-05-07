from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
from typing import Any, Dict, Optional, Sequence

import numpy as np
import pandas as pd
from joblib import dump
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import GradientBoostingClassifier, RandomForestClassifier
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    accuracy_score,
    f1_score,
    precision_score,
    recall_score,
    roc_auc_score,
    roc_curve,
)
from sklearn.model_selection import train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler


DEFAULT_RANDOM_STATE = 42
DEFAULT_SQL_DRIVER = "ODBC Driver 17 for SQL Server"
DEFAULT_SQL_SERVER = r"localhost\SQLEXPRESS"
DEFAULT_SQL_DATABASE = "SA_Scoring"

OCTROI_SQL_QUERY = "SELECT * FROM dbo.Application_Final"
BEHAVIORAL_SQL_QUERY = "SELECT * FROM dbo.Fait_Comportement"
DELAY_INSTALLMENTS_SQL_QUERY = "SELECT * FROM dbo.SA_InstallmentPayment"
DELAY_POS_SQL_QUERY = "SELECT * FROM dbo.POS_CASH_Balance"
DELAY_CARDS_SQL_QUERY = "SELECT * FROM dbo.credit_card_balance_final"

OCTROI_NUMERIC_FEATURES = [
    "Revenu_Total",
    "Montant_Credit",
    "Mensualite",
    "Prix_Bien",
    "Score_Externe_1",
    "Score_Externe_2",
    "Score_Externe_3",
    "Req_Bureau_Credit_Heure",
    "Req_Bureau_Credit_Jour",
    "Req_Bureau_Credit_Semaine",
    "Req_Bureau_Credit_Mois",
    "Req_Bureau_Credit_Trimestre",
    "Req_Bureau_Credit_An",
    "Nb_Enfants",
    "Nb_Membres_Famille",
    "Age",
    "Densite_Population_Region",
    "Note_Region",
    "Note_Region_Ville",
    "Region_Enreg_Diff_Residence",
    "Region_Enreg_Diff_Travail",
    "Region_Residence_Diff_Travail",
    "Ville_Enreg_Diff_Residence",
    "Ville_Enreg_Diff_Travail",
    "Ville_Residence_Diff_Travail",
]

OCTROI_CATEGORICAL_FEATURES = [
    "Genre",
    "Possede_Voiture",
    "Possede_Immobilier",
    "Type_Organisation",
    "Type_Contrat",
    "Type_Revenu",
    "Profession",
    "Niveau_Education",
    "Situation_Familiale",
    "Type_Logement",
    "Accompagnateur",
]

BEHAVIORAL_NUMERIC_FEATURES = [
    "Mensualite",
    "Montant_Demande",
    "Montant_Credit",
    "Apport_Initial",
    "Prix_Bien",
    "Taux_Apport",
    "Taux_Interet_Principal",
    "Taux_Interet_Preferentiel",
    "Nb_Echeances",
    "NB_Echeance",
    "Total_Echeance",
    "Total_Montant_Paye",
    "NB_paiment_complet",
    "Total_Montant_Retard",
    "Avg_Echeances_Restantes",
    "Avg_Jours_Retard",
    "Max_Jours_Retard",
    "Max_Jours_Retard_Defaut",
    "Age",
    "Nb_Enfants",
    "Nb_Membres_Famille",
]

BEHAVIORAL_CATEGORICAL_FEATURES = [
    "Assure_A_Approbation",
    "Type_Contrat",
    "Statut_Contrat",
    "Type_Paiement",
    "Portefeuille",
    "Canal_Distribution",
    "Groupe_Rendement",
    "Combinaison_Produit",
    "Categorie_Bien",
    "Objet_Pret",
    "Genre",
    "Type_Organisation",
]

DELAY_NUMERIC_FEATURES = [
    "Nb_Echeances_Hist",
    "Montant_Echeance_Hist_Total",
    "Montant_Paye_Hist_Total",
    "Montant_Impayes_Hist_Total",
    "Ecart_Paiement_Hist_Moyen",
    "Retard_Hist_Moyen",
    "Retard_Hist_Max",
    "Nb_Retards_Hist",
    "Nb_Retards_30j_Hist",
    "Taux_Paiement_Hist",
    "POS_Nb_Echeances_Moyen",
    "POS_Nb_Echeances_Restantes_Moyen",
    "POS_Jours_Retard_Max",
    "POS_Jours_Retard_Defaut_Max",
    "CARD_Solde_Moyen",
    "CARD_Plafond_Moyen",
    "CARD_Total_Retraits_Moyen",
    "CARD_Paiement_Total_Moyen",
    "CARD_Total_A_Recevoir_Moyen",
    "CARD_Jours_Retard_Max",
    "CARD_Jours_Retard_Defaut_Max",
    "CARD_Taux_Utilisation_Moyen",
]

DELAY_CATEGORICAL_FEATURES = []


@dataclass
class TrainingResult:
    model: Pipeline
    metrics: Dict[str, float]
    features: list[str]
    target: str
    algorithm: str


def build_sql_server_connection_string(
    server: str = DEFAULT_SQL_SERVER,
    database: str = DEFAULT_SQL_DATABASE,
    driver: str = DEFAULT_SQL_DRIVER,
    trusted_connection: bool = True,
    username: Optional[str] = None,
    password: Optional[str] = None,
) -> str:
    parts = [
        f"DRIVER={{{driver}}}",
        f"SERVER={server}",
        f"DATABASE={database}",
    ]
    if trusted_connection:
        parts.append("Trusted_Connection=yes")
    else:
        if not username or password is None:
            raise ValueError(
                "username et password sont obligatoires quand trusted_connection=False."
            )
        parts.append(f"UID={username}")
        parts.append(f"PWD={password}")
    return ";".join(parts) + ";"


def get_sql_server_connection(
    server: str = DEFAULT_SQL_SERVER,
    database: str = DEFAULT_SQL_DATABASE,
    driver: str = DEFAULT_SQL_DRIVER,
    trusted_connection: bool = True,
    username: Optional[str] = None,
    password: Optional[str] = None,
) -> Any:
    try:
        import pyodbc
    except ImportError as exc:
        raise ImportError(
            "pyodbc n'est pas installe. Utilise 'pip install pyodbc' sur le PC SQL."
        ) from exc

    connection_string = build_sql_server_connection_string(
        server=server,
        database=database,
        driver=driver,
        trusted_connection=trusted_connection,
        username=username,
        password=password,
    )
    return pyodbc.connect(connection_string)


def _ensure_sql_connection(
    connection: Optional[Any] = None,
    server: str = DEFAULT_SQL_SERVER,
    database: str = DEFAULT_SQL_DATABASE,
    driver: str = DEFAULT_SQL_DRIVER,
    trusted_connection: bool = True,
    username: Optional[str] = None,
    password: Optional[str] = None,
) -> tuple[Any, bool]:
    if connection is not None:
        return connection, False
    return (
        get_sql_server_connection(
            server=server,
            database=database,
            driver=driver,
            trusted_connection=trusted_connection,
            username=username,
            password=password,
        ),
        True,
    )


def _make_one_hot_encoder() -> OneHotEncoder:
    try:
        return OneHotEncoder(handle_unknown="ignore", sparse_output=False)
    except TypeError:
        return OneHotEncoder(handle_unknown="ignore", sparse=False)


def _merge_dimension(
    fact_df: pd.DataFrame,
    dim_df: Optional[pd.DataFrame],
    fact_key: str,
    dim_key: str,
) -> pd.DataFrame:
    if dim_df is None or fact_key not in fact_df.columns or dim_key not in dim_df.columns:
        return fact_df
    return fact_df.merge(dim_df, left_on=fact_key, right_on=dim_key, how="left")


def _available_features(df: pd.DataFrame, candidates: Sequence[str]) -> list[str]:
    return [column for column in candidates if column in df.columns]


def _make_estimator(algorithm: str, random_state: int = DEFAULT_RANDOM_STATE):
    name = algorithm.lower()

    if name == "logistic_regression":
        return LogisticRegression(
            max_iter=2000,
            class_weight="balanced",
            random_state=random_state,
        )
    if name == "random_forest":
        return RandomForestClassifier(
            n_estimators=300,
            min_samples_leaf=2,
            class_weight="balanced_subsample",
            n_jobs=1,
            random_state=random_state,
        )
    if name == "gradient_boosting":
        return GradientBoostingClassifier(random_state=random_state)
    if name == "xgboost":
        try:
            from xgboost import XGBClassifier
        except ImportError as exc:
            raise ImportError(
                "xgboost n'est pas installé. Utilise 'pip install xgboost' sur l'autre PC."
            ) from exc
        return XGBClassifier(
            n_estimators=300,
            learning_rate=0.05,
            max_depth=6,
            subsample=0.9,
            colsample_bytree=0.8,
            eval_metric="logloss",
            random_state=random_state,
            n_jobs=1,
        )
    if name == "lightgbm":
        try:
            from lightgbm import LGBMClassifier
        except ImportError as exc:
            raise ImportError(
                "lightgbm n'est pas installé. Utilise 'pip install lightgbm' sur l'autre PC."
            ) from exc
        return LGBMClassifier(
            n_estimators=300,
            learning_rate=0.05,
            num_leaves=31,
            subsample=0.9,
            colsample_bytree=0.8,
            class_weight="balanced",
            random_state=random_state,
        )

    raise ValueError(
        "Algorithme non supporté. Choisis parmi: "
        "logistic_regression, random_forest, gradient_boosting, xgboost, lightgbm."
    )


def _make_pipeline(
    numeric_features: Sequence[str],
    categorical_features: Sequence[str],
    algorithm: str,
    random_state: int,
) -> Pipeline:
    numeric_pipeline = Pipeline(
        steps=[
            ("imputer", SimpleImputer(strategy="median")),
            ("scaler", StandardScaler()),
        ]
    )
    categorical_pipeline = Pipeline(
        steps=[
            ("imputer", SimpleImputer(strategy="most_frequent")),
            ("onehot", _make_one_hot_encoder()),
        ]
    )
    preprocessor = ColumnTransformer(
        transformers=[
            ("num", numeric_pipeline, list(numeric_features)),
            ("cat", categorical_pipeline, list(categorical_features)),
        ]
    )
    estimator = _make_estimator(algorithm=algorithm, random_state=random_state)
    return Pipeline(steps=[("preprocessor", preprocessor), ("model", estimator)])


def _compute_binary_metrics(y_true: pd.Series, probabilities: np.ndarray) -> Dict[str, float]:
    predictions = (probabilities >= 0.5).astype(int)
    auc = roc_auc_score(y_true, probabilities)
    fpr, tpr, _ = roc_curve(y_true, probabilities)
    ks = float(np.max(tpr - fpr))

    return {
        "accuracy": float(accuracy_score(y_true, predictions)),
        "precision": float(precision_score(y_true, predictions, zero_division=0)),
        "recall": float(recall_score(y_true, predictions, zero_division=0)),
        "f1": float(f1_score(y_true, predictions, zero_division=0)),
        "auc": float(auc),
        "gini": float((2 * auc) - 1),
        "ks": ks,
    }


def _fit_binary_model(
    df: pd.DataFrame,
    target_col: str,
    numeric_candidates: Sequence[str],
    categorical_candidates: Sequence[str],
    algorithm: str,
    test_size: float = 0.2,
    random_state: int = DEFAULT_RANDOM_STATE,
) -> TrainingResult:
    if target_col not in df.columns:
        raise ValueError(f"La colonne cible '{target_col}' est absente du dataset.")

    working_df = df.dropna(subset=[target_col]).copy()
    if working_df.empty:
        raise ValueError("Aucune ligne exploitable après suppression des cibles nulles.")

    numeric_features = _available_features(working_df, numeric_candidates)
    categorical_features = _available_features(working_df, categorical_candidates)
    features = numeric_features + categorical_features

    if not features:
        raise ValueError("Aucune feature connue n'a été trouvée dans le dataset fourni.")

    y = working_df[target_col].astype(int)
    if y.nunique() < 2:
        raise ValueError("La variable cible doit contenir au moins deux classes.")

    X = working_df[features].copy()
    if numeric_features:
        X.loc[:, numeric_features] = X[numeric_features].apply(pd.to_numeric, errors="coerce")
    if categorical_features:
        categorical_frame = X[categorical_features].astype(object)
        categorical_frame = categorical_frame.mask(pd.isna(categorical_frame), np.nan)
        X.loc[:, categorical_features] = categorical_frame

    X_train, X_test, y_train, y_test = train_test_split(
        X,
        y,
        test_size=test_size,
        stratify=y,
        random_state=random_state,
    )

    pipeline = _make_pipeline(
        numeric_features=numeric_features,
        categorical_features=categorical_features,
        algorithm=algorithm,
        random_state=random_state,
    )
    pipeline.fit(X_train, y_train)
    probabilities = pipeline.predict_proba(X_test)[:, 1]
    metrics = _compute_binary_metrics(y_test, probabilities)

    return TrainingResult(
        model=pipeline,
        metrics=metrics,
        features=features,
        target=target_col,
        algorithm=algorithm,
    )


def build_octroi_dataset(
    fait_demande: pd.DataFrame,
    dim_client: Optional[pd.DataFrame] = None,
    dim_geographie: Optional[pd.DataFrame] = None,
    dim_type_contrat: Optional[pd.DataFrame] = None,
) -> pd.DataFrame:
    dataset = fait_demande.copy()
    dataset = _merge_dimension(dataset, dim_client, "FK_Client", "PK_Client")
    dataset = _merge_dimension(dataset, dim_geographie, "FK_Geographie", "PK_Geographie")
    dataset = _merge_dimension(dataset, dim_type_contrat, "FK_Type_Contrat", "PK_Type_Contrat")
    return dataset


def build_behavioral_dataset(
    fait_comportement: pd.DataFrame,
    dim_client: Optional[pd.DataFrame] = None,
    dim_status_contrat: Optional[pd.DataFrame] = None,
    dim_type_contrat: Optional[pd.DataFrame] = None,
    dim_mode_payment: Optional[pd.DataFrame] = None,
    dim_portfolio: Optional[pd.DataFrame] = None,
    dim_produit: Optional[pd.DataFrame] = None,
    dim_canal: Optional[pd.DataFrame] = None,
    dim_objet_pret: Optional[pd.DataFrame] = None,
    dim_categorie_bien: Optional[pd.DataFrame] = None,
    dim_motif_rejet: Optional[pd.DataFrame] = None,
) -> pd.DataFrame:
    dataset = fait_comportement.copy()
    dataset = _merge_dimension(dataset, dim_client, "FK_Client", "PK_Client")
    dataset = _merge_dimension(dataset, dim_status_contrat, "FK_Statut_Contrat", "PK_Statut_Contrat")
    dataset = _merge_dimension(dataset, dim_type_contrat, "FK_Type_Contrat", "PK_Type_Contrat")
    dataset = _merge_dimension(dataset, dim_mode_payment, "FK_Mode_Payment", "PK_Mode_Payment")
    dataset = _merge_dimension(dataset, dim_portfolio, "FK_Portefeuille", "PK_Portefeuille")
    dataset = _merge_dimension(dataset, dim_produit, "FK_Produit", "PK_Produit")
    dataset = _merge_dimension(dataset, dim_canal, "FK_Canal", "PK_Canal")
    dataset = _merge_dimension(dataset, dim_objet_pret, "FK_Objet_Pret", "PK_Objet_Pret")
    dataset = _merge_dimension(dataset, dim_categorie_bien, "FK_Categorie_Bien", "PK_Categorie_Bien")
    dataset = _merge_dimension(dataset, dim_motif_rejet, "FK_MotifRejet", "PK_MotifRejet")
    return dataset


def derive_behavioral_target(
    dataset: pd.DataFrame,
    delay_col: str = "Max_Jours_Retard_Defaut",
    threshold: int = 30,
    target_col: str = "Target_Behavioral",
) -> pd.DataFrame:
    if delay_col not in dataset.columns:
        raise ValueError(
            f"Impossible de dériver la cible comportementale: colonne '{delay_col}' absente."
        )
    result = dataset.copy()
    result[target_col] = (result[delay_col].fillna(0) >= threshold).astype(int)
    return result


def build_delay_dataset(
    sa_installmentpayment: pd.DataFrame,
    pos_cash: Optional[pd.DataFrame] = None,
    credit_card: Optional[pd.DataFrame] = None,
    history_ratio: float = 0.7,
    delay_threshold: int = 30,
    unpaid_delay_value: int = 60,
) -> pd.DataFrame:
    required_columns = {
        "Id_Demande",
        "Numero_Echeance",
        "Montant_Echeance",
        "Montant_Paye",
        "Date_Echeance_Prevue",
        "Date_Paiement_Reel",
    }
    missing_columns = sorted(required_columns.difference(sa_installmentpayment.columns))
    if missing_columns:
        raise ValueError(f"Colonnes manquantes dans SA_InstallmentPayment: {missing_columns}")

    if not 0.0 < history_ratio < 1.0:
        raise ValueError("history_ratio doit être strictement compris entre 0 et 1.")

    schedule_df = sa_installmentpayment.copy()
    schedule_df["Date_Echeance_Prevue"] = pd.to_datetime(
        schedule_df["Date_Echeance_Prevue"], errors="coerce"
    )
    schedule_df["Date_Paiement_Reel"] = pd.to_datetime(
        schedule_df["Date_Paiement_Reel"], errors="coerce"
    )
    schedule_df["Montant_Impayes"] = (
        schedule_df["Montant_Echeance"].fillna(0) - schedule_df["Montant_Paye"].fillna(0)
    ).clip(lower=0)
    date_delay = (
        schedule_df["Date_Paiement_Reel"] - schedule_df["Date_Echeance_Prevue"]
    ).dt.days
    schedule_df["Jours_Retard_Calc"] = np.where(
        date_delay.notna(),
        np.maximum(date_delay, 0),
        np.where(schedule_df["Montant_Impayes"] > 0, unpaid_delay_value, 0),
    )
    schedule_df["Ecart_Paiement"] = (
        schedule_df["Montant_Paye"].fillna(0) - schedule_df["Montant_Echeance"].fillna(0)
    )
    sort_keys = ["Id_Demande"]
    if "Date_Echeance_Prevue" in schedule_df.columns:
        sort_keys.append("Date_Echeance_Prevue")
    sort_keys.append("Numero_Echeance")
    schedule_df = schedule_df.sort_values(sort_keys)

    aggregated_rows = []
    for loan_id, group in schedule_df.groupby("Id_Demande", sort=False):
        if len(group) < 2:
            continue
        split_index = int(np.floor(len(group) * history_ratio))
        split_index = min(max(split_index, 1), len(group) - 1)
        history = group.iloc[:split_index]
        future = group.iloc[split_index:]

        total_due = float(history["Montant_Echeance"].fillna(0).sum())
        total_paid = float(history["Montant_Paye"].fillna(0).sum())
        aggregated_rows.append(
            {
                "Id_Demande": loan_id,
                "Id_Demande_Precedente": history["Id_Demande_Precedente"].iloc[0]
                if "Id_Demande_Precedente" in history.columns
                else np.nan,
                "Nb_Echeances_Hist": int(len(history)),
                "Montant_Echeance_Hist_Total": total_due,
                "Montant_Paye_Hist_Total": total_paid,
                "Montant_Impayes_Hist_Total": float(history["Montant_Impayes"].sum()),
                "Ecart_Paiement_Hist_Moyen": float(history["Ecart_Paiement"].mean()),
                "Retard_Hist_Moyen": float(history["Jours_Retard_Calc"].mean()),
                "Retard_Hist_Max": float(history["Jours_Retard_Calc"].max()),
                "Nb_Retards_Hist": int((history["Jours_Retard_Calc"] > 0).sum()),
                "Nb_Retards_30j_Hist": int((history["Jours_Retard_Calc"] > delay_threshold).sum()),
                "Taux_Paiement_Hist": float(total_paid / total_due) if total_due else 0.0,
                "Target_Retard_30j": int((future["Jours_Retard_Calc"] > delay_threshold).any()),
            }
        )

    dataset = pd.DataFrame(aggregated_rows)
    if dataset.empty:
        raise ValueError("Aucun dossier exploitable n'a été produit pour le modèle de retard.")

    if pos_cash is not None and "Id_Demande" in pos_cash.columns:
        pos_agg = (
            pos_cash.groupby("Id_Demande")
            .agg(
                POS_Nb_Echeances_Moyen=("Nb_Echeances", "mean"),
                POS_Nb_Echeances_Restantes_Moyen=("Nb_Echeances_Restantes", "mean"),
                POS_Jours_Retard_Max=("Jours_Retard", "max"),
                POS_Jours_Retard_Defaut_Max=("Jours_Retard_Defaut", "max"),
            )
            .reset_index()
        )
        dataset = dataset.merge(pos_agg, on="Id_Demande", how="left")

    if credit_card is not None and "Id_Demande" in credit_card.columns:
        credit_card_df = credit_card.copy()
        if {"Solde", "Plafond_Credit_Actuel"}.issubset(credit_card_df.columns):
            limit_series = credit_card_df["Plafond_Credit_Actuel"].replace(0, np.nan)
            credit_card_df["CARD_Taux_Utilisation"] = credit_card_df["Solde"] / limit_series
        card_agg = (
            credit_card_df.groupby("Id_Demande")
            .agg(
                CARD_Solde_Moyen=("Solde", "mean"),
                CARD_Plafond_Moyen=("Plafond_Credit_Actuel", "mean"),
                CARD_Total_Retraits_Moyen=("Total_Retraits", "mean"),
                CARD_Paiement_Total_Moyen=("Paiement_Total_Courant", "mean"),
                CARD_Total_A_Recevoir_Moyen=("Total_A_Recevoir", "mean"),
                CARD_Jours_Retard_Max=("Jours_Retard", "max"),
                CARD_Jours_Retard_Defaut_Max=("Jours_Retard_Defaut", "max"),
                CARD_Taux_Utilisation_Moyen=("CARD_Taux_Utilisation", "mean"),
            )
            .reset_index()
        )
        dataset = dataset.merge(card_agg, on="Id_Demande", how="left")

    return dataset


def load_octroi_dataset_from_sql(
    connection: Any,
    query: str = OCTROI_SQL_QUERY,
) -> pd.DataFrame:
    return pd.read_sql(query, connection)


def load_behavioral_dataset_from_sql(
    connection: Any,
    query: str = BEHAVIORAL_SQL_QUERY,
    threshold: int = 30,
    target_col: str = "Target_Behavioral",
    delay_col: str = "Max_Jours_Retard_Defaut",
) -> pd.DataFrame:
    dataset = pd.read_sql(query, connection)
    return derive_behavioral_target(
        dataset=dataset,
        delay_col=delay_col,
        threshold=threshold,
        target_col=target_col,
    )


def load_delay_sources_from_sql(
    connection: Any,
    installments_query: str = DELAY_INSTALLMENTS_SQL_QUERY,
    pos_query: str = DELAY_POS_SQL_QUERY,
    cards_query: str = DELAY_CARDS_SQL_QUERY,
) -> tuple[pd.DataFrame, pd.DataFrame, pd.DataFrame]:
    installments = pd.read_sql(installments_query, connection)
    pos_cash = pd.read_sql(pos_query, connection)
    credit_card = pd.read_sql(cards_query, connection)
    return installments, pos_cash, credit_card


def train_octroi_model(
    dataset: pd.DataFrame,
    target_col: str = "Cible",
    algorithm: str = "logistic_regression",
    test_size: float = 0.2,
    random_state: int = DEFAULT_RANDOM_STATE,
) -> TrainingResult:
    return _fit_binary_model(
        df=dataset,
        target_col=target_col,
        numeric_candidates=OCTROI_NUMERIC_FEATURES,
        categorical_candidates=OCTROI_CATEGORICAL_FEATURES,
        algorithm=algorithm,
        test_size=test_size,
        random_state=random_state,
    )


def _benchmark_models(
    train_fn,
    dataset: pd.DataFrame,
    algorithms: Sequence[str],
    target_col: str,
    ranking_metric: str,
    test_size: float,
    random_state: int,
) -> tuple[pd.DataFrame, TrainingResult]:
    results: list[TrainingResult] = []
    for algorithm in algorithms:
        result = train_fn(
            dataset=dataset,
            target_col=target_col,
            algorithm=algorithm,
            test_size=test_size,
            random_state=random_state,
        )
        results.append(result)

    if not results:
        raise ValueError("La liste des algorithmes est vide.")

    if ranking_metric not in results[0].metrics:
        raise ValueError(
            f"Métrique de classement inconnue: '{ranking_metric}'. "
            f"Métriques disponibles: {sorted(results[0].metrics.keys())}"
        )

    summary = pd.DataFrame(
        [{"algorithm": result.algorithm, **result.metrics} for result in results]
    ).sort_values(ranking_metric, ascending=False, kind="mergesort")
    summary = summary.reset_index(drop=True)
    best_algorithm = summary.iloc[0]["algorithm"]
    best_result = next(result for result in results if result.algorithm == best_algorithm)
    return summary, best_result


def benchmark_octroi_models(
    dataset: pd.DataFrame,
    algorithms: Sequence[str],
    target_col: str = "Cible",
    ranking_metric: str = "auc",
    test_size: float = 0.2,
    random_state: int = DEFAULT_RANDOM_STATE,
) -> tuple[pd.DataFrame, TrainingResult]:
    return _benchmark_models(
        train_fn=train_octroi_model,
        dataset=dataset,
        algorithms=algorithms,
        target_col=target_col,
        ranking_metric=ranking_metric,
        test_size=test_size,
        random_state=random_state,
    )


def train_behavioral_model(
    dataset: pd.DataFrame,
    target_col: str = "Target_Behavioral",
    algorithm: str = "random_forest",
    test_size: float = 0.2,
    random_state: int = DEFAULT_RANDOM_STATE,
) -> TrainingResult:
    return _fit_binary_model(
        df=dataset,
        target_col=target_col,
        numeric_candidates=BEHAVIORAL_NUMERIC_FEATURES,
        categorical_candidates=BEHAVIORAL_CATEGORICAL_FEATURES,
        algorithm=algorithm,
        test_size=test_size,
        random_state=random_state,
    )


def benchmark_behavioral_models(
    dataset: pd.DataFrame,
    algorithms: Sequence[str],
    target_col: str = "Target_Behavioral",
    ranking_metric: str = "auc",
    test_size: float = 0.2,
    random_state: int = DEFAULT_RANDOM_STATE,
) -> tuple[pd.DataFrame, TrainingResult]:
    return _benchmark_models(
        train_fn=train_behavioral_model,
        dataset=dataset,
        algorithms=algorithms,
        target_col=target_col,
        ranking_metric=ranking_metric,
        test_size=test_size,
        random_state=random_state,
    )


def train_delay_model(
    dataset: pd.DataFrame,
    target_col: str = "Target_Retard_30j",
    algorithm: str = "random_forest",
    test_size: float = 0.2,
    random_state: int = DEFAULT_RANDOM_STATE,
) -> TrainingResult:
    return _fit_binary_model(
        df=dataset,
        target_col=target_col,
        numeric_candidates=DELAY_NUMERIC_FEATURES,
        categorical_candidates=DELAY_CATEGORICAL_FEATURES,
        algorithm=algorithm,
        test_size=test_size,
        random_state=random_state,
    )


def benchmark_delay_models(
    dataset: pd.DataFrame,
    algorithms: Sequence[str],
    target_col: str = "Target_Retard_30j",
    ranking_metric: str = "auc",
    test_size: float = 0.2,
    random_state: int = DEFAULT_RANDOM_STATE,
) -> tuple[pd.DataFrame, TrainingResult]:
    return _benchmark_models(
        train_fn=train_delay_model,
        dataset=dataset,
        algorithms=algorithms,
        target_col=target_col,
        ranking_metric=ranking_metric,
        test_size=test_size,
        random_state=random_state,
    )


def run_octroi_benchmark_from_sql(
    connection: Optional[Any] = None,
    query: str = OCTROI_SQL_QUERY,
    algorithms: Sequence[str] = ("logistic_regression", "random_forest", "gradient_boosting"),
    target_col: str = "Cible",
    ranking_metric: str = "auc",
    test_size: float = 0.2,
    random_state: int = DEFAULT_RANDOM_STATE,
    server: str = DEFAULT_SQL_SERVER,
    database: str = DEFAULT_SQL_DATABASE,
    driver: str = DEFAULT_SQL_DRIVER,
    trusted_connection: bool = True,
    username: Optional[str] = None,
    password: Optional[str] = None,
) -> tuple[pd.DataFrame, TrainingResult]:
    sql_connection, should_close = _ensure_sql_connection(
        connection=connection,
        server=server,
        database=database,
        driver=driver,
        trusted_connection=trusted_connection,
        username=username,
        password=password,
    )
    try:
        dataset = load_octroi_dataset_from_sql(sql_connection, query=query)
        return benchmark_octroi_models(
            dataset=dataset,
            algorithms=algorithms,
            target_col=target_col,
            ranking_metric=ranking_metric,
            test_size=test_size,
            random_state=random_state,
        )
    finally:
        if should_close:
            sql_connection.close()


def run_behavioral_benchmark_from_sql(
    connection: Optional[Any] = None,
    query: str = BEHAVIORAL_SQL_QUERY,
    algorithms: Sequence[str] = ("logistic_regression", "random_forest", "gradient_boosting"),
    target_col: str = "Target_Behavioral",
    delay_col: str = "Max_Jours_Retard_Defaut",
    threshold: int = 30,
    ranking_metric: str = "auc",
    test_size: float = 0.2,
    random_state: int = DEFAULT_RANDOM_STATE,
    server: str = DEFAULT_SQL_SERVER,
    database: str = DEFAULT_SQL_DATABASE,
    driver: str = DEFAULT_SQL_DRIVER,
    trusted_connection: bool = True,
    username: Optional[str] = None,
    password: Optional[str] = None,
) -> tuple[pd.DataFrame, TrainingResult]:
    sql_connection, should_close = _ensure_sql_connection(
        connection=connection,
        server=server,
        database=database,
        driver=driver,
        trusted_connection=trusted_connection,
        username=username,
        password=password,
    )
    try:
        dataset = load_behavioral_dataset_from_sql(
            sql_connection,
            query=query,
            threshold=threshold,
            target_col=target_col,
            delay_col=delay_col,
        )
        return benchmark_behavioral_models(
            dataset=dataset,
            algorithms=algorithms,
            target_col=target_col,
            ranking_metric=ranking_metric,
            test_size=test_size,
            random_state=random_state,
        )
    finally:
        if should_close:
            sql_connection.close()


def run_delay_benchmark_from_sql(
    connection: Optional[Any] = None,
    installments_query: str = DELAY_INSTALLMENTS_SQL_QUERY,
    pos_query: str = DELAY_POS_SQL_QUERY,
    cards_query: str = DELAY_CARDS_SQL_QUERY,
    algorithms: Sequence[str] = ("logistic_regression", "random_forest", "gradient_boosting"),
    target_col: str = "Target_Retard_30j",
    history_ratio: float = 0.7,
    delay_threshold: int = 30,
    unpaid_delay_value: int = 60,
    ranking_metric: str = "auc",
    test_size: float = 0.2,
    random_state: int = DEFAULT_RANDOM_STATE,
    server: str = DEFAULT_SQL_SERVER,
    database: str = DEFAULT_SQL_DATABASE,
    driver: str = DEFAULT_SQL_DRIVER,
    trusted_connection: bool = True,
    username: Optional[str] = None,
    password: Optional[str] = None,
) -> tuple[pd.DataFrame, TrainingResult]:
    sql_connection, should_close = _ensure_sql_connection(
        connection=connection,
        server=server,
        database=database,
        driver=driver,
        trusted_connection=trusted_connection,
        username=username,
        password=password,
    )
    try:
        installments, pos_cash, credit_card = load_delay_sources_from_sql(
            sql_connection,
            installments_query=installments_query,
            pos_query=pos_query,
            cards_query=cards_query,
        )
        dataset = build_delay_dataset(
            sa_installmentpayment=installments,
            pos_cash=pos_cash,
            credit_card=credit_card,
            history_ratio=history_ratio,
            delay_threshold=delay_threshold,
            unpaid_delay_value=unpaid_delay_value,
        )
        return benchmark_delay_models(
            dataset=dataset,
            algorithms=algorithms,
            target_col=target_col,
            ranking_metric=ranking_metric,
            test_size=test_size,
            random_state=random_state,
        )
    finally:
        if should_close:
            sql_connection.close()


def train_octroi_models_from_connection(
    connection: Any,
    algorithms: Sequence[str] = ("logistic_regression", "random_forest", "gradient_boosting"),
    target_col: str = "Cible",
    ranking_metric: str = "auc",
    test_size: float = 0.2,
) -> tuple[pd.DataFrame, TrainingResult]:
    return run_octroi_benchmark_from_sql(
        connection=connection,
        algorithms=algorithms,
        target_col=target_col,
        ranking_metric=ranking_metric,
        test_size=test_size,
    )


def train_behavioral_models_from_connection(
    connection: Any,
    algorithms: Sequence[str] = ("logistic_regression", "random_forest", "gradient_boosting"),
    target_col: str = "Target_Behavioral",
    delay_col: str = "Max_Jours_Retard_Defaut",
    threshold: int = 30,
    ranking_metric: str = "auc",
    test_size: float = 0.2,
) -> tuple[pd.DataFrame, TrainingResult]:
    return run_behavioral_benchmark_from_sql(
        connection=connection,
        algorithms=algorithms,
        target_col=target_col,
        delay_col=delay_col,
        threshold=threshold,
        ranking_metric=ranking_metric,
        test_size=test_size,
    )


def train_delay_models_from_connection(
    connection: Any,
    algorithms: Sequence[str] = ("logistic_regression", "random_forest", "gradient_boosting"),
    target_col: str = "Target_Retard_30j",
    history_ratio: float = 0.7,
    delay_threshold: int = 30,
    ranking_metric: str = "auc",
    test_size: float = 0.2,
) -> tuple[pd.DataFrame, TrainingResult]:
    return run_delay_benchmark_from_sql(
        connection=connection,
        algorithms=algorithms,
        target_col=target_col,
        history_ratio=history_ratio,
        delay_threshold=delay_threshold,
        ranking_metric=ranking_metric,
        test_size=test_size,
    )


def save_trained_model(model: Pipeline, output_path: str | Path) -> None:
    dump(model, output_path)
