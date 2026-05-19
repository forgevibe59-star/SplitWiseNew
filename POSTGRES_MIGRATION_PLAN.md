# SplitMate: Postgres Backend Migration Plan

> **Repository layout:** The React app lives in **`splitmate-ui/`** (paths like `src/...` in this doc mean `splitmate-ui/src/...`).

This document analyzes the current **SplitMate** (Base44) application and outlines how to move persistence to **PostgreSQL** while keeping **the same behavior and UI**.

---

## 1. Is it possible with no UI changes?

**Mostly yes, with the right approach.**

- **UI (JSX, components, pages, styles):** You can keep **all** presentational code unchanged if you preserve the **same data shapes** and **same async call patterns** the screens already use (React Query + `base44.entities.*` + `base44.auth.me()`).
- **What must change (non-UI):** Anything that talks to Base44 today: the API client, auth bootstrap (`AuthContext`), Vite/Base44 proxy config, and environment variables. Practically, you add a **backend** that uses Postgres and either:
  - **Option A (recommended):** Introduce a small **data access layer** (e.g. `src/api/splitmateApi.js`) that mirrors the operations the UI needs, then **swap imports** in the few files that call `base44` (pages + dialogs + `AuthContext` + `AppLayout` + `PageNotFound`) **without** editing layout or form markup; or  
  - **Option B:** Implement a **drop-in object** exported from `base44Client.js` with the same method names as the SDK (`entities.Group.filter`, etc.) that internally `fetch`es your REST API — **fewer import edits**, more work inside one module.

**Strict “zero files touched”** is not realistic: at minimum **`base44Client.js`**, **`AuthContext.jsx`**, and **`vite.config.js`** must change because they are hard-wired to Base44. **Zero JSX line changes** is achievable if only those wiring layers change and your API returns JSON identical to what the UI expects today.

---

## 2. Current application architecture

| Layer | Technology | Role |
|--------|-------------|------|
| UI | React 18, Vite 6, React Router 6 | Dashboard, Groups, Group detail, Expenses, Settlements |
| State / server cache | TanStack React Query | `queryKey`s: `groups`, `expenses`, `settlements` |
| Styling | Tailwind CSS, Radix UI, shadcn-style components | Layout, dialogs, tables |
| Backend (today) | **Base44** (`@base44/sdk`, `@base44/vite-plugin`) | Auth + CRUD for entities |
| Business logic (client) | `src/lib/balanceCalculator.js` | Net balances and simplified debts from expenses + settlements |

**Routes** (`src/App.jsx`):

- `/` — Dashboard  
- `/groups` — Group list  
- `/groups/:id` — Group detail (expenses, settlements, balances)  
- `/expenses` — All expenses (with optional group filter)  
- `/settlements` — Settlements across groups  
- `*` — `PageNotFound`

**Files that call Base44 (must be rewired for Postgres):**

| File | Usage |
|------|--------|
| `src/api/base44Client.js` | `createClient` — app id, token, URLs |
| `src/lib/app-params.js` | Reads `VITE_BASE44_*`, URL params, `localStorage` |
| `src/lib/AuthContext.jsx` | Public app settings via `/api/apps/public`, `base44.auth.me`, logout, login redirect |
| `src/pages/Dashboard.jsx` | `auth.me`, `Group.filter`, `Expense.list`, `Settlement.list` |
| `src/pages/Groups.jsx` | Same pattern |
| `src/pages/GroupDetail.jsx` | Same + `Expense.delete`, `Settlement.delete`, `Group.delete` |
| `src/pages/Expenses.jsx` | Same |
| `src/pages/Settlements.jsx` | Same |
| `src/lib/PageNotFound.jsx` | `auth.me` |
| `src/components/layout/AppLayout.jsx` | `auth.logout` |
| `src/components/groups/CreateGroupDialog.jsx` | `auth.me`, `Group.create` / `update` |
| `src/components/expenses/AddExpenseDialog.jsx` | `Expense.create` / `update` |
| `src/components/groups/SettleUpDialog.jsx` | `Settlement.create` |

**Files that do *not* need changes for a backend swap** (if API contracts match):  
`balanceCalculator.js`, most of `components/ui/*`, `BalanceSummary.jsx`, `StatCard.jsx`, `RecentActivity.jsx` (as long as `created_date` and fields stay consistent).

---

