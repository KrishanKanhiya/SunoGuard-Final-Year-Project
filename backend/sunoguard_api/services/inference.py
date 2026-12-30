"""Inference orchestration wrapper around ModelRegistry and ModelVersionORM."""

from __future__ import annotations

import asyncio
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import soundfile as sf
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from sunoguard.features.extractor import CorruptAudioError
from sunoguard.inference.predictor import predict_with_bundle
from sunoguard.training.scoring import CalibratedThresholds
from sunoguard_api.config import APISettings
from sunoguard_api.models_orm import MachineCalibrationORM, MachineORM, ModelVersionORM
from sunoguard_api.models_registry import LoadedModelEntry, ModelRegistry


@dataclass(frozen=True)
class AudioProbe:
    sample_rate: int
    channels: int
    duration_s: float


def probe_wav_metadata(wav_path: Path) -> AudioProbe:
    """Inspect sample rate, channels, and duration without decoding full tensor twice."""
    try:
        info = sf.info(str(wav_path))
    except Exception as exc:
        raise CorruptAudioError(f"Unreadable or corrupt audio file: {exc}") from exc
    sr = int(info.samplerate)
    ch = int(info.channels)
    dur = float(info.frames) / float(max(1, sr))
    return AudioProbe(sample_rate=sr, channels=ch, duration_s=dur)


async def ensure_model_version_row(
    session: AsyncSession,
    entry: LoadedModelEntry,
) -> ModelVersionORM:
    """Get or create a ModelVersionORM row for a loaded release bundle."""
    stmt = select(ModelVersionORM).where(ModelVersionORM.version_tag == entry.version_tag)
    existing = (await session.execute(stmt)).scalar_one_or_none()
    if existing is not None:
        return existing

    roc_auc: float | None = None
    partial_auc: float | None = None
    per_snr = entry.bundle.model_card.get("metrics", {}).get("per_snr", [])
    if isinstance(per_snr, list) and per_snr:
        first_m = per_snr[0]
        if isinstance(first_m, dict):
            roc_auc = first_m.get("roc_auc")
            partial_auc = first_m.get("partial_auc")

    row = ModelVersionORM(
        version_tag=entry.version_tag,
        machine_type=entry.machine_type,
        machine_id=entry.machine_id,
        model_type=entry.model_type,
        artifact_uri=str(entry.artifact_uri),
        model_card=entry.bundle.model_card,
        warning_threshold=float(entry.bundle.thresholds.warning_threshold),
        critical_threshold=float(entry.bundle.thresholds.critical_threshold),
        roc_auc=float(roc_auc) if roc_auc is not None else None,
        partial_auc=float(partial_auc) if partial_auc is not None else None,
        is_active=True,
    )
    session.add(row)
    await session.flush()
    return row


async def get_active_calibration(
    session: AsyncSession,
    machine_id: Any,
) -> MachineCalibrationORM | None:
    """Return active on-site threshold overlay for a machine if present."""
    stmt = (
        select(MachineCalibrationORM)
        .where(
            MachineCalibrationORM.machine_id == machine_id,
            MachineCalibrationORM.is_active.is_(True),
        )
        .order_by(MachineCalibrationORM.created_at.desc())
        .limit(1)
    )
    return (await session.execute(stmt)).scalar_one_or_none()


def overlay_to_thresholds(cal: MachineCalibrationORM) -> CalibratedThresholds:
    """Convert persisted calibration overlay row back to CalibratedThresholds."""
    return CalibratedThresholds(
        method=cal.method,
        baseline_mean=float(cal.baseline_mean),
        baseline_std=float(cal.baseline_std),
        baseline_median=float(cal.baseline_median),
        warning_threshold=float(cal.warning_threshold),
        critical_threshold=float(cal.critical_threshold),
        n_val_clips=int(cal.clip_count),
    )


async def run_machine_inference(
    *,
    wav_path: Path,
    machine: MachineORM,
    registry: ModelRegistry,
    settings: APISettings,
    executor: ThreadPoolExecutor,
    session: AsyncSession,
) -> tuple[dict[str, Any], AudioProbe, LoadedModelEntry, ModelVersionORM, bool, str]:
    """Resolve model + active calibration overlay and run non-blocking prediction."""
    entry, is_fallback = registry.resolve(
        machine.machine_type,
        machine.machine_model_id,
        allow_type_fallback=settings.allow_type_fallback,
    )
    active_cal = await get_active_calibration(session, machine.id)
    thresholds_override = overlay_to_thresholds(active_cal) if active_cal is not None else None
    model_version_row = await ensure_model_version_row(session, entry)

    loop = asyncio.get_running_loop()

    def _infer() -> tuple[dict[str, Any], AudioProbe]:
        probe = probe_wav_metadata(wav_path)
        if probe.duration_s > settings.max_duration_s:
            raise ValueError(
                f"Audio duration {probe.duration_s:.2f}s exceeds max allowed "
                f"{settings.max_duration_s:.2f}s"
            )
        pred = predict_with_bundle(
            audio_path_or_array=wav_path,
            bundle=entry.bundle,
            output_dir=settings.plots_dir,
            use_onnx=settings.use_onnx,
            generate_plots=settings.generate_plots,
            thresholds_override=thresholds_override,
        )
        return pred, probe

    pred, probe = await loop.run_in_executor(executor, _infer)
    confidence = "lower_type_fallback" if is_fallback else "standard"
    if (
        "weak_clean_auc" in entry.weak_scope_flags
        or "low_reliability" in entry.weak_scope_flags
    ) and confidence == "standard":
        confidence = "standard_weak_scope"
    return pred, probe, entry, model_version_row, is_fallback, confidence
