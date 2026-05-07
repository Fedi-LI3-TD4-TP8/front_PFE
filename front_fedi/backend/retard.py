import numpy as np
import pandas as pd
import pyodbc
from joblib import dump
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import GradientBoostingClassifier, RandomForestClassifier
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, f1_score, precision_score, recall_score, roc_auc_score
from sklearn.model_selection import train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

SERVER = r"localhost\SQLEXPRESS"
DATABASE = "SA_Scoring"

QUERY_INSTALLMENTS = "SELECT * FROM dbo.vw_ml_retard_installments"
QUERY_POS = "SELECT * FROM dbo.vw_ml_retard_pos"
QUERY_CARDS = "SELECT * FROM dbo.vw_ml_retard_cards"

TARGET = "Target_Retard_30j"
TEST_SIZE = 0.2
RANDOM_STATE = 42
HISTORY_RATIO = 0.7
DELAY_THRESHOLD = 30

FINAL_NUMERIC_FEATURES = [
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


def get_connection():
    return pyodbc.connect(
        f"DRIVER={{ODBC Driver 17 for SQL Server}};"
        f"SERVER={SERVER};"
        f"DATABASE={DATABASE};"
        f"Trusted_Connection=yes;"
    )


def load_sources():
    conn = get_connection()
    installments = pd.read_sql(QUERY_INSTALLMENTS, conn)
    pos_cash = pd.read_sql(QUERY_POS, conn)
    cards = pd.read_sql(QUERY_CARDS, conn)
    conn.close()
    return installments, pos_cash, cards


def build_delay_dataset(installments, pos_cash, cards):
    df = installments.copy()

    required_columns = [
        "Id_Demande",
        "Numero_Echeance",
        "Montant_Echeance",
        "Montant_Paye",
        "Date_Echeance_Prevue",
        "Date_Paiement_Reel",
    ]
    for col in required_columns:
        if col not in df.columns:
            raise ValueError(f"Missing column in installments: {col}")

    df["Date_Echeance_Prevue"] = pd.to_datetime(df["Date_Echeance_Prevue"], errors="coerce")
    df["Date_Paiement_Reel"] = pd.to_datetime(df["Date_Paiement_Reel"], errors="coerce")
    df["Montant_Echeance"] = pd.to_numeric(df["Montant_Echeance"], errors="coerce")
    df["Montant_Paye"] = pd.to_numeric(df["Montant_Paye"], errors="coerce")

    df["Montant_Impayes"] = (df["Montant_Echeance"].fillna(0) - df["Montant_Paye"].fillna(0)).clip(lower=0)
    df["Ecart_Paiement"] = df["Montant_Paye"].fillna(0) - df["Montant_Echeance"].fillna(0)

    raw_delay = (df["Date_Paiement_Reel"] - df["Date_Echeance_Prevue"]).dt.days
    df["Jours_Retard_Calc"] = np.where(
        raw_delay.notna(),
        np.maximum(raw_delay, 0),
        np.where(df["Montant_Impayes"] > 0, 60, 0),
    )

    df = df.sort_values(["Id_Demande", "Date_Echeance_Prevue", "Numero_Echeance"])

    rows = []

    for loan_id, group in df.groupby("Id_Demande", sort=False):
        if len(group) < 2:
            continue

        split_index = int(np.floor(len(group) * HISTORY_RATIO))
        split_index = min(max(split_index, 1), len(group) - 1)

        history = group.iloc[:split_index]
        future = group.iloc[split_index:]

        total_due = float(history["Montant_Echeance"].fillna(0).sum())
        total_paid = float(history["Montant_Paye"].fillna(0).sum())

        rows.append(
            {
                "Id_Demande": loan_id,
                "Nb_Echeances_Hist": int(len(history)),
                "Montant_Echeance_Hist_Total": total_due,
                "Montant_Paye_Hist_Total": total_paid,
                "Montant_Impayes_Hist_Total": float(history["Montant_Impayes"].sum()),
                "Ecart_Paiement_Hist_Moyen": float(history["Ecart_Paiement"].mean()),
                "Retard_Hist_Moyen": float(history["Jours_Retard_Calc"].mean()),
                "Retard_Hist_Max": float(history["Jours_Retard_Calc"].max()),
                "Nb_Retards_Hist": int((history["Jours_Retard_Calc"] > 0).sum()),
                "Nb_Retards_30j_Hist": int((history["Jours_Retard_Calc"] > DELAY_THRESHOLD).sum()),
                "Taux_Paiement_Hist": float(total_paid / total_due) if total_due else 0.0,
                "Target_Retard_30j": int((future["Jours_Retard_Calc"] > DELAY_THRESHOLD).any()),
            }
        )

    dataset = pd.DataFrame(rows)

    if dataset.empty:
        raise ValueError("No rows available after building delay dataset.")

    if pos_cash is not None and not pos_cash.empty:
        pos_cash = pos_cash.copy()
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

    if cards is not None and not cards.empty:
        cards = cards.copy()
        cards["Solde"] = pd.to_numeric(cards["Solde"], errors="coerce")
        cards["Plafond_Credit_Actuel"] = pd.to_numeric(cards["Plafond_Credit_Actuel"], errors="coerce")
        cards["Total_Retraits"] = pd.to_numeric(cards["Total_Retraits"], errors="coerce")
        cards["Paiement_Total_Courant"] = pd.to_numeric(cards["Paiement_Total_Courant"], errors="coerce")
        cards["Total_A_Recevoir"] = pd.to_numeric(cards["Total_A_Recevoir"], errors="coerce")

        cards["CARD_Taux_Utilisation"] = cards["Solde"] / cards["Plafond_Credit_Actuel"].replace(0, np.nan)

        card_agg = (
            cards.groupby("Id_Demande")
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


def prepare_dataset(df, target_col):
    df = df.copy()

    if target_col not in df.columns:
        raise ValueError(f"Target column '{target_col}' not found.")

    df[target_col] = pd.to_numeric(df[target_col], errors="coerce")
    df = df.dropna(subset=[target_col]).copy()
    df = df[df[target_col].isin([0, 1, 0.0, 1.0])].copy()
    df[target_col] = df[target_col].astype(int)

    if df[target_col].nunique() != 2:
        raise ValueError("Target is not binary after cleaning.")

    available_numeric = [col for col in FINAL_NUMERIC_FEATURES if col in df.columns]

    for col in available_numeric:
        df[col] = pd.to_numeric(df[col], errors="coerce")

    X = df[available_numeric].copy()
    y = df[target_col].copy()

    print("Delay target distribution:")
    print(y.value_counts(dropna=False))

    print("\nDelay numeric features:")
    print(available_numeric)

    return X, y, available_numeric


def build_pipeline(model, numeric_cols):
    preprocessor = ColumnTransformer(
        transformers=[
            (
                "num",
                Pipeline(
                    steps=[
                        ("imputer", SimpleImputer(strategy="median")),
                        ("scaler", StandardScaler()),
                    ]
                ),
                numeric_cols,
            )
        ]
    )

    return Pipeline(
        steps=[
            ("preprocessor", preprocessor),
            ("model", model),
        ]
    )


def evaluate_models(X, y, numeric_cols):
    X_train, X_test, y_train, y_test = train_test_split(
        X,
        y,
        test_size=TEST_SIZE,
        random_state=RANDOM_STATE,
        stratify=y,
    )

    models = {
        "LogisticRegression": LogisticRegression(
            max_iter=2000,
            class_weight="balanced",
            random_state=RANDOM_STATE,
        ),
        "RandomForest": RandomForestClassifier(
            n_estimators=200,
            min_samples_leaf=2,
            class_weight="balanced_subsample",
            random_state=RANDOM_STATE,
            n_jobs=-1,
        ),
        "GradientBoosting": GradientBoostingClassifier(
            random_state=RANDOM_STATE,
        ),
    }

    results = []
    best_auc = -1.0
    best_name = None
    best_pipeline = None

    for name, model in models.items():
        print(f"\nTraining {name} ...")

        pipeline = build_pipeline(model, numeric_cols)
        pipeline.fit(X_train, y_train)

        proba = pipeline.predict_proba(X_test)[:, 1]
        pred = (proba >= 0.5).astype(int)

        auc = roc_auc_score(y_test, proba)

        row = {
            "algorithm": name,
            "auc": auc,
            "accuracy": accuracy_score(y_test, pred),
            "precision": precision_score(y_test, pred, zero_division=0),
            "recall": recall_score(y_test, pred, zero_division=0),
            "f1": f1_score(y_test, pred, zero_division=0),
        }
        results.append(row)

        if auc > best_auc:
            best_auc = auc
            best_name = name
            best_pipeline = pipeline

    results_df = pd.DataFrame(results).sort_values("auc", ascending=False).reset_index(drop=True)
    return results_df, best_name, best_pipeline


def main():
    installments, pos_cash, cards = load_sources()

    print("Installments shape:", installments.shape)
    print("POS shape:", pos_cash.shape)
    print("Cards shape:", cards.shape)

    df = build_delay_dataset(installments, pos_cash, cards)

    print("\nFinal delay dataset shape:", df.shape)
    print("Final delay columns:")
    print(df.columns.tolist())

    X, y, numeric_cols = prepare_dataset(df, TARGET)
    results_df, best_name, best_pipeline = evaluate_models(X, y, numeric_cols)

    print("\nDelay model comparison:")
    print(results_df)

    print("\nBest delay model:", best_name)

    results_df.to_csv("retard_model_comparison.csv", index=False)
    dump(best_pipeline, "best_retard_model.joblib")

    print("\nFiles saved:")
    print("- retard_model_comparison.csv")
    print("- best_retard_model.joblib")


if __name__ == "__main__":
    main()