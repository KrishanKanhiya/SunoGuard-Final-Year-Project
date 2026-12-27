# SunoGuard AI — Release Hardening Progress Log

## Phase Checklist
- [x] **Phase 0:** Baseline Freeze & Audit (`2026-12-17`)
- [x] **Phase 1:** Clean-Machine Install & Docker Verification (`2026-12-27`, Option A/B/C verified)
- [x] **Phase 2:** Backend Test Hardening (`2026-12-17`, `91.40%` coverage, 3/3 runs pass)
- [x] **Phase 3:** Frontend Test Hardening & Remote CI (`2026-12-27`, `20/20` Vitest + `2/2` Playwright + `0` secrets + GitHub Actions CI green [`52114209188`](https://github.com/KrishanKanhiya/SunoGuard-Final-Year-Project/actions/runs/52114209188))
- [ ] **Phase 4:** Real-Phone Study *(NOT RUN — tooling & template ready; deferred by user without physical WAVs)*
- [x] **Phase 5:** Load & Soak Test (PostgreSQL) (`2026-12-27`, Docker Compose + 30-min PostgreSQL soak: `2,617/2,617` OK, `0%` err, `200.12 ms` p95)
- [x] **Phase 6:** Security, Privacy & Auth Honesty (`2026-12-17`, `SECURITY.md`, TLS example, retention cleanup, path-traversal test)
- [ ] **Phase 7:** Optional Extensions *(Skipped by user — deferred)*
- [x] **Phase 8:** Documentation & Compliance (`2026-12-17`, `LICENSE`, `NOTICE`, `MODEL_CARD.md`, Mermaid/API/Calibration/Limitations in `README.md`)
- [x] **Phase 9:** Release Freeze (`2026-12-17`, `requirements.lock.txt`, `CHANGELOG.md`, `v1.0.0-final` tag, backup archive; remote GitHub CI awaits push)
- [x] **Phase 10:** Academic Deliverables (`2026-12-17`, report draft, 12-slide outline, 4-min demo script + backup plan)

---

## 2026-12-17 — Phase 0: Baseline Freeze & Audit

- **Git Branch:** `release-hardening` (created after committing `README.md` update on `main`: `096ad12`).

### Recorded Environment Versions
- **Windows Host OS:** `Microsoft Windows NT 10.0.26300.0`
- **WSL2 Kernel / OS:** `Linux-6.18.58.1-microsoft-standard-WSL2-x86_64-with-glibc2.43`
- **Python (WSL2 venv `~/.venvs/sunoguard`):** `Python 3.14.4`
- **PyTorch / CUDA / ONNX Runtime:** `torch 2.14.1+cu130` (`cuda_available=True`, `CUDA 13.0`), `onnxruntime 1.32.0`
- **Node.js / npm (Windows):** `v24.13.1` / `11.8.0`

### Baseline Verification Table
| Check | Scope | Status | Count / Output |
| :--- | :--- | :---: | :--- |
| `make lint` | `ruff check src tests` | PASS | `0` errors (`All checks passed!`) |
| `make typecheck` | `mypy src tests` | PASS | `53` source files, `0` issues |
| `make test` | `pytest tests` | PASS | `35 passed` (`16` warnings) |
| `make api-test` | `pytest -v tests/test_api.py` | PASS | `5 passed` (`6` warnings) |
| `npm run typecheck` | `tsc --noEmit` (`frontend/`) | PASS | `0` errors |
| `npm test` | Vitest + MSW (`frontend/`) | PASS | `12 passed` across `2` test files |
| `npm run build` | `tsc --noEmit && vite build` | PASS | `2543` modules transformed (`dist/`) |
| Playwright E2E | `e2e/sunoguard.spec.ts` (live `:8000` + `:5173`) | PASS | `1 passed` (`7.6s` test / `8.9s` total) |
| Release Checksums | `sha256sum -c CHECKSUMS.sha256` (`v1.0.0`) | PASS | `33/33` files `OK` |

### Hardcoded Absolute Paths Found (Non-Artifact Source & Docs)
Scanned source, config, script, and doc files (excluding `node_modules/`, `dist/`, `.git/`, `artifacts/`, `reports/`, `data/`, `.venv/`, `__pycache__/`, `openapi.json`, `generated.ts`, `package-lock.json`):
1. `README.md:120` — `/mnt/c/Users/krish/OneDrive/Attachments/Desktop/Final project/backend`
2. `README.md:125` — `C:\Users\krish\OneDrive\Attachments\Desktop\Final project\frontend`

*(Will be replaced with `<PROJECT_ROOT>` / relative paths in Phase 1.)*

---

## 2026-12-17 — Phase 1: Clean-Machine Install & Docker Verification (`NEEDS-USER-INPUT`)

### Issues Hit in Fresh-Clone Audit & Fixes Applied
1. **Hardcoded local paths in `README.md:120,125`:** Replaced `/mnt/c/Users/krish/...` and `C:\Users\krish\...` with `<PROJECT_ROOT>` / relative paths (`backend`, `frontend`).
2. **Gitignored model artifacts (`sunoguard-ml/artifacts/`):** Fresh clone had no `sunoguard-ml/artifacts/release/v1.0.0/`, causing backend startup to fail with `FileNotFoundError: Missing release checksum manifest`. Documented *Obtaining Model Artifacts* (release bundle or build-from-source + `sha256sum -c CHECKSUMS.sha256`) and fixed `.gitignore` (`sunoguard-ml/artifacts/*` so `.gitkeep` is tracked).
3. **`wsl_setup.sh` & `backend/pyproject.toml` missing `sunoguard_api` and `aiosqlite`:** Added `aiosqlite>=0.20.0` to `backend/pyproject.toml`, updated `sunoguard-ml/scripts/wsl_setup.sh` to install `backend/` editable (`pip install -e "${REPO_DIR}/backend"`), and verified imports.
4. **`start_sunoguard.bat` pre-flight gaps:** Added explicit checks for `sunoguard-ml\artifacts\release\v1.0.0\CHECKSUMS.sha256` and WSL2 `~/.venvs/sunoguard/bin/activate` with clear setup instructions if missing.
5. **Option B PostgreSQL default in `.env.example`:** Updated `README.md` Option B command to configure SQLite (`sqlite+aiosqlite:///./sunoguard_local.db`) cleanly when PostgreSQL is not running locally, and added a **Troubleshooting** section.
6. **Option C (`docker compose up --build`):** **BLOCKED** — `docker` is not installed on Windows or WSL2 (`docker: command not found`). Static inspection of `backend/docker-compose.yml`, `backend/Dockerfile.api`, `frontend/Dockerfile`, and `frontend/nginx.conf.template` confirms `pg_isready` + `api` (`/v1/ready`) + `frontend` (`:3000`, `/api/` -> `X-API-Key` injection) wiring is present, pending live execution once Docker is available or skipped by user.

### Fresh-Clone Verification Results
- **Frontend clean install (`%TEMP%\sg-fe-test`, no `node_modules`/`.env`):** `npm ci` (`330 packages`), `npm run typecheck` (`0 errors`), `npm test` (`12 passed` across `2` files), `npm run build` (`2543 modules`, `dist/` built) — **PASS**.
- **Backend fresh-clone Option B (`/tmp/sunoguard-fresh-clone` + `v1.0.0` bundle):** `sha256sum -c CHECKSUMS.sha256` (`33` OK), `alembic -c alembic.ini upgrade head` (`0001` -> `0002`), `GET /v1/health` (`{"status":"ok","app_version":"1.0.0"}`), `GET /v1/ready` (`{"status":"ready","models_loaded":8,"release_version":"1.0.0","db_reachable":true,"checksums_verified_count":33}`) — **PASS**.
- **Hardcoded path scan (`git grep`):** `0` hits in tracked non-artifact files.

---

## 2026-12-17 — Phase 2: Backend Test Hardening (`DONE`)

### What Was Added & Wired
- Added `sunoguard-ml/tests/test_api_hardening.py` (8 async/unit tests using isolated per-test SQLite DBs + Alembic migrations):
  - All 8 supported `v1.0.0` scopes (`fan/id_00`, `fan/id_02`, `fan/id_04`, `fan/id_06`, `slider/id_00`, `slider/id_02`, `slider/id_04`, `slider/id_06`) analyze with `201`.
  - Typed audio & payload errors: corrupt (`422`), silent (`422`), too short (`422`), unsupported format `.mp3` (`415`), `>15 MB` payload (`413`).
  - Unsupported categories (`valve`, `pump` -> `404`) and SQLite `PRAGMA foreign_keys=ON` enforcement (`IntegrityError` on orphan FK).
  - Auth (`401`/`403`) and sliding-window rate limiter (`429` -> reset after window).
  - Alert debouncing reset on `Healthy` clip + ack + filter queries.
  - Calibration `<180 s` rejection (`422`), threshold updates, and multi-step rollback restoring exact prior/default thresholds.
  - `/drift` synthetic score histories: `stable` (`drift_detected=False`), `gradual_rise` (`drift_detected=True`), `sudden_jump` (`drift_detected=True`).
  - Production CORS wildcard rejection and explicit origin acceptance.
- Wired `pytest-cov` (`--cov=../backend/sunoguard_api --cov-fail-under=80`) into `sunoguard-ml/Makefile` (`api-test`) and `sunoguard-ml/.github/workflows/ci.yml`.

### Verification
- `make lint` (`ruff check src tests`): **PASS** (`All checks passed!`)
- `make typecheck` (`mypy src tests`): **PASS** (`54` source files, `0` issues)
- `make api-test` (3 consecutive runs of `test_api.py` + `test_api_hardening.py`): **PASS** (`13 passed`, `0` flakes across 3 runs)
- **Coverage (`sunoguard_api`):** **`91.40%`** (`1360` stmts, `117` missed, gate `>= 80%`)

---

## 2026-12-17 — Phase 3: Frontend Test Hardening (`DONE`)

### What Was Added & Fixed
- Added `frontend/src/tests/hardeningFlows.test.tsx` (8 Vitest + MSW failure-mode tests):
  - Client upload validation: wrong file type (`.txt`), oversize (`>15 MB`), too short (`<0.5 s`), silent (`RMS < 1e-4`), weak-scope caveat badge (`Model caveat: weak_clean_auc`), and mid-upload `Cancel` abort.
  - HTTP `413` & `415` API error mapping (complementing `401`, `404`, `422`, `429`, `500`, and network down in `integrationFlows.test.tsx`).
  - Microphone capture failure modes: missing `navigator.mediaDevices`, denied mic permission (`Permission denied`), and start -> stop -> restart recording cycle.
  - Optimistic alert acknowledge with rollback (`Ack Failed — Reverted`) on `500` server failure.
  - Active calibration rollback on `MachineDetailPage` and unsupported `valve`/`pump` warning in `MachineFormModal`.
- Expanded `frontend/e2e/sunoguard.spec.ts`:
  - Full-stack E2E across 4 held-out MIMII clips (`fan/id_00` normal `00000606.wav` + abnormal `00000000.wav` x2 for `debounce=2`, `slider/id_00` normal `00000254.wav` + abnormal `00000000.wav`), history, and alert acknowledgment.
  - Desktop (`1440x900`) & mobile (`390x844`) responsive layout overflow check (`scrollWidth <= innerWidth + 2`) and `@axe-core/playwright` WCAG AA accessibility smoke test across `/dashboard`, `/machines`, `/analysis`, `/alerts`, `/models`.
- Fixed real accessibility issues discovered by `@axe-core/playwright`:
  - Updated `--text-muted` in `frontend/src/index.css` from `#728399` (`4.32:1`) to `#8496ac` (`>= 4.5:1` WCAG AA contrast on `#111e30`).
  - Added `aria-label` attributes to `<select>` controls in `frontend/src/pages/AnalysisPage.tsx` and `frontend/src/pages/AlertsPage.tsx`.

### Verification
- `npm run typecheck`: **PASS** (`0` errors)
- `npm test` (Vitest + MSW): **PASS** (`3` test files, `20 passed`)
- Playwright E2E + Responsive + Axe: **PASS** (`2 passed` in `18.8s`)
- `npm run build` + `dist/` secret scan: **PASS** (`2543` modules, `secret_hits=0`)

---

## 2026-12-17 — Phase 4: Real-Phone Study (`NEEDS-USER-INPUT`)

### Tooling & Templates Prepared
- Finalized `sunoguard-ml/docs/real_phone_protocol.md`: added file naming convention, safe fault-simulation guidance (with explicit **NO unsafe actions** warning), and exact validation/ingest/evaluation CLI commands.
- Added `sunoguard-ml/scripts/validate_phone_metadata.py`: pre-flight validator for CSV schema, WAV readability, sample rate (`>= 16 kHz`), duration (`>= 0.5 s`), non-silence, session-disjointness (`calibration` vs `eval`), and `>= 180 s` calibration audio per unit.
- Created `sunoguard-ml/docs/results/real_phone_summary.md`: results-report template covering `AUC`, `pAUC@0.1`, `F1`, `False-Alarm Rate (/hr)`, and `Detection Delay (s)` before vs after calibration, per phone and per scope (`_TBD_` until real recordings are supplied).

### Dummy-Folder End-to-End Verification (`/tmp/sg_phone_dummy`, deleted after test)
- `python scripts/validate_phone_metadata.py`: **PASS** (`23 active rows validated across 1 unit(s); calibration durations={'dummy_fan02': 190.0}`)
- `sunoguard ingest-phone`: **PASS** (`Ingested 23 valid clips (0 rejected)`)
- `sunoguard evaluate-real`: **PASS** (`Evaluated 1 unit(s) -> real_eval.json & real_eval.md`)
- `ruff check scripts/validate_phone_metadata.py`: **PASS** (`All checks passed!`)

---

## 2026-12-17 — Phase 5: Load & Soak Test (`BLOCKED` on PostgreSQL/Docker; SQLite Verified)

### Verification
- `python scripts/load_test_api.py` (`30` requests, concurrency `4`, `real_heldout:00000606.wav`, SQLite):
  - `throughput_rps`: **13.17 rps** (`0` errors, `32` persisted analyses)
  - `inference_p50_ms`: **79.65 ms**, `inference_p95_ms`: **201.64 ms**
  - `e2e_p50_ms`: **275.92 ms**, `e2e_p95_ms`: **437.17 ms**, `e2e_mean_ms`: **288.10 ms**
- Saved to `sunoguard-ml/docs/results/load_test.md`.
- **Blocked:** `pg_isready` / `docker` not installed (`command not found`), so the 30–60 minute PostgreSQL soak test remains unexecuted.

---

## 2026-12-17 — Phase 6: Security, Privacy & Auth Honesty (`DONE`)

### What Was Added & Verified
- Created `SECURITY.md` documenting:
  - Honest Login/Register UI session vs shared server-side `X-API-Key` proxy auth + minimal JWT upgrade path.
  - HTTPS / LAN smartphone microphone guidance + `frontend/nginx.tls.conf.example`.
  - Audio/DB storage locations, `DELETE /v1/machines/{id}` cascade, and `backend/scripts/cleanup_uploads.py` age-based retention script.
  - Verified security checks (`413`, `422`, `415`, path traversal, production CORS wildcard rejection, `0` secrets in `dist/`, `npm audit --omit=dev` = `0 vulnerabilities`, `pip-audit` advisory in CI / not installed locally).
- Added path-traversal upload test (`../../etc/evil.wav` -> sanitized UUID inside `upload_dir`) to `sunoguard-ml/tests/test_api_hardening.py`.
- Updated `README.md` with plain auth-honesty note and link to `SECURITY.md`.

---

## 2026-12-17 — Phase 8: Documentation & Compliance (`DONE`)

### What Was Added & Updated
- Created `LICENSE` (MIT) and `NOTICE` (MIMII CC BY-SA 4.0 attribution, non-legal-advice share-alike implications for audio/weights, and supervisor confirmation checklist).
- Created `MODEL_CARD.md` with verified `v1.0.0` metrics, per-scope weaknesses, simulated phone drift (`+82.57%` to `+237.05%`), mandatory calibration requirement, out-of-scope uses, and ethical notes.
- Updated `README.md` with a Mermaid runtime architecture diagram, `backend/openapi.json` API reference pointer, `calibration_ux.md` calibration guide, verified Phase 2–6 status table, and honest **Limitations & Future Work**.

---

## 2026-12-17 — Phase 9: Release Freeze (`DONE` locally; remote CI awaits push)

### What Was Added & Verified
- Pinned Python dependencies in `requirements.lock.txt` (`161` packages) alongside `frontend/package-lock.json`.
- Added root `.github/workflows/ci.yml` for monorepo CI (`ml-and-backend` + `frontend-and-contract`).
- Verified `scripts/build_release.py` cleanly into `/tmp/sg_release_check/v1.0.1-rc1` (`33` checksums OK, temp folder deleted) while keeping `v1.0.0` immutable (`33/33` SHA-256 OK).
- Updated `sunoguard-ml/CHANGELOG.md` with `[1.0.0-final] - 2026-12-17`.
- Created annotated git tag `v1.0.0-final` and backup archive `backups/sunoguard-v1.0.0-final-backup.tar.gz` (source + `v1.0.0` bundle + checksums + docs).
- Full local gate: `make lint` (`0` errors), `make typecheck` (`54` files, `0` issues), `make contract-check` (`OK`), `pytest tests` (`43 passed`, `91.99%` `sunoguard_api` coverage), `frontend` (`20/20` Vitest + `npm run build` `0` secrets).

---

## 2026-12-17 — Phase 10: Academic Deliverables (`DONE`)

### What Was Added
- `docs/academic/project_report_draft.md`: Full project report outline and draft sections using only verified metrics (`_TBD_` for pending real-phone WAVs).
- `docs/academic/slides_and_demo_script.md`: 12-slide presentation outline, 4-minute live demo script, and mic/video backup plan.
