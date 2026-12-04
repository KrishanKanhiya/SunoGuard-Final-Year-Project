"""Add per-machine calibration sessions/overlays and alert debounce state.

Revision ID: 0002_calibration_and_alert_state
Revises: 0001_initial_schema
Create Date: 2026-12-03
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0002_calibration_and_alert_state"
down_revision: str | Sequence[str] | None = "0001_initial_schema"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _json_type() -> sa.JSON:
    from sqlalchemy.dialects.postgresql import JSONB

    return sa.JSON().with_variant(JSONB(), "postgresql")


def upgrade() -> None:
    jtype = _json_type()

    op.add_column(
        "machines",
        sa.Column(
            "calibration_status",
            sa.String(32),
            nullable=False,
            server_default="uncalibrated",
        ),
    )
    op.add_column(
        "machines",
        sa.Column(
            "consecutive_anomalous_count",
            sa.Integer(),
            nullable=False,
            server_default="0",
        ),
    )

    op.add_column(
        "analyses",
        sa.Column(
            "calibration_state",
            sa.String(32),
            nullable=False,
            server_default="uncalibrated",
        ),
    )
    op.add_column(
        "analyses",
        sa.Column(
            "confidence",
            sa.String(32),
            nullable=False,
            server_default="standard",
        ),
    )

    op.create_table(
        "calibration_sessions",
        sa.Column("id", sa.Uuid(as_uuid=True), primary_key=True),
        sa.Column(
            "machine_id",
            sa.Uuid(as_uuid=True),
            sa.ForeignKey("machines.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("status", sa.String(24), nullable=False, server_default="open"),
        sa.Column("device_metadata", jtype, nullable=False),
        sa.Column("total_duration_s", sa.Float(), nullable=False, server_default="0.0"),
        sa.Column("clip_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.Column("finalized_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index(
        "idx_cal_sessions_machine", "calibration_sessions", ["machine_id", "created_at"]
    )

    op.create_table(
        "calibration_clips",
        sa.Column("id", sa.Uuid(as_uuid=True), primary_key=True),
        sa.Column(
            "session_id",
            sa.Uuid(as_uuid=True),
            sa.ForeignKey("calibration_sessions.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "machine_id",
            sa.Uuid(as_uuid=True),
            sa.ForeignKey("machines.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "recording_id",
            sa.Uuid(as_uuid=True),
            sa.ForeignKey("recordings.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("label", sa.String(24), nullable=False, server_default="healthy"),
        sa.Column("duration_s", sa.Float(), nullable=False),
        sa.Column("anomaly_score", sa.Float(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
    )

    op.create_table(
        "machine_calibrations",
        sa.Column("id", sa.Uuid(as_uuid=True), primary_key=True),
        sa.Column(
            "machine_id",
            sa.Uuid(as_uuid=True),
            sa.ForeignKey("machines.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "session_id",
            sa.Uuid(as_uuid=True),
            sa.ForeignKey("calibration_sessions.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("model_version_tag", sa.String(128), nullable=False),
        sa.Column("method", sa.String(32), nullable=False, server_default="mean_std"),
        sa.Column("baseline_mean", sa.Float(), nullable=False),
        sa.Column("baseline_std", sa.Float(), nullable=False),
        sa.Column("baseline_median", sa.Float(), nullable=False),
        sa.Column("warning_threshold", sa.Float(), nullable=False),
        sa.Column("critical_threshold", sa.Float(), nullable=False),
        sa.Column("clip_count", sa.Integer(), nullable=False),
        sa.Column("total_duration_s", sa.Float(), nullable=False),
        sa.Column("device_metadata", jtype, nullable=False),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("previous_calibration_id", sa.Uuid(as_uuid=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
    )
    op.create_index(
        "idx_machine_calibrations_active",
        "machine_calibrations",
        ["machine_id", "is_active"],
    )
    op.create_index(
        "idx_machine_calibrations_created",
        "machine_calibrations",
        ["machine_id", "created_at"],
    )


def downgrade() -> None:
    op.drop_table("machine_calibrations")
    op.drop_table("calibration_clips")
    op.drop_table("calibration_sessions")
    op.drop_column("analyses", "confidence")
    op.drop_column("analyses", "calibration_state")
    op.drop_column("machines", "consecutive_anomalous_count")
    op.drop_column("machines", "calibration_status")
