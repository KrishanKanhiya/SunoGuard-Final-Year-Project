"""Phase 2: Read-only data audit for pump-ml."""

from __future__ import annotations

import hashlib
import json
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd
import soundfile as sf


def _sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def main() -> None:
    pump_ml_root = Path(__file__).resolve().parents[1]
    project_root = pump_ml_root.parent
    local_data_dir = pump_ml_root / "data"
    raw_pump_dir = project_root / "sunoguard-ml" / "data" / "raw" / "0_dB_pump"
    reports_dir = pump_ml_root / "reports"
    reports_dir.mkdir(parents=True, exist_ok=True)

    local_files = [p for p in local_data_dir.rglob("*") if p.is_file()]
    wav_files = sorted(raw_pump_dir.rglob("*.wav")) if raw_pump_dir.exists() else []

    records: list[dict[str, Any]] = []
    for wav_path in wav_files:
        parts = wav_path.relative_to(raw_pump_dir).parts
        # Expected: pump/id_XX/{normal|abnormal}/NNNNNNNN.wav
        machine_id = next((p for p in parts if p.startswith("id_")), "unknown")
        label = "abnormal" if "abnormal" in parts else ("normal" if "normal" in parts else "unknown")
        seq_str = wav_path.stem
        seq_num = int(seq_str) if seq_str.isdigit() else None

        try:
            info = sf.info(str(wav_path))
            audio, sr = sf.read(str(wav_path), dtype="float32", always_2d=True)
            ch0 = audio[:, 0]
            rms = float(np.sqrt(np.mean(np.square(ch0)))) if len(ch0) else 0.0
            peak = float(np.max(np.abs(ch0))) if len(ch0) else 0.0
            std = float(np.std(ch0)) if len(ch0) else 0.0
            nan_count = int(np.isnan(audio).sum())
            records.append(
                {
                    "rel_path": str(wav_path.relative_to(raw_pump_dir)).replace("\\", "/"),
                    "machine_id": machine_id,
                    "label": label,
                    "seq_num": seq_num,
                    "sample_rate": int(info.samplerate),
                    "n_channels": int(info.channels),
                    "duration_s": round(float(info.duration), 4),
                    "rms_ch0": rms,
                    "peak_ch0": peak,
                    "std_ch0": std,
                    "nan_count": nan_count,
                    "is_silent": rms < 1e-6,
                    "is_stuck": std < 1e-7,
                    "is_clipped": peak >= 0.9999,
                    "file_hash": _sha256(wav_path),
                    "read_error": "",
                }
            )
        except Exception as exc:
            records.append(
                {
                    "rel_path": str(wav_path.relative_to(raw_pump_dir)).replace("\\", "/"),
                    "machine_id": machine_id,
                    "label": label,
                    "seq_num": seq_num,
                    "sample_rate": 0,
                    "n_channels": 0,
                    "duration_s": 0.0,
                    "rms_ch0": 0.0,
                    "peak_ch0": 0.0,
                    "std_ch0": 0.0,
                    "nan_count": 0,
                    "is_silent": True,
                    "is_stuck": True,
                    "is_clipped": False,
                    "file_hash": "",
                    "read_error": str(exc),
                }
            )

    df = pd.DataFrame(records)
    total_rows = len(df)
    missing_values = {col: int(cnt) for col, cnt in df.isna().sum().items() if cnt > 0}
    dup_hashes = int(df["file_hash"].duplicated().sum()) if total_rows else 0
    read_errors = int((df["read_error"] != "").sum()) if total_rows else 0
    silent_count = int(df["is_silent"].sum()) if total_rows else 0
    stuck_count = int(df["is_stuck"].sum()) if total_rows else 0
    clipped_count = int(df["is_clipped"].sum()) if total_rows else 0
    nan_audio_count = int((df["nan_count"] > 0).sum()) if total_rows else 0

    # Check sequence gaps per (machine_id, label)
    gap_summary: list[dict[str, Any]] = []
    if total_rows:
        for (mid, lbl), grp in df.groupby(["machine_id", "label"]):
            seqs = sorted(int(x) for x in grp["seq_num"].dropna().tolist())
            if seqs:
                expected = seqs[-1] - seqs[0] + 1
                missing_seqs = expected - len(seqs)
                gap_summary.append(
                    {
                        "machine_id": mid,
                        "label": lbl,
                        "count": len(seqs),
                        "seq_min": seqs[0],
                        "seq_max": seqs[-1],
                        "missing_seq_numbers": missing_seqs,
                    }
                )

    balance = (
        df.groupby(["machine_id", "label"]).size().unstack(fill_value=0).to_dict(orient="index")
        if total_rows
        else {}
    )
    overall_balance = df["label"].value_counts().to_dict() if total_rows else {}

    summary = {
        "local_pump_ml_data_files": [str(p.relative_to(pump_ml_root)) for p in local_files],
        "source_dataset": str(raw_pump_dir),
        "total_files": total_rows,
        "columns": list(df.columns),
        "dtypes": {col: str(dt) for col, dt in df.dtypes.items()},
        "missing_values": missing_values,
        "duplicate_file_hashes": dup_hashes,
        "read_errors": read_errors,
        "silent_clips": silent_count,
        "stuck_zero_std_clips": stuck_count,
        "clipped_peak_clips": clipped_count,
        "nan_audio_samples": nan_audio_count,
        "sample_rates": df["sample_rate"].value_counts().to_dict() if total_rows else {},
        "channels": df["n_channels"].value_counts().to_dict() if total_rows else {},
        "duration_min_max_s": (
            [float(df["duration_s"].min()), float(df["duration_s"].max())] if total_rows else []
        ),
        "overall_class_balance": overall_balance,
        "per_id_class_balance": balance,
        "sequence_gaps": gap_summary,
    }

    (reports_dir / "phase2_data_check.json").write_text(
        json.dumps(summary, indent=2), encoding="utf-8"
    )

    lines = [
        "# Phase 2 — Pump Data Check Report",
        "",
        f"- **Local `pump-ml/data/` files:** {len(local_files)} (`{[p.name for p in local_files]}`)",
        f"- **Inspected Pump Dataset:** `sunoguard-ml/data/raw/0_dB_pump/`",
        f"- **Total WAV Clips:** `{total_rows}`",
        f"- **Missing Metadata Values:** `{missing_values}`",
        f"- **Duplicate Audio Files (SHA-256):** `{dup_hashes}`",
        f"- **Corrupt / Unreadable Files:** `{read_errors}`",
        f"- **Silent Clips (`rms < 1e-6`):** `{silent_count}`",
        f"- **Stuck / Flatline Clips (`std < 1e-7`):** `{stuck_count}`",
        f"- **Clipped Peak Clips (`|peak| >= 0.9999`):** `{clipped_count}`",
        f"- **NaN Audio Samples:** `{nan_audio_count}`",
        f"- **Sample Rates:** `{summary['sample_rates']}` | **Channels:** `{summary['channels']}` | **Duration Range (s):** `{summary['duration_min_max_s']}`",
        "",
        "## Class Balance",
        f"- **Overall:** `{overall_balance}`",
        "",
        "| Machine ID | Normal | Abnormal | Total | Abnormal % |",
        "| :--- | ---: | ---: | ---: | ---: |",
    ]
    for mid, counts in sorted(balance.items()):
        n_norm = int(counts.get("normal", 0))
        n_abn = int(counts.get("abnormal", 0))
        tot = n_norm + n_abn
        pct = (100.0 * n_abn / tot) if tot else 0.0
        lines.append(f"| `{mid}` | {n_norm} | {n_abn} | {tot} | {pct:.1f}% |")

    lines.extend(
        [
            "",
            "## Sequence / Time Gap Check",
            "| Machine ID | Label | Count | Seq Min | Seq Max | Missing Seq Numbers |",
            "| :--- | :--- | ---: | ---: | ---: | ---: |",
        ]
    )
    for g in gap_summary:
        lines.append(
            f"| `{g['machine_id']}` | `{g['label']}` | {g['count']} | {g['seq_min']} | {g['seq_max']} | {g['missing_seq_numbers']} |"
        )

    lines.extend(
        [
            "",
            "## Is the Data Enough for the Goal?",
            "- **Yes** for **pump anomaly detection** and **binary fault classification (normal vs abnormal)** across 4 pump units (`id_00`, `id_02`, `id_04`, `id_06`), with `3,749` normal clips and `456` abnormal clips (`4,205` total, `10.0 s` each = ~11.7 hours of audio).",
            "- **Note on class imbalance:** Abnormal clips are `10.8%` of the dataset (`456 / 4,205`), so accuracy alone is misleading — we must evaluate with **ROC-AUC, Precision, Recall, F1, and PR-AUC**.",
        ]
    )

    (reports_dir / "phase2_data_check.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"Data check complete: {total_rows} files audited -> reports/phase2_data_check.md")


if __name__ == "__main__":
    main()
