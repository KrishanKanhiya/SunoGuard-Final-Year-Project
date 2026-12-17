# SunoGuard AI — Slide Deck Outline & 4-Minute Demo Script

---

## Part A: 12-Slide Presentation Outline

1. **Title Slide:** *SunoGuard AI: Unsupervised Acoustic Machine Health Monitoring* — Krishan Kanhiya (`v1.0.0-final`).
2. **Problem & Motivation:** Cost of unplanned rotating-machine downtime vs high cost of wired vibration sensors; why low-cost acoustic monitoring helps SMEs/workshops.
3. **Why Unsupervised Learning:** Fault recordings are rare and diverse; train **only on healthy audio** to flag any acoustic deviation.
4. **Dataset & Leakage Prevention:** MIMII `6 dB` `fan` + `slider` (`9,644` clips, `8` IDs), disjoint train/val/test splits, train-only `FeatureScaler`.
5. **DSP & Model Architecture:** `16 kHz` mono -> `128`-bin log-mel -> `clip_dc` normalization -> `DenseAutoencoder` -> `mean_std(1.5, 3.0)` thresholds & `0–100` Health Index.
6. **Model Comparison (`6 dB`):** `DenseAE per_machine_id` (`0.9587` AUC, `0.8545` F1) vs `DenseAE per_type` (`0.9540`), `ConvAE` (`0.9250`), `CNNEmbedding` (`0.9397`).
7. **The Phone-Drift Challenge & On-Site Calibration:** Simulated phone drift (`+82.57%` to `+237.05%`); why 3–5 min (`180–300 s`) healthy calibration + rollback is built into the platform.
8. **Full-Stack System Architecture:** Mermaid diagram — React 19 UI -> `/api` Proxy (`X-API-Key` server-side) -> FastAPI + Alembic + Preloaded ONNX (`33/33` SHA-256).
9. **Security, Privacy & Compliance:** Zero browser secrets (`0` in `dist/`), UUID upload sanitization, `DELETE` cascade + `cleanup_uploads.py`, `MIT` code + `MIMII CC BY-SA 4.0` notice.
10. **Verification & Testing:** `43` ML/API tests (`91.99%` coverage), `20` Vitest + MSW tests, Playwright 4-clip E2E + Axe accessibility, `13.17 rps` / `437.17 ms` E2E p95.
11. **Live Demo Walkthrough:** Register machine -> Analyze normal & abnormal WAVs -> Spectrogram/MSE -> Alert acknowledgment.
12. **Honest Limitations & Future Work:** Weak scopes (`fan/id_00`, `fan/id_04`), real-phone field validation pending WAVs, `valve`/`pump` & cross-SNR expansion, multi-user JWT.

---

## Part B: 3–5 Minute Live Demo Script (Target: 4:00)

- **`0:00 – 0:40` Launch & Health Check:**
  - Run `start_sunoguard.bat` (or show running `:5173` + `:8000`).
  - Point to top-bar status indicator (`/v1/ready`: `8` models loaded, `33/33` checksums verified).
- **`0:40 – 1:20` Machine Registry (`/machines`):**
  - Click **Add Machine**, show supported scopes (`fan` / `slider` `id_00..06`) vs unsupported `valve`/`pump` warning.
  - Register `fan / id_00`, pointing out the `weak_clean_auc` caution badge.
- **`1:20 – 2:30` Sound Analysis Lab (`/analysis`):**
  - Upload held-out normal clip (`00000606.wav`) -> click **Analyse Machine Sound** -> show `Healthy` status, `0–100` Health Gauge, WaveSurfer waveform, 1024-pt STFT spectrogram, and per-frame MSE chart.
  - Upload held-out abnormal clip (`00000000.wav`) twice (demonstrating `debounce=2`) -> show `Critical` status and raised alert.
- **`2:30 – 3:20` Calibration Wizard & Alerts (`/machines/:id` & `/alerts`):**
  - Open **Machine Settings & Calibration** tab -> show healthy-only confirmation lock and rollback capability.
  - Open `/alerts` -> click **Acknowledge** -> show operator attribution.
- **`3:20 – 4:00` Wrap-Up:**
  - Summarize honest limits (calibration needed for phones, `v1.0.0` scope) and invite Q&A.

### Demo Backup Plan (If Something Fails Live)
1. **Microphone Permission / Non-HTTPS LAN Failure:** Switch immediately from **Record Microphone** tab to **Upload Audio** tab and use the local held-out WAV clips (`sunoguard-ml/data/raw/6_dB_fan/fan/id_00/{normal/00000606.wav,abnormal/00000000.wav}`).
2. **WSL2 / Port Conflict Failure:** Play the pre-recorded 3-minute screen-capture backup video of the full flow while narrating live.
