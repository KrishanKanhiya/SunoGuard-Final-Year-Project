"""Phase 2 backend hardening tests: scopes, auth, alerts, calibration, drift, DB/config."""

from __future__ import annotations

import asyncio
import io
import uuid
from datetime import UTC, datetime, timedelta
from pathlib import Path

import httpx
import numpy as np
import pytest
import soundfile as sf
from sqlalchemy import select, text
from sqlalchemy.exc import IntegrityError

from tests.test_api import V1_RELEASE_DIR, _make_test_settings, _make_wav_bytes

sunoguard_api = pytest.importorskip("sunoguard_api")
from sunoguard_api.config import APISettings  # noqa: E402
from sunoguard_api.main import create_app  # noqa: E402
from sunoguard_api.models_orm import AnalysisORM, ModelVersionORM, RecordingORM  # noqa: E402

_ = sunoguard_api

SUPPORTED_SCOPES: tuple[tuple[str, str], ...] = (
    ("fan", "id_00"),
    ("fan", "id_02"),
    ("fan", "id_04"),
    ("fan", "id_06"),
    ("slider", "id_00"),
    ("slider", "id_02"),
    ("slider", "id_04"),
    ("slider", "id_06"),
)


def _make_anomalous_wav_bytes(duration_s: float = 4.0, sr: int = 16000) -> bytes:
    n = int(round(duration_s * sr))
    t = np.arange(n, dtype=np.float32) / float(sr)
    impulses = ((np.arange(n) % 2000) < 40).astype(np.float32)
    chirp = np.sin(2.0 * np.pi * (800.0 + 1200.0 * t) * t).astype(np.float32)
    wave = np.clip(0.8 * impulses + 0.5 * chirp, -0.95, 0.95).astype(np.float32)
    buf = io.BytesIO()
    sf.write(buf, wave, sr, format="WAV", subtype="PCM_16")
    return buf.getvalue()


def _make_steady_wav_bytes(seed: int, duration_s: float = 10.0, amp: float = 0.03) -> bytes:
    sr = 16000
    n = int(round(duration_s * sr))
    t = np.arange(n, dtype=np.float32) / float(sr)
    rng = np.random.default_rng(seed)
    wave = (amp * rng.standard_normal(n) + 0.5 * amp * np.sin(2.0 * np.pi * 180.0 * t)).astype(
        np.float32
    )
    buf = io.BytesIO()
    sf.write(buf, wave, sr, format="WAV", subtype="PCM_16")
    return buf.getvalue()


@pytest.mark.anyio
async def test_all_eight_supported_scopes_analyze_201(tmp_path: Path) -> None:
    """Every supported v1.0.0 scope (fan & slider id_00/02/04/06) analyzes cleanly."""
    settings = _make_test_settings(tmp_path)
    app = create_app(settings)
    headers = {"X-API-Key": "test-secret-key"}
    wav_bytes = _make_wav_bytes(duration_s=1.5, freq=220.0, amp=0.05)

    async with (
        app.router.lifespan_context(app),
        httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://testserver"
        ) as client,
    ):
        for m_type, m_id in SUPPORTED_SCOPES:
            c_resp = await client.post(
                "/v1/machines",
                headers=headers,
                json={"name": f"{m_type}-{m_id}", "machine_type": m_type, "machine_model_id": m_id},
            )
            assert c_resp.status_code == 201
            mid = c_resp.json()["id"]

            a_resp = await client.post(
                "/v1/analyze",
                headers=headers,
                data={"machine_id": mid},
                files={"file": (f"{m_type}_{m_id}.wav", wav_bytes, "audio/wav")},
            )
            assert a_resp.status_code == 201, f"Failed for {m_type}/{m_id}: {a_resp.text}"
            payload = a_resp.json()
            assert payload["machine_type"] == m_type
            assert payload["machine_model_id"] == m_id
            assert payload["model_version"].startswith(f"dense_ae-{m_type}_{m_id}-")
            assert 0.0 <= payload["health_score"] <= 100.0
            assert payload["status"] in {"Healthy", "Warning", "Critical"}


