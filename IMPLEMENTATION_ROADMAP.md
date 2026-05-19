# SplitMate — Full Stack Implementation Roadmap

**Goal:** Same application — **UI, client-side logic, and behavior** — backed by **Python FastAPI**, **PostgreSQL**, and the existing **React + Vite** frontend (not a rewrite of screens).

**Monorepo layout (Option 1, active):** **`splitmate-ui`** = React + Vite frontend · **`splitmate-api`** = FastAPI backend · Root **`docker-compose.yml`** = Postgres.

This document is the working plan: analyze first, then execute in phases.

---

## Part A — Full application analysis (current state)

### A.1 Tech stack (today)

| Layer | What you have |
|--------|----------------|
| UI | React 18, React Router 6, Tailwind, Radix/shadcn-style UI kit |
| Data fetching | TanStack React Query (`queryKey`: `groups`, `expenses`, `settlements`, `user` on 404 page) |
| Domain math | `src/lib/balanceCalculator.js` — net balances + simplified “who owes whom” (pure JS, **stays as-is**) |
| Backend (today) | Base44 (`@base44/sdk`, `@base44/vite-plugin`) — entities + auth |
| Assets | Logo hosted on `media.base44.com` (static URL in `AppLayout.jsx`; optional to self-host later) |

**Note:** `package.json` lists Stripe packages; **no Stripe usage** was found under `src/`. No change required for parity unless you add billing later.

### A.2 Routes and features

| Route | Page | Behavior |
|-------|------|----------|
| `/` | `Dashboard.jsx` | Loads current user; groups (member filter); expenses + settlements lists; aggregates totals and “you owe / you’re owed” via `calculateGroupBalances`; recent activity + group shortcuts |
| `/groups` | `Groups.jsx` | Lists groups for user; create group dialog |
| `/groups/:id` | `GroupDetail.jsx` | Group header; add/edit expense; settle up; edit group; delete expense; delete group (cascades deletes for all expenses + settlements client-side before group delete) |
| `/expenses` | `Expenses.jsx` | All expenses + filter by group |
| `/settlements` | `Settlements.jsx` | Outstanding balances per group + settlement history |
| `*` | `PageNotFound.jsx` | 404; optional “admin note” if `user.role === 'admin'` |

**Shell:** `splitmate-ui/src/App.jsx` wraps `AuthProvider` → `QueryClientProvider` → `Router`. Authenticated shell uses `AppLayout` (sidebar + mobile nav + logout).

### A.3 Client-side logic (must not change for parity)

- **Balance / debt math:** `calculateGroupBalances(expenses, settlements, members)` in `splitmate-ui/src/lib/balanceCalculator.js` — expenses (splits + equal fallback) + settlements, then `simplifyDebts`.
- **Expense validation:** `AddExpenseDialog` — custom split total must match amount (0.01 tolerance).
- **Group members:** Creator email always included; dedupe; `member_names` map built on save in `CreateGroupDialog`.

### A.4 Data contract the UI expects (JSON shapes)

These are the **API contracts** your FastAPI + Postgres layer must satisfy so **pages and dialogs do not need JSX changes** (only the client that fills `queryFn` / mutations changes).

**User (`auth.me`):**

- `email`, `full_name` (used in dashboard greeting and dialogs)
- Optional: `role` (only `PageNotFound` checks `role === 'admin'` for an extra message)

**Group:**

- `id`, `name`, `description`, `category`, `members` (array of emails), `member_names` (object email → string), `currency`, `created_by` (used when editing to split “other” members), `created_date` (sorting + activity)

**Expense:**

- `id`, `group_id`, `description`, `amount`, `paid_by`, `split_type` (`equal` | `custom`), `splits` (object email → number), `date` (string `yyyy-MM-dd`), `currency`, `created_date`

**Settlement:**

- `id`, `group_id`, `paid_by`, `paid_to`, `amount`, `currency`, `note`, `created_date`

### A.5 All Base44 touchpoints (files to rewire)

| File | Role |
|------|------|
| `splitmate-ui/src/api/base44Client.js` | Replace with FastAPI HTTP client |
| `splitmate-ui/src/lib/app-params.js` | Replace Base44 env keys with `VITE_API_URL`; simplify token storage keys if desired |
| `splitmate-ui/src/lib/AuthContext.jsx` | Remove `createAxiosClient` + Base44 public-settings flow; call your `/auth/*` + `/me` |
| `splitmate-ui/src/pages/*.jsx` (5 pages) | Same UI; swap data calls to API module |
| `splitmate-ui/src/components/groups/*.jsx`, `expenses/AddExpenseDialog.jsx` | Same |
| `splitmate-ui/src/components/layout/AppLayout.jsx` | Logout → your API |
| `splitmate-ui/src/lib/PageNotFound.jsx` | `me()` → your API |
| `splitmate-ui/vite.config.js` | Remove `@base44/vite-plugin`; add `server.proxy` `/api` → FastAPI (dev) |

**No change required for parity** (if responses match): `splitmate-ui/src/lib/balanceCalculator.js`, `StatCard.jsx`, `RecentActivity.jsx`, `BalanceSummary.jsx`, most of `components/ui/*`.

