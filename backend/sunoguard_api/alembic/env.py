"""Alembic migration environment supporting both sync/async PostgreSQL and SQLite."""

from __future__ import annotations

import asyncio
import os
from concurrent.futures import ThreadPoolExecutor
from logging.config import fileConfig

from sqlalchemy import pool
from sqlalchemy.engine import Connection
from sqlalchemy.ext.asyncio import async_engine_from_config

from alembic import context
from sunoguard_api.config import APISettings
from sunoguard_api.db import Base
from sunoguard_api.models_orm import (  # noqa: F401
    AlertORM,
    AnalysisORM,
    CalibrationClipORM,
    CalibrationSessionORM,
    MachineCalibrationORM,
    MachineORM,
    ModelVersionORM,
    RecordingORM,
)

config = context.config
if config.config_file_name is not None:
    fileConfig(config.config_file_name)

target_metadata = Base.metadata


def _get_url() -> str:
    env_url = os.environ.get("SUNOGUARD_DATABASE_URL")
    if env_url:
        return env_url
    ini_url = config.get_main_option("sqlalchemy.url")
    default_ini = "postgresql+asyncpg://sunoguard:sunoguard@localhost:5432/sunoguard"
    if ini_url and ini_url != default_ini:
        return ini_url
    return APISettings().database_url


def run_migrations_offline() -> None:
    """Run migrations in 'offline' mode (--sql)."""
    url = _get_url()
    context.configure(
        url=url,
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
    )
    with context.begin_transaction():
        context.run_migrations()


def do_run_migrations(connection: Connection) -> None:
    context.configure(connection=connection, target_metadata=target_metadata)
    with context.begin_transaction():
        context.run_migrations()


async def run_async_migrations() -> None:
    cfg_section = config.get_section(config.config_ini_section, {})
    url = _get_url()
    if url.startswith("sqlite:///"):
        url = url.replace("sqlite:///", "sqlite+aiosqlite:///", 1)
    cfg_section["sqlalchemy.url"] = url
    connectable = async_engine_from_config(
        cfg_section,
        prefix="sqlalchemy.",
        poolclass=pool.NullPool,
    )
    async with connectable.connect() as connection:
        await connection.run_sync(do_run_migrations)
    await connectable.dispose()


def run_migrations_online() -> None:
    try:
        asyncio.get_running_loop()
    except RuntimeError:
        asyncio.run(run_async_migrations())
        return
    with ThreadPoolExecutor(max_workers=1) as ex:
        ex.submit(asyncio.run, run_async_migrations()).result()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
