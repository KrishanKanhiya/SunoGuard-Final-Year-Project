# SunoGuard AI — Final-Year Project Report (Draft)

> **Author:** Krishan Kanhiya · **Release:** `v1.0.0-final` · **Date:** `2026-12-17`
> *Note: Every metric in this draft comes directly from verified repository artifacts (`README.md`, `MODEL_CARD.md`, `docs/PROGRESS.md`, `docs/results/load_test.md`, and `sunoguard-ml/docs/results/`). Real-phone field metrics remain `_TBD_` pending user WAV recordings.*

---

## 1. Problem Statement
Unplanned mechanical failures in industrial rotating equipment (fans, linear actuators, pumps, valves) cause costly downtime and safety hazards. Traditional vibration-based predictive maintenance requires expensive accelerometers and wiring, whereas **unsupervised acoustic monitoring** learns normal machine sound patterns and flags early anomalies using low-cost microphones or smartphones—without requiring labeled fault examples during training.

## 2. Related Work
- **Unsupervised Acoustic Anomaly Detection:** Autoencoder reconstruction error (`DenseAE`, `ConvAE`) and deep embedding density scoring (`CNNEmbedding` + Mahalanobis/GMM) trained on normal-only log-mel spectrograms (DCASE / MIMII benchmark paradigm).
- **Domain Shift & On-Site Calibration:** Microphone frequency response, distance, and room reverberation shift baseline reconstruction error, requiring per-machine threshold calibration rather than fixed universal thresholds.

## 3. Dataset & Leak-Free Splits
- **Dataset:** MIMII Sound Dataset (`Zenodo 3384388`, `CC BY-SA 4.0`, Hitachi, Ltd.).
- **Evaluated `6 dB` SNR Subset (`fan` + `slider`):** **`9,644`** valid WAV clips (`0` invalid/unmatched) across 8 machine IDs (`id_00`, `id_02`, `id_04`, `id_06` for both `fan` and `slider`).
- **Leakage Controls:** Strict train/validation/test file separation, train-only `FeatureScaler` fitting, and healthy-only calibration (`mean_std(1.5, 3.0)` on validation-normal clips).

## 4. Method
1. **Signal Processing & Feature Extraction:** Resample to `16 kHz` mono, enforce audio validation (`>= 0.5 s`, non-silence `RMS >= 1e-4`), extract `128`-bin log-mel spectrograms, and apply `clip_dc` normalization (`Phase 3` recipe) to suppress microphone DC/gain shift.
2. **Model (`DenseAutoencoder`):** Trained exclusively on normal frames (`seed=42` for `v1.0.0`, multi-seed `42–44` verified in Phase 3), exported to **ONNX** + **TorchScript** (`33/33` SHA-256 verified).
3. **Thresholding & Health Mapping:** `mean_std(1.5, 3.0)` computes `warning_threshold` ($\mu + 1.5\sigma$) and `critical_threshold` ($\mu + 3.0\sigma$) on normal data; unified `classify_status()` maps scores to `Healthy`, `Warning`, or `Critical` and a monotonic `0–100` Health Index.

## 5. Experiments & Verified Results

### 5.1 Architecture Comparison (`6 dB` MIMII `fan` + `slider`)
| Scope (`6 dB`) | Model | Granularity | AUC (Arith) | AUC (Harm) | pAUC@0.1 | F1 @ Threshold | Phone Stress AUC Delta | Eval CPU Latency (ms / 10s) |
| :--- | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| `fan` + `slider` (Phase 1) | `dense_ae` | `per_machine_id` | 0.9555 | — | — | 0.8494 | — | — |
| **`fan` + `slider` (`v1.0.0` Selected)** | `dense_ae` | `per_machine_id` | **0.9587** | **0.9549** | **0.8617** | **0.8545** | **-0.1266** | 78.30 |
| `fan` + `slider` (Phase 2) | `dense_ae` | `per_machine_type` | 0.9540 | 0.9474 | 0.8684 | 0.8026 | -0.3445 | 20.32 |
| `fan` + `slider` (Phase 2) | `conv_ae` | `per_machine_id` | 0.9250 | 0.9125 | 0.8028 | 0.6901 | -0.1402 | 106.24 |
| `fan` + `slider` (Phase 2) | `cnn_embedding` | `per_machine_type` | 0.9397 | 0.9313 | 0.8477 | 0.8282 | -0.3466 | 103.99 |

