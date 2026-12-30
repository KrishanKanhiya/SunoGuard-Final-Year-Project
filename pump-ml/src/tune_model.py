"""Phase 6: Time-ordered tuning of XGBoost, before/after comparison, and overfitting check."""

from __future__ import annotations

import json
from itertools import product
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import pandas as pd
from sklearn.metrics import (
    average_precision_score,
    f1_score,
    precision_score,
    recall_score,
    roc_auc_score,
)
from sklearn.model_selection import TimeSeriesSplit
from xgboost import XGBClassifier


def metrics_at_threshold(
    y_true: np.ndarray, y_prob: np.ndarray, threshold: float
) -> dict[str, float]:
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

    # Sort train chronologically by normalized sequence progress within each (machine_id, target)
    train_df = train_df.copy()
    max_seq = train_df.groupby(["machine_id", "target"])["seq_num"].transform("max").clip(lower=1)
    train_df["_seq_frac"] = train_df["seq_num"] / max_seq
    train_df = train_df.sort_values(["_seq_frac", "machine_id", "seq_num"]).reset_index(drop=True)

    meta_cols = ["rel_path", "machine_id", "seq_num", "target", "_seq_frac"]
    feature_cols = [c for c in train_df.columns if c not in meta_cols]

    X_train = train_df[feature_cols].to_numpy(dtype=np.float32)
    y_train = train_df["target"].to_numpy(dtype=int)
    X_val = val_df[feature_cols].to_numpy(dtype=np.float32)
    y_val = val_df["target"].to_numpy(dtype=int)

    scale_pos_weight = int((y_train == 0).sum()) / max(int((y_train == 1).sum()), 1)

    # Before (untuned candidate_xgboost from Phase 5)
    before_model = joblib.load(models_dir / "candidate_xgboost.joblib")
    before_val_prob = before_model.predict_proba(X_val)[:, 1]
    before_train_prob = before_model.predict_proba(X_train)[:, 1]
    before_val = metrics_at_threshold(y_val, before_val_prob, 0.5)
    before_train_auc = round(float(roc_auc_score(y_train, before_train_prob)), 4)

    # TimeSeriesSplit CV on train only
    tscv = TimeSeriesSplit(n_splits=4)
    grid = list(
        product(
            [2, 3],         # max_depth (shallower to reduce overfitting)
            [0.03, 0.05],   # learning_rate
            [150, 300],     # n_estimators
            [3, 5],         # min_child_weight
            [1.0, 5.0],     # reg_lambda
        )
    )

    best_cv_auc = -1.0
    best_params: dict[str, Any] = {}
    for max_depth, lr, n_est, mcw, reg_l in grid:
        fold_aucs: list[float] = []
        for tr_idx, va_idx in tscv.split(X_train):
            if len(np.unique(y_train[tr_idx])) < 2 or len(np.unique(y_train[va_idx])) < 2:
                continue
            clf = XGBClassifier(
                n_estimators=n_est,
                max_depth=max_depth,
                learning_rate=lr,
                min_child_weight=mcw,
                reg_lambda=reg_l,
                subsample=0.85,
                colsample_bytree=0.85,
                scale_pos_weight=scale_pos_weight,
                eval_metric="logloss",
                random_state=42,
                n_jobs=-1,
            )
            clf.fit(X_train[tr_idx], y_train[tr_idx])
            prob = clf.predict_proba(X_train[va_idx])[:, 1]
            fold_aucs.append(float(roc_auc_score(y_train[va_idx], prob)))
        mean_auc = float(np.mean(fold_aucs)) if fold_aucs else 0.0
        if mean_auc > best_cv_auc:
            best_cv_auc = mean_auc
            best_params = {
                "max_depth": max_depth,
                "learning_rate": lr,
                "n_estimators": n_est,
                "min_child_weight": mcw,
                "reg_lambda": reg_l,
            }

    # Fit best model on full train
    tuned_model = XGBClassifier(
        **best_params,
        subsample=0.85,
        colsample_bytree=0.85,
        scale_pos_weight=scale_pos_weight,
        eval_metric="logloss",
        random_state=42,
        n_jobs=-1,
    )
    tuned_model.fit(X_train, y_train)
    after_train_prob = tuned_model.predict_proba(X_train)[:, 1]
    after_val_prob = tuned_model.predict_proba(X_val)[:, 1]

    # Tune decision threshold on val only (maximizing F1)
    best_thr = 0.5
    best_f1 = -1.0
    for thr in np.linspace(0.20, 0.85, 66):
        f1 = float(f1_score(y_val, (after_val_prob >= thr).astype(int), zero_division=0))
        if f1 > best_f1:
            best_f1 = f1
            best_thr = float(round(thr, 2))

    after_val_05 = metrics_at_threshold(y_val, after_val_prob, 0.5)
    after_val_tuned = metrics_at_threshold(y_val, after_val_prob, best_thr)
    after_train_auc = round(float(roc_auc_score(y_train, after_train_prob)), 4)

    joblib.dump(
        {
            "model": tuned_model,
            "threshold": best_thr,
            "feature_cols": feature_cols,
            "best_params": best_params,
        },
        models_dir / "best_pump_model.joblib",
    )

    summary = {
        "best_params": best_params,
        "time_series_cv_mean_roc_auc": round(best_cv_auc, 4),
        "tuned_threshold_on_val": best_thr,
        "before": {
            "train_roc_auc": before_train_auc,
            "val_at_0.5": before_val,
            "overfit_gap_auc": round(before_train_auc - before_val["roc_auc"], 4),
        },
        "after": {
            "train_roc_auc": after_train_auc,
            "val_at_0.5": after_val_05,
            "val_at_tuned_threshold": after_val_tuned,
            "overfit_gap_auc": round(after_train_auc - after_val_05["roc_auc"], 4),
        },
    }
    (reports_dir / "phase6_tuning.json").write_text(json.dumps(summary, indent=2), encoding="utf-8")

    lines = [
        "# Phase 6 — Time-Ordered Tuning & Overfitting Check",
        "",
        f"- **Best Params (`TimeSeriesSplit(4)`):** `{best_params}`",
        f"- **Time-Series CV Mean ROC-AUC:** `{best_cv_auc:.4f}`",
        f"- **Validation-Tuned Threshold:** `{best_thr:.2f}`",
        "",
        "| Stage | Train ROC-AUC | Val ROC-AUC | Overfit Gap | Val PR-AUC | Val Prec | Val Rec | Val F1 |",
        "| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |",
        f"| Before (default XGB @ 0.50) | {before_train_auc:.4f} | {before_val['roc_auc']:.4f} | {summary['before']['overfit_gap_auc']:.4f} | {before_val['pr_auc']:.4f} | {before_val['precision']:.4f} | {before_val['recall']:.4f} | {before_val['f1']:.4f} |",
        f"| After (tuned XGB @ 0.50) | {after_train_auc:.4f} | {after_val_05['roc_auc']:.4f} | {summary['after']['overfit_gap_auc']:.4f} | {after_val_05['pr_auc']:.4f} | {after_val_05['precision']:.4f} | {after_val_05['recall']:.4f} | {after_val_05['f1']:.4f} |",
        f"| After (tuned XGB @ {best_thr:.2f}) | {after_train_auc:.4f} | {after_val_tuned['roc_auc']:.4f} | {summary['after']['overfit_gap_auc']:.4f} | {after_val_tuned['pr_auc']:.4f} | {after_val_tuned['precision']:.4f} | {after_val_tuned['recall']:.4f} | {after_val_tuned['f1']:.4f} |",
    ]
    (reports_dir / "phase6_tuning.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