### A.6 Auth flow (today)

- `AuthContext` loads “public app settings” from Base44, then token-based `me()`.
- Unauthenticated → `navigateToLogin()` (Base44 hosted login).
- Errors: `user_not_registered`, `auth_required`.

**Your FastAPI app** should implement a **clear** model: e.g. email + password register/login, or magic link, or OAuth — and map outcomes to the same UX (loading, redirect to login, optional “not registered” screen).

---

## Part B — Target architecture

```
Browser (React Vite, localhost:5173)
    │  fetch /api/...  (cookie or Authorization: Bearer)
    ▼
FastAPI (uvicorn, e.g. localhost:8000)
    │  SQLAlchemy 2 / asyncpg / psycopg
    ▼
PostgreSQL
```

**Development:** Vite `proxy` forwards `/api` to FastAPI so the frontend keeps same-origin requests and avoids CORS friction.

**Production:** Static Vite build on CDN or same host; API on `https://api.yourdomain.com` or path-based routing behind a reverse proxy (nginx).

---

## Part C — Repository layout (how we work on it)

Pick one and stick to it:

**Option 1 — Monorepo (active in this repository)**

```
splitmate-app/
  splitmate-ui/          # React + Vite (SplitMate frontend)
    src/
    package.json
    vite.config.js
    ...
  splitmate-api/         # Python FastAPI
    app/
      main.py
      api/
      core/
    requirements.txt
    .env.example
  docker-compose.yml     # Postgres (root)
  README.md
  IMPLEMENTATION_ROADMAP.md
```

**Option 2 — Two repos**  
Separate `splitmate-ui` repo + `splitmate-api` repo. More overhead for CI and versioning.

For “we will work on it together,” **Option 1 monorepo** (as above) is what this project uses.

---

## Part D — PostgreSQL schema (starting point)

Normalize users; store flexible maps as JSONB.

**Tables (logical):**

1. **`users`** — `id` (UUID), `email` UNIQUE, `password_hash` (if email/password), `full_name`, `role` (optional text), `created_at`
2. **`groups`** — `id`, `name`, `description`, `category`, `currency`, `created_by_user_id` FK → users, `created_at`
3. **`group_members`** — `group_id`, `user_id`, `display_name` (optional override)  
   - *Alternative:* keep `members` as JSONB array of emails on `groups` to match Base44 literally (faster port, weaker integrity).
4. **`expenses`** — `id`, `group_id`, `description`, `amount` (numeric), `paid_by_email` or `paid_by_user_id`, `split_type`, `splits` JSONB, `expense_date` (date), `currency`, `created_at`
5. **`settlements`** — `id`, `group_id`, `paid_by` / `paid_to` (emails or user FKs), `amount`, `currency`, `note`, `created_at`

**Indexes:** `(group_id)`, `(created_at DESC)` on expenses and settlements; unique `users.email`.

**API response mapping:** SQL rows → JSON exactly as in **A.4** (`created_date` can be ISO string from `created_at`; `member_names` + `members` arrays built in Python).

**Group delete:** Implement **DB cascade** (ON DELETE CASCADE) or transactional delete in one API call so the frontend’s sequential deletes are optional (you can still keep the same UI code calling delete endpoints in a loop, or add one `DELETE /groups/{id}` that does everything server-side — latter is cleaner).

---

## Part E — FastAPI design

### E.1 Suggested Python stack

- FastAPI + Uvicorn  
- Pydantic v2 for request/response models (mirror JSON in A.4)  
- SQLAlchemy 2.0 + Alembic migrations  
- `asyncpg` or `psycopg` (async recommended)  
- Auth: **HTTP-only secure cookies** (refresh + access) *or* **JWT in Authorization header** — pick one; cookies simplify CSRF considerations with SameSite.

### E.2 Module layout

```
splitmate-api/app/
  main.py              # FastAPI app, CORS, router mount
  core/config.py       # DATABASE_URL, SECRET_KEY, CORS origins
  core/security.py     # hash password, create session/token (add when needed)
  db/session.py        # engine, SessionLocal / async session (add when needed)
  models/              # SQLAlchemy models (add when needed)
  schemas/             # Pydantic read/write DTOs (add when needed)
  api/routes/
    health.py          # present
    auth.py            # add
    groups.py          # add
    expenses.py        # add
    settlements.py     # add
  services/            # authorization: user in group_members? (add when needed)
```

### E.3 REST endpoints (minimal set for parity)

| Method | Path | Purpose |
|--------|------|---------|
| POST | `/api/auth/register` | Optional |
| POST | `/api/auth/login` | Returns session / sets cookie |
| POST | `/api/auth/logout` | Clear session |
| GET | `/api/auth/me` | Current user `{ id, email, full_name, role? }` |
| GET | `/api/groups` | Groups where current user is a member; `order=created_desc` |
| POST | `/api/groups` | Create |
| PATCH | `/api/groups/{id}` | Update |
| DELETE | `/api/groups/{id}` | Delete group + children (server-side) |
| GET | `/api/expenses` | Query params: `limit`, `order`; filter by membership |
| POST | `/api/expenses` | Create |
| PATCH | `/api/expenses/{id}` | Update |
| DELETE | `/api/expenses/{id}` | Delete |
| GET | `/api/settlements` | Same pattern |
| POST | `/api/settlements` | Create |
| DELETE | `/api/settlements/{id}` | Delete |

