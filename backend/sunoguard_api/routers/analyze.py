"""Audio upload and anomaly analysis route."""

from __future__ import annotations

import json
import uuid
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Any

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from sunoguard_api.config import APISettings
from sunoguard_api.deps import (
    get_executor,
    get_metrics,
    get_registry,
    get_session,
    get_settings,
    require_auth,
)
from sunoguard_api.metrics import APIMetrics
from sunoguard_api.models_orm import AnalysisORM, MachineORM, ModelVersionORM, RecordingORM
from sunoguard_api.models_registry import ModelRegistry
from sunoguard_api.schemas import AnalysisDetailResponse, AnalyzeResponse
from sunoguard_api.security import save_validated_wav_upload
from sunoguard_api.services.alerts import evaluate_and_create_alert
from sunoguard_api.services.inference import get_active_calibration, run_machine_inference

router = APIRouter(prefix="/v1", tags=["analyze"], dependencies=[Depends(require_auth)])


@router.post("/analyze", response_model=AnalyzeResponse, status_code=status.HTTP_201_CREATED)
async def analyze_wav(
    machine_id: uuid.UUID = Form(...),
    device_info_json: str | None = Form(default=None),
    file: UploadFile = File(...),
    settings: APISettings = Depends(get_settings),
    registry: ModelRegistry = Depends(get_registry),
    executor: ThreadPoolExecutor = Depends(get_executor),
    metrics: APIMetrics = Depends(get_metrics),
    session: AsyncSession = Depends(get_session),
) -> AnalyzeResponse:
    """Validate uploaded WAV, run preloaded inference, persist result, and evaluate alerts."""
    machine = await session.get(MachineORM, machine_id)
    if machine is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Machine {machine_id} not found.",
        )

    device_info: dict[str, object] = {}
    if device_info_json:
        try:
            parsed = json.loads(device_info_json)
            if isinstance(parsed, dict):
                device_info = parsed
        except json.JSONDecodeError as exc:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="device_info_json must be valid JSON object.",
            ) from exc

    wav_path, file_sha256 = await save_validated_wav_upload(
        file=file,
        upload_dir=settings.upload_dir,
        max_bytes=settings.max_upload_bytes,
    )

    try:
        pred, probe, entry, model_version_row, is_fallback, confidence = (
            await run_machine_inference(
                wav_path=wav_path,
                machine=machine,
                registry=registry,
                settings=settings,
                executor=executor,
                session=session,
            )
        )
    except Exception:
        wav_path.unlink(missing_ok=True)
        raise

    active_cal = await get_active_calibration(session, machine.id)
    calibration_state = "calibrated" if active_cal is not None else machine.calibration_status

    if file.filename and "filename" not in device_info:
        device_info["filename"] = Path(file.filename).name

    recording = RecordingORM(
        machine_id=machine.id,
        storage_uri=str(wav_path),
        file_sha256=file_sha256,
        original_sr=probe.sample_rate,
        n_channels=probe.channels,
        duration_s=float(pred["duration_s"]),
        device_info=device_info,
    )
    session.add(recording)
    await session.flush()

    analysis = AnalysisORM(
        recording_id=recording.id,
        machine_id=machine.id,
        model_version_id=model_version_row.id,
        anomaly_score=float(pred["anomaly_score"]),
        health_score=float(pred["health_score"]),
        status=str(pred["status"]),
        calibration_state=calibration_state,
        confidence=confidence,
        per_frame_errors=list(pred["per_frame_errors"]),
        spectrogram_uri=pred.get("spectrogram_path"),
        heatmap_uri=pred.get("heatmap_path"),
        waveform_uri=pred.get("waveform_path"),
        latency_ms=float(pred["latency_ms"]),
    )
    session.add(analysis)
    await session.flush()

    alert = await evaluate_and_create_alert(
        session=session,
        machine=machine,
        analysis=analysis,
        settings=settings,
    )
    metrics.record_analysis(
        machine_type=entry.machine_type,
        status=analysis.status,
        latency_ms=analysis.latency_ms,
        is_fallback=is_fallback,
        alert_severity=alert.severity if alert is not None else None,
    )

    return AnalyzeResponse(
        analysis_id=analysis.id,
        recording_id=recording.id,
        machine_id=machine.id,
        machine_type=entry.machine_type,
        machine_model_id=machine.machine_model_id,
        model_version=model_version_row.version_tag,
        anomaly_score=analysis.anomaly_score,
        health_score=analysis.health_score,
        status=analysis.status,
        warning_threshold=float(pred["warning_threshold"]),
        critical_threshold=float(pred["critical_threshold"]),
        calibration_state=calibration_state,
        confidence=confidence,
        alert_raised=alert is not None,
        alert_id=alert.id if alert is not None else None,
        duration_s=float(pred["duration_s"]),
        n_chunks=int(pred["n_chunks"]),
        latency_ms=analysis.latency_ms,
        per_frame_errors=list(analysis.per_frame_errors or []),
        recording_name=Path(file.filename).name if file.filename else None,
        created_at=analysis.created_at,
    )


