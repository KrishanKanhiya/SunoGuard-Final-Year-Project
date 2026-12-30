"""Pytest verification for Phase 8 predict.py."""

from __future__ import annotations

import sys
from pathlib import Path

import pandas as pd

SRC_DIR = Path(__file__).resolve().parents[1] / "src"
if str(SRC_DIR) not in sys.path:
    sys.path.insert(0, str(SRC_DIR))

from predict import predict_csv  # noqa: E402


def test_predict_csv_end_to_end(tmp_path: Path) -> None:
    pump_ml_root = Path(__file__).resolve().parents[1]
    sample_src = pump_ml_root / "data" / "cleaned_pump_features.csv"
    df = pd.read_csv(sample_src)

    # Take 10 normal + 10 abnormal rows from id_04
    sample = pd.concat(
        [
            df[(df["machine_id"] == "id_04") & (df["target"] == 0)].tail(10),
            df[(df["machine_id"] == "id_04") & (df["target"] == 1)].tail(10),
        ],
        ignore_index=True,
    )
    in_csv = tmp_path / "sample_input.csv"
    out_csv = tmp_path / "sample_predictions.csv"
    sample.drop(columns=["label", "target"], errors="ignore").to_csv(in_csv, index=False)

    out_df = predict_csv(in_csv, out_csv)
    assert out_csv.exists()
    assert len(out_df) == 20
    assert {"pred_prob", "pred_label", "threshold_used"}.issubset(out_df.columns)
    assert ((out_df["pred_prob"] >= 0.0) & (out_df["pred_prob"] <= 1.0)).all()
    assert set(out_df["pred_label"]).issubset({"normal", "abnormal"})