## 3. Data model implied by the UI (for Postgres)

The UI never defines SQL; it expects **JSON objects** with the following fields.

### 3.1 User (from `base44.auth.me()`)

Used fields:

- `email` — membership lists, queries  
- `full_name` — display in dialogs (`CreateGroupDialog`)

Your backend should expose a **current user** endpoint returning at least `{ id, email, full_name }` (or map into this shape in the client adapter).

### 3.2 Group (`base44.entities.Group`)

| Field | Type (logical) | Notes |
|-------|------------------|--------|
| `id` | string (UUID ok) | URL `/groups/:id`, compares to route param |
| `name` | string | Required on create |
| `description` | string | Optional |
| `category` | string | `trip`, `friends`, `roommates`, `family`, `work`, `other` |
| `members` | string[] (emails) | Filter: “groups where `members` contains current user email” |
| `member_names` | object (email → display name) | JSON/JSONB in Postgres |
| `currency` | string | Default `₹` in forms |
| `created_by` | string (email) | Used when editing to exclude creator from “other members” list in dialog |
| `created_date` | ISO datetime | Sorting `"-created_date"`; optional display |

**Queries to support:**

- List groups for user: **contains** semantics on `members` (array or join table).  
- Create / update / delete group.

### 3.3 Expense (`base44.entities.Expense`)

| Field | Type | Notes |
|-------|------|--------|
| `id` | string | |
| `group_id` | string | FK to group |
| `description` | string | |
| `amount` | number | |
| `paid_by` | string (email) | |
| `split_type` | string | `equal` or `custom` |
| `splits` | object (email → number) | JSONB; optional keys depend on split |
| `date` | string (`yyyy-MM-dd`) | Expense date |
| `currency` | string | |
| `created_date` | ISO datetime | `RecentActivity`, sorting |

**Queries:** `list` with sort by `created_date` desc (with sensible limit); filter by `group_id` is done **in the client** today — you may keep that or push down to SQL for performance.

### 3.4 Settlement (`base44.entities.Settlement`)

| Field | Type | Notes |
|-------|------|--------|
| `id` | string | |
| `group_id` | string | |
| `paid_by` | string (email) | Who paid |
| `paid_to` | string (email) | Recipient |
| `amount` | number | |
| `currency` | string | |
| `note` | string | Optional |
| `created_date` | ISO datetime | `RecentActivity`, sorting |

---

## 4. Suggested PostgreSQL schema (starting point)

You can normalize members (cleaner for constraints) or use **JSONB** for speed of migration.

**Option A — normalized (recommended for integrity)**

- `users` — `id`, `email` UNIQUE, `password_hash` or OAuth id, `full_name`, `created_at`  
- `groups` — `id`, `name`, `description`, `category`, `currency`, `created_by_user_id`, `created_at`  
- `group_members` — `group_id`, `user_id`, `display_name` (or derive from `users`)  
- `expenses` — `id`, `group_id`, `description`, `amount`, `paid_by_user_id`, `split_type`, `expense_date`, `currency`, `splits` JSONB, `created_at`  
- `settlements` — `id`, `group_id`, `paid_by_user_id`, `paid_to_user_id`, `amount`, `currency`, `note`, `created_at`  

API layer maps **user id ↔ email** so the frontend still receives **emails** in JSON (no UI change).

**Option B — fast port (more like Base44 documents)**

- `groups` with `members` **text[]** or JSONB and `member_names` JSONB  
- `expenses` / `settlements` with email strings and JSONB `splits`  

Add indexes on `group_id`, `created_at`, and GIN/trigram as needed for `members` containment.

---

## 5. Auth: what you replace

Today:

- Token in URL / `localStorage` (see `app-params.js`)  
- `AuthContext` calls Base44 **public settings** and `base44.auth.me()`  
- Login redirect via `base44.auth.redirectToLogin`  

For Postgres + your API, typical pattern:

- **Session cookie (httpOnly)** or **JWT** in `Authorization` header  
- Endpoints: `POST /auth/register`, `POST /auth/login`, `POST /auth/logout`, `GET /auth/me`  
- **Authorization rules:** e.g. only users in `group_members` can read/write that group’s expenses and settlements  

`AuthContext.jsx` should be rewritten to use your endpoints but can keep the **same React context shape** (`user`, `isAuthenticated`, `isLoadingAuth`, `logout`, etc.) so **consumers** need no or minimal edits.

