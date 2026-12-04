"""On-site healthy calibration workflow and rolling drift inspection routes."""

from __future__ import annotations

import uuid
from concurrent.futures import ThreadPoolExecutor

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from sunoguard_api.config import APISettings
from sunoguard_api.deps import (
    cal_to_summary,
    get_executor,
    get_registry,
    get_session,
    get_settings,
    require_auth,
)
from sunoguard_api.models_orm import (
    CalibrationSessionORM,
    MachineCalibrationORM,
    MachineORM,
)
from sunoguard_api.models_registry import ModelRegistry
from sunoguard_api.schemas import (
    CalibrationClipResponse,
    CalibrationFinalizeRequest,
    CalibrationFinalizeResponse,
    CalibrationStartRequest,
    CalibrationStartResponse,
    CalibrationStatusResponse,
    DriftStatusResponse,
)
from sunoguard_api.security import save_validated_wav_upload
from sunoguard_api.services.calibration import (
    add_calibration_clip,
    compute_machine_drift,
    finalize_calibration_session,
    rollback_machine_calibration,
    start_calibration_session,
)
from sunoguard_api.services.inference import get_active_calibration

router = APIRouter(prefix="/v1", tags=["calibration"], dependencies=[Depends(require_auth)])


@router.post(
    "/machines/{machine_id}/calibration/start",
    response_model=CalibrationStartResponse,
    status_code=status.HTTP_201_CREATED,
)
async def start_calibration(
    machine_id: uuid.UUID,
    body: CalibrationStartRequest,
    settings: APISettings = Depends(get_settings),
    session: AsyncSession = Depends(get_session),
) -> CalibrationStartResponse:
    """Start an on-site healthy calibration session for a registered machine."""
    machine = await session.get(MachineORM, machine_id)
    if machine is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Machine {machine_id} not found.",
        )
    cal_session = await start_calibration_session(
        session=session,
        machine=machine,
        device_metadata=body.device_metadata,
    )
    return CalibrationStartResponse(
        session_id=cal_session.id,
        machine_id=machine.id,
        status=cal_session.status,
        min_duration_s=settings.calibration_min_duration_s,
        max_duration_s=settings.calibration_max_duration_s,
        device_metadata=dict(cal_session.device_metadata or {}),
        created_at=cal_session.created_at,
    )


@router.post(
    "/machines/{machine_id}/calibration/clips",
    response_model=CalibrationClipResponse,
    status_code=status.HTTP_201_CREATED,
)
async def upload_calibration_clip(
    machine_id: uuid.UUID,
    session_id: uuid.UUID = Form(...),
    label: str = Form(default="healthy"),
    file: UploadFile = File(...),
    settings: APISettings = Depends(get_settings),
    registry: ModelRegistry = Depends(get_registry),
    executor: ThreadPoolExecutor = Depends(get_executor),
    session: AsyncSession = Depends(get_session),
) -> CalibrationClipResponse:
    """Upload one healthy baseline clip to an active calibration session."""
    machine = await session.get(MachineORM, machine_id)
    if machine is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Machine {machine_id} not found.",
        )
    cal_session = await session.get(CalibrationSessionORM, session_id)
    if cal_session is None or cal_session.machine_id != machine.id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Calibration session {session_id} not found for machine {machine_id}.",
        )

    wav_path, file_sha256 = await save_validated_wav_upload(
        file=file,
        upload_dir=settings.upload_dir,
        max_bytes=settings.max_upload_bytes,
    )
    try:
        clip = await add_calibration_clip(
            session=session,
            cal_session=cal_session,
            machine=machine,
            wav_path=wav_path,
            file_sha256=file_sha256,
            label=label,
            registry=registry,
            settings=settings,
            executor=executor,
        )
    except Exception:
        wav_path.unlink(missing_ok=True)
        raise

    ready = (
        cal_session.clip_count >= settings.calibration_min_clips
        and cal_session.total_duration_s + 1e-6 >= settings.calibration_min_duration_s
    )
    return CalibrationClipResponse(
        clip_id=clip.id,
        session_id=cal_session.id,
        recording_id=clip.recording_id,
        duration_s=float(clip.duration_s),
        anomaly_score=float(clip.anomaly_score),
        session_clip_count=int(cal_session.clip_count),
        session_total_duration_s=float(cal_session.total_duration_s),
        ready_to_finalize=ready,
    )


