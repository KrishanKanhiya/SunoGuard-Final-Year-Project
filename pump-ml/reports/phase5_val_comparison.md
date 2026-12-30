# Phase 5 — Validation Model Comparison

| Model | Val ROC-AUC | Val PR-AUC | Val Precision | Val Recall | Val F1 |
| :--- | ---: | ---: | ---: | ---: | ---: |
| `logistic_regression_baseline` | 0.7754 | 0.7214 | 0.5517 | 0.7059 | 0.6194 |
| `xgboost` | 0.7681 | 0.6403 | 0.8947 | 0.5000 | 0.6415 |
| `random_forest` | 0.7565 | 0.6072 | 0.9667 | 0.4265 | 0.5918 |
| `isolation_forest_unsupervised` | 0.6970 | 0.4095 | 0.3962 | 0.3088 | 0.3471 |
