"""Shared FastAPI dependencies and ORM-to-schema serializers."""

from __future__ import annotations

from collections.abc import AsyncIterator
from concurrent.futures import ThreadPoolExecutor

from fastapi import Depends, Header, Request
from sqlalchemy.ext.asyncio import AsyncSession

from sunoguard_api.config import APISettings
from sunoguard_api.metrics import APIMetrics
from sunoguard_api.models_orm import MachineCalibrationORM, MachineORM
from sunoguard_api.models_registry import ModelRegistry
from sunoguard_api.schemas import CalibrationSummary, MachineResponse
from sunoguard_api.security import SlidingWindowRateLimiter, client_identifier, verify_api_key


def get_settings(request: Request) -> APISettings:
    return request.app.state.settings  # type: ignore[no-any-return]


def get_registry(request: Request) -> ModelRegistry:
    return request.app.state.registry  # type: ignore[no-any-return]


def get_executor(request: Request) -> ThreadPoolExecutor:
    return request.app.state.executor  # type: ignore[no-any-return]


def get_metrics(request: Request) -> APIMetrics:
    return request.app.state.metrics  # type: ignore[no-any-return]


def get_rate_limiter(request: Request) -> SlidingWindowRateLimiter:
    return request.app.state.rate_limiter  # type: ignore[no-any-return]


async def get_session(request: Request) -> AsyncIterator[AsyncSession]:
    sessionmaker = request.app.state.sessionmaker
    async with sessionmaker() as session:
        try:
            yield session
            await session.commit()
        except Exception:
            await session.rollback()
            raise


def require_auth(
    request: Request,
    settings: APISettings = Depends(get_settings),
    limiter: SlidingWindowRateLimiter = Depends(get_rate_limiter),
    x_api_key: str | None = Header(default=None, alias="X-API-Key"),
) -> str:
    """Enforce API-key auth and per-client sliding-window rate limit."""
    key = verify_api_key(settings=settings, x_api_key=x_api_key)
    limiter.check(client_identifier(request, key))
    return key


def cal_to_summary(cal: MachineCalibrationORM) -> CalibrationSummary:
    return CalibrationSummary(
        calibration_id=cal.id,
        method=cal.method,
        baseline_mean=float(cal.baseline_mean),
        baseline_std=float(cal.baseline_std),
        baseline_median=float(cal.baseline_median),
        warning_threshold=float(cal.warning_threshold),
        critical_threshold=float(cal.critical_threshold),
        clip_count=int(cal.clip_count),
        total_duration_s=float(cal.total_duration_s),
        device_metadata=dict(cal.device_metadata or {}),
        created_at=cal.created_at,
    )


def machine_to_response(
    machine: MachineORM,
    active_cal: MachineCalibrationORM | None = None,
) -> MachineResponse:
    return MachineResponse(
        id=machine.id,
        name=machine.name,
        machine_type=machine.machine_type,
        machine_model_id=machine.machine_model_id,
        location=machine.location,
        facility_name=machine.facility_name,
        metadata=dict(machine.metadata_json or {}),
        calibration_status=machine.calibration_status,
        consecutive_anomalous_count=int(machine.consecutive_anomalous_count),
        active_calibration=cal_to_summary(active_cal) if active_cal is not None else None,
        created_at=machine.created_at,
        updated_at=machine.updated_at,
    )
