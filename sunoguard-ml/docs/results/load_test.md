# SunoGuard AI — Load & Soak Test Report

> **Status:** Local SQLite load test **VERIFIED** (`2026-12-17`) · Full Docker Compose (`PostgreSQL 16 + FastAPI + Nginx`) 30-minute soak test **VERIFIED** (`2026-12-27`).

---

## 1. Local SQLite ASGI Benchmark (Verified `2026-12-17`)
- **Command:** `python scripts/load_test_api.py` (from `sunoguard-ml/`, using `~/.venvs/sunoguard`)
- **Clip:** `real_heldout:00000606.wav` (`fan/id_00` normal 10 s WAV)
- **Workload:** `30` requests at concurrency `4` (`+2` warmup = `32` persisted analyses, `0` errors)

| Metric | Measured Value (This Session) | Prior Baseline Reference (`docs/api_contract_notes.md`) |
| :--- | :---: | :---: |
| Throughput (`rps`) | **13.17 rps** | 16.60 rps |
| Inference `p50` | **79.65 ms** | 58.63 ms |
| Inference `p95` | **201.64 ms** | — |
| End-to-End `p50` | **275.92 ms** | 219.62 ms |
| End-to-End `p95` | **437.17 ms** | — |
| End-to-End `mean` | **288.10 ms** | — |
| Error Rate | **0.00%** (`0 / 30`) | 0.00% |

---

## 2. Docker Compose (`PostgreSQL 16 + FastAPI + Nginx`) 30-Minute Soak Test (Verified `2026-12-27`)
- **Command:** `python scripts/soak_test_docker.py` (targeting `http://127.0.0.1:3000/api/v1/analyze` through Nginx proxy)
- **Raw Output:** `sunoguard-ml/reports/docker_soak_test.json`
- **Workload:** `1805.7 s` (`30m 05.7s`), `2` concurrent workers paced at `1.2 s`, `2,617` requests on held-out `00000606.wav` (`fan/id_00`).

| Metric | Measured Value |
| :--- | :---: |
| Total Requests / Success | **`2,617` / `2,617`** |
| Error Rate | **`0.00%`** (`0` errors) |
| Paced Throughput | **`1.449 rps`** |
| End-to-End `p50` | **`126.04 ms`** |
| End-to-End `p95` | **`200.12 ms`** |
| End-to-End `p99` | **`519.91 ms`** |
| End-to-End `mean` | **`148.43 ms`** |

### Container Memory (`docker stats`, Start -> End at `1805.7 s`)
| Container | Start Mem (`t=2.5 s`) | End Mem (`t=1805.7 s`) | Delta |
| :--- | :---: | :---: | :---: |
| `backend-api-1` (FastAPI + ONNX) | `628.2 MiB` | `1.161 GiB` | `+560.6 MiB` *(rose from `628 MiB` to `1.086 GiB` in first 15 min, then slowed to `+77 MiB` over the second 15 min)* |
| `backend-postgres-1` (PostgreSQL 16) | `39.02 MiB` | `59.79 MiB` | `+20.77 MiB` |
| `backend-frontend-1` (Nginx) | `12.08 MiB` | `19.61 MiB` | `+7.53 MiB` |
