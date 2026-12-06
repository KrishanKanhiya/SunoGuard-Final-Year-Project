# SunoGuard AI — Intelligent Acoustic Machine Monitoring Platform

> **Listen to Machines. Detect Problems Early.**

SunoGuard AI is an end-to-end, unsupervised machine-sound anomaly detection and predictive maintenance platform built with **PyTorch + Librosa**, **FastAPI + PostgreSQL/SQLite**, and **React + TypeScript**. Models are trained exclusively on normal operating audio and served through a reverse-proxied industrial web console.

---

## Repository Architecture

```text
Final project/
├── sunoguard-ml/        # ML training, evaluation, ONNX export & v1.0.0 release models
│   ├── src/sunoguard/   # Data pipeline, log-mel DSP, DenseAE/ConvAE/CNN models, scoring, predict()
│   ├── artifacts/       # Released v1.0.0 bundles (8 scopes, 33/33 SHA-256 checksums)
│   ├── docs/            # Phase summaries, model selection, API contract, phone protocol, runbooks
│   ├── scripts/         # Training runners, OpenAPI export/contract check, load test, release builder
│   └── tests/           # 35 pytest unit, leakage, parity, API & Phase 6/7 tests
├── backend/             # FastAPI + async SQLAlchemy 2.0 + Alembic + Docker Compose service
│   ├── sunoguard_api/   # REST API (/v1/health, /ready, /models, /machines, /analyze, /alerts, /calibration, /drift, /metrics)
│   ├── openapi.json     # Canonical OpenAPI schema synced with frontend TypeScript codegen
│   └── Dockerfile.api, docker-compose.yml, alembic.ini, .env.example
└── frontend/            # React 19 + TypeScript + Vite ("Industrial Acoustic Intelligence")
    ├── src/             # AppShell, Login/Register, Dashboard, Analysis Lab, Machines & Calibration, Reports, Alerts, Settings
    ├── e2e/             # Playwright full-stack E2E suite on held-out MIMII WAV clips
    └── vite.config.ts, Dockerfile, nginx.conf.template, vitest.config.ts, .env.example
```

### Runtime Request Flow

```text
Browser (frontend/ :5173 or :3000)
  └──> /api/* Reverse Proxy (Vite in dev, Nginx in Docker — injects X-API-Key server-side)
         └──> FastAPI (backend/ :8000) + SQLite / PostgreSQL
                └──> Preloaded v1.0.0 ONNX Models (sunoguard-ml/artifacts/release/v1.0.0/)
```

---

## Complete Project Progress (Start to Current)

| Phase | Scope & Outcome | Key Verified Results |
| :--- | :--- | :--- |
| **Stage A: Data & Features** | MIMII `6 dB` `fan` + `slider` ingestion, manifest & leak-free splits | **`9,644`** valid WAV clips (`0` invalid/unmatched); train-only `FeatureScaler` & 128-bin log-mel `.npz` caches for all 8 IDs & 2 types |
| **Phase 0: GPU Environment** | WSL2 Ubuntu CUDA setup | `CUDA 13.0`, NVIDIA RTX 2050 (`4 GB` VRAM), `AMP FP16` verified (`sunoguard-ml/reports/phase0_environment.md`) |
| **Phase 1: DenseAE Baseline** | `DenseAutoencoder` (`per_machine_id`, seed `42`) | Trained & exported all 8 `fan` + `slider` scopes (`AUC_arith = 0.9555`, `F1 = 0.8494`; `sunoguard-ml/docs/results/phase1_summary.md`) |
| **Phase 2: Model Comparison** | Cross-architecture benchmark on identical splits | `dense_ae` (`per_machine_type`, `0.9540`), `conv_ae` (`per_machine_id`, `0.9250`), `cnn_embedding` (`per_machine_type`, Mahalanobis `0.9397`) |
| **Phase 3: Robustness & Multi-Seed** | Unified `classify_status()`, `clip_dc` normalization & `mean_std(1.5, 3.0)` | `AUC_arith = 0.9587`, `F1 = 0.8545`; cut simulated smartphone drift **`4x–60x`** across seeds `42–44` |
| **Phase 4: `v1.0.0` Release** | Production model selection & packaging | 8 `dense_ae` `per_machine_id` bundles packaged in `sunoguard-ml/artifacts/release/v1.0.0/` (`18 MB`, `33/33` SHA-256 verified) |
| **Phase 5: FastAPI + DB Backend** | Production API service in `backend/sunoguard_api/` | Preloaded ONNX inference (`58.63 ms` warm p50 / `219.62 ms` E2E p50 / `16.60 rps`), Alembic `0001`/`0002`, debounced alerts, on-site calibration + rollback, Docker Compose |
| **Phase 6: Real-Phone Tooling** | Field calibration UX & weak-scope study | Added `sunoguard ingest-phone`, `sunoguard evaluate-real`, `docs/real_phone_protocol.md`, `docs/calibration_ux.md`, and `fan/id_00` & `fan/id_04` study *(awaiting real user WAVs for field metrics)* |
| **Phase 7: CI/CD & Hardening** | Automation, drift monitoring & expansion prep | Added `.github/workflows/{ci,release}.yml`, `/metrics` + `/drift`, `scripts/build_release.py`, `scripts/estimate_zenodo_sizes.py`, per-type & cross-SNR configs *(large `valve`/`pump` downloads await user approval)* |
| **Full-Stack Web Platform** | React + TS + Vite UI connected end-to-end to FastAPI | OpenAPI-generated types (`generated.ts`), zero secrets in browser JS bundle (`0` matches in `dist/`), all 17 routes wired, WaveSurfer + 1024-pt STFT + real FFT + radial gauge, calibration wizard & optimistic alerts |

