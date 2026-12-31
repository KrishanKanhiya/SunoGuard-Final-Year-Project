# Model Card — SunoGuard AI `v1.0.0` (`dense_ae`, `per_machine_id`)

## 1. Model Details & Intended Use
- **Release Version:** `v1.0.0` (`sunoguard-ml/artifacts/release/v1.0.0/`, `33/33` SHA-256 verified)
- **Architecture:** `DenseAutoencoder` (`per_machine_id`, 128-bin log-mel spectrogram frames with `clip_dc` normalization, train-only `FeatureScaler`, and `mean_std(1.5, 3.0)` thresholds via `classify_status()`)
- **Supported Scopes (`6 dB` SNR):** `fan` (`id_00`, `id_02`, `id_04`, `id_06`) and `slider` (`id_00`, `id_02`, `id_04`, `id_06`) — 8 per-ID models total.
- **Intended Use:** Decision-support acoustic anomaly screening for industrial fans and linear sliders after **3–5 minutes (`>= 180 s`) of on-site healthy calibration**.

## 2. Training Data
- **Dataset:** MIMII `6 dB` `fan` + `slider` (`9,644` valid WAV clips total across train/val/test, leak-free splits, train-only scaler fitting, seed `42` for `v1.0.0` release; multi-seed `42–44` verified in Phase 3).
- **Normal-Only Training:** Models are trained exclusively on healthy (`normal`) audio.

## 3. Quantitative Evaluation (`6 dB` MIMII Held-Out Test Split)
- **Overall (`fan` + `slider`, Phase 3 `clip_dc`):** Arithmetic Mean ROC-AUC **`0.9587`**, Harmonic Mean ROC-AUC **`0.9549`**, Mean pAUC@0.1 **`0.8617`**, Mean F1 **`0.8545`**, Mean Eval CPU Latency **`78.30 ms / 10s`**.

| Scope (`6 dB`) | Clean ROC-AUC | Clean pAUC@0.1 | Clean F1 (`ms15`) | Warn / Crit Thresholds | Std Phone AUC / Drift% | `val_normal` (`n_val`) |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| `fan/id_00` | 0.8203 | 0.6008 | 0.4176 | 0.144669 / 0.173614 | 0.6477 / +82.57% | 101 *(weak clean AUC)* |
| `fan/id_02` | 0.9888 | 0.9418 | 0.9614 | 0.178766 / 0.190798 | 0.9229 / +124.57% | 102 |
| `fan/id_04` | 0.9253 | 0.6923 | 0.5812 | 0.153509 / 0.179175 | 0.8583 / +109.23% | 103 *(weak clean AUC)* |
| `fan/id_06` | 0.9918 | 0.9568 | 0.9890 | 0.136357 / 0.156695 | 0.8730 / +111.98% | 102 |
| `slider/id_00` | 1.0000 | 1.0000 | 0.9903 | 0.194052 / 0.244091 | 0.7505 / +165.99% | 107 |
| `slider/id_02` | 0.9847 | 0.9202 | 0.9660 | 0.184581 / 0.229200 | 0.8549 / +141.24% | 107 |
| `slider/id_04` | 0.9955 | 0.9765 | 0.9889 | 0.200787 / 0.252052 | 0.7948 / +237.05% | 53 *(small `n_val`)* |
| `slider/id_06` | 0.9630 | 0.8051 | 0.9419 | 0.270632 / 0.354911 | 0.9542 / +156.02% | 53 *(small `n_val`)* |

