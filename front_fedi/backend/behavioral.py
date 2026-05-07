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
from sklearn.preprocessing import OneHotEncoder, StandardScaler

SERVER = r"localhost\SQLEXPRESS"
DATABASE = "SA_Scoring"
QUERY = "SELECT * FROM dbo.vw_ml_behavioral"
TARGET = "Target_Behavioral"
TEST_SIZE = 0.2
RANDOM_STATE = 42

# Important:
# On n'utilise pas Max_Jours_Retard ni Max_Jours_Retard_Defaut comme features,
# car la cible est construite à partir du retard.
NUMERIC_FEATURES = [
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
    "Nb_Enfants",
    "Nb_Membres_Famille",
    "Age",
]

CATEGORICAL_FEATURES = [
    "Assure_A_Approbation",
    "Genre",
    "Type_Organisation",
    "Type_Contrat",
    "Statut_Contrat",
    "Type_Paiement",
    "Portefeuille",
    "Canal_Distribution",
    "Groupe_Rendement",
    "Combinaison_Produit",
    "Type_Canal",
    "Secteur_Vendeur",
    "Categorie_Bien",
    "Objet_Pret",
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
        raise ValueError(f"Target column '{target_col}' not found.")

    df[target_col] = pd.to_numeric(df[target_col], errors="coerce")
    df = df.dropna(subset=[target_col]).copy()
    df = df[df[target_col].isin([0, 1, 0.0, 1.0])].copy()
    df[target_col] = df[target_col].astype(int)

    if df[target_col].nunique() != 2:
        raise ValueError("Target is not binary after cleaning.")

    available_numeric = [col for col in NUMERIC_FEATURES if col in df.columns]
    available_categorical = [col for col in CATEGORICAL_FEATURES if col in df.columns]

    for col in available_numeric:
        df[col] = pd.to_numeric(df[col], errors="coerce")

    for col in available_categorical:
        # Convert to plain object and normalize missing values to np.nan
        cleaned = df[col].astype(object)
        cleaned = cleaned.where(pd.notna(cleaned), np.nan)
        df[col] = cleaned

    feature_columns = available_numeric + available_categorical

    if not feature_columns:
        raise ValueError("No valid features found.")

    X = df[feature_columns].copy()
    y = df[target_col].copy()

    print("Behavioral target distribution:")
    print(y.value_counts(dropna=False))

    print("\nBehavioral numeric features:")
    print(available_numeric)

    print("\nBehavioral categorical features:")
    print(available_categorical)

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

    print("Behavioral raw shape:", df.shape)
    print("Behavioral columns:")
    print(df.columns.tolist())

    X, y, numeric_cols, categorical_cols = prepare_dataset(df, TARGET)
    results_df, best_name, best_pipeline = evaluate_models(X, y, numeric_cols, categorical_cols)

    print("\nBehavioral model comparison:")
    print(results_df)

    print("\nBest behavioral model:", best_name)

    results_df.to_csv("behavioral_model_comparison.csv", index=False)
    dump(best_pipeline, "best_behavioral_model.joblib")

    print("\nFiles saved:")
    print("- behavioral_model_comparison.csv")
    print("- best_behavioral_model.joblib")


if __name__ == "__main__":
    main()