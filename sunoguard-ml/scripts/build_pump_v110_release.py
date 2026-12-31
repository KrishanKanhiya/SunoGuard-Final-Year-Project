"""Package 0_dB_pump exported models into artifacts/release/v1.1.0-pump/ with mean scoring."""

from __future__ import annotations

import hashlib
import json
import shutil
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import numpy as np

from sunoguard.config import CalibrationConfig
from sunoguard.inference.predictor import load_bundle, predict_with_bundle
from sunoguard.training.scoring import CalibratedThresholds, aggregate_unit_scores


def _sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def main() -> None:
    ml_root = Path(__file__).resolve().parents[1]
    src_export_root = ml_root / "artifacts/pump_0db/exported/per_machine_id/dense_ae"
    release_dir = ml_root / "artifacts/release/v1.1.0-pump"
    splits_path = ml_root / "data/splits_pump_0db/splits.json"
    exp1_path = ml_root / "reports/pump_0db_exp1/exp1_final_results.json"
    splits = json.loads(splits_path.read_text(encoding="utf-8"))
    exp1_final = json.loads(exp1_path.read_text(encoding="utf-8"))

    if release_dir.exists():
        shutil.rmtree(release_dir)
    (release_dir / "models" / "pump").mkdir(parents=True, exist_ok=True)

    cal_cfg = CalibrationConfig(method="mean_std", std_warning_k=1.5, std_critical_k=3.0)
    low_rel_ids = {"id_00", "id_02", "id_06"}
    models_manifest: list[dict[str, Any]] = []

    for pid in ["id_00", "id_02", "id_04", "id_06"]:
        scope = f"pump/{pid}"
        src_bundle = src_export_root / f"pump__{pid}"
        dst_bundle = release_dir / "models" / "pump" / pid
        shutil.copytree(src_bundle, dst_bundle)

        orig_bundle = load_bundle(src_bundle, load_onnx=True, load_torchscript=False)
        val_entries = splits["per_machine_id"][scope]["val"]
        val_scores = np.array(
            [
                aggregate_unit_scores(
                    np.asarray(
                        predict_with_bundle(
                            ml_root / "data/raw" / x["path"], orig_bundle
                        )["per_frame_errors"]
                    ),
                    aggregation="mean",
                    top_k_percent=100.0,
                )
                for x in val_entries
            ],
            dtype=np.float64,
        )
        thr = CalibratedThresholds.fit(val_scores, cal_cfg)

        card_path = dst_bundle / "model_card.json"
        card = json.loads(card_path.read_text(encoding="utf-8"))
        card["scoring_config"]["aggregation"] = "mean"
        card["scoring_config"]["top_k_percent"] = 100.0
        card["threshold"] = {
            "method": thr.method,
            "baseline_mean": thr.baseline_mean,
            "baseline_std": thr.baseline_std,
            "baseline_median": thr.baseline_median,
            "warning_threshold": thr.warning_threshold,
            "critical_threshold": thr.critical_threshold,
            "n_val_clips": thr.n_val_clips,
        }
        card["release_version"] = "1.1.0-pump"
        card["weak_scope_flags"] = ["low_reliability"] if pid in low_rel_ids else []
        card["limitations"] = [
            "Tested only on MIMII 0 dB recordings. Not validated on real phones or other pumps.",
        ] + (
            ["Low reliability scope: a Healthy result does not rule out a fault."]
            if pid in low_rel_ids
            else []
        )
        card_path.write_text(json.dumps(card, indent=2) + "\n", encoding="utf-8")

        final_m = exp1_final["methods"]["mean"][scope]
        models_manifest.append(
            {
                "scope": scope,
                "machine_type": "pump",
                "machine_id": pid,
                "granularity": "per_machine_id",
                "model_type": "dense_ae",
                "version_tag": card.get("model_version", f"dense_ae-pump_{pid}"),
                "artifact_uri": f"models/pump/{pid}",
                "n_val_clips": thr.n_val_clips,
                "weak_scope_flags": ["low_reliability"] if pid in low_rel_ids else [],
                "thresholds": card["threshold"],
                "metrics": {
                    "final_half_roc_auc": final_m["roc_auc"],
                    "final_half_pauc_0_1": final_m["pauc_0_1"],
                    "final_half_precision": final_m["precision"],
                    "final_half_recall": final_m["recall"],
                    "final_half_f1": final_m["f1"],
                    "final_half_fpr": final_m["fpr"],
                },
            }
        )

    manifest = {
        "release_version": "1.1.0-pump",
        "created_at": datetime.now(UTC).isoformat(),
        "dataset": {
            "name": "MIMII (Hitachi) 0 dB Pump",
            "zenodo_record_id": "3384388",
            "license": "CC BY-SA 4.0",
            "scopes_included": [f"pump/{pid}" for pid in ["id_00", "id_02", "id_04", "id_06"]],
        },
        "training_config": {
            "path": "configs/pump_0db_p3.yaml",
            "scoring_aggregation": "mean",
            "calibration_method": "mean_std(1.5, 3.0)",
            "seed": 42,
        },
        "models": models_manifest,
    }
    manifest_out = json.dumps(manifest, indent=2) + "\n"
    (release_dir / "release_manifest.json").write_text(manifest_out, encoding="utf-8")

    checksum_lines = []
    for p in sorted(release_dir.rglob("*")):
        if p.is_file() and p.name != "CHECKSUMS.sha256":
            rel = str(p.relative_to(release_dir)).replace("\\", "/")
            checksum_lines.append(f"{_sha256_file(p)}  {rel}")
    chk_out = "\n".join(checksum_lines) + "\n"
    (release_dir / "CHECKSUMS.sha256").write_text(chk_out, encoding="utf-8")

    print(f"Built {release_dir} with {len(checksum_lines)} checksummed files.")


if __name__ == "__main__":
    main()
