"""Liveness, readiness, and Prometheus metrics routes."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Request, Response, status
from fastapi.responses import JSONResponse, PlainTextResponse

from sunoguard_api.config import APISettings
from sunoguard_api.db import check_db_reachable
from sunoguard_api.deps import get_metrics, get_registry, get_settings
from sunoguard_api.metrics import APIMetrics
from sunoguard_api.models_registry import ModelRegistry
from sunoguard_api.schemas import HealthResponse, ReadyResponse

router = APIRouter(tags=["health"])


@router.get("/v1/health", response_model=HealthResponse)
async def health_check(settings: APISettings = Depends(get_settings)) -> HealthResponse:
    """Process liveness endpoint."""
    return HealthResponse(status="ok", app_version=settings.app_version)


@router.get(
    "/v1/ready",
    response_model=ReadyResponse,
    responses={503: {"model": ReadyResponse}},
)
async def readiness_check(
    request: Request,
    registry: ModelRegistry = Depends(get_registry),
) -> Response:
    """Readiness probe verifying DB reachability and preloaded model bundles."""
    db_ok = await check_db_reachable(request.app.state.sessionmaker)
    models_ok = registry.is_loaded
    payload = ReadyResponse(
        status="ready" if (db_ok and models_ok) else "not_ready",
        models_loaded=registry.count,
        release_version=registry.release_version,
        db_reachable=db_ok,
        checksums_verified_count=registry.checksums_verified_count,
    )
    code = status.HTTP_200_OK if (db_ok and models_ok) else status.HTTP_503_SERVICE_UNAVAILABLE
    return JSONResponse(status_code=code, content=payload.model_dump())


@router.get("/metrics", response_class=PlainTextResponse)
async def prometheus_metrics(metrics: APIMetrics = Depends(get_metrics)) -> PlainTextResponse:
    """Expose Prometheus text-format operational metrics."""
    return PlainTextResponse(
        content=metrics.render_prometheus(),
        media_type="text/plain; version=0.0.4",
    )
