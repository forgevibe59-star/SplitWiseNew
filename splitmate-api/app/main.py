import asyncio
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy.exc import DBAPIError

from app.api.routes import (
    auth,
    expenses,
    groups,
    health,
    mobile_console,
    notifications,
    platform_console,
    public_settings,
    recurring,
    settlements,
)
from app.core.config import settings
from app.db.errors import is_password_authentication_failed
from app.db.session import init_db
from app.services.scheduler import scheduler_loop

try:
    from asyncpg.exceptions import InvalidPasswordError as AsyncPgInvalidPassword
except ImportError:  # pragma: no cover
    AsyncPgInvalidPassword = type(None)


_DB_AUTH_DETAIL = (
    "PostgreSQL rejected the login in DATABASE_URL (wrong database user or password in .env). "
    "This is not your SplitMate sign-up password. Fix DATABASE_URL to match your Postgres server. "
    "Sign-up passwords are stored with bcrypt in the users.password_hash column."
)


@asynccontextmanager
async def lifespan(app: FastAPI):
    stop_event = asyncio.Event()
    scheduler_task = asyncio.create_task(scheduler_loop(stop_event))
    try:
        await init_db()
    except Exception as exc:  # noqa: BLE001 — allow API to start if Postgres is down
        import logging

        logging.getLogger("uvicorn.error").warning("Database init skipped: %s", exc)
    yield
    stop_event.set()
    await scheduler_task


app = FastAPI(title="SplitMate API", version="0.1.0", lifespan=lifespan)

def _parse_cors_origins(raw: str) -> list[str]:
    return [origin.strip() for origin in raw.split(",") if origin.strip()]


app.add_middleware(
    CORSMiddleware,
    allow_origins=_parse_cors_origins(settings.cors_origins),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(health.router, prefix="/api", tags=["health"])
app.include_router(public_settings.router, prefix="/api/public", tags=["public"])
app.include_router(auth.router, prefix="/api/auth", tags=["auth"])
app.include_router(groups.router, prefix="/api/groups", tags=["groups"])
app.include_router(expenses.router, prefix="/api/expenses", tags=["expenses"])
app.include_router(settlements.router, prefix="/api/settlements", tags=["settlements"])
app.include_router(recurring.router, prefix="/api/recurring-templates", tags=["recurring"])
app.include_router(notifications.router, prefix="/api/notifications", tags=["notifications"])
app.include_router(platform_console.router, prefix="/api/ops", tags=["ops"])
app.include_router(mobile_console.router, prefix="/api/ops", tags=["ops"])


@app.exception_handler(DBAPIError)
async def handle_dbapi_error(_request: Request, exc: DBAPIError) -> JSONResponse:
    if is_password_authentication_failed(exc):
        return JSONResponse(status_code=503, content={"detail": _DB_AUTH_DETAIL})
    return JSONResponse(
        status_code=500,
        content={"detail": "Database error", "type": type(exc).__name__},
    )


if AsyncPgInvalidPassword is not type(None):

    @app.exception_handler(AsyncPgInvalidPassword)
    async def handle_asyncpg_invalid_password(_request: Request, _exc: BaseException) -> JSONResponse:
        return JSONResponse(status_code=503, content={"detail": _DB_AUTH_DETAIL})


@app.get("/")
def root():
    return {"service": "splitmate-api", "docs": "/docs"}