---

## Verified Quality & Test Status

- **ML & Backend Python (`sunoguard-ml/` & `backend/`):**
  - `ruff check src tests scripts ../backend/sunoguard_api` — `0` errors
  - `mypy src tests` (`53` files) & `mypy sunoguard_api` (`24` files) — `0` issues
  - `pytest tests` — **`35 passed`** (end-to-end smoke, leakage checks, FastAPI + SQLAlchemy/Alembic, CORS production guard, calibration, alerts, drift, Phase 6/7)
  - `sha256sum -c CHECKSUMS.sha256` (`v1.0.0`) — **`33/33 OK`**
  - `python scripts/check_openapi_contract.py` — OpenAPI schema & `frontend/src/services/api/generated.ts` match
- **Frontend (`frontend/`):**
  - `npm run typecheck` (`tsc --noEmit`) — `0` errors
  - `npm test` (Vitest + MSW) — **`12 passed`** (`2` files: error normalization, zero client `X-API-Key`, GET retries, Analyze `201`/`422`/`404`/`401`/`429`/`500`/network, Calibration Wizard)
  - `npm run build` — `2,543` modules bundled cleanly with `0` API key secrets in `dist/`
  - `npm run e2e` (Playwright Chrome against live FastAPI + Vite proxy) — **`1 passed`** on real held-out `fan/id_00` clips (`00000606.wav` -> `Healthy`, `00000000.wav` -> `Critical` + alert)

---

## Quick Start

### Option A — Local Development (WSL2 Backend + Windows Frontend)

**Terminal 1 — Start FastAPI Backend (uses `backend/.env` with local SQLite):**
```powershell
wsl bash -c "cd '/mnt/c/Users/krish/OneDrive/Attachments/Desktop/Final project/backend' && source ~/.venvs/sunoguard/bin/activate && cp -n .env.example .env && alembic -c alembic.ini upgrade head && uvicorn sunoguard_api.main:get_app --factory --host 127.0.0.1 --port 8000"
```

**Terminal 2 — Start React Frontend (`http://localhost:5173`):**
```powershell
cd "C:\Users\krish\OneDrive\Attachments\Desktop\Final project\frontend"
Copy-Item .env.example .env
npm install
npm run dev
```

### Option B — Full-Stack Docker Compose (PostgreSQL + FastAPI + Nginx Frontend)
```bash
cd backend
cp .env.example .env   # Set strong POSTGRES_PASSWORD and SUNOGUARD_API_KEYS for non-dev use
docker compose up --build
```
- Web UI + `/api` proxy: `http://localhost:3000`
- Direct FastAPI docs: `http://localhost:8000/docs`

---

## Supported Scope & Operational Notes
- **Supported `v1.0.0` Scopes:** `fan` and `slider` (`id_00`, `id_02`, `id_04`, `id_06`) at `6 dB` SNR. `valve` and `pump` are disabled in machine creation until trained & released.
- **Disclosed Scope Caveats:** `fan/id_00` (`AUC ~0.82`) and `fan/id_04` have lower clean separability; `slider/id_04` and `slider/id_06` have small validation sets (`n_val = 53`).
- **On-Site Calibration:** Smartphone mics and room acoustics shift baseline anomaly scores. Record **3–5 minutes (`>= 180 s`)** of verified healthy operation under **Machine Detail → Machine Settings & Calibration** before relying on production alerts.
- **Documentation Index:** See [sunoguard-ml/README.md](sunoguard-ml/README.md), [backend/README.md](backend/README.md), [frontend/README.md](frontend/README.md), and [sunoguard-ml/docs/frontend_integration.md](sunoguard-ml/docs/frontend_integration.md).
