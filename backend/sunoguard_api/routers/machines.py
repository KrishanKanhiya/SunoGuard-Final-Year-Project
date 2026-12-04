"""Machine registry and analysis history routes."""

from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from sunoguard_api.deps import get_session, machine_to_response, require_auth
from sunoguard_api.models_orm import AnalysisORM, MachineORM, ModelVersionORM
from sunoguard_api.schemas import (
    HistoryItem,
    HistoryResponse,
    MachineCreateRequest,
    MachineResponse,
    MachineUpdateRequest,
)
from sunoguard_api.services.inference import get_active_calibration

router = APIRouter(prefix="/v1", tags=["machines"], dependencies=[Depends(require_auth)])


@router.post("/machines", response_model=MachineResponse, status_code=status.HTTP_201_CREATED)
async def create_machine(
    body: MachineCreateRequest,
    session: AsyncSession = Depends(get_session),
) -> MachineResponse:
    """Register a monitored industrial machine."""
    row = MachineORM(
        name=body.name,
        machine_type=body.machine_type,
        machine_model_id=body.machine_model_id,
        location=body.location,
        facility_name=body.facility_name,
        metadata_json=body.metadata,
        calibration_status="uncalibrated",
        consecutive_anomalous_count=0,
    )
    session.add(row)
    await session.flush()
    await session.refresh(row)
    return machine_to_response(row, None)


@router.get("/machines", response_model=list[MachineResponse])
async def list_machines(
    limit: int = Query(default=100, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    session: AsyncSession = Depends(get_session),
) -> list[MachineResponse]:
    """List registered machines and their active calibration overlay."""
    stmt = (
        select(MachineORM)
        .order_by(MachineORM.created_at.desc())
        .limit(limit)
        .offset(offset)
    )
    rows = (await session.execute(stmt)).scalars().all()
    results: list[MachineResponse] = []
    for row in rows:
        active_cal = await get_active_calibration(session, row.id)
        results.append(machine_to_response(row, active_cal))
    return results


@router.get("/machines/{machine_id}", response_model=MachineResponse)
async def get_machine(
    machine_id: uuid.UUID,
    session: AsyncSession = Depends(get_session),
) -> MachineResponse:
    """Fetch machine details and active calibration overlay."""
    machine = await session.get(MachineORM, machine_id)
    if machine is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Machine {machine_id} not found.",
        )
    active_cal = await get_active_calibration(session, machine.id)
    return machine_to_response(machine, active_cal)


@router.patch("/machines/{machine_id}", response_model=MachineResponse)
async def update_machine(
    machine_id: uuid.UUID,
    body: MachineUpdateRequest,
    session: AsyncSession = Depends(get_session),
) -> MachineResponse:
    """Update editable metadata fields on a registered machine."""
    machine = await session.get(MachineORM, machine_id)
    if machine is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Machine {machine_id} not found.",
        )
    if body.name is not None:
        machine.name = body.name
    if body.location is not None:
        machine.location = body.location
    if body.facility_name is not None:
        machine.facility_name = body.facility_name
    if body.metadata is not None:
        machine.metadata_json = body.metadata
    await session.flush()
    await session.refresh(machine)
    active_cal = await get_active_calibration(session, machine.id)
    return machine_to_response(machine, active_cal)


@router.delete("/machines/{machine_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_machine(
    machine_id: uuid.UUID,
    session: AsyncSession = Depends(get_session),
) -> None:
    """Delete a registered machine and cascade recordings, analyses, and alerts."""
    machine = await session.get(MachineORM, machine_id)
    if machine is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Machine {machine_id} not found.",
        )
    await session.delete(machine)
    await session.flush()


@router.get("/machines/{machine_id}/history", response_model=HistoryResponse)
async def get_machine_history(
    machine_id: uuid.UUID,
    limit: int = Query(default=50, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    session: AsyncSession = Depends(get_session),
) -> HistoryResponse:
    """List paginated analysis history for a registered machine."""
    machine = await session.get(MachineORM, machine_id)
    if machine is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Machine {machine_id} not found.",
        )

    total_stmt = select(func.count()).select_from(AnalysisORM).where(
        AnalysisORM.machine_id == machine_id
    )
    total = int((await session.execute(total_stmt)).scalar_one())

    stmt = (
        select(AnalysisORM, ModelVersionORM.version_tag)
        .join(ModelVersionORM, AnalysisORM.model_version_id == ModelVersionORM.id)
        .where(AnalysisORM.machine_id == machine_id)
        .order_by(AnalysisORM.created_at.desc())
        .limit(limit)
        .offset(offset)
    )
    rows = (await session.execute(stmt)).all()
    items = [
        HistoryItem(
            id=analysis.id,
            recording_id=analysis.recording_id,
            model_version=version_tag,
            anomaly_score=float(analysis.anomaly_score),
            health_score=float(analysis.health_score),
            status=analysis.status,
            calibration_state=analysis.calibration_state,
            confidence=analysis.confidence,
            latency_ms=float(analysis.latency_ms),
            created_at=analysis.created_at,
        )
        for analysis, version_tag in rows
    ]
    return HistoryResponse(
        machine_id=machine_id,
        total=total,
        limit=limit,
        offset=offset,
        items=items,
    )
