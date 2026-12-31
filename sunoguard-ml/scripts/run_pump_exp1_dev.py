"""Experiment 1 (Dev Half Only): Compare mean, top_k=0.25, and top_k=0.10 without retraining."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import numpy as np
from sklearn.metrics import f1_score, precision_score, recall_score, roc_auc_score
from sklearn.model_selection import StratifiedShuffleSplit

from sunoguard.config import CalibrationConfig
from sunoguard.inference.predictor import load_bundle, predict_with_bundle
from sunoguard.training.scoring import CalibratedThresholds, aggregate_unit_scores

METHODS = [
    ("mean", "mean", 100.0),
    ("top_k=0.25", "top_k", 25.0),
    ("top_k=0.10", "top_k", 10.0),
]
PUMP_IDS = ["id_00", "id_02", "id_04", "id_06"]


def main() -> None:
    ml_root = Path(__file__).resolve().parents[1]
    splits = json.loads((ml_root / "data/splits_pump_0db/splits.json").read_text(encoding="utf-8"))
    out_dir = ml_root / "reports/pump_0db_exp1"
    out_dir.mkdir(parents=True, exist_ok=True)

    split_path = out_dir / "test_dev_final_split.json"
    dev_final_splits: dict[str, dict[str, list[dict[str, Any]]]] = {}
    for pid in PUMP_IDS:
        scope = f"pump/{pid}"
        test_entries = splits["per_machine_id"][scope]["test"]
        labels = np.array([int(x["label"]) for x in test_entries])
        sss = StratifiedShuffleSplit(n_splits=1, test_size=0.5, random_state=42)
        dev_idx, final_idx = next(sss.split(np.zeros(len(labels)), labels))
        dev_final_splits[scope] = {
            "dev": [test_entries[int(i)] for i in sorted(dev_idx)],
            "final": [test_entries[int(i)] for i in sorted(final_idx)],
        }
    split_path.write_text(json.dumps(dev_final_splits, indent=2), encoding="utf-8")

    cal_cfg = CalibrationConfig(method="mean_std", std_warning_k=1.5, std_critical_k=3.0)
    results_by_method: dict[str, dict[str, Any]] = {m[0]: {} for m in METHODS}

    for pid in PUMP_IDS:
        scope = f"pump/{pid}"
        bundle = load_bundle(
            ml_root / f"artifacts/pump_0db/exported/per_machine_id/dense_ae/pump__{pid}",
            load_onnx=True,
            load_torchscript=False,
        )
        val_entries = splits["per_machine_id"][scope]["val"]
        dev_entries = dev_final_splits[scope]["dev"]

        val_frames = [
            np.asarray(
                predict_with_bundle(ml_root / "data/raw" / x["path"], bundle)["per_frame_errors"]
            )
            for x in val_entries
        ]
        dev_frames = [
            np.asarray(
                predict_with_bundle(ml_root / "data/raw" / x["path"], bundle)["per_frame_errors"]
            )
            for x in dev_entries
        ]
        y_dev = np.array([int(x["label"]) for x in dev_entries], dtype=int)

        for method_name, agg_mode, top_k_pct in METHODS:
            val_scores = np.array(
                [
                    aggregate_unit_scores(f, aggregation=agg_mode, top_k_percent=top_k_pct)
                    for f in val_frames
                ]
            )
            thr = CalibratedThresholds.fit(val_scores, cal_cfg)
            dev_scores = np.array(
                [
                    aggregate_unit_scores(f, aggregation=agg_mode, top_k_percent=top_k_pct)
                    for f in dev_frames
                ]
            )
            y_pred = (dev_scores >= thr.warning_threshold).astype(int)
            auc = float(roc_auc_score(y_dev, dev_scores))
            pauc = float(roc_auc_score(y_dev, dev_scores, max_fpr=0.1))
            prec = float(precision_score(y_dev, y_pred, zero_division=0))
            rec = float(recall_score(y_dev, y_pred, zero_division=0))
            f1 = float(f1_score(y_dev, y_pred, zero_division=0))
            fpr = float(((y_pred == 1) & (y_dev == 0)).sum() / max((y_dev == 0).sum(), 1))
            results_by_method[method_name][scope] = {
                "n_val_normal": len(val_scores),
                "n_dev_normal": int((y_dev == 0).sum()),
                "n_dev_abnormal": int((y_dev == 1).sum()),
                "warning_threshold": round(thr.warning_threshold, 6),
                "critical_threshold": round(thr.critical_threshold, 6),
                "roc_auc": round(auc, 4),
                "pauc_0_1": round(pauc, 4),
                "precision": round(prec, 4),
                "recall": round(rec, 4),
                "f1": round(f1, 4),
                "fpr": round(fpr, 4),
            }

    summary: dict[str, Any] = {"methods": results_by_method, "aggregates": {}}
    for method_name, _, _ in METHODS:
        aucs = [results_by_method[method_name][f"pump/{pid}"]["roc_auc"] for pid in PUMP_IDS]
        f1s = [results_by_method[method_name][f"pump/{pid}"]["f1"] for pid in PUMP_IDS]
        summary["aggregates"][method_name] = {
            "mean_roc_auc": round(float(np.mean(aucs)), 4),
            "harm_roc_auc": round(float(len(aucs) / np.sum(1.0 / np.clip(aucs, 1e-8, None))), 4),
            "mean_f1": round(float(np.mean(f1s)), 4),
        }

    (out_dir / "exp1_dev_results.json").write_text(json.dumps(summary, indent=2), encoding="utf-8")

    lines = [
        "# Experiment 1 — Dev Half Comparison (No Retraining, Final Half Untouched)",
        "",
        "## Per-Pump ID Results (Dev Half Only)",
        "| Pump ID | Method | `dev` (N / Abn) | Warn Thr | Crit Thr | ROC-AUC "
        "| pAUC@0.1 | Prec | Rec | F1 | FPR |",
        "| :--- | :--- | :---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |",
    ]
    for pid in PUMP_IDS:
        scope = f"pump/{pid}"
        for method_name, _, _ in METHODS:
            r = results_by_method[method_name][scope]
            lines.append(
                f"| `{scope}` | `{method_name}` | {r['n_dev_normal']} / {r['n_dev_abnormal']} "
                f"| {r['warning_threshold']:.6f} | {r['critical_threshold']:.6f} "
                f"| {r['roc_auc']:.4f} | {r['pauc_0_1']:.4f} | {r['precision']:.4f} "
                f"| {r['recall']:.4f} | {r['f1']:.4f} | {r['fpr']:.4f} |"
            )

    lines.extend(
        [
            "",
            "## Aggregate Summary (Dev Half Only)",
            "| Method | Mean ROC-AUC | Harm ROC-AUC | Mean F1 |",
            "| :--- | ---: | ---: | ---: |",
        ]
    )
    for method_name, _, _ in METHODS:
        ag = summary["aggregates"][method_name]
        lines.append(
            f"| `{method_name}` | {ag['mean_roc_auc']:.4f} "
            f"| {ag['harm_roc_auc']:.4f} | {ag['mean_f1']:.4f} |"
        )

    (out_dir / "exp1_dev_results.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