## 4. Per-Scope Weaknesses & Phone-Drift Behavior
- **Weak Clean Scopes:** `fan/id_00` (`AUC 0.8203`, `F1 0.4176`) and `fan/id_04` (`pAUC 0.6923`, `F1 0.5812`) exhibit lower separation on clean MIMII audio; surfaced as caution badges in `/v1/models` and the UI. Follow-up multi-seed (`42–44`) evaluation (`sunoguard-ml/docs/results/phase5_weak_models_study.md`) confirmed `mean` frame aggregation improves `fan/id_00` (`+0.0459` AUC) and `fan/id_04` (`+0.0562` AUC) consistently across seeds, while `v1.0.0` remains immutable pending real-phone validation.
- **Small Validation Sets:** `slider/id_04` and `slider/id_06` have `n_val = 53` clips; 1,000-resample `val_normal` bootstrap shows `31.78%` and `41.04%` relative 95% CI width under `mean_std(1.5, 3.0)` (still `1.6x–1.7x` tighter than `percentile(95, 99)`).
- **Simulated Phone Drift:** Smartphone microphone bandpass + room reverberation shifts normal anomaly scores upward by **`+82.57%` to `+237.05%`** under `phone_stress.py` simulation.
- **Mandatory Calibration Requirement:** Uncalibrated phone audio will produce elevated false alarms. Users **must** run **3–5 minutes (`180–300 s`)** of verified healthy on-site calibration before relying on alerts (`allow_uncalibrated_alerts=false` by default).

## 5. Out-of-Scope Uses & Ethical Notes
- **Unsupported Equipment:** `valve`, unknown machine IDs, and non-`6 dB` `fan`/`slider` SNR regimes are out of scope in `v1.0.0`.
- **Not a Mechanical Diagnosis or Safety Interlock:** Anomaly scores (`MSE`) and Health Index (`0–100`) are screening indicators, not confirmed mechanical fault diagnoses, failure probabilities, or safety-critical shutdown triggers. Always confirm with qualified maintenance personnel.
- **Privacy:** Avoid recording human speech near machinery; uploaded WAVs are stored with UUID filenames and can be removed via `DELETE /v1/machines/{id}` or `backend/scripts/cleanup_uploads.py`.

---

## 6. `v1.1.0-pump` Addendum (`0 dB` MIMII Pump, `mean` Scoring, No Retraining)
- **Release Location:** `sunoguard-ml/artifacts/release/v1.1.0-pump/` (`17/17` SHA-256 verified; `v1.0.0` remains untouched).
- **Method:** Existing `0_dB_pump` `dense_ae` (`per_machine_id`) ONNX/TorchScript bundles using **`mean` frame aggregation** and `val_normal` `mean_std(1.5, 3.0)` thresholds.
- **Experiment 1 Final-Half Evaluation (`top_k=0.10` vs `mean`, single run, `val_normal` thresholds):**
  - **Aggregates (`mean` vs `top_k=0.10`):** Mean ROC-AUC **`0.8004`** (vs `0.7602`), Harmonic ROC-AUC **`0.7728`** (vs `0.7238`), Mean pAUC@0.1 **`0.7621`** (vs `0.7363`), Mean F1 **`0.5716`** (vs `0.5481`).

| Scope (`0 dB` Pump) | `final` (N / Abn) | Warn / Crit Thresholds (`mean`) | ROC-AUC (`mean` / `top_k=0.10`) | pAUC@0.1 (`mean`) | Precision (`mean`) | Recall (`mean`) | F1 (`mean`) | FPR (`mean`) | Reliability Flag |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| `pump/id_00` | `50 / 72` | 0.276607 / 0.315817 | 0.7186 / 0.7228 | 0.6520 | 0.8889 | 0.2222 | 0.3556 | 0.0400 | `low_reliability` |
| `pump/id_02` | `51 / 55` | 0.224818 / 0.260011 | 0.6103 / 0.5319 | 0.6563 | 1.0000 | 0.2545 | 0.4058 | 0.0000 | `low_reliability` |
| `pump/id_04` | `35 / 50` | 0.349326 / 0.418816 | **1.0000** / 0.9834 | **1.0000** | **1.0000** | **0.9800** | **0.9899** | **0.0000** | Standard (`mimii_0db_only`) |
| `pump/id_06` | `52 / 51` | 0.154747 / 0.185043 | 0.8725 / 0.8028 | 0.7400 | 0.9500 | 0.3725 | 0.5352 | 0.0192 | `low_reliability` |

- **Pump Limitations:**
  - **Tested only on MIMII `0 dB` recordings. Not validated on real phones or other pumps.**
  - **`low_reliability` on `pump/id_00`, `pump/id_02`, and `pump/id_06`:** Recall at `val_normal` thresholds is low (`22.2%–37.3%`); **a `Healthy` result does not rule out a fault.**
