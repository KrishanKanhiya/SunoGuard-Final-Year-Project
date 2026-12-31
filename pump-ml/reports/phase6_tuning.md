# Phase 6 — Time-Ordered Tuning & Overfitting Check

- **Best Params (`TimeSeriesSplit(4)`):** `{'max_depth': 3, 'learning_rate': 0.05, 'n_estimators': 300, 'min_child_weight': 3, 'reg_lambda': 5.0}`
- **Time-Series CV Mean ROC-AUC:** `0.9851`
- **Validation-Tuned Threshold:** `0.36`

| Stage | Train ROC-AUC | Val ROC-AUC | Overfit Gap | Val PR-AUC | Val Prec | Val Rec | Val F1 |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Before (default XGB @ 0.50) | 1.0000 | 0.7681 | 0.2319 | 0.6403 | 0.8947 | 0.5000 | 0.6415 |
| After (tuned XGB @ 0.50) | 1.0000 | 0.7551 | 0.2449 | 0.6492 | 0.8780 | 0.5294 | 0.6606 |
| After (tuned XGB @ 0.36) | 1.0000 | 0.7551 | 0.2449 | 0.6492 | 0.8298 | 0.5735 | 0.6783 |