### 5.2 Released `v1.0.0` Per-Scope Performance
| Scope (`6 dB`) | Clean AUC | Clean pAUC | Clean F1 (`ms15`) | Std Phone Drift% | `val_normal` (`n_val`) |
| :--- | :---: | :---: | :---: | :---: | :---: |
| `fan/id_00` | 0.8203 | 0.6008 | 0.4176 | +82.57% | 101 *(weak clean AUC)* |
| `fan/id_02` | 0.9888 | 0.9418 | 0.9614 | +124.57% | 102 |
| `fan/id_04` | 0.9253 | 0.6923 | 0.5812 | +109.23% | 103 *(weak clean AUC)* |
| `fan/id_06` | 0.9918 | 0.9568 | 0.9890 | +111.98% | 102 |
| `slider/id_00` | 1.0000 | 1.0000 | 0.9903 | +165.99% | 107 |
| `slider/id_02` | 0.9847 | 0.9202 | 0.9660 | +141.24% | 107 |
| `slider/id_04` | 0.9955 | 0.9765 | 0.9889 | +237.05% | 53 *(small `n_val`)* |
| `slider/id_06` | 0.9630 | 0.8051 | 0.9419 | +156.02% | 53 *(small `n_val`)* |

### 5.3 Real-Phone Field Validation
- Protocol (`docs/real_phone_protocol.md`), validator (`scripts/validate_phone_metadata.py`), CLI (`sunoguard ingest-phone`, `sunoguard evaluate-real`), and summary template (`docs/results/real_phone_summary.md`) are verified on synthetic fixtures; **real-phone field metrics remain `_TBD_`** awaiting user recordings.

## 6. System Design
- **Backend (`backend/sunoguard_api/`):** FastAPI + async SQLAlchemy 2.0 + Alembic (`0001`/`0002`, SQLite `PRAGMA foreign_keys=ON` & PostgreSQL), preloading all 8 `v1.0.0` ONNX bundles once at startup, with debounced alerts (`debounce=2`), 3–5 min healthy calibration + rollback, `/drift` monitoring, and Prometheus `/metrics`.
- **Frontend (`frontend/`):** React 19 + TypeScript + Vite console ("Industrial Acoustic Intelligence") with WaveSurfer waveform, 1024-pt STFT spectrogram `<canvas>`, FFT spectrum, calibration wizard, and `/api` reverse proxy injecting `X-API-Key` server-side (`0` secrets in `dist/`).

## 7. Testing & Hardening
- **ML & Backend:** `43 passed` (`pytest`), **`91.99%`** `sunoguard_api` coverage (`>= 80%` gate), `ruff` (`0` errors), strict `mypy` (`54` files, `0` issues), OpenAPI contract check (`OK`), `33/33` SHA-256 checksums (`OK`), SQLite load benchmark (`13.17 rps`, `79.65 ms` infer p50, `437.17 ms` E2E p95).
- **Frontend:** `20/20` Vitest + MSW tests, `2/2` Playwright E2E (4 held-out clips across `fan/id_00` & `slider/id_00`, desktop/mobile responsive, `@axe-core/playwright` 0 severe violations), `npm audit --omit=dev` (`0` vulnerabilities).

## 8. Limitations
- Only `6 dB` `fan` and `slider` (`id_00/02/04/06`) are released in `v1.0.0`; `valve`, `pump`, and `0 dB`/`-6 dB` SNR are not yet trained.
- Simulated phone drift (`+82.57%` to `+237.05%`) makes on-site `180–300 s` healthy calibration mandatory; real-phone field metrics are pending recordings.
- Docker Compose PostgreSQL 30–60 min soak test and live GitHub Actions remote run await Docker/push.

## 9. Conclusion & Future Work
SunoGuard AI demonstrates an end-to-end, reproducible, zero-browser-secret industrial acoustic monitoring platform achieving **`0.9587`** arithmetic mean ROC-AUC on MIMII `6 dB` `fan` + `slider` with real-time ONNX inference (`~80 ms` p50). Future work includes real-phone field validation, `valve`/`pump` and cross-SNR (`0 dB`, `-6 dB`) expansion, multi-user JWT auth, and PostgreSQL soak testing.
