"""Initial SunoGuard schema matching src/sunoguard/inference/schema.sql.

Revision ID: 0001_initial_schema
Revises:
Create Date: 2026-12-03
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0001_initial_schema"
down_revision: str | Sequence[str] | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _json_type() -> sa.JSON:
    from sqlalchemy.dialects.postgresql import JSONB

    return sa.JSON().with_variant(JSONB(), "postgresql")


def upgrade() -> None:
    bind = op.get_bind()
    if bind is not None and bind.dialect.name == "postgresql":
        op.execute('CREATE EXTENSION IF NOT EXISTS "pgcrypto"')

    jtype = _json_type()

    op.create_table(
        "machines",
        sa.Column("id", sa.Uuid(as_uuid=True), primary_key=True),
        sa.Column("name", sa.String(128), nullable=False),
        sa.Column("machine_type", sa.String(32), nullable=False),
        sa.Column("machine_model_id", sa.String(32), nullable=False, server_default="id_00"),
        sa.Column("location", sa.String(256), nullable=True),
        sa.Column("facility_name", sa.String(256), nullable=True),
        sa.Column("metadata", jtype, nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.CheckConstraint(
            "machine_type IN ('valve', 'pump', 'fan', 'slider')",
            name="ck_machines_type",
        ),
    )
    op.create_index("idx_machines_type", "machines", ["machine_type"])

    op.create_table(
        "model_versions",
        sa.Column("id", sa.Uuid(as_uuid=True), primary_key=True),
        sa.Column("version_tag", sa.String(128), nullable=False, unique=True),
        sa.Column("machine_type", sa.String(32), nullable=False),
        sa.Column("machine_id", sa.String(32), nullable=False, server_default="all"),
        sa.Column("model_type", sa.String(64), nullable=False),
        sa.Column("artifact_uri", sa.Text(), nullable=False),
        sa.Column("model_card", jtype, nullable=False),
        sa.Column("warning_threshold", sa.Float(), nullable=False),
        sa.Column("critical_threshold", sa.Float(), nullable=False),
        sa.Column("roc_auc", sa.Float(), nullable=True),
        sa.Column("partial_auc", sa.Float(), nullable=True),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column(
            "trained_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
    )
    op.create_index(
        "idx_model_versions_active",
        "model_versions",
        ["machine_type", "machine_id", "is_active"],
    )

    op.create_table(
        "recordings",
        sa.Column("id", sa.Uuid(as_uuid=True), primary_key=True),
        sa.Column(
            "machine_id",
            sa.Uuid(as_uuid=True),
            sa.ForeignKey("machines.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("storage_uri", sa.Text(), nullable=False),
        sa.Column("file_sha256", sa.String(64), nullable=False),
        sa.Column("original_sr", sa.Integer(), nullable=False),
        sa.Column("n_channels", sa.Integer(), nullable=False),
        sa.Column("duration_s", sa.Float(), nullable=False),
        sa.Column("device_info", jtype, nullable=False),
        sa.Column(
            "recorded_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.Column(
            "uploaded_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
    )
    op.create_index("idx_recordings_machine_time", "recordings", ["machine_id", "recorded_at"])

    op.create_table(
        "analyses",
        sa.Column("id", sa.Uuid(as_uuid=True), primary_key=True),
        sa.Column(
            "recording_id",
            sa.Uuid(as_uuid=True),
            sa.ForeignKey("recordings.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "machine_id",
            sa.Uuid(as_uuid=True),
            sa.ForeignKey("machines.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "model_version_id",
            sa.Uuid(as_uuid=True),
            sa.ForeignKey("model_versions.id"),
            nullable=False,
        ),
        sa.Column("anomaly_score", sa.Float(), nullable=False),
        sa.Column("health_score", sa.Float(), nullable=False),
        sa.Column("status", sa.String(16), nullable=False),
        sa.Column("per_frame_errors", jtype, nullable=False),
        sa.Column("spectrogram_uri", sa.Text(), nullable=True),
        sa.Column("heatmap_uri", sa.Text(), nullable=True),
        sa.Column("waveform_uri", sa.Text(), nullable=True),
        sa.Column("latency_ms", sa.Float(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.CheckConstraint("health_score >= 0 AND health_score <= 100", name="ck_analyses_health"),
        sa.CheckConstraint(
            "status IN ('Healthy', 'Warning', 'Critical')", name="ck_analyses_status"
        ),
    )
    op.create_index("idx_analyses_machine_created", "analyses", ["machine_id", "created_at"])
    op.create_index("idx_analyses_status", "analyses", ["status"])

    op.create_table(
        "alerts",
        sa.Column("id", sa.Uuid(as_uuid=True), primary_key=True),
        sa.Column(
            "machine_id",
            sa.Uuid(as_uuid=True),
            sa.ForeignKey("machines.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "analysis_id",
            sa.Uuid(as_uuid=True),
            sa.ForeignKey("analyses.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("severity", sa.String(16), nullable=False),
        sa.Column("message", sa.Text(), nullable=False),
        sa.Column("acknowledged", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("acknowledged_by", sa.String(128), nullable=True),
        sa.Column("acknowledged_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.CheckConstraint("severity IN ('Warning', 'Critical')", name="ck_alerts_severity"),
    )
    op.create_index(
        "idx_alerts_unacked", "alerts", ["machine_id", "acknowledged", "created_at"]
    )


def downgrade() -> None:
    op.drop_table("alerts")
    op.drop_table("analyses")
    op.drop_table("recordings")
    op.drop_table("model_versions")
    op.drop_table("machines")