async def _to_analysis_detail(
    session: AsyncSession,
    analysis: AnalysisORM,
    machine: MachineORM,
    mv: ModelVersionORM,
    rec: RecordingORM,
) -> AnalysisDetailResponse:
    rec_name = None
    if isinstance(rec.device_info, dict) and rec.device_info.get("filename"):
        rec_name = str(rec.device_info["filename"])
    active_cal = (
        await get_active_calibration(session, machine.id)
        if analysis.calibration_state == "calibrated"
        else None
    )
    warn_t = float(active_cal.warning_threshold) if active_cal else float(mv.warning_threshold)
    crit_t = float(active_cal.critical_threshold) if active_cal else float(mv.critical_threshold)
    status_val: Any = analysis.status
    return AnalysisDetailResponse(
        id=analysis.id,
        recording_id=analysis.recording_id,
        machine_id=analysis.machine_id,
        machine_name=machine.name,
        machine_type=machine.machine_type,
        machine_model_id=machine.machine_model_id,
        recording_name=rec_name,
        model_version=mv.version_tag,
        anomaly_score=float(analysis.anomaly_score),
        health_score=float(analysis.health_score),
        status=status_val,
        warning_threshold=warn_t,
        critical_threshold=crit_t,
        calibration_state=analysis.calibration_state,
        confidence=analysis.confidence,
        duration_s=float(rec.duration_s),
        latency_ms=float(analysis.latency_ms),
        per_frame_errors=[float(x) for x in (analysis.per_frame_errors or [])],
        created_at=analysis.created_at,
    )


@router.get("/analyses", response_model=list[AnalysisDetailResponse])
async def list_analyses(
    machine_id: uuid.UUID | None = Query(default=None),
    status_filter: str | None = Query(default=None, alias="status"),
    limit: int = Query(default=100, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    session: AsyncSession = Depends(get_session),
) -> list[AnalysisDetailResponse]:
    """List recent analyses across all machines for dashboard/history views."""
    stmt = (
        select(AnalysisORM, MachineORM, ModelVersionORM, RecordingORM)
        .join(MachineORM, AnalysisORM.machine_id == MachineORM.id)
        .join(ModelVersionORM, AnalysisORM.model_version_id == ModelVersionORM.id)
        .join(RecordingORM, AnalysisORM.recording_id == RecordingORM.id)
    )
    if machine_id is not None:
        stmt = stmt.where(AnalysisORM.machine_id == machine_id)
    if status_filter is not None:
        stmt = stmt.where(AnalysisORM.status == status_filter)
    stmt = stmt.order_by(AnalysisORM.created_at.desc()).limit(limit).offset(offset)
    rows = (await session.execute(stmt)).all()
    return [
        await _to_analysis_detail(session, analysis, machine, mv, rec)
        for analysis, machine, mv, rec in rows
    ]


@router.get("/analyses/{analysis_id}", response_model=AnalysisDetailResponse)
async def get_analysis_detail(
    analysis_id: uuid.UUID,
    session: AsyncSession = Depends(get_session),
) -> AnalysisDetailResponse:
    """Fetch full persisted analysis record including per-frame errors and thresholds."""
    stmt = (
        select(AnalysisORM, MachineORM, ModelVersionORM, RecordingORM)
        .join(MachineORM, AnalysisORM.machine_id == MachineORM.id)
        .join(ModelVersionORM, AnalysisORM.model_version_id == ModelVersionORM.id)
        .join(RecordingORM, AnalysisORM.recording_id == RecordingORM.id)
        .where(AnalysisORM.id == analysis_id)
    )
    row = (await session.execute(stmt)).first()
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Analysis {analysis_id} not found.",
        )
    analysis, machine, mv, rec = row
    return await _to_analysis_detail(session, analysis, machine, mv, rec)
