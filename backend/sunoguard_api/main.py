"""FastAPI application factory, lifespan preloading, middleware, and error mapping."""

from __future__ import annotations

import logging
import time
import uuid
from collections.abc import AsyncIterator, Awaitable, Callable
from concurrent.futures import ThreadPoolExecutor
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request, Response, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from sunoguard.features.extractor import AudioValidationError
from sunoguard_api.config import APISettings
from sunoguard_api.db import create_engine_and_sessionmaker
from sunoguard_api.metrics import APIMetrics
from sunoguard_api.models_registry import ModelRegistry
from sunoguard_api.routers import alerts, analyze, calibration, health, machines, models
from sunoguard_api.security import SlidingWindowRateLimiter

logger = logging.getLogger("sunoguard_api")


def create_app(settings: APISettings | None = None) -> FastAPI:
    """Construct configured FastAPI app with preloaded ONNX/TorchScript bundles."""
    cfg = settings or APISettings()

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        cfg.upload_dir.mkdir(parents=True, exist_ok=True)
        cfg.plots_dir.mkdir(parents=True, exist_ok=True)

        engine, sessionmaker = create_engine_and_sessionmaker(cfg.database_url)
        registry = ModelRegistry()
        registry.load_release(
            cfg.release_dir,
            use_onnx=cfg.use_onnx,
            verify_checksums=cfg.verify_release_checksums,
            fallback_dir=cfg.fallback_release_dir,
            extra_release_dirs=cfg.extra_release_dirs,
        )
        executor = ThreadPoolExecutor(
            max_workers=cfg.inference_workers,
            thread_name_prefix="sunoguard-infer",
        )
        metrics = APIMetrics()
        metrics.set_models_loaded(registry.count)

        app.state.settings = cfg
        app.state.engine = engine
        app.state.sessionmaker = sessionmaker
        app.state.registry = registry
        app.state.executor = executor
        app.state.metrics = metrics
        app.state.rate_limiter = SlidingWindowRateLimiter(
            max_requests=cfg.rate_limit_requests,
            window_seconds=cfg.rate_limit_window_s,
        )
        try:
            yield
        finally:
            executor.shutdown(wait=True, cancel_futures=False)
            await engine.dispose()

    app = FastAPI(
        title=cfg.app_name,
        version=cfg.app_version,
        description="Unsupervised industrial machine acoustic anomaly detection API.",
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=cfg.cors_origins,
        allow_credentials=False,
        allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["X-API-Key", "X-Request-ID", "Content-Type"],
    )

    @app.middleware("http")
    async def request_context_middleware(
        request: Request,
        call_next: Callable[[Request], Awaitable[Response]],
    ) -> Response:
        req_id = request.headers.get("X-Request-ID") or uuid.uuid4().hex
        t0 = time.perf_counter()
        response = await call_next(request)
        elapsed_ms = (time.perf_counter() - t0) * 1000.0
        response.headers["X-Request-ID"] = req_id
        metrics: APIMetrics | None = getattr(request.app.state, "metrics", None)
        if metrics is not None:
            metrics.record_request(request.method, request.url.path, response.status_code)
        logger.info(
            "req_id=%s method=%s path=%s status=%d latency_ms=%.2f",
            req_id,
            request.method,
            request.url.path,
            response.status_code,
            elapsed_ms,
        )
        return response

    @app.exception_handler(AudioValidationError)
    async def audio_validation_handler(
        _request: Request,
        exc: AudioValidationError,
    ) -> JSONResponse:
        return JSONResponse(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            content={"detail": str(exc), "error_type": type(exc).__name__},
        )

    @app.exception_handler(FileNotFoundError)
    async def not_found_handler(_request: Request, exc: FileNotFoundError) -> JSONResponse:
        return JSONResponse(
            status_code=status.HTTP_404_NOT_FOUND,
            content={"detail": str(exc)},
        )

    @app.exception_handler(ValueError)
    async def value_error_handler(_request: Request, exc: ValueError) -> JSONResponse:
        return JSONResponse(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            content={"detail": str(exc)},
        )

    @app.exception_handler(Exception)
    async def unhandled_exception_handler(
        request: Request,
        exc: Exception,
    ) -> JSONResponse:
        logger.exception("Unhandled error on %s %s: %s", request.method, request.url.path, exc)
        return JSONResponse(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            content={"detail": "Internal server error."},
        )

    app.include_router(health.router)
    app.include_router(models.router)
    app.include_router(machines.router)
    app.include_router(analyze.router)
    app.include_router(alerts.router)
    app.include_router(calibration.router)
    return app


def get_app() -> FastAPI:
    """ASGI factory entrypoint for `uvicorn sunoguard_api.main:get_app --factory`."""
    return create_app()