@router.post(
    "/machines/{machine_id}/calibration/finalize",
    response_model=CalibrationFinalizeResponse,
)
async def finalize_calibration(
    machine_id: uuid.UUID,
    body: CalibrationFinalizeRequest,
    settings: APISettings = Depends(get_settings),
    registry: ModelRegistry = Depends(get_registry),
    session: AsyncSession = Depends(get_session),
) -> CalibrationFinalizeResponse:
    """Fit mean_std(1.5, 3.0) overlay thresholds on collected healthy calibration clips."""
    machine = await session.get(MachineORM, machine_id)
    if machine is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Machine {machine_id} not found.",
        )

    if body.session_id is not None:
        cal_session = await session.get(CalibrationSessionORM, body.session_id)
    else:
        stmt = (
            select(CalibrationSessionORM)
            .where(
                CalibrationSessionORM.machine_id == machine.id,
                CalibrationSessionORM.status == "open",
            )
            .order_by(CalibrationSessionORM.created_at.desc())
            .limit(1)
        )
        cal_session = (await session.execute(stmt)).scalar_one_or_none()

    if cal_session is None or cal_session.machine_id != machine.id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"No matching calibration session found for machine {machine_id}.",
        )

    cal = await finalize_calibration_session(
        session=session,
        cal_session=cal_session,
        machine=machine,
        registry=registry,
        settings=settings,
    )
    return CalibrationFinalizeResponse(
        machine_id=machine.id,
        session_id=cal_session.id,
        calibration=cal_to_summary(cal),
        calibration_status=machine.calibration_status,
    )


@router.post(
    "/machines/{machine_id}/calibration/rollback",
    response_model=CalibrationStatusResponse,
)
async def rollback_calibration(
    machine_id: uuid.UUID,
    session: AsyncSession = Depends(get_session),
) -> CalibrationStatusResponse:
    """Roll back the active on-site calibration overlay to the previous version or default."""
    machine = await session.get(MachineORM, machine_id)
    if machine is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Machine {machine_id} not found.",
        )
    restored = await rollback_machine_calibration(session=session, machine=machine)
    stmt = (
        select(MachineCalibrationORM)
        .where(MachineCalibrationORM.machine_id == machine.id)
        .order_by(MachineCalibrationORM.created_at.desc())
    )
    history = (await session.execute(stmt)).scalars().all()
    return CalibrationStatusResponse(
        machine_id=machine.id,
        calibration_status=machine.calibration_status,
        active_calibration=cal_to_summary(restored) if restored is not None else None,
        history=[cal_to_summary(row) for row in history],
    )


@router.get(
    "/machines/{machine_id}/calibration",
    response_model=CalibrationStatusResponse,
)
async def get_calibration_status(
    machine_id: uuid.UUID,
    session: AsyncSession = Depends(get_session),
) -> CalibrationStatusResponse:
    """Inspect active calibration overlay and history for a machine."""
    machine = await session.get(MachineORM, machine_id)
    if machine is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Machine {machine_id} not found.",
        )
    active = await get_active_calibration(session, machine.id)
    stmt = (
        select(MachineCalibrationORM)
        .where(MachineCalibrationORM.machine_id == machine.id)
        .order_by(MachineCalibrationORM.created_at.desc())
    )
    history = (await session.execute(stmt)).scalars().all()
    return CalibrationStatusResponse(
        machine_id=machine.id,
        calibration_status=machine.calibration_status,
        active_calibration=cal_to_summary(active) if active is not None else None,
        history=[cal_to_summary(row) for row in history],
    )


@router.get("/machines/{machine_id}/drift", response_model=DriftStatusResponse)
async def get_machine_drift(
    machine_id: uuid.UUID,
    settings: APISettings = Depends(get_settings),
    registry: ModelRegistry = Depends(get_registry),
    session: AsyncSession = Depends(get_session),
) -> DriftStatusResponse:
    """Inspect rolling anomaly score drift vs calibration baseline."""
    machine = await session.get(MachineORM, machine_id)
    if machine is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Machine {machine_id} not found.",
        )
    result = await compute_machine_drift(
        session=session,
        machine=machine,
        registry=registry,
        settings=settings,
    )
    return DriftStatusResponse(**result)