@pytest.mark.anyio
async def test_typed_audio_errors_and_15mb_payload_limit(tmp_path: Path) -> None:
    """Verify 422 (corrupt/silent/too-short), 415 (unsupported format), and 413 (>15 MB)."""
    settings = _make_test_settings(tmp_path)  # default max_upload_bytes = 15_728_640 (15 MiB)
    app = create_app(settings)
    headers = {"X-API-Key": "test-secret-key"}

    async with (
        app.router.lifespan_context(app),
        httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://testserver"
        ) as client,
    ):
        c_resp = await client.post(
            "/v1/machines",
            headers=headers,
            json={"name": "Error Test Fan", "machine_type": "fan", "machine_model_id": "id_02"},
        )
        assert c_resp.status_code == 201
        mid = c_resp.json()["id"]

        # Corrupt WAV -> 422
        r_corrupt = await client.post(
            "/v1/analyze",
            headers=headers,
            data={"machine_id": mid},
            files={"file": ("corrupt.wav", b"RIFF_broken_data", "audio/wav")},
        )
        assert r_corrupt.status_code == 422

        # Silent WAV -> 422
        silent_buf = io.BytesIO()
        sf.write(silent_buf, np.zeros(16000, dtype=np.float32), 16000, format="WAV")
        r_silent = await client.post(
            "/v1/analyze",
            headers=headers,
            data={"machine_id": mid},
            files={"file": ("silent.wav", silent_buf.getvalue(), "audio/wav")},
        )
        assert r_silent.status_code == 422

        # Too short (<0.5s) -> 422
        r_short = await client.post(
            "/v1/analyze",
            headers=headers,
            data={"machine_id": mid},
            files={"file": ("short.wav", _make_wav_bytes(duration_s=0.1), "audio/wav")},
        )
        assert r_short.status_code == 422

        # Unsupported format -> 415
        r_mp3 = await client.post(
            "/v1/analyze",
            headers=headers,
            data={"machine_id": mid},
            files={"file": ("clip.mp3", b"ID3dummy", "audio/mpeg")},
        )
        assert r_mp3.status_code == 415

        # > 15 MB upload -> 413
        oversized = b"\x00" * (15 * 1024 * 1024 + 1024)
        r_big = await client.post(
            "/v1/analyze",
            headers=headers,
            data={"machine_id": mid},
            files={"file": ("huge.wav", oversized, "audio/wav")},
        )
        assert r_big.status_code == 413

        # Path traversal filename -> sanitized to UUID inside upload_dir
        r_trav = await client.post(
            "/v1/analyze",
            headers=headers,
            data={"machine_id": mid},
            files={"file": ("../../etc/evil.wav", _make_wav_bytes(1.0), "audio/wav")},
        )
        assert r_trav.status_code == 201
        saved_files = list(settings.upload_dir.rglob("*.wav"))
        assert len(saved_files) == 1
        assert saved_files[0].parent.resolve() == settings.upload_dir.resolve()
        assert "evil" not in saved_files[0].name


@pytest.mark.anyio
async def test_unsupported_categories_and_sqlite_foreign_keys_enforced(tmp_path: Path) -> None:
    """Reject valve/pump cleanly (404) and enforce SQLite PRAGMA foreign_keys=ON."""
    settings = _make_test_settings(tmp_path)
    app = create_app(settings)
    headers = {"X-API-Key": "test-secret-key"}

    async with (
        app.router.lifespan_context(app),
        httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://testserver"
        ) as client,
    ):
        for unsupported in ("valve", "pump"):
            m = await client.post(
                "/v1/machines",
                headers=headers,
                json={
                    "name": f"{unsupported}-1",
                    "machine_type": unsupported,
                    "machine_model_id": "id_00",
                },
            )
            assert m.status_code == 201
            an = await client.post(
                "/v1/analyze",
                headers=headers,
                data={"machine_id": m.json()["id"]},
                files={"file": ("test.wav", _make_wav_bytes(1.0), "audio/wav")},
            )
            assert an.status_code == 404

        # Verify PRAGMA foreign_keys=ON and FK constraint enforcement on SQLite
        async with app.state.sessionmaker() as session:
            fk_val = (await session.execute(text("PRAGMA foreign_keys"))).scalar_one()
            assert fk_val == 1
            session.add(
                RecordingORM(
                    machine_id=uuid.uuid4(),
                    storage_uri="orphan.wav",
                    file_sha256="0" * 64,
                    original_sr=16000,
                    n_channels=1,
                    duration_s=1.0,
                )
            )
            with pytest.raises(IntegrityError):
                await session.flush()
            await session.rollback()


@pytest.mark.anyio
async def test_auth_and_sliding_window_rate_limit_reset(tmp_path: Path) -> None:
    """Verify missing/invalid API keys and sliding-window rate limiter reset."""
    settings = _make_test_settings(tmp_path, rate_limit_requests=2, rate_limit_window_s=1)
    app = create_app(settings)
    headers = {"X-API-Key": "test-secret-key"}

    async with (
        app.router.lifespan_context(app),
        httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://testserver"
        ) as client,
    ):
        assert (await client.get("/v1/models")).status_code == 401
        assert (await client.get("/v1/models", headers={"X-API-Key": "bad"})).status_code == 403

        assert (await client.get("/v1/models", headers=headers)).status_code == 200
        assert (await client.get("/v1/models", headers=headers)).status_code == 200
        assert (await client.get("/v1/models", headers=headers)).status_code == 429

        await asyncio.sleep(1.1)
        assert (await client.get("/v1/models", headers=headers)).status_code == 200


