# Phase 7 — Final Test Evaluation Report

- **Test Rows:** `634` (`564` normal / `70` abnormal)
- **Decision Threshold:** `0.36`
- **ROC-AUC:** `0.8690` | **PR-AUC:** `0.6187`
- **Precision:** `0.3419` | **Recall:** `0.5714` | **F1:** `0.4278`
- **Confusion Matrix:** `TN=487, FP=77, FN=30, TP=40`

## Per-Pump Breakdown
| Machine ID | Rows | Abnormal | ROC-AUC | Precision | Recall | F1 |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: |
| `id_00` | 173 | 22 | 0.9979 | 1.0000 | 0.3636 | 0.5333 |
| `id_02` | 168 | 17 | 0.9945 | 0.2024 | 1.0000 | 0.3366 |
| `id_04` | 121 | 15 | 1.0000 | 0.6000 | 1.0000 | 0.7500 |
| `id_06` | 172 | 16 | 0.9764 | 0.0000 | 0.0000 | 0.0000 |

## Top 10 Important Features
| Rank | Feature | Importance |
| ---: | :--- | ---: |
| 1 | `rms_energy_roll5_mean` | 0.0922 |
| 2 | `mfcc_8_std` | 0.0815 |
| 3 | `mfcc_3_std` | 0.0662 |
| 4 | `mfcc_5_std` | 0.0545 |
| 5 | `mfcc_1_mean_roll5_mean` | 0.0472 |
| 6 | `is_id_04` | 0.0433 |
| 7 | `mfcc_3_mean` | 0.0416 |
| 8 | `spectral_bandwidth_mean` | 0.0406 |
| 9 | `crest_factor_roll5_mean` | 0.0338 |
| 10 | `spectral_rolloff_mean` | 0.0310 |
