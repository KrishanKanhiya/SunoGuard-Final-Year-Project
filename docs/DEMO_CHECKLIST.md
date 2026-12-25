# SunoGuard AI — Live Demo Checklist & Backup Plan

## Pre-Demo Verification (5 Minutes Before)
1. **Verify `v1.0.0` Checksums (`33/33` OK):**
   ```bash
   (cd sunoguard-ml/artifacts/release/v1.0.0 && sha256sum -c CHECKSUMS.sha256)
   ```
2. **Launch Platform:**
   - Run `start_sunoguard.bat` (starts WSL2 FastAPI `:8000` + Vite `:5173` + opens browser).
   - Confirm top-bar health indicator is green (`/v1/ready`: `8` models loaded, `33/33` checksums verified, DB reachable).
3. **Prepare Demo WAV Clips (Backup for Microphone):**
   - Healthy `fan/id_00`: `sunoguard-ml/data/raw/6_dB_fan/fan/id_00/normal/00000606.wav`
   - Abnormal `fan/id_00`: `sunoguard-ml/data/raw/6_dB_fan/fan/id_00/abnormal/00000000.wav`
   - Healthy `slider/id_00`: `sunoguard-ml/data/raw/6_dB_slider/slider/id_00/normal/00000254.wav`
   - Abnormal `slider/id_00`: `sunoguard-ml/data/raw/6_dB_slider/slider/id_00/abnormal/00000000.wav`

## 4-Minute Live Demo Flow
1. **Dashboard (`/dashboard`):** Show fleet KPIs, health distribution, and recent analyses.
2. **Machines (`/machines`):** Click **Add Machine**, show supported `v1.0.0` scopes (`fan`/`slider`, `id_00/02/04/06`) vs unsupported `valve`/`pump` notice, and register `fan/id_00` (pointing out the `weak_clean_auc` caution badge).
3. **Sound Analysis Lab (`/analysis`):**
   - Upload `00000606.wav` -> **Analyse Machine Sound** -> show `Healthy` badge, `0–100` Health Gauge, WaveSurfer waveform, 1024-pt STFT spectrogram, and per-frame MSE chart.
   - Upload `00000000.wav` twice (`SUNOGUARD_ALERT_DEBOUNCE_COUNT=2`) -> show `Critical` status and debounced alert creation.
4. **Calibration & Alerts (`/machines/:id` & `/alerts`):**
   - Open **Machine Settings & Calibration** tab -> explain the mandatory `180–300 s` healthy-only confirmation and 1-click rollback.
   - Open `/alerts` -> click **Acknowledge** -> show operator attribution.

## Known Limitations to State Honestly
- **Scope:** Only `6 dB` `fan` and `slider` (`id_00/02/04/06`) are released in `v1.0.0` (`valve`/`pump` & `0/-6 dB` are optional Phase 7 extensions, not trained).
- **Weak Clean Scopes & Small Validation Sets:** `fan/id_00` (`AUC 0.8203`) and `fan/id_04` (`pAUC 0.6923`) have lower clean separation; `slider/id_04` & `id_06` have `n_val=53` (31.8%–41.0% bootstrap CI width).
- **Phone Drift & Real-Phone Data:** Simulated phone drift is `+82.57%` to `+237.05%`; real-phone WAV validation is pending field recordings.
- **Docker/PostgreSQL & Remote CI:** Docker Compose PostgreSQL 30–60 min soak test and remote GitHub Actions run remain unexecuted on this host (Docker not installed locally; remote CI awaits push + release asset upload).
- **Auth Model:** Login/Register manages local operator session metadata; API auth uses server-side `X-API-Key` injection via `/api` proxy (`SECURITY.md`).