---

## 6. API surface to implement (mirror current behavior)

Implement server routes that cover every SDK call used:

| Operation | Used in |
|-----------|---------|
| `GET /auth/me` | All pages using `base44.auth.me()` |
| `POST /auth/login`, logout, etc. | `AuthContext`, `AppLayout` |
| `GET /groups?memberEmail=` or equivalent | Replace `Group.filter({ members: email })` |
| `POST /groups`, `PATCH /groups/:id`, `DELETE /groups/:id` | CreateGroupDialog, GroupDetail |
| `GET /expenses?limit=&order=`, `POST`, `PATCH`, `DELETE` | Dashboard, lists, dialogs, GroupDetail |
| `GET /settlements?...`, `POST`, `DELETE` | Same |

Response JSON should match existing field names (`group_id`, `paid_by`, `member_names`, `created_date`, …) to avoid touching JSX.

---

## 7. Vite / project config after migration

- Remove or disable `@base44/vite-plugin` when no longer proxying to Base44.  
- Add **dev proxy** in `vite.config.js` from `/api` → your local Node server (optional, avoids CORS during dev).  
- Replace `VITE_BASE44_*` with e.g. `VITE_API_URL=http://localhost:4000`.  
- You may remove `@base44/sdk` from `package.json` once nothing imports it.

---

## 8. Phased implementation plan

### Phase 0 — Preparation

1. Export or manually document **sample JSON** for one group, a few expenses, and settlements from Base44 (for contract tests).  
2. Lock the **API contract** (OpenAPI or a short markdown spec) matching section 3.

### Phase 1 — Backend skeleton

1. Node (Express/Fastify) or your preferred stack + `pg` (or Prisma/Drizzle).  
2. Migrations creating tables from section 4.  
3. Implement `GET /auth/me` and session/JWT plumbing (even stub user first).

### Phase 2 — Read path

1. Implement list endpoints for groups, expenses, settlements.  
2. Add client adapter + point React Query `queryFn`s at your API (or swap `base44Client` implementation).  
3. Verify Dashboard, Groups, Group detail, Expenses, Settlements **look identical**.

### Phase 3 — Write path

1. Group create/update/delete with cascades or explicit deletes (match current GroupDetail behavior).  
2. Expense create/update/delete.  
3. Settlement create/delete.

### Phase 4 — Auth hardening

1. Replace Base44 public-settings flow with your app’s own “bootstrap” if needed (feature flags, maintenance message, etc.).  
2. Map `user_not_registered` / `auth_required` equivalents if you still want those UX branches.

### Phase 5 — Cutover

1. Optional: one-time **ETL script** from Base44 export (if available) into Postgres.  
2. Remove Base44 deps and env vars; update README.

---

## 9. Testing checklist (same functioning)

- [ ] Create group with multiple member emails; creator auto-included.  
- [ ] Edit group; `member_names` and `created_by` behavior unchanged.  
- [ ] Add expense (equal + custom split); amounts validate.  
- [ ] Edit / delete expense.  
- [ ] Record settlement; balances and debt list in `BalanceSummary` match `balanceCalculator`.  
- [ ] Delete group deletes (or cascades) expenses and settlements.  
- [ ] Dashboard stats and Recent activity dates.  
- [ ] Logout / login flow.

---

## 10. Risks and notes

- **GroupDetail route:** `groupId` is parsed from `pathname`; ensure `id` types match (string vs UUID).  
- **Sorting:** Base44 uses string hints like `"-created_date"`; your API should return the same default ordering.  
- **`RecentActivity`:** depends on `created_date`; persist it on insert.  
- **Images:** Logo URLs point at `media.base44.com` — unrelated to DB; leave as-is unless you want self-hosted assets.

---

## 11. Summary

| Question | Answer |
|----------|--------|
| Can Postgres store all app data? | **Yes**, with a normal backend + schema aligned to section 3. |
| Same functioning? | **Yes**, if API responses and auth semantics match what the UI already expects. |
| Zero UI change? | **Achievable** for JSX/layout: confine changes to **API client + auth + Vite/env**; keep JSON field names stable. |
| How? | **Backend + Postgres** + **adapter layer** that replaces Base44 SDK calls without changing screens’ data assumptions. |

This plan is the roadmap; implementation is incremental along phases 0–5.
