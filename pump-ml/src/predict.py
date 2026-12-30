"""Phase 8: Deployable inference script for new pump feature CSV files."""

from __future__ import annotations

import argparse
from pathlib import Path

import joblib
import numpy as np
import pandas as pd

from features_and_split import add_past_only_features


def predict_csv(
    input_csv: Path,
    output_csv: Path,
    bundle_path: Path | None = None,
) -> pd.DataFrame:
    pump_ml_root = Path(__file__).resolve().parents[1]
    if bundle_path is None:
        bundle_path = pump_ml_root / "models" / "pump_pipeline_bundle.joblib"

    bundle = joblib.load(bundle_path)
    scaler = bundle["scaler"]
    model = bundle["model"]
    threshold = float(bundle["threshold"])
    feature_cols: list[str] = list(bundle["feature_cols"])
    machine_ids: list[str] = list(bundle["machine_ids"])

    df = pd.read_csv(input_csv)
    if "target" not in df.columns:
        df["target"] = 0
    if "seq_num" not in df.columns:
        df["seq_num"] = np.arange(len(df))
    if "machine_id" not in df.columns:
        raise ValueError("Input CSV must contain a 'machine_id' column.")

    feat_df = add_past_only_features(df)
    for mid in machine_ids:
        feat_df[f"is_{mid}"] = (feat_df["machine_id"] == mid).astype(float)

    missing = [c for c in feature_cols if c not in feat_df.columns]
    if missing:
        raise ValueError(f"Missing required feature columns: {missing}")

    X_scaled = scaler.transform(feat_df[feature_cols].to_numpy(dtype=np.float64)).astype(np.float32)
    probs = model.predict_proba(X_scaled)[:, 1]
    preds = np.where(probs >= threshold, "abnormal", "normal")

    out_df = feat_df[["machine_id", "seq_num"]].copy()
    if "rel_path" in feat_df.columns:
        out_df.insert(0, "rel_path", feat_df["rel_path"])
    out_df["pred_prob"] = np.round(probs, 4)
    out_df["pred_label"] = preds
    out_df["threshold_used"] = threshold

    output_csv.parent.mkdir(parents=True, exist_ok=True)
    out_df.to_csv(output_csv, index=False)
    return out_df


def main() -> None:
    parser = argparse.ArgumentParser(description="Predict pump faults from a feature CSV.")
    parser.add_argument("--input", required=True, type=Path, help="Input feature CSV path.")
    parser.add_argument("--output", required=True, type=Path, help="Output predictions CSV path.")
    parser.add_argument("--bundle", default=None, type=Path, help="Optional pipeline bundle path.")
    args = parser.parse_args()

    out = predict_csv(args.input, args.output, args.bundle)
    print(f"Wrote {len(out)} predictions -> {args.output}")


if __name__ == "__main__":
    main()
