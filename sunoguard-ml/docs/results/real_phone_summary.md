# Real-Phone Field Validation Summary

> **Status:** **PENDING REAL RECORDINGS** — Template prepared in Phase 4. No real smartphone WAVs have been supplied yet; all metric cells remain `_TBD_` until `sunoguard ingest-phone` and `sunoguard evaluate-real` are executed on user-supplied recordings.

---

## 1. Traceability (Commands & Input File List)
- **Validator Command:** `python scripts/validate_phone_metadata.py --metadata-csv data/real_phone/metadata.csv`
- **Ingest Command:** `sunoguard ingest-phone --metadata-csv data/real_phone/metadata.csv --output artifacts/real_phone/phone_manifest.json`
- **Evaluation Command:** `sunoguard evaluate-real --manifest artifacts/real_phone/phone_manifest.json --release-dir artifacts/release/v1.0.0 --output reports/real_phone_evaluation.json`
- **Input Metadata CSV:** `sunoguard-ml/data/real_phone/metadata.csv`
- **Phones Tested:** `_TBD_`
- **Scopes & Clip Counts:** `_TBD_`

---

## 2. Before vs After On-Site Calibration (Per Phone & Scope)

| Phone Model | Scope (`type/id`) | Condition | ROC-AUC | pAUC@0.1 | F1 | False-Alarm Rate (/hr) | Detection Delay (s) | Mean Normal Drift (%) |
| :--- | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| `_TBD_` | `_TBD_` | Before Calibration (Clean `v1.0.0`) | `_TBD_` | `_TBD_` | `_TBD_` | `_TBD_` | `_TBD_` | `_TBD_` |
| `_TBD_` | `_TBD_` | After Calibration (`180–300s` healthy) | `_TBD_` | `_TBD_` | `_TBD_` | `_TBD_` | `_TBD_` | `_TBD_` |
| `_TBD_` | `_TBD_` | Simulated `phone_stress.py` Baseline | `_TBD_` | `_TBD_` | `_TBD_` | `_TBD_` | `_TBD_` | `_TBD_` |

---

## 3. Small-Sample Confidence & Field Caveats
- Report exact `n_calibration_clips`, `n_eval_normal`, `n_eval_abnormal`, and disjoint `session_id`s once real recordings are ingested.
- Note confidence intervals / binomial uncertainty for small eval counts (`n < 30`).
- Compare measured real-phone score drift against `phone_stress.py` simulation predictions honestly.