@pytest.mark.anyio
async def test_alert_debouncing_state_transitions_and_ack_filters(tmp_path: Path) -> None:
    """Verify alert debouncing resets on Healthy clip and supports ack + filters."""
    settings = _make_test_settings(
        tmp_path, allow_uncalibrated_alerts=True, alert_debounce_count=2
    )
    app = create_app(settings)
    headers = {"X-API-Key": "test-secret-key"}
    anom_bytes = _make_anomalous_wav_bytes()

    async with (
        app.router.lifespan_context(app),
        httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://testserver"
        ) as client,
    ):
        c_resp = await client.post(
            "/v1/machines",
            headers=headers,
            json={"name": "Debounce Fan", "machine_type": "fan", "machine_model_id": "id_02"},
        )
        assert c_resp.status_code == 201
        mid = c_resp.json()["id"]

        # Calibrate on steady_bytes so synthetic steady audio is guaranteed Healthy
        cal_s = (
            await client.post(
                f"/v1/machines/{mid}/calibration/start",
                headers=headers,
                json={"device_metadata": {"phone": "Pixel 8"}},
            )
        ).json()["session_id"]
        for i in range(19):
            c_clip = await client.post(
                f"/v1/machines/{mid}/calibration/clips",
                headers=headers,
                data={"session_id": cal_s, "label": "healthy"},
                files={
                    "file": (f"cal_{i}.wav", _make_steady_wav_bytes(i, 10.0, 0.03), "audio/wav")
                },
            )
            assert c_clip.status_code == 201
        cal_fin = await client.post(
            f"/v1/machines/{mid}/calibration/finalize",
            headers=headers,
            json={"session_id": cal_s},
        )
        assert cal_fin.status_code == 200

        # 1st anomalous -> debounced (no alert)
        r1 = await client.post(
            "/v1/analyze",
            headers=headers,
            data={"machine_id": mid},
            files={"file": ("a1.wav", anom_bytes, "audio/wav")},
        )
        assert r1.status_code == 201
        assert r1.json()["status"] in {"Warning", "Critical"}
        assert r1.json()["alert_raised"] is False

        # Healthy clip (same 10s steady profile as calibration) resets consecutive counter
        steady_bytes = _make_steady_wav_bytes(seed=0, duration_s=10.0, amp=0.03)
        r_ok = await client.post(
            "/v1/analyze",
            headers=headers,
            data={"machine_id": mid},
            files={"file": ("ok.wav", steady_bytes, "audio/wav")},
        )
        assert r_ok.status_code == 201
        assert r_ok.json()["status"] == "Healthy"
        assert r_ok.json()["alert_raised"] is False

        # Next anomalous -> still 1st in streak after reset -> no alert
        r2 = await client.post(
            "/v1/analyze",
            headers=headers,
            data={"machine_id": mid},
            files={"file": ("a2.wav", anom_bytes, "audio/wav")},
        )
        assert r2.status_code == 201
        assert r2.json()["alert_raised"] is False

        # 2nd consecutive anomalous -> raises alert
        r3 = await client.post(
            "/v1/analyze",
            headers=headers,
            data={"machine_id": mid},
            files={"file": ("a3.wav", anom_bytes, "audio/wav")},
        )
        assert r3.status_code == 201
        assert r3.json()["alert_raised"] is True
        alert_id = r3.json()["alert_id"]

        unack = await client.get(
            "/v1/alerts", headers=headers, params={"acknowledged": "false", "machine_id": mid}
        )
        assert unack.status_code == 200
        assert len(unack.json()) == 1

        ack = await client.post(
            f"/v1/alerts/{alert_id}/ack",
            headers=headers,
            json={"acknowledged_by": "qa_engineer"},
        )
        assert ack.status_code == 200
        assert ack.json()["acknowledged"] is True
        assert ack.json()["acknowledged_by"] == "qa_engineer"

        ack_list = await client.get(
            "/v1/alerts", headers=headers, params={"acknowledged": "true", "machine_id": mid}
        )
        assert ack_list.status_code == 200
        assert len(ack_list.json()) == 1

        missing_ack = await client.post(
            f"/v1/alerts/{uuid.uuid4()}/ack",
            headers=headers,
            json={"acknowledged_by": "qa_engineer"},
        )
        assert missing_ack.status_code == 404


