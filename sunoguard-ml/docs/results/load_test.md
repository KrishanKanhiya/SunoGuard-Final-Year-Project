# SunoGuard AI — Load & Soak Test Report

> **Status:** Local SQLite load test **VERIFIED** (`2026-12-17`). PostgreSQL 30–60 min Docker soak test **BLOCKED** (Docker / PostgreSQL not installed on this host).

---

## 1. Local SQLite ASGI Benchmark (Verified)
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

All measured latencies are well below the ~1,000 ms (`1 s`) E2E `p95` target.

---

## 2. PostgreSQL 30–60 Minute Docker Soak Test (Pending Docker/PostgreSQL)
- **Blocked By:** Neither `docker` nor `psql`/`pg_isready` is installed on the host.
- **How to Execute Once Docker Compose Is Running:**
  ```bash
  cd backend && docker compose up --build -d
  # Then run sustained ramp/steady/soak traffic against http://127.0.0.1:8000/v1/analyze
  # while polling /metrics and `docker stats` for RSS memory, DB connections, and error rate < 1%.
  ```
