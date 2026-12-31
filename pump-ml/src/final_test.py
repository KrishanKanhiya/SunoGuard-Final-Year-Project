"""Phase 7: Single final evaluation on the held-out test set."""

from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any

os.environ.setdefault("MPLBACKEND", "Agg")

import joblib
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
import seaborn as sns
from sklearn.metrics import (
    average_precision_score,
    confusion_matrix,
    f1_score,
    precision_score,
    recall_score,
    roc_auc_score,
)


def main() -> None:
    pump_ml_root = Path(__file__).resolve().parents[1]
    data_dir = pump_ml_root / "data"
    models_dir = pump_ml_root / "models"
    reports_dir = pump_ml_root / "reports"

    test_df = pd.read_parquet(data_dir / "test.parquet")
    bundle = joblib.load(models_dir / "best_pump_model.joblib")
    model = bundle["model"]
    threshold = float(bundle["threshold"])
    feature_cols: list[str] = list(bundle["feature_cols"])

    X_test = test_df[feature_cols].to_numpy(dtype=np.float32)
    y_test = test_df["target"].to_numpy(dtype=int)

    y_prob = model.predict_proba(X_test)[:, 1]
    y_pred = (y_prob >= threshold).astype(int)

    cm = confusion_matrix(y_test, y_pred, labels=[0, 1])
    tn, fp, fn, tp = (int(cm[0, 0]), int(cm[0, 1]), int(cm[1, 0]), int(cm[1, 1]))

    overall = {
        "test_rows": int(len(test_df)),
        "normal_count": int((y_test == 0).sum()),
        "abnormal_count": int((y_test == 1).sum()),
        "threshold": threshold,
        "roc_auc": round(float(roc_auc_score(y_test, y_prob)), 4),
        "pr_auc": round(float(average_precision_score(y_test, y_prob)), 4),
        "precision": round(float(precision_score(y_test, y_pred, zero_division=0)), 4),
        "recall": round(float(recall_score(y_test, y_pred, zero_division=0)), 4),
        "f1": round(float(f1_score(y_test, y_pred, zero_division=0)), 4),
        "confusion_matrix": {"tn": tn, "fp": fp, "fn": fn, "tp": tp},
    }

    per_id: dict[str, Any] = {}
    for mid, grp in test_df.assign(y_prob=y_prob, y_pred=y_pred).groupby("machine_id"):
        yt = grp["target"].to_numpy(dtype=int)
        yp = grp["y_prob"].to_numpy(dtype=float)
        yd = grp["y_pred"].to_numpy(dtype=int)
        per_id[str(mid)] = {
            "rows": int(len(grp)),
            "abnormal": int((yt == 1).sum()),
            "roc_auc": round(float(roc_auc_score(yt, yp)), 4),
            "precision": round(float(precision_score(yt, yd, zero_division=0)), 4),
            "recall": round(float(recall_score(yt, yd, zero_division=0)), 4),
            "f1": round(float(f1_score(yt, yd, zero_division=0)), 4),
        }

    # Feature importance
    importances = model.feature_importances_
    fi_df = (
        pd.DataFrame({"feature": feature_cols, "importance": importances})
        .sort_values("importance", ascending=False)
        .reset_index(drop=True)
    )
    top10 = [
        {"feature": str(r["feature"]), "importance": round(float(r["importance"]), 4)}
        for _, r in fi_df.head(10).iterrows()
    ]

    # Mistakes sample
    eval_df = test_df[["rel_path", "machine_id", "seq_num", "target"]].copy()
    eval_df["pred_prob"] = y_prob
    eval_df["pred_label"] = y_pred
    fps = (
        eval_df[(eval_df["target"] == 0) & (eval_df["pred_label"] == 1)]
        .sort_values("pred_prob", ascending=False)
        .head(5)
        .to_dict(orient="records")
    )
    fns = (
        eval_df[(eval_df["target"] == 1) & (eval_df["pred_label"] == 0)]
        .sort_values("pred_prob", ascending=True)
        .head(5)
        .to_dict(orient="records")
    )

    # Plots
    fig, ax = plt.subplots(figsize=(5.5, 4.5))
    sns.heatmap(
        cm,
        annot=True,
        fmt="d",
        cmap="Blues",
        xticklabels=["Pred Normal", "Pred Abnormal"],
        yticklabels=["True Normal", "True Abnormal"],
        ax=ax,
    )
    ax.set_title(f"Phase 7 Test Confusion Matrix (thr={threshold:.2f})")
    fig.tight_layout()
    fig.savefig(reports_dir / "phase7_confusion_matrix.png", dpi=150)
    plt.close(fig)

    fig, ax = plt.subplots(figsize=(8, 5))
    top_plot = fi_df.head(12).iloc[::-1]
    ax.barh(top_plot["feature"], top_plot["importance"], color="#22D3EE")
    ax.set_title("Top 12 Most Important Features (XGBoost)")
    ax.set_xlabel("Gain Importance")
    fig.tight_layout()
    fig.savefig(reports_dir / "phase7_feature_importance.png", dpi=150)
    plt.close(fig)

    payload = {
        "overall": overall,
        "per_machine_id": per_id,
        "top_10_features": top10,
        "sample_false_positives": fps,
        "sample_false_negatives": fns,
    }
    (reports_dir / "phase7_final_test.json").write_text(
        json.dumps(payload, indent=2), encoding="utf-8"
    )

    lines = [
        "# Phase 7 — Final Test Evaluation Report",
        "",
        f"- **Test Rows:** `{overall['test_rows']}` (`{overall['normal_count']}` normal / `{overall['abnormal_count']}` abnormal)",
        f"- **Decision Threshold:** `{threshold:.2f}`",
        f"- **ROC-AUC:** `{overall['roc_auc']:.4f}` | **PR-AUC:** `{overall['pr_auc']:.4f}`",
        f"- **Precision:** `{overall['precision']:.4f}` | **Recall:** `{overall['recall']:.4f}` | **F1:** `{overall['f1']:.4f}`",
        f"- **Confusion Matrix:** `TN={tn}, FP={fp}, FN={fn}, TP={tp}`",
        "",
        "## Per-Pump Breakdown",
        "| Machine ID | Rows | Abnormal | ROC-AUC | Precision | Recall | F1 |",
        "| :--- | ---: | ---: | ---: | ---: | ---: | ---: |",
    ]
    for mid, m in sorted(per_id.items()):
        lines.append(
            f"| `{mid}` | {m['rows']} | {m['abnormal']} | {m['roc_auc']:.4f} | {m['precision']:.4f} | {m['recall']:.4f} | {m['f1']:.4f} |"
        )
    lines.extend(["", "## Top 10 Important Features", "| Rank | Feature | Importance |", "| ---: | :--- | ---: |"])
    for idx, f in enumerate(top10, start=1):
        lines.append(f"| {idx} | `{f['feature']}` | {f['importance']:.4f} |")

    (reports_dir / "phase7_final_test.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(json.dumps(payload, indent=2))


if __name__ == "__main__":
    main()