@pytest.mark.anyio
async def test_calibration_min_duration_thresholds_and_rollback(tmp_path: Path) -> None:
    """Reject <180s calibration, verify threshold changes, and test rollback restoration."""
    settings = _make_test_settings(tmp_path)
    app = create_app(settings)
    headers = {"X-API-Key": "test-secret-key"}
    probe_wav = _make_steady_wav_bytes(seed=99, duration_s=2.0, amp=0.03)

    async with (
        app.router.lifespan_context(app),
        httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://testserver"
        ) as client,
    ):
        c_resp = await client.post(
            "/v1/machines",
            headers=headers,
            json={"name": "Calib Slider", "machine_type": "slider", "machine_model_id": "id_00"},
        )
        assert c_resp.status_code == 201
        mid = c_resp.json()["id"]

        # Capture release default thresholds before calibration
        base_an = await client.post(
            "/v1/analyze",
            headers=headers,
            data={"machine_id": mid},
            files={"file": ("probe0.wav", probe_wav, "audio/wav")},
        )
        assert base_an.status_code == 201
        default_warn = base_an.json()["warning_threshold"]
        default_crit = base_an.json()["critical_threshold"]

        # Session 1: reject finalize below 180s
        s1 = (
            await client.post(
                f"/v1/machines/{mid}/calibration/start",
                headers=headers,
                json={"device_metadata": {"phone": "Pixel 8"}},
            )
        ).json()["session_id"]
        for i in range(2):
            resp = await client.post(
                f"/v1/machines/{mid}/calibration/clips",
                headers=headers,
                data={"session_id": s1, "label": "healthy"},
                files={"file": (f"s1_{i}.wav", _make_steady_wav_bytes(i, 10.0, 0.03), "audio/wav")},
            )
            assert resp.status_code == 201
            assert resp.json()["ready_to_finalize"] is False

        too_short_fin = await client.post(
            f"/v1/machines/{mid}/calibration/finalize",
            headers=headers,
            json={"session_id": s1},
        )
        assert too_short_fin.status_code == 422

        # Upload 17 more x 10s (total 190s >= 180s) -> finalize
        for i in range(2, 19):
            resp = await client.post(
                f"/v1/machines/{mid}/calibration/clips",
                headers=headers,
                data={"session_id": s1, "label": "healthy"},
                files={"file": (f"s1_{i}.wav", _make_steady_wav_bytes(i, 10.0, 0.03), "audio/wav")},
            )
            assert resp.status_code == 201
        fin1 = await client.post(
            f"/v1/machines/{mid}/calibration/finalize",
            headers=headers,
            json={"session_id": s1},
        )
        assert fin1.status_code == 200
        cal1_warn = fin1.json()["calibration"]["warning_threshold"]
        cal1_crit = fin1.json()["calibration"]["critical_threshold"]
        assert cal1_warn != default_warn

        # Session 2: re-calibrate with different amplitude -> new thresholds
        s2 = (
            await client.post(
                f"/v1/machines/{mid}/calibration/start",
                headers=headers,
                json={"device_metadata": {"phone": "iPhone 15"}},
            )
        ).json()["session_id"]
        for i in range(19):
            resp = await client.post(
                f"/v1/machines/{mid}/calibration/clips",
                headers=headers,
                data={"session_id": s2, "label": "healthy"},
                files={
                    "file": (
                        f"s2_{i}.wav",
                        _make_steady_wav_bytes(50 + i, 10.0, 0.12),
                        "audio/wav",
                    )
                },
            )
            assert resp.status_code == 201
        fin2 = await client.post(
            f"/v1/machines/{mid}/calibration/finalize",
            headers=headers,
            json={"session_id": s2},
        )
        assert fin2.status_code == 200
        assert fin2.json()["calibration"]["warning_threshold"] != cal1_warn

        # Rollback 1: restores exact cal1 thresholds
        rb1 = await client.post(f"/v1/machines/{mid}/calibration/rollback", headers=headers)
        assert rb1.status_code == 200
        assert rb1.json()["calibration_status"] == "calibrated"
        assert rb1.json()["active_calibration"]["warning_threshold"] == pytest.approx(cal1_warn)
        assert rb1.json()["active_calibration"]["critical_threshold"] == pytest.approx(cal1_crit)

        # Rollback 2: clears overlay and restores exact release default thresholds
        rb2 = await client.post(f"/v1/machines/{mid}/calibration/rollback", headers=headers)
        assert rb2.status_code == 200
        assert rb2.json()["calibration_status"] == "uncalibrated"
        assert rb2.json()["active_calibration"] is None

        post_rb_an = await client.post(
            "/v1/analyze",
            headers=headers,
            data={"machine_id": mid},
            files={"file": ("probe1.wav", probe_wav, "audio/wav")},
        )
        assert post_rb_an.status_code == 201
        assert post_rb_an.json()["warning_threshold"] == pytest.approx(default_warn)
        assert post_rb_an.json()["critical_threshold"] == pytest.approx(default_crit)


