"""Experiment 1 (Final Half Only): Single evaluation of top_k=0.10 vs mean."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import numpy as np
from sklearn.metrics import f1_score, precision_score, recall_score, roc_auc_score

from sunoguard.config import CalibrationConfig
from sunoguard.inference.predictor import load_bundle, predict_with_bundle
from sunoguard.training.scoring import CalibratedThresholds, aggregate_unit_scores

METHODS = [
    ("top_k=0.10", "top_k", 10.0),
    ("mean", "mean", 100.0),
]
PUMP_IDS = ["id_00", "id_02", "id_04", "id_06"]


def main() -> None:
    ml_root = Path(__file__).resolve().parents[1]
    out_dir = ml_root / "reports/pump_0db_exp1"
    splits = json.loads((ml_root / "data/splits_pump_0db/splits.json").read_text(encoding="utf-8"))
    dev_final = json.loads((out_dir / "test_dev_final_split.json").read_text(encoding="utf-8"))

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
        final_entries = dev_final[scope]["final"]

        val_frames = [
            np.asarray(
                predict_with_bundle(ml_root / "data/raw" / x["path"], bundle)["per_frame_errors"]
            )
            for x in val_entries
        ]
        final_frames = [
            np.asarray(
                predict_with_bundle(ml_root / "data/raw" / x["path"], bundle)["per_frame_errors"]
            )
            for x in final_entries
        ]
        y_final = np.array([int(x["label"]) for x in final_entries], dtype=int)

        for method_name, agg_mode, top_k_pct in METHODS:
            val_scores = np.array(
                [
                    aggregate_unit_scores(f, aggregation=agg_mode, top_k_percent=top_k_pct)
                    for f in val_frames
                ]
            )
            thr = CalibratedThresholds.fit(val_scores, cal_cfg)
            final_scores = np.array(
                [
                    aggregate_unit_scores(f, aggregation=agg_mode, top_k_percent=top_k_pct)
                    for f in final_frames
                ]
            )
            y_pred = (final_scores >= thr.warning_threshold).astype(int)
            auc = float(roc_auc_score(y_final, final_scores))
            pauc = float(roc_auc_score(y_final, final_scores, max_fpr=0.1))
            prec = float(precision_score(y_final, y_pred, zero_division=0))
            rec = float(recall_score(y_final, y_pred, zero_division=0))
            f1 = float(f1_score(y_final, y_pred, zero_division=0))
            fpr = float(((y_pred == 1) & (y_final == 0)).sum() / max((y_final == 0).sum(), 1))

            results_by_method[method_name][scope] = {
                "n_val_normal": len(val_scores),
                "n_final_normal": int((y_final == 0).sum()),
                "n_final_abnormal": int((y_final == 1).sum()),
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
        paucs = [results_by_method[method_name][f"pump/{pid}"]["pauc_0_1"] for pid in PUMP_IDS]
        f1s = [results_by_method[method_name][f"pump/{pid}"]["f1"] for pid in PUMP_IDS]
        summary["aggregates"][method_name] = {
            "mean_roc_auc": round(float(np.mean(aucs)), 4),
            "harm_roc_auc": round(float(len(aucs) / np.sum(1.0 / np.clip(aucs, 1e-8, None))), 4),
            "mean_pauc_0_1": round(float(np.mean(paucs)), 4),
            "mean_f1": round(float(np.mean(f1s)), 4),
        }

    (out_dir / "exp1_final_results.json").write_text(
        json.dumps(summary, indent=2), encoding="utf-8"
    )

    lines = [
        "# Experiment 1 — Final Half Evaluation (Single Run, val_normal Thresholds)",
        "",
        "## Per-Pump ID Results (Final Half)",
        "| Pump ID | Method | `final` (N / Abn) | Warn Thr | ROC-AUC | pAUC@0.1 "
        "| Precision | Recall | F1 | FPR |",
        "| :--- | :--- | :---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |",
    ]
    for pid in PUMP_IDS:
        scope = f"pump/{pid}"
        for method_name, _, _ in METHODS:
            r = results_by_method[method_name][scope]
            lines.append(
                f"| `{scope}` | `{method_name}` | {r['n_final_normal']} / {r['n_final_abnormal']} "
                f"| {r['warning_threshold']:.6f} | {r['roc_auc']:.4f} | {r['pauc_0_1']:.4f} "
                f"| {r['precision']:.4f} | {r['recall']:.4f} | {r['f1']:.4f} | {r['fpr']:.4f} |"
            )

    lines.extend(
        [
            "",
            "## Aggregate Summary (Final Half)",
            "| Method | Mean ROC-AUC | Harmonic ROC-AUC | Mean pAUC@0.1 | Mean F1 |",
            "| :--- | ---: | ---: | ---: | ---: |",
        ]
    )
    for method_name, _, _ in METHODS:
        ag = summary["aggregates"][method_name]
        lines.append(
            f"| `{method_name}` | {ag['mean_roc_auc']:.4f} | {ag['harm_roc_auc']:.4f} "
            f"| {ag['mean_pauc_0_1']:.4f} | {ag['mean_f1']:.4f} |"
        )

    (out_dir / "exp1_final_results.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
