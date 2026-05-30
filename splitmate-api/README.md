# SplitMate API

Python **FastAPI** service for SplitMate. Postgres is defined at the **monorepo root** in `docker-compose.yml`.

## Setup

```bash
cd splitmate-api
python -m venv .venv
# Windows:
.venv\Scripts\activate
# macOS/Linux:
# source .venv/bin/activate

pip install -r requirements.txt
copy .env.example .env
```

Start Postgres from repo root: `docker compose up -d`

## Run

```bash
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

- `GET /api/health` — liveness  
- `GET /docs` — OpenAPI UI  

## Database schema (manual SQL)

To create tables yourself (instead of relying on app startup `create_all`), run:

```bash
psql -h localhost -U splitmate -d splitmate -f sql/schema.sql
```

File: **`sql/schema.sql`** — matches `app/models/entities.py`. The script **drops** those tables if they exist, then recreates them (safe for a fresh dev DB; do **not** run blindly on production with data).

## Layout

- `app/main.py` — FastAPI app and CORS  
- `app/core/config.py` — settings (`DATABASE_URL`, `CORS_ORIGINS`)  

## Platform console

Operator UI lives in **`splitmate-superadmin-console`** (separate Vite app, port 5174). This API serves `/api/ops/*` for that app only. The customer `splitmate-ui` bundle does not include admin routes.

`CORS_ORIGINS` (comma-separated) must include customer and admin web origins, e.g. `http://localhost:5173,http://localhost:5174`.
- `app/api/routes/` — routers (start with `health.py`)  

Next steps: SQLAlchemy models, Alembic migrations, auth and CRUD routes per **`IMPLEMENTATION_ROADMAP.md`**.