@pytest.mark.anyio
async def test_drift_synthetic_histories_stable_gradual_rise_sudden_jump(tmp_path: Path) -> None:
    """Verify /drift across stable, gradual rise, and sudden jump score histories."""
    settings = _make_test_settings(tmp_path, drift_window_size=10, drift_z_threshold=2.0)
    app = create_app(settings)
    headers = {"X-API-Key": "test-secret-key"}

    async with (
        app.router.lifespan_context(app),
        httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://testserver"
        ) as client,
    ):
        entry, _ = app.state.registry.resolve("fan", "id_02")
        base_mean = float(entry.bundle.thresholds.baseline_mean)
        base_std = max(float(entry.bundle.thresholds.baseline_std), 1e-4)

        scenarios = {
            "stable": [base_mean + 0.1 * base_std * ((i % 3) - 1) for i in range(10)],
            "gradual_rise": [base_mean + (0.6 * i) * base_std for i in range(10)],
            "sudden_jump": [base_mean] * 5 + [base_mean + 8.0 * base_std] * 5,
        }

        for name, scores in scenarios.items():
            m_resp = await client.post(
                "/v1/machines",
                headers=headers,
                json={"name": f"drift-{name}", "machine_type": "fan", "machine_model_id": "id_02"},
            )
            assert m_resp.status_code == 201
            mid = uuid.UUID(m_resp.json()["id"])

            async with app.state.sessionmaker() as session:
                mv_id = (
                    await session.execute(
                        select(ModelVersionORM.id)
                        .where(
                            ModelVersionORM.machine_type == "fan",
                            ModelVersionORM.machine_id == "id_02",
                        )
                        .limit(1)
                    )
                ).scalar_one_or_none()
                if mv_id is None:
                    mv = ModelVersionORM(
                        version_tag=entry.version_tag,
                        machine_type="fan",
                        machine_id="id_02",
                        model_type=entry.model_type,
                        artifact_uri=str(entry.artifact_uri),
                        model_card={},
                        warning_threshold=float(entry.bundle.thresholds.warning_threshold),
                        critical_threshold=float(entry.bundle.thresholds.critical_threshold),
                        is_active=True,
                    )
                    session.add(mv)
                    await session.flush()
                    mv_id = mv.id
                rec = RecordingORM(
                    machine_id=mid,
                    storage_uri=f"{name}.wav",
                    file_sha256="a" * 64,
                    original_sr=16000,
                    n_channels=1,
                    duration_s=10.0,
                )
                session.add(rec)
                await session.flush()
                t0 = datetime.now(tz=UTC) - timedelta(minutes=20)
                for idx, sc in enumerate(scores):
                    session.add(
                        AnalysisORM(
                            machine_id=mid,
                            recording_id=rec.id,
                            model_version_id=mv_id,
                            anomaly_score=float(sc),
                            health_score=80.0,
                            status="Healthy",
                            calibration_state="uncalibrated",
                            confidence="standard",
                            per_frame_errors=[float(sc)],
                            latency_ms=10.0,
                            created_at=t0 + timedelta(minutes=idx),
                        )
                    )
                await session.commit()

            d_resp = await client.get(f"/v1/machines/{mid}/drift", headers=headers)
            assert d_resp.status_code == 200
            d_json = d_resp.json()
            assert d_json["sample_count"] == 10
            if name == "stable":
                assert d_json["drift_detected"] is False
                assert d_json["recommended_recalibration"] is False
            else:
                assert d_json["drift_detected"] is True
                assert d_json["recommended_recalibration"] is True


def test_config_production_cors_allows_explicit_and_rejects_wildcard() -> None:
    """Verify production CORS rejects wildcard and accepts explicit origins."""
    with pytest.raises(ValueError, match="Wildcard CORS origin"):
        APISettings(environment="production", cors_origins=["*"])

    cfg = APISettings(
        environment="production",
        cors_origins=["https://monitor.sunoguard.example"],
        release_dir=V1_RELEASE_DIR,
    )
    assert cfg.cors_origins == ["https://monitor.sunoguard.example"]
