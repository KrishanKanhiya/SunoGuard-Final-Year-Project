"""On-site healthy calibration session workflow and rolling score drift checks."""

from __future__ import annotations

import asyncio
import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import numpy as np
from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from sunoguard.config import CalibrationConfig
from sunoguard.inference.predictor import predict_with_bundle
from sunoguard.training.scoring import CalibratedThresholds
from sunoguard_api.config import APISettings
from sunoguard_api.models_orm import (
    AnalysisORM,
    CalibrationClipORM,
    CalibrationSessionORM,
    MachineCalibrationORM,
    MachineORM,
    RecordingORM,
)
from sunoguard_api.models_registry import ModelRegistry
from sunoguard_api.services.inference import get_active_calibration, probe_wav_metadata


async def start_calibration_session(
    *,
    session: AsyncSession,
    machine: MachineORM,
    device_metadata: dict[str, Any],
) -> CalibrationSessionORM:
    """Open a new healthy calibration capture session for a machine."""
    cal_session = CalibrationSessionORM(
        machine_id=machine.id,
        status="open",
        device_metadata=device_metadata,
        total_duration_s=0.0,
        clip_count=0,
    )
    session.add(cal_session)
    if machine.calibration_status == "uncalibrated":
        machine.calibration_status = "calibrating"
    await session.flush()
    return cal_session


async def add_calibration_clip(
    *,
    session: AsyncSession,
    cal_session: CalibrationSessionORM,
    machine: MachineORM,
    wav_path: Path,
    file_sha256: str,
    label: str,
    registry: ModelRegistry,
    settings: APISettings,
    executor: ThreadPoolExecutor,
) -> CalibrationClipORM:
    """Validate and score one verified-healthy clip into an active calibration session."""
    if cal_session.status != "open":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Calibration session {cal_session.id} is '{cal_session.status}', not 'open'.",
        )
    if label.lower() != "healthy":
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Calibration only accepts label='healthy' clips (no abnormal data allowed).",
        )

    entry, _ = registry.resolve(
        machine.machine_type,
        machine.machine_model_id,
        allow_type_fallback=settings.allow_type_fallback,
    )
    loop = asyncio.get_running_loop()

    def _score_healthy() -> tuple[float, int, int, float]:
        probe = probe_wav_metadata(wav_path)
        if probe.duration_s > settings.max_duration_s:
            raise ValueError(
                f"Clip duration {probe.duration_s:.2f}s exceeds max {settings.max_duration_s:.2f}s"
            )
        pred = predict_with_bundle(
            audio_path_or_array=wav_path,
            bundle=entry.bundle,
            use_onnx=settings.use_onnx,
            generate_plots=False,
        )
        return float(pred["anomaly_score"]), probe.sample_rate, probe.channels, probe.duration_s

    score, sr, ch, dur_s = await loop.run_in_executor(executor, _score_healthy)

    if cal_session.total_duration_s + dur_s > settings.calibration_max_duration_s + 15.0:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=(
                f"Adding {dur_s:.1f}s would exceed calibration max duration of "
                f"{settings.calibration_max_duration_s:.1f}s."
            ),
        )

    rec = RecordingORM(
        machine_id=machine.id,
        storage_uri=str(wav_path),
        file_sha256=file_sha256,
        original_sr=sr,
        n_channels=ch,
        duration_s=dur_s,
        device_info={"calibration_label": "healthy", **cal_session.device_metadata},
    )
    session.add(rec)
    await session.flush()

    clip = CalibrationClipORM(
        session_id=cal_session.id,
        machine_id=machine.id,
        recording_id=rec.id,
        label="healthy",
        duration_s=dur_s,
        anomaly_score=score,
    )
    session.add(clip)
    cal_session.total_duration_s += dur_s
    cal_session.clip_count += 1
    await session.flush()
    return clip


