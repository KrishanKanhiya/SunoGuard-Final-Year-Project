# SunoGuard AI — Intelligent Acoustic Machine Monitoring Platform

> **Listen to Machines. Detect Problems Early.** · *Last Updated: 2026-12-29*

SunoGuard AI is an end-to-end, unsupervised machine-sound anomaly detection and predictive maintenance platform. Models are trained exclusively on normal operating audio with **PyTorch + Librosa**, served via a **FastAPI + PostgreSQL/SQLite** backend (`backend/`), and operated through a reverse-proxied **React + TypeScript** industrial web console (`frontend/`).

---

## 1. Repository Architecture

```text
SunoGuard-Final-Year-Project/
├── start_sunoguard.bat  # One-click Windows launcher (WSL2 FastAPI :8000 + Vite :5173 + browser)
├── README.md            # Unified project documentation (single source of truth)
├── backend/             # FastAPI + async SQLAlchemy 2.0 + Alembic + Docker Compose
│   ├── sunoguard_api/   # REST API (/v1/health, /ready, /models, /machines, /analyze, /alerts, /calibration, /drift, /metrics)
│   ├── openapi.json     # Canonical OpenAPI schema synced with frontend TypeScript codegen
│   └── Dockerfile.api, docker-compose.yml, alembic.ini, .env.example
├── frontend/            # React 19 + TypeScript + Vite ("Industrial Acoustic Intelligence")
│   ├── src/             # Generated OpenAPI types, API client, AppShell, Login/Register, Dashboard, Analysis Lab, Machines, Alerts, Reports, Settings
│   ├── public/          # favicon.svg
│   ├── e2e/             # Playwright full-stack E2E suite on held-out MIMII WAV clips
│   └── vite.config.ts, Dockerfile, nginx.conf.template, vitest.config.ts, .env.example
├── sunoguard-ml/        # ML training, evaluation, ONNX export & v1.0.0 release models
│   ├── src/sunoguard/   # Data pipeline, log-mel DSP, DenseAE/ConvAE/CNN models, scoring, predict(), schema.sql
│   ├── configs/         # Base, Phase 1/3, ConvAE, CNNEmbedding, pump_0db_p3 & cross-SNR YAML configs
│   ├── artifacts/       # Released v1.0.0 bundles (8 scopes, 33/33 SHA-256 checksums, gitignored) & pump_0db/
│   ├── docs/            # Model selection, API contract notes, phone protocol, calibration UX, runbooks
│   ├── scripts/         # Training runners, OpenAPI export/contract check, load test, release builder
│   └── tests/           # 43 pytest tests (ML unit, leakage, parity, 13 API/hardening & Phase 6/7 tests)
└── pump-ml/             # Standalone 0_dB_pump tabular ML pipeline (data audit, causal features, XGBoost, predict.py)
```

### Runtime Request & Auth Flow
```mermaid
flowchart LR
  Browser["Browser UI (React 19 + TS)<br/>:5173 dev / :3000 Docker"] -->|"Multipart WAV / JSON<br/>(/api/*, no browser secrets)"| Proxy["/api Reverse Proxy<br/>(Vite Dev or Nginx + TLS)<br/>Injects X-API-Key"]
  Proxy -->|"HTTP + X-API-Key"| API["FastAPI Backend (:8000)<br/>Rate Limit + Audio Validation"]
  API -->|"Async SQLAlchemy 2.0<br/>Alembic 0001/0002"| DB["PostgreSQL 16 / SQLite<br/>(PRAGMA foreign_keys=ON)"]
  API -->|"Preloaded Lifespan<br/>33/33 SHA-256"| ONNX["ONNX Runtime v1.0.0<br/>8 DenseAE Bundles"]
```
- **Zero browser secrets:** `X-API-Key` is never bundled into frontend JavaScript (`0` secret matches in `frontend/dist/`). Login/Register screens manage a local operator session for audit attribution (`acknowledged_by`), while API auth uses the single shared `X-API-Key` injected server-side by `/api` (see [SECURITY.md](SECURITY.md) for the multi-user JWT upgrade path, TLS/LAN mic setup, and WAV retention cleanup).

---

## 2. Complete Project Progress (Start to Current)

