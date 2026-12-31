# Phase 2 — Pump Data Check Report

- **Local `pump-ml/data/` files:** 0 (`[]`)
- **Inspected Pump Dataset:** `sunoguard-ml/data/raw/0_dB_pump/`
- **Total WAV Clips:** `4205`
- **Missing Metadata Values:** `{}`
- **Duplicate Audio Files (SHA-256):** `0`
- **Corrupt / Unreadable Files:** `0`
- **Silent Clips (`rms < 1e-6`):** `0`
- **Stuck / Flatline Clips (`std < 1e-7`):** `0`
- **Clipped Peak Clips (`|peak| >= 0.9999`):** `0`
- **NaN Audio Samples:** `0`
- **Sample Rates:** `{16000: 4205}` | **Channels:** `{8: 4205}` | **Duration Range (s):** `[10.0, 10.0]`

## Class Balance
- **Overall:** `{'normal': 3749, 'abnormal': 456}`

| Machine ID | Normal | Abnormal | Total | Abnormal % |
| :--- | ---: | ---: | ---: | ---: |
| `id_00` | 1006 | 143 | 1149 | 12.4% |
| `id_02` | 1005 | 111 | 1116 | 9.9% |
| `id_04` | 702 | 100 | 802 | 12.5% |
| `id_06` | 1036 | 102 | 1138 | 9.0% |

## Sequence / Time Gap Check
| Machine ID | Label | Count | Seq Min | Seq Max | Missing Seq Numbers |
| :--- | :--- | ---: | ---: | ---: | ---: |
| `id_00` | `abnormal` | 143 | 0 | 142 | 0 |
| `id_00` | `normal` | 1006 | 0 | 1005 | 0 |
| `id_02` | `abnormal` | 111 | 0 | 110 | 0 |
| `id_02` | `normal` | 1005 | 0 | 1004 | 0 |
| `id_04` | `abnormal` | 100 | 0 | 99 | 0 |
| `id_04` | `normal` | 702 | 0 | 701 | 0 |
| `id_06` | `abnormal` | 102 | 0 | 101 | 0 |
| `id_06` | `normal` | 1036 | 0 | 1035 | 0 |

## Is the Data Enough for the Goal?
- **Yes** for **pump anomaly detection** and **binary fault classification (normal vs abnormal)** across 4 pump units (`id_00`, `id_02`, `id_04`, `id_06`), with `3,749` normal clips and `456` abnormal clips (`4,205` total, `10.0 s` each = ~11.7 hours of audio).
- **Note on class imbalance:** Abnormal clips are `10.8%` of the dataset (`456 / 4,205`), so accuracy alone is misleading — we must evaluate with **ROC-AUC, Precision, Recall, F1, and PR-AUC**.
