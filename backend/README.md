# SunoGuard AI Backend Service (`sunoguard_api`)

FastAPI + async SQLAlchemy 2.0 + Alembic backend service wrapping exported `sunoguard` ML release bundles (default: `../sunoguard-ml/artifacts/release/v1.0.0`).

## Local Development Workflow
```bash
# From Final project/backend/ (inside ~/.venvs/sunoguard)
pip install -e ../sunoguard-ml
pip install -e .
cp .env.example .env

# Inspect PostgreSQL migration DDL
alembic -c alembic.ini upgrade head --sql

# Run FastAPI dev server
uvicorn sunoguard_api.main:get_app --factory --host 127.0.0.1 --port 8000 --reload
```

## Docker Compose Deployment (PostgreSQL + API + Frontend Proxy)
```bash
# From Final project/backend/ (build context is parent Final project/)
cp .env.example .env
docker compose up --build -d
curl -fsS http://127.0.0.1:8000/v1/health
curl -fsS http://127.0.0.1:8000/v1/ready
# Open http://127.0.0.1:3000 for the Nginx-proxied SunoGuard AI Web Frontend
```

## OpenAPI Contract Sync
Whenever backend request/response schemas change, regenerate the canonical OpenAPI schema and frontend TypeScript client from `sunoguard-ml/`:
```bash
make gen-api
make contract-check
```
