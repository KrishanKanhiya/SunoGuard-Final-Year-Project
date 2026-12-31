"""End-to-end API tests for v1.1.0-pump support, calibration/history/alerts, and v1.0.0 parity."""

from __future__ import annotations

import json
import sys
from pathlib import Path

import httpx
import pytest
from alembic import command
from alembic.config import Config as AlembicConfig

REPO_ROOT = Path(__file__).resolve().parents[1]
BACKEND_ROOT = REPO_ROOT.parent / "backend"
if BACKEND_ROOT.exists() and str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

sunoguard_api = pytest.importorskip("sunoguard_api")
from sunoguard_api.config import APISettings  # noqa: E402
from sunoguard_api.main import create_app  # noqa: E402

_ = sunoguard_api
V1_RELEASE_DIR = REPO_ROOT / "artifacts" / "release" / "v1.0.0"
V110_PUMP_DIR = REPO_ROOT / "artifacts" / "release" / "v1.1.0-pump"
PUMP_SPLITS_PATH = REPO_ROOT / "data" / "splits_pump_0db" / "splits.json"
FAN_SLIDER_SPLITS_PATH = REPO_ROOT / "data" / "splits" / "splits.json"


@pytest.mark.anyio
async def test_pump_v110_registry_analyze_calibration_alerts_and_v1_parity(tmp_path: Path) -> None:
    if not V1_RELEASE_DIR.exists() or not V110_PUMP_DIR.exists():
        pytest.skip("Release artifacts v1.0.0 or v1.1.0-pump not present")
    if not PUMP_SPLITS_PATH.exists() or not FAN_SLIDER_SPLITS_PATH.exists():
        pytest.skip("MIMII dataset splits not present")

    db_path = tmp_path / "pump_api_test.db"
    db_url = f"sqlite+aiosqlite:///{db_path}"
    alembic_cfg = AlembicConfig(str(BACKEND_ROOT / "alembic.ini"))
    alembic_cfg.set_main_option("script_location", str(BACKEND_ROOT / "sunoguard_api" / "alembic"))
    alembic_cfg.set_main_option("sqlalchemy.url", db_url)
    command.upgrade(alembic_cfg, "head")

    settings = APISettings(
        database_url=db_url,
        release_dir=V1_RELEASE_DIR,
        extra_release_dirs=[V110_PUMP_DIR],
        upload_dir=tmp_path / "uploads",
        plots_dir=tmp_path / "plots",
        api_keys=["test-api-key"],
        use_onnx=True,
        verify_release_checksums=True,
        alert_debounce_count=1,
        calibration_min_duration_s=10.0,
        calibration_min_clips=1,
    )
    app = create_app(settings)
    headers = {"X-API-Key": "test-api-key"}

    pump_splits = json.loads(PUMP_SPLITS_PATH.read_text(encoding="utf-8"))["per_machine_id"]

    async with app.router.lifespan_context(app):
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            # 1. Verify /v1/ready counts all 12 models and 50 checksums (33 v1.0.0 + 17 v1.1.0-pump)
            r_ready = await client.get("/v1/ready")
            assert r_ready.status_code == 200
            ready_data = r_ready.json()
            assert ready_data["models_loaded"] == 12
            assert ready_data["checksums_verified_count"] == 50

            # 2. Verify /v1/models flags id_00, id_02, id_06 as low_reliability + mimii_0db_only
            r_models = await client.get("/v1/models", headers=headers)
            assert r_models.status_code == 200
            by_scope = {m["scope"]: m for m in r_models.json()}
            for pid in ("id_00", "id_02", "id_06"):
                assert "low_reliability" in by_scope[f"pump/{pid}"]["weak_scope_flags"]
                assert "mimii_0db_only" in by_scope[f"pump/{pid}"]["weak_scope_flags"]
            assert "low_reliability" not in by_scope["pump/id_04"]["weak_scope_flags"]
            assert "mimii_0db_only" in by_scope["pump/id_04"]["weak_scope_flags"]

            # 3. Create pump/id_04 machine, run calibration, analyze, check history & alerts
            r_m = await client.post(
                "/v1/machines",
                headers=headers,
                json={"name": "Pump 04 Unit", "machine_type": "pump", "machine_model_id": "id_04"},
            )
            assert r_m.status_code == 201
            pump_id = r_m.json()["id"]

            r_cal_start = await client.post(
                f"/v1/machines/{pump_id}/calibration/start",
                headers=headers,
                json={"device_metadata": {"phone": "Test Mic"}},
            )
            assert r_cal_start.status_code == 201
            session_id = r_cal_start.json()["session_id"]

            pump_norm_wav = REPO_ROOT / "data" / "raw" / pump_splits["pump/id_04"]["val"][0]["path"]
            r_cal_clip = await client.post(
                f"/v1/machines/{pump_id}/calibration/clips",
                headers=headers,
                data={"session_id": session_id, "label": "healthy"},
                files={"file": ("norm.wav", pump_norm_wav.read_bytes(), "audio/wav")},
            )
            assert r_cal_clip.status_code in {200, 201}

            r_cal_fin = await client.post(
                f"/v1/machines/{pump_id}/calibration/finalize",
                headers=headers,
                json={"session_id": session_id},
            )
            assert r_cal_fin.status_code == 200
            assert r_cal_fin.json()["calibration_status"] == "calibrated"

            # Analyze an abnormal pump/id_04 clip -> triggers alert -> check history & alerts
            pump_abn_wav = (
                REPO_ROOT / "data" / "raw"
                / next(x for x in pump_splits["pump/id_04"]["test"] if x["label"] == 1)["path"]
            )
            r_an = await client.post(
                "/v1/analyze",
                headers=headers,
                data={"machine_id": pump_id},
                files={"file": ("abn.wav", pump_abn_wav.read_bytes(), "audio/wav")},
            )
            assert r_an.status_code == 201
            assert r_an.json()["status"] in {"Warning", "Critical"}

            r_hist = await client.get(f"/v1/machines/{pump_id}/history", headers=headers)
            assert r_hist.status_code == 200
            hist_data = r_hist.json()
            hist_items = hist_data if isinstance(hist_data, list) else hist_data["items"]
            assert len(hist_items) == 1

            r_alerts = await client.get(f"/v1/alerts?machine_id={pump_id}", headers=headers)
            assert r_alerts.status_code == 200
            alert_data = r_alerts.json()
            alert_items = alert_data if isinstance(alert_data, list) else alert_data["items"]
            assert len(alert_items) >= 1

            # 4. Verify fan/id_00 and slider/id_00 scores are identical to v1.0.0 baseline
            for mtype, rel, exp_score in [
                ("fan", "6_dB_fan/fan/id_00/normal/00000606.wav", 0.115664),
                ("slider", "6_dB_slider/slider/id_00/normal/00000254.wav", 0.136560),
            ]:
                rm = await client.post(
                    "/v1/machines",
                    headers=headers,
                    json={
                        "name": f"{mtype} parity",
                        "machine_type": mtype,
                        "machine_model_id": "id_00",
                    },
                )
                assert rm.status_code == 201
                mid = rm.json()["id"]
                clip_bytes = (REPO_ROOT / "data" / "raw" / rel).read_bytes()
                ra = await client.post(
                    "/v1/analyze",
                    headers=headers,
                    data={"machine_id": mid},
                    files={"file": ("clip.wav", clip_bytes, "audio/wav")},
                )
                assert ra.status_code == 201
                assert abs(ra.json()["anomaly_score"] - exp_score) < 1e-5
