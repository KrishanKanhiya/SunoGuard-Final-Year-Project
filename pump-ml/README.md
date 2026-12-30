# Pump Fault Detection ML (`pump-ml`)

Standalone, leak-free tabular ML pipeline built on the MIMII `0_dB_pump` dataset (`4,205` 10-second clips across `id_00`, `id_02`, `id_04`, `id_06`).

## Folder Structure
- `data/` — Cleaned features (`cleaned_pump_features.parquet/.csv`) and chronological splits (`train/val/test.parquet`)
- `models/` — Saved `StandardScaler` (`preprocessor.joblib`), tuned XGBoost (`best_pump_model.joblib`), and unified bundle (`pump_pipeline_bundle.joblib`)
- `reports/` — Phase 2–7 audit JSON/Markdown reports and EDA/test plots
- `src/` — Pipeline scripts (`data_check.py`, `clean_and_explore.py`, `features_and_split.py`, `train_models.py`, `tune_model.py`, `final_test.py`, `predict.py`)
- `tests/` — `pytest` verification (`test_predict.py`)

## Setup
```powershell
cd pump-ml
python -m venv .venv
.\.venv\Scripts\pip.exe install -r requirements.txt
```

## Run Inference (`predict.py`) on a New CSV
```powershell
cd pump-ml
.\.venv\Scripts\python.exe src\predict.py --input data\cleaned_pump_features.csv --output reports\predictions_sample.csv
```

## Run Tests
```powershell
cd pump-ml
.\.venv\Scripts\pytest.exe -v
```

## Retrain From Scratch (Phases 2–7)
```powershell
cd pump-ml
.\.venv\Scripts\python.exe src\data_check.py
.\.venv\Scripts\python.exe src\clean_and_explore.py
.\.venv\Scripts\python.exe src\features_and_split.py
.\.venv\Scripts\python.exe src\train_models.py
.\.venv\Scripts\python.exe src\tune_model.py
.\.venv\Scripts\python.exe src\final_test.py
```