async def finalize_calibration_session(
    *,
    session: AsyncSession,
    cal_session: CalibrationSessionORM,
    machine: MachineORM,
    registry: ModelRegistry,
    settings: APISettings,
) -> MachineCalibrationORM:
    """Fit mean_std(1.5, 3.0) overlay thresholds via CalibratedThresholds.fit()."""
    if cal_session.status != "open":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Calibration session {cal_session.id} is already '{cal_session.status}'.",
        )
    if cal_session.clip_count < settings.calibration_min_clips:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=(
                f"Need at least {settings.calibration_min_clips} healthy clips; "
                f"got {cal_session.clip_count}."
            ),
        )
    if cal_session.total_duration_s + 1e-6 < settings.calibration_min_duration_s:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=(
                "Healthy calibration audio must total >= "
                f"{settings.calibration_min_duration_s:.1f}s "
                f"(3-5 min recommended); currently {cal_session.total_duration_s:.1f}s."
            ),
        )

    stmt = select(CalibrationClipORM.anomaly_score).where(
        CalibrationClipORM.session_id == cal_session.id
    )
    scores = [float(x) for x in (await session.execute(stmt)).scalars().all()]
    if not scores:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Calibration session contains no scored clips.",
        )

    cal_cfg = CalibrationConfig(method="mean_std", n_std_warning=1.5, n_std_critical=3.0)
    fitted = CalibratedThresholds.fit(np.asarray(scores, dtype=np.float64), cal_cfg)

    entry, _ = registry.resolve(
        machine.machine_type,
        machine.machine_model_id,
        allow_type_fallback=settings.allow_type_fallback,
    )

    prev_active = await get_active_calibration(session, machine.id)
    prev_id: uuid.UUID | None = prev_active.id if prev_active is not None else None
    if prev_active is not None:
        prev_active.is_active = False

    new_cal = MachineCalibrationORM(
        machine_id=machine.id,
        session_id=cal_session.id,
        model_version_tag=entry.version_tag,
        method=fitted.method,
        baseline_mean=fitted.baseline_mean,
        baseline_std=fitted.baseline_std,
        baseline_median=fitted.baseline_median,
        warning_threshold=fitted.warning_threshold,
        critical_threshold=fitted.critical_threshold,
        clip_count=cal_session.clip_count,
        total_duration_s=cal_session.total_duration_s,
        device_metadata=cal_session.device_metadata,
        is_active=True,
        previous_calibration_id=prev_id,
    )
    session.add(new_cal)
    cal_session.status = "finalized"
    cal_session.finalized_at = datetime.now(tz=UTC)
    machine.calibration_status = "calibrated"
    machine.consecutive_anomalous_count = 0
    await session.flush()
    return new_cal


async def rollback_machine_calibration(
    *,
    session: AsyncSession,
    machine: MachineORM,
) -> MachineCalibrationORM | None:
    """Deactivate current calibration overlay and restore the prior one if present."""
    current = await get_active_calibration(session, machine.id)
    if current is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No active calibration overlay exists to roll back.",
        )
    current.is_active = False
    restored: MachineCalibrationORM | None = None
    if current.previous_calibration_id is not None:
        stmt = select(MachineCalibrationORM).where(
            MachineCalibrationORM.id == current.previous_calibration_id
        )
        restored = (await session.execute(stmt)).scalar_one_or_none()
        if restored is not None:
            restored.is_active = True
            machine.calibration_status = "calibrated"
    if restored is None:
        machine.calibration_status = "uncalibrated"
    machine.consecutive_anomalous_count = 0
    await session.flush()
    return restored


async def compute_machine_drift(
    *,
    session: AsyncSession,
    machine: MachineORM,
    registry: ModelRegistry,
    settings: APISettings,
) -> dict[str, Any]:
    """Compare recent healthy/overall score rolling mean against calibration baseline."""
    active_cal = await get_active_calibration(session, machine.id)
    if active_cal is not None:
        base_mean = float(active_cal.baseline_mean)
        base_std = float(active_cal.baseline_std)
    else:
        entry, _ = registry.resolve(
            machine.machine_type,
            machine.machine_model_id,
            allow_type_fallback=settings.allow_type_fallback,
        )
        base_mean = float(entry.bundle.thresholds.baseline_mean)
        base_std = float(entry.bundle.thresholds.baseline_std)

    stmt = (
        select(AnalysisORM.anomaly_score)
        .where(AnalysisORM.machine_id == machine.id)
        .order_by(AnalysisORM.created_at.desc())
        .limit(settings.drift_window_size)
    )
    scores = [float(x) for x in (await session.execute(stmt)).scalars().all()]
    if len(scores) < 3:
        return {
            "machine_id": machine.id,
            "drift_detected": False,
            "recommended_recalibration": False,
            "reason": f"Insufficient recent samples ({len(scores)} < 3) for drift detection.",
            "sample_count": len(scores),
            "rolling_mean": float(np.mean(scores)) if scores else None,
            "rolling_std": float(np.std(scores)) if scores else None,
            "baseline_mean": base_mean,
            "baseline_std": base_std,
            "z_score": None,
        }

    roll_mean = float(np.mean(scores))
    roll_std = float(np.std(scores))
    denom = max(base_std, 1e-6)
    z_score = (roll_mean - base_mean) / denom
    drifted = abs(z_score) >= settings.drift_z_threshold
    return {
        "machine_id": machine.id,
        "drift_detected": drifted,
        "recommended_recalibration": drifted,
        "reason": (
            (
                f"Rolling mean score z={z_score:.2f} exceeds threshold "
                f"{settings.drift_z_threshold:.2f}; recalibration recommended."
            )
            if drifted
            else f"Rolling mean score within normal range (z={z_score:.2f})."
        ),
        "sample_count": len(scores),
        "rolling_mean": round(roll_mean, 6),
        "rolling_std": round(roll_std, 6),
        "baseline_mean": round(base_mean, 6),
        "baseline_std": round(base_std, 6),
        "z_score": round(z_score, 3),
    }
