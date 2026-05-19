# SplitMate monorepo

This repository uses **Option 1 — monorepo** layout:

| Directory | Purpose |
|-----------|---------|
| **`splitmate-ui`** | React + Vite frontend (SplitMate UI). |
| **`splitmate-api`** | Python FastAPI backend (to be wired to Postgres). |

Root **`docker-compose.yml`** starts **PostgreSQL** for local development.

## Quick start

### Database

From the repository root:

```bash
docker compose up -d
```

Postgres: `localhost:5432`, database `splitmate`, user/password `splitmate` / `splitmate`.

### API

```bash
cd splitmate-api
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

- Health: `http://127.0.0.1:8000/api/health`  
- Docs: `http://127.0.0.1:8000/docs`

### UI

```bash
cd splitmate-ui
npm install
npm run dev
```

The dev server proxies **`/api`** to **`http://127.0.0.1:8000`**. Start **`splitmate-api`** and Postgres first, then open the app and use **Register** / **Login** on `/login` (no Base44).

If you still have an old **`node_modules`** folder at the **repository root** from before the layout change, you can delete it; installs should run only under **`splitmate-ui`**.

See **`IMPLEMENTATION_ROADMAP.md`** for the full FastAPI + Postgres + UI parity plan.