Prefix `/api` matches a typical Vite proxy.

### E.4 Authorization rules (must match mental model of app)

- User may only read/write **groups they belong to**.
- Expenses and settlements scoped to those groups.
- `Group.filter({ members: email })` becomes SQL: groups where **that email** is in `group_members` or members array.

### E.5 CORS / cookies

- If **cookie auth:** set `Access-Control-Allow-Credentials: true`, specific `Allow-Origins` (not `*` with credentials).  
- Vite dev: proxy avoids CORS for browser calls to same origin `/api`.

---

## Part F — Frontend integration plan (Vite React)

1. **Add** `splitmate-ui/src/api/client.js` (or `.ts`) — `fetch` wrapper with base URL `import.meta.env.VITE_API_URL` or relative `/api`.
2. **Add** `splitmate-ui/src/api/splitmateApi.js` — functions: `getMe`, `listGroups`, `createGroup`, … matching current usage in pages (can mirror old method names internally).
3. **Replace** imports of `base44` in the 12 files listed in A.5 with `splitmateApi` (or keep one barrel `api/index.js`).
4. **Rewrite** `splitmate-ui/src/lib/AuthContext.jsx` to your bootstrap: no Base44 public-settings; call `/api/auth/me` on load; on 401 set `auth_required` and show login / redirect to a **new** `Login.jsx` route if you add one (today login is external — you will add a minimal login page for local auth unless you use SSO).
5. **`splitmate-ui/vite.config.js`:** remove `base44` plugin; add:

```js
server: {
  proxy: {
    '/api': { target: 'http://127.0.0.1:8000', changeOrigin: true },
  },
},
```

6. **`splitmate-ui/.env.development`:** `VITE_API_URL=/api` or empty + proxy only.
7. **Remove** `@base44/sdk` and `@base44/vite-plugin` from `splitmate-ui/package.json` when nothing imports them.

**Preservation rule:** Do not edit JSX structure in pages unless a field name truly cannot be mapped on the server — **map in Pydantic** instead.

---

## Part G — Execution phases (how we work through it)

Use this as a sprint checklist.

| Phase | Deliverable | “Done” criteria |
|-------|-------------|-----------------|
| **G0** | Repo layout + `docker-compose` Postgres + FastAPI skeleton | `GET /health` returns 200 |
| **G1** | Alembic + tables + seed script (optional dev user) | Migrations apply cleanly |
| **G2** | Auth: register/login/me/logout + tests | Postman/curl can auth; `me` returns shape in A.4 |
| **G3** | Groups CRUD + membership checks | JSON matches Group shape; filter by member email works |
| **G4** | Expenses CRUD | Matches Expense shape; limits/order like current lists |
| **G5** | Settlements CR + delete | Matches Settlement shape |
| **G6** | Group delete cascade (server) | One call deletes group + related rows |
| **G7** | Frontend swap: API client + AuthContext + remove Base44 | App runs on Vite + proxy; no Base44 env |
| **G8** | Manual QA using checklist below | Stakeholder sign-off |

### G.9 Manual parity checklist (same behavior)

- [ ] Dashboard: stats, recent activity ordering, group links  
- [ ] Create / edit group with categories and member emails  
- [ ] Group detail: balances match `balanceCalculator` for same JSON  
- [ ] Add expense: equal + custom split validation  
- [ ] Edit / delete expense  
- [ ] Settle up + settlement list + note display  
- [ ] Delete group removes expenses + settlements  
- [ ] Expenses page: filter by group  
- [ ] Settlements page: aggregated debts + history  
- [ ] Logout clears session; unauthenticated cannot hit protected APIs  
- [ ] 404 page; admin note if `role === 'admin'`

---

## Part H — Optional follow-ups (not required for parity)

- Self-host logo under `public/` and update `AppLayout` src once.  
- E2E tests (Playwright) against FastAPI test DB.  
- OpenAPI export from FastAPI for frontend types (openapi-typescript).

---

## Part I — Summary

| Question | Answer |
|----------|--------|
| Same UI? | Yes — keep React components; replace **data + auth wiring** only. |
| Same logic? | Yes — keep `balanceCalculator.js` and dialog validation as-is. |
| Same functionality? | Yes — implement **E.3** + **A.4** contracts on FastAPI + Postgres. |
| How to achieve? | **Monorepo**, **Postgres schema (D)**, **FastAPI (E)**, **Vite proxy + API client (F)**, **phased delivery (G)**. |

**Next step when you start coding:** Phase **G0** (skeleton + Postgres) + write **OpenAPI or a one-page JSON example** for `GET /groups` and `GET /auth/me` so frontend and backend agree on the contract before building every route.

---

*Generated from analysis of `src/` in this repository. Update this roadmap as decisions (auth method, monorepo layout) are finalized.*
