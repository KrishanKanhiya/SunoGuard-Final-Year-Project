"""Phase 4: Past-only rolling/ROC feature engineering, chronological split, and leakage audit."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import pandas as pd
from sklearn.preprocessing import StandardScaler

ROLL_SIGNALS = [
    "rms_energy",
    "peak_amplitude",
    "crest_factor",
    "spectral_centroid_mean",
    "spectral_flatness_mean",
    "mfcc_1_mean",
]


def add_past_only_features(split_df: pd.DataFrame) -> pd.DataFrame:
    """Compute causal (past-only) rolling mean/std and 1-step rate of change within a split."""
    out_parts: list[pd.DataFrame] = []
    for (_, _), grp in split_df.groupby(["machine_id", "target"], sort=False):
        g = grp.sort_values("seq_num").copy()
        for col in ROLL_SIGNALS:
            roll = g[col].rolling(window=5, min_periods=1, center=False)
            g[f"{col}_roll5_mean"] = roll.mean()
            g[f"{col}_roll5_std"] = roll.std(ddof=0).fillna(0.0)
            g[f"{col}_roc1"] = g[col].diff(1).fillna(0.0)
        out_parts.append(g)
    return pd.concat(out_parts, ignore_index=True)


def main() -> None:
    pump_ml_root = Path(__file__).resolve().parents[1]
    data_dir = pump_ml_root / "data"
    models_dir = pump_ml_root / "models"
    reports_dir = pump_ml_root / "reports"
    models_dir.mkdir(parents=True, exist_ok=True)

    df = pd.read_parquet(data_dir / "cleaned_pump_features.parquet")

    # Chronological (seq_num) 70% / 15% / 15% split per (machine_id, target)
    train_parts, val_parts, test_parts = [], [], []
    order_checks: list[dict[str, Any]] = []
    for (mid, tgt), grp in df.groupby(["machine_id", "target"]):
        g = grp.sort_values("seq_num").reset_index(drop=True)
        n = len(g)
        i1 = int(0.70 * n)
        i2 = int(0.85 * n)
        tr, va, te = g.iloc[:i1].copy(), g.iloc[i1:i2].copy(), g.iloc[i2:].copy()
        train_parts.append(tr)
        val_parts.append(va)
        test_parts.append(te)
        order_checks.append(
            {
                "machine_id": mid,
                "target": int(tgt),
                "train_max_seq": int(tr["seq_num"].max()),
                "val_min_seq": int(va["seq_num"].min()),
                "val_max_seq": int(va["seq_num"].max()),
                "test_min_seq": int(te["seq_num"].min()),
            }
        )

    train_df = add_past_only_features(pd.concat(train_parts, ignore_index=True))
    val_df = add_past_only_features(pd.concat(val_parts, ignore_index=True))
    test_df = add_past_only_features(pd.concat(test_parts, ignore_index=True))

    # One-hot encode machine_id consistently
    machine_ids = sorted(df["machine_id"].unique().tolist())
    for split_df in (train_df, val_df, test_df):
        for mid in machine_ids:
            split_df[f"is_{mid}"] = (split_df["machine_id"] == mid).astype(float)

    exclude_cols = {"rel_path", "machine_id", "seq_num", "label", "target"}
    feature_cols = [c for c in train_df.columns if c not in exclude_cols]

    # Fit StandardScaler on TRAIN ONLY
    scaler = StandardScaler()
    X_train = scaler.fit_transform(train_df[feature_cols].to_numpy(dtype=np.float64))
    X_val = scaler.transform(val_df[feature_cols].to_numpy(dtype=np.float64))
    X_test = scaler.transform(test_df[feature_cols].to_numpy(dtype=np.float64))

    # Leakage assertions
    p_tr = set(train_df["rel_path"])
    p_va = set(val_df["rel_path"])
    p_te = set(test_df["rel_path"])
    overlap = len(p_tr & p_va) + len(p_tr & p_te) + len(p_va & p_te)
    assert overlap == 0, f"Path overlap detected: {overlap}"
    for oc in order_checks:
        assert oc["train_max_seq"] < oc["val_min_seq"] <= oc["val_max_seq"] < oc["test_min_seq"]
    assert np.allclose(scaler.mean_, train_df[feature_cols].to_numpy(dtype=np.float64).mean(axis=0))
    for arr in (X_train, X_val, X_test):
        assert not np.isnan(arr).any() and not np.isinf(arr).any()

    # Save scaled feature datasets + preprocessor
    for name, s_df, x_arr in [("train", train_df, X_train), ("val", val_df, X_val), ("test", test_df, X_test)]:
        out_df = pd.DataFrame(x_arr, columns=feature_cols)
        out_df.insert(0, "target", s_df["target"].to_numpy())
        out_df.insert(0, "seq_num", s_df["seq_num"].to_numpy())
        out_df.insert(0, "machine_id", s_df["machine_id"].to_numpy())
        out_df.insert(0, "rel_path", s_df["rel_path"].to_numpy())
        out_df.to_parquet(data_dir / f"{name}.parquet", index=False)

    joblib.dump({"scaler": scaler, "feature_cols": feature_cols, "machine_ids": machine_ids}, models_dir / "preprocessor.joblib")

    summary = {
        "feature_count": len(feature_cols),
        "new_past_only_features": len(ROLL_SIGNALS) * 3,
        "splits": {
            "train": {"rows": int(len(train_df)), "normal": int((train_df["target"] == 0).sum()), "abnormal": int((train_df["target"] == 1).sum())},
            "val": {"rows": int(len(val_df)), "normal": int((val_df["target"] == 0).sum()), "abnormal": int((val_df["target"] == 1).sum())},
            "test": {"rows": int(len(test_df)), "normal": int((test_df["target"] == 0).sum()), "abnormal": int((test_df["target"] == 1).sum())},
        },
        "leakage_checks": {
            "path_overlap": overlap,
            "chronological_order_ok": True,
            "scaler_fit_train_only": True,
            "nan_or_inf_found": False,
        },
    }
    (reports_dir / "phase4_features_split.json").write_text(json.dumps(summary, indent=2), encoding="utf-8")
    print(f"Phase 4 complete: {len(feature_cols)} features | train={len(train_df)}, val={len(val_df)}, test={len(test_df)} | leakage=0")


if __name__ == "__main__":
    main()
