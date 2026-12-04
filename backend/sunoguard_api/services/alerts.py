"""Debounced alert transition logic respecting machine calibration state."""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from sunoguard_api.config import APISettings
from sunoguard_api.models_orm import AlertORM, AnalysisORM, MachineORM


async def evaluate_and_create_alert(
    *,
    session: AsyncSession,
    machine: MachineORM,
    analysis: AnalysisORM,
    settings: APISettings,
) -> AlertORM | None:
    """Create a debounced AlertORM on Warning/Critical transition when policy allows."""
    if analysis.status == "Healthy":
        machine.consecutive_anomalous_count = 0
        await session.flush()
        return None

    machine.consecutive_anomalous_count += 1
    can_alert = (
        machine.calibration_status == "calibrated" or settings.allow_uncalibrated_alerts
    )
    if not can_alert:
        await session.flush()
        return None

    if machine.consecutive_anomalous_count < settings.alert_debounce_count:
        await session.flush()
        return None

    # Deduplicate: raise only on reaching debounce threshold or escalating severity
    # when an unacknowledged Warning alert exists.
    stmt = (
        select(AlertORM)
        .where(
            AlertORM.machine_id == machine.id,
            AlertORM.acknowledged.is_(False),
        )
        .order_by(AlertORM.created_at.desc())
        .limit(1)
    )
    latest_unacked = (await session.execute(stmt)).scalar_one_or_none()
    if latest_unacked is not None:
        if latest_unacked.severity == analysis.status:
            await session.flush()
            return None
        if latest_unacked.severity == "Critical" and analysis.status == "Warning":
            await session.flush()
            return None

    alert = AlertORM(
        machine_id=machine.id,
        analysis_id=analysis.id,
        severity=analysis.status,
        message=(
            f"Machine '{machine.name}' ({machine.machine_type}/{machine.machine_model_id}) "
            f"triggered {analysis.status} after {machine.consecutive_anomalous_count} "
            f"consecutive anomalous clips (score={analysis.anomaly_score:.4f}, "
            f"health={analysis.health_score:.1f})."
        ),
    )
    session.add(alert)
    await session.flush()
    return alert
