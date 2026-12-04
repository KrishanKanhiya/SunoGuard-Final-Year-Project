"""Alert listing and acknowledgement routes."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from sunoguard_api.deps import get_session, require_auth
from sunoguard_api.models_orm import AlertORM
from sunoguard_api.schemas import AlertAckRequest, AlertResponse

router = APIRouter(prefix="/v1", tags=["alerts"], dependencies=[Depends(require_auth)])


@router.get("/alerts", response_model=list[AlertResponse])
async def list_alerts(
    acknowledged: bool | None = Query(default=None),
    machine_id: uuid.UUID | None = Query(default=None),
    limit: int = Query(default=100, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    session: AsyncSession = Depends(get_session),
) -> list[AlertResponse]:
    """List raised alerts with optional acknowledgment and machine filters."""
    stmt = select(AlertORM)
    if acknowledged is not None:
        stmt = stmt.where(AlertORM.acknowledged.is_(acknowledged))
    if machine_id is not None:
        stmt = stmt.where(AlertORM.machine_id == machine_id)
    stmt = stmt.order_by(AlertORM.created_at.desc()).limit(limit).offset(offset)
    rows = (await session.execute(stmt)).scalars().all()
    return [
        AlertResponse(
            id=row.id,
            machine_id=row.machine_id,
            analysis_id=row.analysis_id,
            severity=row.severity,
            message=row.message,
            acknowledged=bool(row.acknowledged),
            acknowledged_by=row.acknowledged_by,
            acknowledged_at=row.acknowledged_at,
            created_at=row.created_at,
        )
        for row in rows
    ]


@router.post("/alerts/{alert_id}/ack", response_model=AlertResponse)
async def acknowledge_alert(
    alert_id: uuid.UUID,
    body: AlertAckRequest,
    session: AsyncSession = Depends(get_session),
) -> AlertResponse:
    """Mark an alert as acknowledged by an operator."""
    alert = await session.get(AlertORM, alert_id)
    if alert is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Alert {alert_id} not found.",
        )
    alert.acknowledged = True
    alert.acknowledged_by = body.acknowledged_by
    alert.acknowledged_at = datetime.now(tz=UTC)
    await session.flush()
    return AlertResponse(
        id=alert.id,
        machine_id=alert.machine_id,
        analysis_id=alert.analysis_id,
        severity=alert.severity,
        message=alert.message,
        acknowledged=bool(alert.acknowledged),
        acknowledged_by=alert.acknowledged_by,
        acknowledged_at=alert.acknowledged_at,
        created_at=alert.created_at,
    )
