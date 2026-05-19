"""Detect common PostgreSQL / asyncpg connection errors for clearer API responses."""


def is_password_authentication_failed(exc: BaseException) -> bool:
    """True when Postgres rejected the DATABASE_URL login (wrong DB user/password)."""
    msg = str(exc).lower()
    if "password authentication failed" in msg:
        return True
    cause = getattr(exc, "__cause__", None)
    if cause is not None and cause is not exc:
        return is_password_authentication_failed(cause)
    orig = getattr(exc, "orig", None)
    if orig is not None:
        return is_password_authentication_failed(orig)
    return False
