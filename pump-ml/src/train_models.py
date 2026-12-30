"""Phase 5: Train baseline + candidate models on Train and compare on Validation only."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import IsolationForest, RandomForestClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    average_precision_score,
    f1_score,
    precision_score,
    recall_score,
    roc_auc_score,
)
from xgboost import XGBClassifier


def eval_scores(y_true: np.ndarray, y_prob: np.ndarray, threshold: float = 0.5) -> dict[str, float]:
    y_pred = (y_prob >= threshold).astype(int)
    return {
        "roc_auc": round(float(roc_auc_score(y_true, y_prob)), 4),
        "pr_auc": round(float(average_precision_score(y_true, y_prob)), 4),
        "precision": round(float(precision_score(y_true, y_pred, zero_division=0)), 4),
        "recall": round(float(recall_score(y_true, y_pred, zero_division=0)), 4),
        "f1": round(float(f1_score(y_true, y_pred, zero_division=0)), 4),
    }


def main() -> None:
    pump_ml_root = Path(__file__).resolve().parents[1]
    data_dir = pump_ml_root / "data"
    models_dir = pump_ml_root / "models"
    reports_dir = pump_ml_root / "reports"

    train_df = pd.read_parquet(data_dir / "train.parquet")
    val_df = pd.read_parquet(data_dir / "val.parquet")

    meta_cols = ["rel_path", "machine_id", "seq_num", "target"]
    feature_cols = [c for c in train_df.columns if c not in meta_cols]

    X_train = train_df[feature_cols].to_numpy(dtype=np.float32)
    y_train = train_df["target"].to_numpy(dtype=int)
    X_val = val_df[feature_cols].to_numpy(dtype=np.float32)
    y_val = val_df["target"].to_numpy(dtype=int)

    neg_count = int((y_train == 0).sum())
    pos_count = int((y_train == 1).sum())
    scale_pos_weight = neg_count / max(pos_count, 1)

    results: list[dict[str, Any]] = []

    # 1. Baseline: Logistic Regression
    lr = LogisticRegression(class_weight="balanced", max_iter=1000, random_state=42)
    lr.fit(X_train, y_train)
    lr_val_prob = lr.predict_proba(X_val)[:, 1]
    results.append({"model": "logistic_regression_baseline", **eval_scores(y_val, lr_val_prob)})
    joblib.dump(lr, models_dir / "candidate_logistic_regression.joblib")

    # 2. Random Forest
    rf = RandomForestClassifier(
        n_estimators=200, class_weight="balanced", random_state=42, n_jobs=-1
    )
    rf.fit(X_train, y_train)
    rf_val_prob = rf.predict_proba(X_val)[:, 1]
    results.append({"model": "random_forest", **eval_scores(y_val, rf_val_prob)})
    joblib.dump(rf, models_dir / "candidate_random_forest.joblib")

    # 3. XGBoost
    xgb = XGBClassifier(
        n_estimators=200,
        max_depth=4,
        learning_rate=0.05,
        subsample=0.9,
        colsample_bytree=0.9,
        scale_pos_weight=scale_pos_weight,
        eval_metric="logloss",
        random_state=42,
        n_jobs=-1,
    )
    xgb.fit(X_train, y_train)
    xgb_val_prob = xgb.predict_proba(X_val)[:, 1]
    results.append({"model": "xgboost", **eval_scores(y_val, xgb_val_prob)})
    joblib.dump(xgb, models_dir / "candidate_xgboost.joblib")

    # 4. Unsupervised Isolation Forest (fit on normal-only train rows)
    X_train_norm = X_train[y_train == 0]
    iso = IsolationForest(n_estimators=200, contamination=0.05, random_state=42, n_jobs=-1)
    iso.fit(X_train_norm)
    # Higher score = more anomalous
    iso_raw = -iso.decision_function(X_val)
    iso_norm = (iso_raw - iso_raw.min()) / (iso_raw.max() - iso_raw.min() + 1e-8)
    iso_pred = (iso.predict(X_val) == -1).astype(int)
    results.append(
        {
            "model": "isolation_forest_unsupervised",
            "roc_auc": round(float(roc_auc_score(y_val, iso_raw)), 4),
            "pr_auc": round(float(average_precision_score(y_val, iso_raw)), 4),
            "precision": round(float(precision_score(y_val, iso_pred, zero_division=0)), 4),
            "recall": round(float(recall_score(y_val, iso_pred, zero_division=0)), 4),
            "f1": round(float(f1_score(y_val, iso_pred, zero_division=0)), 4),
        }
    )
    joblib.dump(iso, models_dir / "candidate_isolation_forest.joblib")

    results_sorted = sorted(results, key=lambda r: r["roc_auc"], reverse=True)
    (reports_dir / "phase5_val_comparison.json").write_text(
        json.dumps(results_sorted, indent=2), encoding="utf-8"
    )

    lines = [
        "# Phase 5 — Validation Model Comparison",
        "",
        "| Model | Val ROC-AUC | Val PR-AUC | Val Precision | Val Recall | Val F1 |",
        "| :--- | ---: | ---: | ---: | ---: | ---: |",
    ]
    for r in results_sorted:
        lines.append(
            f"| `{r['model']}` | {r['roc_auc']:.4f} | {r['pr_auc']:.4f} | {r['precision']:.4f} | {r['recall']:.4f} | {r['f1']:.4f} |"
        )
    (reports_dir / "phase5_val_comparison.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
    print("Phase 5 complete:")
    for r in results_sorted:
        print(r)


if __name__ == "__main__":
    main()
