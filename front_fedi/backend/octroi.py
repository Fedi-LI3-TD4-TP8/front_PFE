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
from sklearn.preprocessing import OneHotEncoder, StandardScaler

SERVER = r"localhost\SQLEXPRESS"
DATABASE = "SA_Scoring"
QUERY = "SELECT * FROM dbo.vw_ml_octroi"
TARGET = "Cible"
TEST_SIZE = 0.2
RANDOM_STATE = 42 

NUMERIC_FEATURES = [
    "Nb_Enfants",
    "Revenu_Total",
    "Montant_Credit",
    "Mensualite",
    "Prix_Bien",
    "Densite_Population_Region",
    "Nb_Membres_Famille",
    "Note_Region",
    "Note_Region_Ville",
    "Heure_Demande",
    "Region_Enreg_Diff_Residence",
    "Region_Enreg_Diff_Travail",
    "Region_Residence_Diff_Travail",
    "Ville_Enreg_Diff_Residence",
    "Ville_Enreg_Diff_Travail",
    "Ville_Residence_Diff_Travail",
    "Score_Externe_1",
    "Score_Externe_2",
    "Score_Externe_3",
    "Req_Bureau_Credit_Heure",
    "Req_Bureau_Credit_Jour",
    "Req_Bureau_Credit_Semaine",
    "Req_Bureau_Credit_Mois",
    "Req_Bureau_Credit_Trimestre",
    "Req_Bureau_Credit_An",
    "Age",
]

CATEGORICAL_FEATURES = [
    "Type_Contrat",
    "Genre",
    "Possede_Voiture",
    "Possede_Immobilier",
    "Accompagnateur",
    "Type_Revenu",          
    "Niveau_Education",
    "Situation_Familiale",
    "Type_Logement",
    "Profession",
    "Jour_Semaine_Demande",
    "Type_Organisation",
]

ENGINEERED_NUMERIC_FEATURES = [
    "Anciennete_Emploi_Jours",
    "Annee_Demande",
    "Mois_Demande",
    "Jour_Demande",
]


def make_ohe():
    try:
        return OneHotEncoder(handle_unknown="ignore", sparse_output=False)
    except TypeError:
        return OneHotEncoder(handle_unknown="ignore", sparse=False)


def get_connection():
    return pyodbc.connect(
        f"DRIVER={{ODBC Driver 17 for SQL Server}};"
        f"SERVER={SERVER};"
        f"DATABASE={DATABASE};"
        f"Trusted_Connection=yes;"
    )


def load_data():
    conn = get_connection()
    df = pd.read_sql(QUERY, conn)
    conn.close()
    return df


def prepare_dataset(df, target_col):
    df = df.copy()

    if target_col not in df.columns:
        raise ValueError(f"Target column '{target_col}' not found in dataset.")

    # Convert target to numeric safely
    df[target_col] = pd.to_numeric(df[target_col], errors="coerce")
    df = df.dropna(subset=[target_col]).copy()

    print("Target distribution before cleaning:")
    print(df[target_col].value_counts(dropna=False).sort_index())

    # Keep only binary target 0 / 1
    df = df[df[target_col].isin([0, 1, 0.0, 1.0])].copy()
    df[target_col] = df[target_col].astype(int)

    print("\nTarget distribution after cleaning:")
    print(df[target_col].value_counts(dropna=False).sort_index())

    if df[target_col].nunique() != 2:
        raise ValueError("After cleaning, target is not binary anymore.")

    # Date engineering if present
    if "Date_Demande" in df.columns:
        df["Date_Demande"] = pd.to_datetime(df["Date_Demande"], errors="coerce")
        df["Annee_Demande"] = df["Date_Demande"].dt.year
        df["Mois_Demande"] = df["Date_Demande"].dt.month
        df["Jour_Demande"] = df["Date_Demande"].dt.day

    if "Date_Emploi" in df.columns:
        df["Date_Emploi"] = pd.to_datetime(df["Date_Emploi"], errors="coerce")

    if "Date_Demande" in df.columns and "Date_Emploi" in df.columns:
        df["Anciennete_Emploi_Jours"] = (df["Date_Demande"] - df["Date_Emploi"]).dt.days

    available_numeric = [col for col in NUMERIC_FEATURES if col in df.columns]
    available_categorical = [col for col in CATEGORICAL_FEATURES if col in df.columns]
    available_engineered = [col for col in ENGINEERED_NUMERIC_FEATURES if col in df.columns]

    available_numeric = available_numeric + available_engineered

    # Convert numeric columns
    for col in available_numeric:
        df[col] = pd.to_numeric(df[col], errors="coerce")

    # Clean categorical columns
    for col in available_categorical:
        df[col] = df[col].astype("string").str.strip()

    feature_columns = available_numeric + available_categorical

    if not feature_columns:
        raise ValueError("No usable feature columns were found in the dataset.")

    X = df[feature_columns].copy()
    y = df[target_col].copy()

    print("\nUsed numeric columns:")
    print(available_numeric)

    print("\nUsed categorical columns:")
    print(available_categorical)

    print("\nFinal dataset shape:", X.shape)

    return X, y, available_numeric, available_categorical


def build_pipeline(model, numeric_cols, categorical_cols):
    transformers = []

    if numeric_cols:
        transformers.append(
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
        )

    if categorical_cols:
        transformers.append(
            (
                "cat",
                Pipeline(
                    steps=[
                        ("imputer", SimpleImputer(strategy="most_frequent")),
                        ("onehot", make_ohe()),
                    ]
                ),
                categorical_cols,
            )
        )

    if not transformers:
        raise ValueError("No numeric or categorical columns available for preprocessing.")

    preprocessor = ColumnTransformer(transformers=transformers)

    return Pipeline(
        steps=[
            ("preprocessor", preprocessor),
            ("model", model),
        ]
    )


def evaluate_models(X, y, numeric_cols, categorical_cols):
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

        pipeline = build_pipeline(model, numeric_cols, categorical_cols)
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
    df = load_data()

    print("Raw shape:", df.shape)
    print("Columns:")
    print(df.columns.tolist())

    X, y, numeric_cols, categorical_cols = prepare_dataset(df, TARGET)
    results_df, best_name, best_pipeline = evaluate_models(X, y, numeric_cols, categorical_cols)

    print("\nModel comparison:")
    print(results_df)

    print("\nBest model:", best_name)

    results_df.to_csv("octroi_model_comparison.csv", index=False)
    dump(best_pipeline, "best_octroi_model.joblib")

    print("\nFiles saved:")
    print("- octroi_model_comparison.csv")
    print("- best_octroi_model.joblib")


if __name__ == "__main__":
    main()