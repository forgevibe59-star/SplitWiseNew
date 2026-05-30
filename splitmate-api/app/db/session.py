from collections.abc import AsyncGenerator

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.core.config import settings
from app.db.base import Base

engine = create_async_engine(
    settings.database_url,
    echo=False,
    pool_pre_ping=True,
    pool_timeout=10,
    connect_args={"timeout": 10},
)

AsyncSessionLocal = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)


async def get_db() -> AsyncGenerator[AsyncSession, None]:
    async with AsyncSessionLocal() as session:
        try:
            yield session
            await session.commit()
        except Exception:
            await session.rollback()
            raise
        finally:
            await session.close()


async def init_db() -> None:
    from app.models import entities  # noqa: F401 — register models
    from app.services.access_tier_migration import ensure_access_tier_column, migrate_platform_access
    from app.services.console_migration import migrate_console_schema
    from app.services.mobile_migration import migrate_mobile_schema

    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    async with AsyncSessionLocal() as session:
        # Raw SQL migrations must run before any ORM User queries (is_active, login_events, etc.).
        await ensure_access_tier_column(session)
        await migrate_console_schema(session)
        await migrate_mobile_schema(session)
        await migrate_platform_access(session)
        await session.commit()