| Phase / Workstream | Status | Verified Results & Deliverables |
| :--- | :--- | :--- |
| **Stage A: Data & Features** | Completed | **`9,644`** valid MIMII `6 dB` `fan` + `slider` WAV clips (`0` invalid/unmatched); leak-free splits; train-only `FeatureScaler` & 128-bin log-mel `.npz` caches for all 8 IDs & 2 types |
| **Phase 0: GPU Environment** | Completed | WSL2 Ubuntu (`CUDA 13.0`, NVIDIA RTX 2050 `4 GB` VRAM, `AMP FP16`) verified (`sunoguard-ml/reports/phase0_environment.md`) |
| **Phase 1: DenseAE Baseline** | Completed | `DenseAutoencoder` (`per_machine_id`, seed `42`) trained across all 8 scopes (`AUC_arith = 0.9555`, `F1 = 0.8494`; `sunoguard-ml/docs/results/phase1_summary.md`) |
| **Phase 2: Multi-Architecture Study** | Completed | `dense_ae` (`per_machine_type`: `0.9540`), `conv_ae` (`per_machine_id`: `0.9250`), `cnn_embedding` (`per_machine_type` Mahalanobis: `0.9397`) (`sunoguard-ml/docs/results/phase2_summary.md`) |
| **Phase 3: Robustness & Multi-Seed** | Completed | Unified `classify_status()`, `clip_dc` normalization & `mean_std(1.5, 3.0)` (`AUC_arith = 0.9587`, `F1 = 0.8545`); **`4x–60x`** simulated phone drift reduction across seeds `42–44` |
| **Phase 4: `v1.0.0` Release** | Completed | Selected 8 `dense_ae` `per_machine_id` bundles packaged in `sunoguard-ml/artifacts/release/v1.0.0/` (`18 MB`, `33/33` SHA-256 verified, `sunoguard-ml/docs/model_selection.md`) |
| **Phase 5: FastAPI + DB Backend** | Completed (SQLite + Docker Soak Verified) | Preloaded ONNX FastAPI (`backend/sunoguard_api/`), Alembic `0001`/`0002` (`PRAGMA foreign_keys=ON`), `13/13` API tests (**`91.40%`** coverage), SQLite load (`13.17 rps`, `437.17 ms` E2E p95), and 30-min Docker+PostgreSQL soak (**`2,617/2,617`** OK, `0%` errors, **`200.12 ms`** p95; [load_test.md](sunoguard-ml/docs/results/load_test.md)) |
| **Phase 6: Real-Phone Tooling** | Ready for WAVs | Added `validate_phone_metadata.py`, `sunoguard ingest-phone`, `sunoguard evaluate-real`, [real_phone_protocol.md](sunoguard-ml/docs/real_phone_protocol.md), [real_phone_summary.md](sunoguard-ml/docs/results/real_phone_summary.md) *(awaiting user WAVs)* |
| **Phase 7: `0_dB_pump` DenseAE Expansion** | Trained & Exported | `4,205` `0_dB_pump` clips (`pump_0db_p3.yaml`): `AUC_arith = 0.7856`, `F1 = 0.6648` (`pump/id_04 = 0.9833`), 4 ONNX/TorchScript bundles in `artifacts/pump_0db/` ([evaluation_report.md](sunoguard-ml/reports/pump_0db/per_machine_id/dense_ae/evaluation_report.md)); `v1.0.0` untouched |
| **Standalone `pump-ml/` Pipeline** | Completed | 8-phase tabular acoustic pipeline on `0_dB_pump` (`58` causal features, chronological 70/15/15 split, 0 leakage, tuned XGBoost `Test ROC-AUC = 0.8690`, `pump_pipeline_bundle.joblib`, `predict.py`, `1/1` pytest passed; [pump-ml/README.md](pump-ml/README.md)) |
| **Release Hardening & Docs** | Completed | `20/20` Vitest + `2/2` Playwright (4 held-out clips, responsive, `@axe-core/playwright`), `0` `dist/` secrets, `0` prod `npm audit` vulns, GitHub Actions CI green ([run `52114209188`](https://github.com/KrishanKanhiya/SunoGuard-Final-Year-Project/actions/runs/52114209188)), [SECURITY.md](SECURITY.md), [MODEL_CARD.md](MODEL_CARD.md), [LICENSE](LICENSE), [NOTICE](NOTICE), [DEMO_CHECKLIST.md](docs/DEMO_CHECKLIST.md) |

---

## 3. ML Benchmark & Released `v1.0.0` Models

### Model Comparison (`6 dB` MIMII `fan` + `slider`)
| Scope (`6 dB`) | Model | Granularity | AUC (Arith) | AUC (Harm) | pAUC@0.1 | F1 @ Threshold | Phone Stress AUC Delta | Eval CPU Latency (ms / 10s) |
| :--- | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| `fan/id_00` (Phase 1 Baseline) | `dense_ae` | `per_machine_id` | 0.8207 | 0.8207 | 0.6278 | 0.4389 | -0.1835 | 112.21 |
| `fan` (all 4 IDs, Phase 1 Baseline) | `dense_ae` | `per_machine_id` | 0.9259 | 0.9206 | 0.7901 | 0.7246 | -0.1818 | 108.16 |
| `slider` (all 4 IDs, Phase 1 Baseline) | `dense_ae` | `per_machine_id` | 0.9850 | 0.9848 | 0.9216 | 0.9742 | -0.1656 | 76.65 |
| **`fan` (Phase 3 Final `clip_dc`)** | `dense_ae` | `per_machine_id` | **0.9315** | **0.9260** | **0.7979** | **0.7373** | **-0.1061** | 81.81 |
| **`slider` (Phase 3 Final `clip_dc`)** | `dense_ae` | `per_machine_id` | **0.9858** | **0.9856** | **0.9254** | **0.9718** | **-0.1472** | 74.79 |
| **`fan` + `slider` (`v1.0.0` Selected)** | `dense_ae` | `per_machine_id` | **0.9587** | **0.9549** | **0.8617** | **0.8545** | **-0.1266** | 78.30 |
| `fan` + `slider` | `dense_ae` | `per_machine_type` | 0.9540 | 0.9474 | 0.8684 | 0.8026 | -0.3445 | 20.32 |
| `fan` + `slider` | `conv_ae` | `per_machine_id` | 0.9250 | 0.9125 | 0.8028 | 0.6901 | -0.1402 | 106.24 |
| `fan` + `slider` | `cnn_embedding` | `per_machine_type` | 0.9397 | 0.9313 | 0.8477 | 0.8282 | -0.3466 | 103.99 |

### Released Scopes (`sunoguard-ml/artifacts/release/v1.0.0/`)
| Scope (`6 dB`) | Clean AUC | Clean pAUC | Clean F1 (`ms15`) | Warn / Crit Thresholds | Std Phone AUC / Drift% | `val_normal` (`n_val`) |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| `fan/id_00` | 0.8203 | 0.6008 | 0.4176 | 0.144669 / 0.173614 | 0.6477 / +82.57% | 101 *(weak clean AUC)* |
| `fan/id_02` | 0.9888 | 0.9418 | 0.9614 | 0.178766 / 0.190798 | 0.9229 / +124.57% | 102 |
| `fan/id_04` | 0.9253 | 0.6923 | 0.5812 | 0.153509 / 0.179175 | 0.8583 / +109.23% | 103 *(weak clean AUC)* |
| `fan/id_06` | 0.9918 | 0.9568 | 0.9890 | 0.136357 / 0.156695 | 0.8730 / +111.98% | 102 |
| `slider/id_00` | 1.0000 | 1.0000 | 0.9903 | 0.194052 / 0.244091 | 0.7505 / +165.99% | 107 |
| `slider/id_02` | 0.9847 | 0.9202 | 0.9660 | 0.184581 / 0.229200 | 0.8549 / +141.24% | 107 |
| `slider/id_04` | 0.9955 | 0.9765 | 0.9889 | 0.200787 / 0.252052 | 0.7948 / +237.05% | 53 *(small `n_val`)* |
| `slider/id_06` | 0.9630 | 0.8051 | 0.9419 | 0.270632 / 0.354911 | 0.9542 / +156.02% | 53 *(small `n_val`)* |

### `v1.1.0-pump` Scopes (`sunoguard-ml/artifacts/release/v1.1.0-pump/`, `mean` Scoring, Experiment 1 Final Half)
> Tested only on MIMII `0 dB` recordings. Not validated on real phones or other pumps.

| Scope (`0 dB`) | `final` (N / Abn) | Warn / Crit Thresholds | ROC-AUC (`mean`) | pAUC@0.1 | Precision | Recall | F1 | FPR | Reliability |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| `pump/id_00` | `50 / 72` | 0.276607 / 0.315817 | 0.7186 | 0.6520 | 0.8889 | 0.2222 | 0.3556 | 0.0400 | `low_reliability` *(Healthy does not rule out a fault)* |
| `pump/id_02` | `51 / 55` | 0.224818 / 0.260011 | 0.6103 | 0.6563 | 1.0000 | 0.2545 | 0.4058 | 0.0000 | `low_reliability` *(Healthy does not rule out a fault)* |
| `pump/id_04` | `35 / 50` | 0.349326 / 0.418816 | **1.0000** | **1.0000** | **1.0000** | **0.9800** | **0.9899** | **0.0000** | Standard (`mimii_0db_only`) |
| `pump/id_06` | `52 / 51` | 0.154747 / 0.185043 | 0.8725 | 0.7400 | 0.9500 | 0.3725 | 0.5352 | 0.0192 | `low_reliability` *(Healthy does not rule out a fault)* |
| **Aggregate (`mean` vs `top_k=0.10`)** | — | — | **0.8004** *(vs 0.7602)* | **0.7621** *(vs 0.7363)* | — | — | **0.5716** *(vs 0.5481)* | — | — |

- **12-Clip Browser vs Direct API Parity (Post-`.wav` Fix):** After preserving native `.wav` bytes on upload, all 12 tested clips (`8` `0_dB_pump` + `2` `fan/id_00` + `2` `slider/id_00`) matched direct API scores to 6 decimal places (`pump/id_00` `0.252356`/`0.279897`, `id_02` `0.157073`/`0.288165`, `id_04` `0.266589`/`0.371440`, `id_06` `0.109705` normal and `0.116038` abnormal miss [`Healthy`], `fan/id_00` `0.115664`/`0.147019`, `slider/id_00` `0.136560`/`0.802299`).

---

### Backend (`backend/sunoguard_api/`)
- Preloads `v1.0.0` ONNX bundles once during FastAPI `lifespan` startup with SHA-256 verification (`33/33` files).
- Async SQLAlchemy 2.0 + Alembic (`0001_initial_schema`, `0002_calibration_and_alert_state`) supporting both PostgreSQL (`asyncpg`) and local SQLite (`aiosqlite` with `PRAGMA foreign_keys=ON`).
- Endpoints: `/v1/health`, `/v1/ready`, `/metrics`, `/v1/models`, `/v1/machines*`, `/v1/machines/{id}/history`, `/v1/analyze`, `/v1/analyses*`, `/v1/alerts*`, `/v1/machines/{id}/calibration/{start,clips,finalize,rollback}`, `/v1/machines/{id}/drift`.
- Production CORS validation (rejects wildcard `*` in `production`), `X-API-Key` validation, per-client sliding-window rate limiting, and typed audio rejection (`422` `CorruptAudioError`, `SilentAudioError`, `TooShortAudioError`; `413` > 15 MB; `415` unsupported format).

### Frontend (`frontend/`)
- **Operator Console (`/login`, `/register`, `/dashboard`):** Split-screen session UI (`X-API-Key` injected server-side by `/api` proxy), KPI cards, Machine Health Overview donut chart, dual-axis performance trends, Recent Anomalies table, and Recent Activity feed.
- **Machines & Calibration (`/machines`, `/machines/:id`):** Registry supporting `v1.0.0` (`fan`/`slider`, `id_00/02/04/06`) and `v1.1.0-pump` (`pump`, `id_00/02/04/06`; `valve` marked unsupported), scope caution & `low_reliability` warnings (`pump/id_00`, `id_02`, `id_06` — Healthy does not rule out a fault), rolling `/drift` alerts with re-calibrate CTA, and 3–5 minute healthy calibration wizard (explicit healthy-only confirmation, before/after thresholds diff, and rollback).
- **Sound Analysis Lab (`/analysis`):** Real microphone recording (`MediaRecorder` -> 16 kHz mono PCM WAV) and client-validated `.wav` upload (`<= 15 MB`, `>= 0.5 s`, `<= 120 s`, non-silence; native `.wav` files are sent to `/v1/analyze` byte-for-byte unchanged, avoiding Web Audio double-resampling, while mic/non-WAV inputs transcode to 16 kHz mono WAV — mic/non-WAV paths are not field-validated), upload progress + cancel, `WaveSurfer.js` waveform, Hann-windowed 1024-pt STFT spectrogram `<canvas>`, real FFT frequency spectrum, radial `CircularScoreGauge`, and per-frame reconstruction MSE chart.
- **History, Reports, Alerts & Diagnostics (`/history`, `/reports`, `/alerts`, `/models`, `/settings`):** Local-timezone history, printable JSON/PDF reports separating Anomaly MSE Score from `0–100` Health Index, optimistic alert acknowledgment with rollback, `/v1/models` weak-scope disclosures, and `/v1/health` + `/v1/ready` status indicator.

---

## 5. Quick Start

### Prerequisite: Obtaining Model Artifacts (`v1.0.0` & `v1.1.0-pump`)
`sunoguard-ml/artifacts/` is gitignored because it holds binary ONNX/TorchScript weights (`~18 MB` for `v1.0.0`, `~9 MB` for `v1.1.0-pump`). Before running Options A, B, or C on a fresh clone:

1. **Option 1 — Release Bundles (Recommended):** Download/copy `sunoguard-ml/artifacts/release/v1.0.0/` (`fan` + `slider`) and `sunoguard-ml/artifacts/release/v1.1.0-pump/` (`pump`).
2. **Option 2 — Build from Source:**
   - For `v1.0.0` (`fan` + `slider`): `make download CONFIG=configs/fan_slider_6db.yaml && make fan-slider-prep && make fan-slider-train`
   - For `v1.1.0-pump` (`0 dB` `pump`): place `0_dB_pump` in `sunoguard-ml/data/raw/`, run `pump_0db_p3.yaml` prep/train/export, then `python scripts/build_pump_v110_release.py`
3. **Verify Release Checksums (mandatory — `33/33` for `v1.0.0` and `17/17` for `v1.1.0-pump`):**
   ```bash
   (cd sunoguard-ml/artifacts/release/v1.0.0 && sha256sum -c CHECKSUMS.sha256)
   (cd sunoguard-ml/artifacts/release/v1.1.0-pump && sha256sum -c CHECKSUMS.sha256)
   ```

### Option A — One-Click Windows Launcher (Recommended)
Double-click **`start_sunoguard.bat`** in the main directory (or run `.\start_sunoguard.bat` in PowerShell). It checks for the `v1.0.0` release bundle and WSL2 `~/.venvs/sunoguard`, initializes `.env` files (configured for local SQLite), runs Alembic migrations inside WSL2, starts FastAPI (`:8000`) and Vite (`:5173`) simultaneously, and opens `http://localhost:5173`.

### Option B — Manual Local Development
**First-time ML/API Environment Setup (WSL2 Ubuntu):**
```bash
bash sunoguard-ml/scripts/wsl_setup.sh
```

**Terminal 1 — FastAPI Backend (WSL2 `~/.venvs/sunoguard`):**
```powershell
# Run from <PROJECT_ROOT> (uses local SQLite if PostgreSQL is not running)
wsl bash -c "cd backend && source ~/.venvs/sunoguard/bin/activate && ([ -f .env ] || cp .env.example .env); sed -i 's|postgresql+asyncpg://sunoguard:sunoguard@localhost:5432/sunoguard|sqlite+aiosqlite:///./sunoguard_local.db|' .env; alembic -c alembic.ini upgrade head && uvicorn sunoguard_api.main:get_app --factory --host 127.0.0.1 --port 8000"
```

**Terminal 2 — React Frontend (`http://localhost:5173`):**
```powershell
cd frontend
Copy-Item .env.example .env
npm install
npm run dev
```

### Option C — Docker Compose Full Stack (PostgreSQL + FastAPI + Nginx Proxy)
> Requires Docker Engine / Docker Desktop with `docker compose`.
```bash
cd backend
cp .env.example .env   # Set strong POSTGRES_PASSWORD and SUNOGUARD_API_KEYS before non-dev deployment
docker compose up --build
```
- Web Frontend + `/api` proxy: `http://localhost:3000`
- Direct FastAPI OpenAPI docs: `http://localhost:8000/docs`

### Troubleshooting
- **`FileNotFoundError: Missing release checksum manifest` on backend startup:** `sunoguard-ml/artifacts/` is gitignored. Follow *Obtaining Model Artifacts* above and verify `33/33` checksums before starting FastAPI or Docker Compose.
- **`ModuleNotFoundError: No module named 'sunoguard_api'` or `'aiosqlite'`:** Re-run `bash sunoguard-ml/scripts/wsl_setup.sh` (which installs both `sunoguard-ml[dev]` and `backend/` editable packages, plus `aiosqlite` for SQLite dev).
- **`ConnectionRefusedError` / asyncpg error on `alembic upgrade head`:** `backend/.env.example` defaults to `postgresql+asyncpg://...`. Either start PostgreSQL or set `SUNOGUARD_DATABASE_URL=sqlite+aiosqlite:///./sunoguard_local.db` in `backend/.env`.
- **`docker: command not found` on Option C:** Install Docker Desktop (Windows with WSL2 backend) or Docker Engine (`docker compose` plugin) before running `docker compose up --build`.
- **Windows `git clone` MSYS `NtCreateDirectoryObject` error in sandboxed/restricted shells:** Run `git clone` from a standard PowerShell/Terminal or inside WSL2.

---

## 6. Verification & Developer Commands

- **ML & Backend (`sunoguard-ml/`):**
  - `make lint` (`ruff check src tests`), `make typecheck` (`54` source files, `0` issues), `make test` (`43` pytest tests), `make api-test` (`13` API & hardening tests, `91.40%` `sunoguard_api` coverage)
  - `make gen-api` & `make contract-check` (syncs `backend/openapi.json` and `frontend/src/services/api/generated.ts`)
- **Frontend (`frontend/`):**
  - `npm run typecheck` (`tsc --noEmit`: `0` errors), `npm test` (`20/20` Vitest + MSW passed across `3` files), `npm run build` (`vite build`: `2,543` modules, `0` secrets in `dist/`), `npm run e2e` (`2/2` Playwright passed: 4 held-out clips across `fan/id_00` & `slider/id_00` + responsive & `@axe-core/playwright` checks)

---

## 7. API Reference, Calibration Guide, Compliance & Limitations

- **API Reference:** Canonical OpenAPI 3.1 schema at [backend/openapi.json](backend/openapi.json) (synced with [generated.ts](frontend/src/services/api/generated.ts)) and interactive Swagger UI at `http://127.0.0.1:8000/docs` when running.
- **Calibration User Guide:** See [calibration_ux.md](sunoguard-ml/docs/calibration_ux.md). Quick flow: **Machines → Select Machine → Machine Settings & Calibration → Start Session → Confirm "Verified Healthy Audio Only" → Upload `180–300 s` of healthy WAVs → Finalize** (with 1-click rollback to prior or release thresholds).
- **Licensing & Attribution:** Code is **MIT** ([LICENSE](LICENSE)); MIMII dataset (`Zenodo 3384388`) is **CC BY-SA 4.0** ([NOTICE](NOTICE) includes share-alike notes). Model details, weaknesses, and ethical boundaries are in [MODEL_CARD.md](MODEL_CARD.md) and [SECURITY.md](SECURITY.md).
- **Limitations & Future Work:**
  - **Scope:** Only `6 dB` `fan` and `slider` (`id_00/02/04/06`) are released in `v1.0.0`; `valve`, `pump`, and `0 dB` / `-6 dB` SNR regimes require Phase 7 training.
  - **Weak Clean Scopes & Small Validation Sets:** `fan/id_00` (`AUC 0.8203`, `F1 0.4176`) and `fan/id_04` (`pAUC 0.6923`, `F1 0.5812`) have lower clean separation; `slider/id_04` and `slider/id_06` have `n_val = 53`.
  - **On-Site Calibration, Mic/Non-WAV & Real-Phone Study:** Simulated phone drift is `+82.57%` to `+237.05%`; real-phone field validation is **NOT RUN** yet (awaiting physical smartphone WAV recordings per [real_phone_protocol.md](sunoguard-ml/docs/real_phone_protocol.md)). In-browser microphone and non-WAV transcoding paths are not field-validated on real hardware/codecs.
  - **Remote CI & Docker Compose Status:** GitHub Actions CI is green ([run `52116597363`](https://github.com/KrishanKanhiya/SunoGuard-Final-Year-Project/actions/runs/52116597363)). The earlier 30-min Docker Compose PostgreSQL soak passed (`2,617/2,617` OK, `0%` errors, `200.12 ms` p95; [load_test.md](sunoguard-ml/docs/results/load_test.md)), **but Docker Compose is untested after the `v1.1.0-pump` and `Dockerfile.api` CPU-torch changes** due to low free disk space on Windows `C:`.
- **Further Docs:** See [DEMO_CHECKLIST.md](docs/DEMO_CHECKLIST.md), [frontend_integration.md](sunoguard-ml/docs/frontend_integration.md), [api_contract_notes.md](sunoguard-ml/docs/api_contract_notes.md), [load_test.md](sunoguard-ml/docs/results/load_test.md), [phase5_weak_models_study.md](sunoguard-ml/docs/results/phase5_weak_models_study.md), and [CHANGELOG.md](sunoguard-ml/CHANGELOG.md).
