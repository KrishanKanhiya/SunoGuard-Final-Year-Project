"""Pydantic v2 request and response schemas for SunoGuard API."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field


class HealthResponse(BaseModel):
    status: Literal["ok"] = "ok"
    app_version: str


class ReadyResponse(BaseModel):
    status: Literal["ready", "not_ready"]
    models_loaded: int
    release_version: str
    db_reachable: bool
    checksums_verified_count: int


class ModelInfoResponse(BaseModel):
    version_tag: str
    release_version: str
    scope: str
    machine_type: str
    machine_id: str
    granularity: str
    model_type: str
    warning_threshold: float
    critical_threshold: float
    baseline_median: float
    n_val_clips: int
    weak_scope_flags: list[str]


class MachineCreateRequest(BaseModel):
    name: str = Field(min_length=1, max_length=128)
    machine_type: Literal["valve", "pump", "fan", "slider"]
    machine_model_id: str = Field(default="id_00", min_length=1, max_length=32)
    location: str | None = Field(default=None, max_length=256)
    facility_name: str | None = Field(default=None, max_length=256)
    metadata: dict[str, Any] = Field(default_factory=dict)


class MachineUpdateRequest(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=128)
    location: str | None = Field(default=None, max_length=256)
    facility_name: str | None = Field(default=None, max_length=256)
    metadata: dict[str, Any] | None = None


class CalibrationSummary(BaseModel):
    calibration_id: uuid.UUID
    method: str
    baseline_mean: float
    baseline_std: float
    baseline_median: float
    warning_threshold: float
    critical_threshold: float
    clip_count: int
    total_duration_s: float
    device_metadata: dict[str, Any]
    created_at: datetime


class MachineResponse(BaseModel):
    id: uuid.UUID
    name: str
    machine_type: str
    machine_model_id: str
    location: str | None
    facility_name: str | None
    metadata: dict[str, Any]
    calibration_status: str
    consecutive_anomalous_count: int
    active_calibration: CalibrationSummary | None = None
    created_at: datetime
    updated_at: datetime


class AnalyzeResponse(BaseModel):
    analysis_id: uuid.UUID
    recording_id: uuid.UUID
    machine_id: uuid.UUID
    machine_type: str
    machine_model_id: str
    model_version: str
    anomaly_score: float
    health_score: float
    status: Literal["Healthy", "Warning", "Critical"]
    warning_threshold: float
    critical_threshold: float
    calibration_state: str
    confidence: str
    alert_raised: bool
    alert_id: uuid.UUID | None = None
    duration_s: float
    n_chunks: int
    latency_ms: float
    per_frame_errors: list[float] = Field(default_factory=list)
    recording_name: str | None = None
    created_at: datetime


class AnalysisDetailResponse(BaseModel):
    id: uuid.UUID
    recording_id: uuid.UUID
    machine_id: uuid.UUID
    machine_name: str
    machine_type: str
    machine_model_id: str
    recording_name: str | None = None
    model_version: str
    anomaly_score: float
    health_score: float
    status: Literal["Healthy", "Warning", "Critical"]
    warning_threshold: float
    critical_threshold: float
    calibration_state: str
    confidence: str
    duration_s: float
    latency_ms: float
    per_frame_errors: list[float] = Field(default_factory=list)
    created_at: datetime


class HistoryItem(BaseModel):
    id: uuid.UUID
    recording_id: uuid.UUID
    model_version: str
    anomaly_score: float
    health_score: float
    status: str
    calibration_state: str
    confidence: str
    latency_ms: float
    created_at: datetime


class HistoryResponse(BaseModel):
    machine_id: uuid.UUID
    total: int
    limit: int
    offset: int
    items: list[HistoryItem]


class AlertResponse(BaseModel):
    id: uuid.UUID
    machine_id: uuid.UUID
    analysis_id: uuid.UUID
    severity: Literal["Warning", "Critical"]
    message: str
    acknowledged: bool
    acknowledged_by: str | None
    acknowledged_at: datetime | None
    created_at: datetime


class AlertAckRequest(BaseModel):
    acknowledged_by: str = Field(min_length=1, max_length=128)


class CalibrationStartRequest(BaseModel):
    device_metadata: dict[str, Any] = Field(default_factory=dict)


class CalibrationStartResponse(BaseModel):
    session_id: uuid.UUID
    machine_id: uuid.UUID
    status: str
    min_duration_s: float
    max_duration_s: float
    device_metadata: dict[str, Any]
    created_at: datetime


class CalibrationClipResponse(BaseModel):
    clip_id: uuid.UUID
    session_id: uuid.UUID
    recording_id: uuid.UUID
    duration_s: float
    anomaly_score: float
    session_clip_count: int
    session_total_duration_s: float
    ready_to_finalize: bool


class CalibrationFinalizeRequest(BaseModel):
    session_id: uuid.UUID | None = None


class CalibrationFinalizeResponse(BaseModel):
    machine_id: uuid.UUID
    session_id: uuid.UUID
    calibration: CalibrationSummary
    calibration_status: str


class CalibrationStatusResponse(BaseModel):
    machine_id: uuid.UUID
    calibration_status: str
    active_calibration: CalibrationSummary | None
    history: list[CalibrationSummary]


class DriftStatusResponse(BaseModel):
    machine_id: uuid.UUID
    drift_detected: bool
    recommended_recalibration: bool
    reason: str
    sample_count: int
    rolling_mean: float | None
    rolling_std: float | None
    baseline_mean: float
    baseline_std: float
    z_score: float | None
