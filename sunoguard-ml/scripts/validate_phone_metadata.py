"""Pre-flight validator for real-phone metadata CSV and WAV recordings."""

from __future__ import annotations

import csv
import sys
from collections import defaultdict
from pathlib import Path

import soundfile as sf
import typer

from sunoguard.data.phone_ingest import (
    REQUIRED_COLUMNS,
    VALID_LABELS,
    VALID_MACHINE_TYPES,
    VALID_ROLES,
)
from sunoguard.features.extractor import AudioValidationError, load_mono_audio

app = typer.Typer(add_completion=False)


@app.command()
def main(
    metadata_csv: Path = typer.Option(
        Path("data/real_phone/metadata.csv"),
        "--metadata-csv",
        help="Path to real-phone metadata CSV.",
    ),
    min_calibration_duration_s: float = typer.Option(
        180.0,
        "--min-calibration-duration",
        help="Minimum healthy calibration duration per unit (seconds).",
    ),
) -> None:
    """Validate real-phone metadata CSV, WAV files, and session-disjointness."""
    if not metadata_csv.exists():
        typer.echo(f"ERROR: Metadata CSV not found: {metadata_csv}", err=True)
        raise typer.Exit(code=1)

    with metadata_csv.open("r", encoding="utf-8", newline="") as f:
        lines = [line for line in f if line.strip() and not line.lstrip().startswith("#")]

    if not lines:
        typer.echo("ERROR: Metadata CSV has no active rows.", err=True)
        raise typer.Exit(code=1)

    reader = csv.DictReader(lines)
    if reader.fieldnames is None or not REQUIRED_COLUMNS.issubset(set(reader.fieldnames)):
        missing = sorted(REQUIRED_COLUMNS - set(reader.fieldnames or []))
        typer.echo(f"ERROR: Missing required CSV columns: {missing}", err=True)
        raise typer.Exit(code=1)

    base_dir = metadata_csv.parent
    errors: list[str] = []
    cal_durations: dict[str, float] = defaultdict(float)
    sessions: dict[str, dict[str, set[str]]] = defaultdict(
        lambda: {"calibration": set(), "eval": set()}
    )
    row_count = 0

    for idx, row in enumerate(reader, start=2):
        row_count += 1
        m_type = (row.get("machine_type") or "").strip().lower()
        unit = (row.get("unit_name") or "").strip()
        sess = (row.get("session_id") or "").strip()
        role = (row.get("split_role") or "").strip().lower()
        label = (row.get("label") or "").strip().lower()
        clip_raw = (row.get("clip_path") or "").strip()

        if m_type not in VALID_MACHINE_TYPES:
            errors.append(f"Row {idx}: invalid machine_type={m_type!r}")
        if role not in VALID_ROLES:
            errors.append(f"Row {idx}: invalid split_role={role!r}")
        if label not in VALID_LABELS:
            errors.append(f"Row {idx}: invalid label={label!r}")
        if role == "calibration" and label != "normal":
            errors.append(f"Row {idx}: calibration row must have label='normal'")
        if not unit or not sess:
            errors.append(f"Row {idx}: unit_name and session_id must be non-empty")

        clip_path = Path(clip_raw)
        if not clip_path.is_absolute():
            candidate = base_dir / clip_path
            if not candidate.exists():
                candidate = Path.cwd() / clip_path
            clip_path = candidate

        if not clip_path.exists():
            errors.append(f"Row {idx}: WAV file not found: {clip_raw}")
            continue

        try:
            info = sf.info(str(clip_path))
            y = load_mono_audio(clip_path, target_sr=16000, min_duration_s=0.5)
            dur = float(len(y) / 16000.0)
            if info.samplerate < 16000:
                errors.append(f"Row {idx}: sample rate {info.samplerate} Hz < 16000 Hz")
        except (AudioValidationError, RuntimeError, OSError) as exc:
            errors.append(f"Row {idx}: invalid audio ({clip_raw}): {exc}")
            continue

        sessions[unit][role].add(sess)
        if role == "calibration":
            cal_durations[unit] += dur

    for unit, role_map in sessions.items():
        overlap = role_map["calibration"] & role_map["eval"]
        if overlap:
            errors.append(
                f"Unit '{unit}' shares session_id(s) {sorted(overlap)} between calibration and eval"
            )
        if cal_durations[unit] < min_calibration_duration_s:
            errors.append(
                f"Unit '{unit}' calibration duration {cal_durations[unit]:.1f}s "
                f"< {min_calibration_duration_s:.1f}s minimum"
            )

    if errors:
        for err in errors:
            typer.echo(f"FAIL: {err}", err=True)
        raise typer.Exit(code=1)

    typer.echo(
        f"PASS: {row_count} active rows validated across {len(sessions)} unit(s); "
        f"calibration durations={dict(cal_durations)}"
    )


if __name__ == "__main__":
    app(prog_name=sys.argv[0])
