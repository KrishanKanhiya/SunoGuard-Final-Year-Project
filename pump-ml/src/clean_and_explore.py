"""Phase 3: Minimal signal cleaning, feature table export, and EDA plots."""

from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any

os.environ.setdefault("MPLBACKEND", "Agg")

import librosa
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
import seaborn as sns
import soundfile as sf


def extract_clip_features(wav_path: Path, raw_root: Path) -> dict[str, Any]:
    parts = wav_path.relative_to(raw_root).parts
    machine_id = next((p for p in parts if p.startswith("id_")), "unknown")
    label_str = "abnormal" if "abnormal" in parts else "normal"
    target = 1 if label_str == "abnormal" else 0
    seq_num = int(wav_path.stem) if wav_path.stem.isdigit() else -1

    audio, sr = sf.read(str(wav_path), dtype="float32", always_2d=True)
    y = audio[:, 0].astype(np.float32)
    # Minimal safe cleaning: remove DC offset only; preserve all unusual spikes/outliers.
    y = y - np.mean(y)

    rms = float(np.sqrt(np.mean(np.square(y))))
    peak = float(np.max(np.abs(y)))
    crest = float(peak / (rms + 1e-8))

    zcr = librosa.feature.zero_crossing_rate(y=y, frame_length=1024, hop_length=512)[0]
    cent = librosa.feature.spectral_centroid(y=y, sr=sr, n_fft=1024, hop_length=512)[0]
    bw = librosa.feature.spectral_bandwidth(y=y, sr=sr, n_fft=1024, hop_length=512)[0]
    roll = librosa.feature.spectral_rolloff(y=y, sr=sr, n_fft=1024, hop_length=512)[0]
    flat = librosa.feature.spectral_flatness(y=y, n_fft=1024, hop_length=512)[0]
    mfcc = librosa.feature.mfcc(y=y, sr=sr, n_mfcc=13, n_fft=1024, hop_length=512)

    row: dict[str, Any] = {
        "rel_path": str(wav_path.relative_to(raw_root)).replace("\\", "/"),
        "machine_id": machine_id,
        "seq_num": seq_num,
        "label": label_str,
        "target": target,
        "rms_energy": rms,
        "peak_amplitude": peak,
        "crest_factor": crest,
        "zcr_mean": float(np.mean(zcr)),
        "zcr_std": float(np.std(zcr)),
        "spectral_centroid_mean": float(np.mean(cent)),
        "spectral_centroid_std": float(np.std(cent)),
        "spectral_bandwidth_mean": float(np.mean(bw)),
        "spectral_rolloff_mean": float(np.mean(roll)),
        "spectral_flatness_mean": float(np.mean(flat)),
    }
    for i in range(13):
        row[f"mfcc_{i + 1}_mean"] = float(np.mean(mfcc[i]))
        row[f"mfcc_{i + 1}_std"] = float(np.std(mfcc[i]))
    return row


def main() -> None:
    pump_ml_root = Path(__file__).resolve().parents[1]
    project_root = pump_ml_root.parent
    raw_pump_dir = project_root / "sunoguard-ml" / "data" / "raw" / "0_dB_pump"
    data_dir = pump_ml_root / "data"
    reports_dir = pump_ml_root / "reports"
    data_dir.mkdir(parents=True, exist_ok=True)
    reports_dir.mkdir(parents=True, exist_ok=True)

    wav_files = sorted(raw_pump_dir.rglob("*.wav"))
    rows = [extract_clip_features(p, raw_pump_dir) for p in wav_files]
    df = pd.DataFrame(rows).sort_values(["machine_id", "target", "seq_num"]).reset_index(drop=True)

    df.to_parquet(data_dir / "cleaned_pump_features.parquet", index=False)
    df.to_csv(data_dir / "cleaned_pump_features.csv", index=False)

    # 1. Trends across sequence index per machine_id
    fig, axes = plt.subplots(2, 2, figsize=(12, 8), sharex=False)
    for ax, mid in zip(axes.flat, sorted(df["machine_id"].unique()), strict=False):
        sub = df[df["machine_id"] == mid]
        for lbl, color in [("normal", "#22C55E"), ("abnormal", "#EF4444")]:
            part = sub[sub["label"] == lbl].sort_values("seq_num")
            ax.plot(part["seq_num"], part["rms_energy"], label=lbl, color=color, alpha=0.8, lw=1.0)
        ax.set_title(f"Pump {mid} — RMS Energy Trend")
        ax.set_xlabel("Clip Sequence Number")
        ax.set_ylabel("RMS Energy (DC-removed)")
        ax.legend(loc="upper right", fontsize=8)
    fig.tight_layout()
    fig.savefig(reports_dir / "phase3_trends.png", dpi=150)
    plt.close(fig)

    # 2. Distributions: Normal vs Abnormal
    key_cols = ["rms_energy", "crest_factor", "spectral_centroid_mean", "spectral_flatness_mean"]
    fig, axes = plt.subplots(2, 2, figsize=(12, 8))
    for ax, col in zip(axes.flat, key_cols, strict=False):
        sns.kdeplot(data=df, x=col, hue="label", common_norm=False, fill=True, alpha=0.3, ax=ax)
        ax.set_title(f"Distribution: {col}")
    fig.tight_layout()
    fig.savefig(reports_dir / "phase3_distributions.png", dpi=150)
    plt.close(fig)

    # 3. Correlation heatmap
    corr_cols = [
        "target",
        "rms_energy",
        "peak_amplitude",
        "crest_factor",
        "zcr_mean",
        "spectral_centroid_mean",
        "spectral_bandwidth_mean",
        "spectral_rolloff_mean",
        "spectral_flatness_mean",
        "mfcc_1_mean",
        "mfcc_2_mean",
        "mfcc_3_mean",
    ]
    corr = df[corr_cols].corr()
    fig, ax = plt.subplots(figsize=(10, 8))
    sns.heatmap(corr, annot=True, fmt=".2f", cmap="coolwarm", center=0, ax=ax)
    ax.set_title("Acoustic Feature Correlation Matrix (0 dB Pump)")
    fig.tight_layout()
    fig.savefig(reports_dir / "phase3_correlations.png", dpi=150)
    plt.close(fig)

    target_corr = (
        df.select_dtypes(include=[np.number])
        .drop(columns=["seq_num", "target"], errors="ignore")
        .corrwith(df["target"])
        .sort_values(key=lambda s: s.abs(), ascending=False)
    )
    summary = {
        "rows": int(len(df)),
        "columns": int(df.shape[1]),
        "class_counts": df["label"].value_counts().to_dict(),
        "top_target_correlations": {k: round(float(v), 4) for k, v in target_corr.head(10).items()},
        "normal_vs_abnormal_means": {
            col: {
                "normal": round(float(df[df["target"] == 0][col].mean()), 6),
                "abnormal": round(float(df[df["target"] == 1][col].mean()), 6),
            }
            for col in key_cols
        },
    }
    (reports_dir / "phase3_eda_summary.json").write_text(
        json.dumps(summary, indent=2), encoding="utf-8"
    )
    print(f"Phase 3 complete: {len(df)} rows x {df.shape[1]} cols -> data/cleaned_pump_features.parquet")


if __name__ == "__main__":
    main()
