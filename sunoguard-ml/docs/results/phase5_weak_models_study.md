# Phase 5: Weak Models & Small Validation Set Study

> **Source Data:** `sunoguard-ml/reports/phase5_weak_models_study.json` (generated `2026-12-25` via `python scripts/phase5_weak_models_study.py`).
> `v1.0.0` release artifacts were **not** modified; all seed `43` and `44` models were trained in isolated `artifacts/studies/phase5_weak_models/` on normal-only audio.

---

## 1. Experiment 1 — Multi-Seed (`42, 43, 44`) `fan` Aggregation (`top_k 10%` vs `mean`)

| Scope | Seed | Agg | `val_cv` | Clean AUC | Clean pAUC@0.1 | Clean F1 | Recall | FPR |
| :--- | :---: | :---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `fan/id_00` | 42 | `top_k` | 0.1667 | 0.8203 | 0.6008 | 0.4176 | 0.2678 | 0.0594 |
| `fan/id_00` | 42 | `mean` | **0.1018** | **0.8759** | **0.7287** | **0.5848** | **0.4152** | **0.0198** |
| `fan/id_00` | 43 | `top_k` | 0.1639 | 0.8288 | 0.6064 | 0.3461 | 0.2113 | 0.0396 |
| `fan/id_00` | 43 | `mean` | **0.1000** | **0.8783** | **0.7260** | **0.5921** | **0.4226** | **0.0198** |
| `fan/id_00` | 44 | `top_k` | 0.1823 | 0.7299 | 0.5770 | 0.4331 | 0.2826 | 0.0891 |
| `fan/id_00` | 44 | `mean` | **0.1404** | **0.7624** | **0.6023** | **0.4873** | **0.3292** | 0.0891 |
| `fan/id_04` | 42 | `top_k` | 0.1338 | 0.9253 | 0.6923 | 0.5812 | 0.4167 | 0.0577 |
| `fan/id_04` | 42 | `mean` | **0.0762** | **0.9784** | **0.8863** | **0.8754** | **0.7874** | **0.0385** |
| `fan/id_04` | 43 | `top_k` | 0.1365 | 0.9150 | 0.6780 | 0.5587 | 0.3966 | 0.0769 |
| `fan/id_04` | 43 | `mean` | **0.0812** | **0.9734** | **0.8681** | **0.8267** | **0.7126** | **0.0385** |
| `fan/id_04` | 44 | `top_k` | 0.1377 | 0.9116 | 0.6971 | 0.5473 | 0.3822 | 0.0481 |
| `fan/id_04` | 44 | `mean` | **0.0774** | **0.9686** | **0.8440** | **0.7952** | **0.6695** | 0.0481 |

### Multi-Seed Summary (`mean` vs `top_k 10%`, Seeds `42–44`)
- **`fan/id_00`:** `val_cv` drops `0.1710 -> 0.1141` (`-33.3%`), Clean AUC rises **`0.7930 -> 0.8389`** (`+0.0459`), Clean F1 rises **`0.3989 -> 0.5547`** (`+0.1558`) across all 3 seeds. Note seed `44` still has lower AUC (`0.7624`), reflecting sensitivity on `fan/id_00`.
- **`fan/id_04`:** `val_cv` drops `0.1360 -> 0.0783` (`-42.4%`), Clean AUC rises **`0.9173 -> 0.9735`** (`+0.0562`), Clean F1 rises **`0.5624 -> 0.8324`** (`+0.2700`) across all 3 seeds.

---

## 2. Experiment 2 — `slider/id_04` & `slider/id_06` Small Validation Sets (`n_val = 53`)

### 2.1 `1,000`-Resample `val_normal` Bootstrap (95% CI on Thresholds)
| Scope | `n_val` | Method | Warn Mean | Warn 95% CI | Rel CI Width | Crit Mean | Crit 95% CI |
| :--- | :---: | :---: | ---: | :---: | ---: | ---: | :---: |
| `slider/id_04` | 53 | `mean_std(1.5, 3.0)` | 0.197923 | `[0.167634, 0.230528]` | **31.78%** | 0.246475 | `[0.193174, 0.303063]` |
| `slider/id_04` | 53 | `percentile(95, 99)` | 0.207873 | `[0.166534, 0.274054]` | 51.72% | 0.269928 | `[0.197339, 0.329896]` |
| `slider/id_06` | 53 | `mean_std(1.5, 3.0)` | 0.266800 | `[0.211890, 0.321376]` | **41.04%** | 0.347355 | `[0.249735, 0.439389]` |
| `slider/id_06` | 53 | `percentile(95, 99)` | 0.291712 | `[0.213238, 0.419241]` | 70.62% | 0.385539 | `[0.254357, 0.440100]` |

### 2.2 Held-Out Test Comparison (`seed=42`, `top_k 10%`)
| Scope | Method | Warn Thr | Clean AUC | Clean pAUC@0.1 | Clean F1 | Recall | FPR |
| :--- | :---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `slider/id_04` | `mean_std(1.5, 3.0)` | 0.200787 | 0.9955 | 0.9765 | 0.9889 | 1.0000 | 0.0741 |
| `slider/id_04` | `percentile(95, 99)` | 0.211923 | 0.9955 | 0.9765 | **0.9916** | 1.0000 | **0.0556** |
| `slider/id_06` | `mean_std(1.5, 3.0)` | 0.270632 | 0.9630 | 0.8051 | **0.9419** | **0.9101** | 0.0370 |
| `slider/id_06` | `percentile(95, 99)` | 0.276273 | 0.9630 | 0.8051 | 0.9231 | 0.8764 | 0.0370 |

---

## 3. Honest Recommendation (`v1.0.0` vs `v1.1.0`)
- **`slider/id_04` & `id_06`:** `percentile(95, 99)` has `1.6x–1.7x` wider bootstrap CI (`51.72%` / `70.62%`) than `mean_std(1.5, 3.0)` (`31.78%` / `41.04%`) and lowers `slider/id_06` F1 (`0.9419 -> 0.9231`). **Keep `mean_std(1.5, 3.0)`** and keep the `small_val_normal (n_val=53)` caution badge.
- **`fan/id_00` & `fan/id_04`:** Switching `fan` clip aggregation to `mean` consistently improves both `val_cv` and clean AUC/F1 across all 3 seeds (`42–44`), while `slider` must remain `top_k(10%)`. **`v1.0.0` remains untouched**; `fan` `aggregation="mean"` is ready to ship as `v1.1.0` once approved or paired with real-phone field validation.
