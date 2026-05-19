# SplitMate UI

React + Vite application (SplitMate expense splitter).

## Setup

```bash
npm install
```

## Run (with local API)

1. From repo root: `docker compose up -d` (Postgres).
2. From `splitmate-api`: `uvicorn app.main:app --reload --host 127.0.0.1 --port 8000`.
3. Here: `npm run dev` — Vite proxies **`/api`** to the FastAPI server.

Open the app, go to **`/login`**, **Register** a user, then use the app. Auth token is stored in **`localStorage`** as `splitmate_access_token`.

There is **no Base44** dependency anymore.
