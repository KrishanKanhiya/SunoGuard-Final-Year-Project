"""Environment-driven Pydantic v2 configuration for the SunoGuard FastAPI service."""

from __future__ import annotations

from pathlib import Path
from typing import Annotated

from pydantic import Field, field_validator, model_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict


def _default_release_dir() -> Path:
    local = Path("artifacts/release/v1.0.0")
    if local.exists():
        return local
    sibling = (
        Path(__file__).resolve().parents[2]
        / "sunoguard-ml"
        / "artifacts"
        / "release"
        / "v1.0.0"
    )
    return sibling if sibling.exists() else local


def _default_extra_release_dirs() -> list[Path]:
    candidates = [
        Path("artifacts/release/v1.1.0-pump"),
        Path(__file__).resolve().parents[2]
        / "sunoguard-ml"
        / "artifacts"
        / "release"
        / "v1.1.0-pump",
    ]
    for p in candidates:
        if p.exists():
            return [p]
    return []


class APISettings(BaseSettings):
    """Configuration loaded from environment variables (prefix: ``SUNOGUARD_``)."""

    model_config = SettingsConfigDict(
        env_prefix="SUNOGUARD_",
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "SunoGuard AI API"
    app_version: str = "1.0.0"
    environment: str = "development"

    # Security & transport
    api_keys: Annotated[list[str], NoDecode] = Field(default_factory=lambda: ["dev-local-api-key"])
    cors_origins: Annotated[list[str], NoDecode] = Field(
        default_factory=lambda: [
            "http://localhost:3000",
            "http://localhost:5173",
            "http://127.0.0.1:5173",
            "http://localhost:4173",
            "http://localhost:8000",
        ]
    )
    rate_limit_requests: int = Field(default=120, ge=1)
    rate_limit_window_s: int = Field(default=60, ge=1)

    # Storage & Database
    database_url: str = "postgresql+asyncpg://sunoguard:sunoguard@localhost:5432/sunoguard"
    release_dir: Path = Field(default_factory=_default_release_dir)
    extra_release_dirs: Annotated[list[Path], NoDecode] = Field(
        default_factory=_default_extra_release_dirs
    )
    fallback_release_dir: Path | None = None
    upload_dir: Path = Path("artifacts/api_uploads")
    plots_dir: Path = Path("reports/api_predictions")
    verify_release_checksums: bool = True

    # Inference limits & options
    use_onnx: bool = True
    generate_plots: bool = False
    allow_type_fallback: bool = False
    max_upload_bytes: int = Field(default=15 * 1024 * 1024, gt=0)
    max_duration_s: float = Field(default=120.0, gt=0.0)
    inference_workers: int = Field(default=2, ge=1, le=16)

    # Alerting & calibration policy
    alert_debounce_count: int = Field(default=2, ge=1)
    allow_uncalibrated_alerts: bool = False
    calibration_min_duration_s: float = Field(default=180.0, gt=0.0)
    calibration_max_duration_s: float = Field(default=300.0, gt=0.0)
    calibration_min_clips: int = Field(default=1, ge=1)

    # Drift monitoring
    drift_window_size: int = Field(default=20, ge=3)
    drift_z_threshold: float = Field(default=2.0, gt=0.0)

    @field_validator("extra_release_dirs", mode="before")
    @classmethod
    def _split_extra_release_dirs(cls, v: object) -> list[Path]:
        if isinstance(v, list):
            return [Path(str(x).strip()) for x in v if str(x).strip()]
        if isinstance(v, str):
            raw = v.strip()
            if not raw:
                return []
            if raw.startswith("["):
                import json

                parsed = json.loads(raw)
                return [Path(str(x).strip()) for x in parsed if str(x).strip()]
            return [Path(part.strip()) for part in raw.split(",") if part.strip()]
        return []

    @field_validator("api_keys", "cors_origins", mode="before")
    @classmethod
    def _split_csv_or_list(cls, v: object) -> list[str]:
        if isinstance(v, list):
            return [str(x).strip() for x in v if str(x).strip()]
        if isinstance(v, str):
            raw = v.strip()
            if raw.startswith("["):
                import json

                parsed = json.loads(raw)
                return [str(x).strip() for x in parsed if str(x).strip()]
            return [part.strip() for part in raw.split(",") if part.strip()]
        return []

    @model_validator(mode="after")
    def _validate_production_cors(self) -> APISettings:
        if self.environment.strip().lower() == "production" and "*" in self.cors_origins:
            raise ValueError(
                "Wildcard CORS origin '*' is forbidden when environment is production."
            )
        return self
