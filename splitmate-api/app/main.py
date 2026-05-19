from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy.exc import DBAPIError

from app.api.routes import auth, expenses, groups, health, settlements
from app.db.errors import is_password_authentication_failed
from app.db.session import init_db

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
    try:
        await init_db()
    except Exception as exc:  # noqa: BLE001 — allow API to start if Postgres is down
        import logging

        logging.getLogger("uvicorn.error").warning("Database init skipped: %s", exc)
    yield


app = FastAPI(title="SplitMate API", version="0.1.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://127.0.0.1:5173",
        "http://localhost:5173",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(health.router, prefix="/api", tags=["health"])
app.include_router(auth.router, prefix="/api/auth", tags=["auth"])
app.include_router(groups.router, prefix="/api/groups", tags=["groups"])
app.include_router(expenses.router, prefix="/api/expenses", tags=["expenses"])
app.include_router(settlements.router, prefix="/api/settlements", tags=["settlements"])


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
