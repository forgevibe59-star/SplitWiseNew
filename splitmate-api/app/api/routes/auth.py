import json

import secrets

from datetime import datetime, timezone

from typing import Annotated

from urllib.error import HTTPError, URLError

from urllib.parse import urlencode

from urllib.request import urlopen



from fastapi import APIRouter, Depends, HTTPException, Request, status

from sqlalchemy import select

from sqlalchemy.ext.asyncio import AsyncSession



from app.api.deps import get_current_user

from app.core.config import settings

from app.core.console_rbac import has_console_access

from app.core.security import (

    create_access_token,

    decode_token,

    hash_password,

    hash_refresh_token,

    verify_password,

)

from app.core.platform_operator import token_extra_for_user

from app.db.session import get_db

from app.models.entities import RefreshToken, User

from app.schemas.auth import (

    GoogleAuthBody,

    LoginBody,

    MfaSetupResponse,

    MfaVerifyBody,

    RefreshBody,

    RegisterBody,

    TokenResponse,

    UpdateProfileBody,

)

from app.services.auth_tokens import issue_tokens

from app.services.feature_flags import feature_enabled, load_feature_flags

from app.services.login_events import record_login_event

from app.services.serialize import user_out



router = APIRouter()





def _client_ip(request: Request) -> str | None:

    forwarded = request.headers.get("x-forwarded-for")

    if forwarded:

        return forwarded.split(",")[0].strip()[:64]

    if request.client:

        return request.client.host[:64]

    return None





def _user_agent(request: Request) -> str | None:

    return (request.headers.get("user-agent") or "")[:512] or None





async def _ensure_active(user: User) -> None:

    if not getattr(user, "is_active", True):

        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Account suspended")


def _reject_consumer_operator_login(request: Request, user: User) -> None:
    if request.headers.get("x-splitmate-client") != "consumer":
        return
    if has_console_access(user):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Platform operators must sign in via the admin portal.",
        )





@router.post("/register", response_model=TokenResponse)

async def register(

    body: RegisterBody,

    request: Request,

    db: Annotated[AsyncSession, Depends(get_db)],

):

    existing = await db.execute(select(User).where(User.email == body.email.lower()))

    if existing.scalar_one_or_none():

        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Email already registered")

    user = User(

        email=body.email.lower(),

        password_hash=hash_password(body.password),

        full_name=body.full_name.strip(),

        role="user",

    )

    db.add(user)

    await db.flush()

    await db.refresh(user)

    user.last_login_at = datetime.now(timezone.utc)

    await record_login_event(

        db,

        email=user.email,

        success=True,

        user_id=user.id,

        ip_address=_client_ip(request),

        user_agent=_user_agent(request),

    )

    return await issue_tokens(db, user, ip_address=_client_ip(request), user_agent=_user_agent(request))





@router.post("/login", response_model=TokenResponse)

async def login(

    body: LoginBody,

    request: Request,

    db: Annotated[AsyncSession, Depends(get_db)],

):

    email = body.email.strip().lower()

    result = await db.execute(select(User).where(User.email == email))

    user = result.scalar_one_or_none()

    if not user or not verify_password(body.password, user.password_hash):

        await record_login_event(

            db,

            email=email,

            success=False,

            user_id=user.id if user else None,

            ip_address=_client_ip(request),

            user_agent=_user_agent(request),

        )

        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid email or password")

    await _ensure_active(user)

    user.last_login_at = datetime.now(timezone.utc)

    await record_login_event(

        db,

        email=email,

        success=True,

        user_id=user.id,

        ip_address=_client_ip(request),

        user_agent=_user_agent(request),

    )

    _reject_consumer_operator_login(request, user)

    return await issue_tokens(db, user, ip_address=_client_ip(request), user_agent=_user_agent(request))





@router.post("/refresh", response_model=TokenResponse)

async def refresh(body: RefreshBody, request: Request, db: Annotated[AsyncSession, Depends(get_db)]):

    token_hash = hash_refresh_token(body.refresh_token)

    row = (

        await db.execute(

            select(RefreshToken).where(

                RefreshToken.token_hash == token_hash,

                RefreshToken.revoked_at.is_(None),

            )

        )

    ).scalar_one_or_none()

    if not row or row.expires_at < datetime.now(timezone.utc):

        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid refresh token")

    user = (await db.execute(select(User).where(User.id == row.user_id))).scalar_one_or_none()

    if not user:

        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User not found")

    await _ensure_active(user)

    row.revoked_at = datetime.now(timezone.utc)

    return await issue_tokens(db, user, ip_address=_client_ip(request), user_agent=_user_agent(request))





@router.post("/logout")

async def logout(body: RefreshBody, db: Annotated[AsyncSession, Depends(get_db)]):

    token_hash = hash_refresh_token(body.refresh_token)

    row = (

        await db.execute(select(RefreshToken).where(RefreshToken.token_hash == token_hash))

    ).scalar_one_or_none()

    if row:

        row.revoked_at = datetime.now(timezone.utc)

    return {"ok": True}





@router.get("/me")

async def me(current: Annotated[User, Depends(get_current_user)]):

    return user_out(current)





@router.patch("/me")

async def update_me(

    body: UpdateProfileBody,

    db: Annotated[AsyncSession, Depends(get_db)],

    current: Annotated[User, Depends(get_current_user)],

):

    current.upi_id = (body.upi_id or "").strip() or None

    await db.flush()

    await db.refresh(current)

    return user_out(current)





@router.post("/mfa/setup", response_model=MfaSetupResponse)

async def mfa_setup(current: Annotated[User, Depends(get_current_user)], db: Annotated[AsyncSession, Depends(get_db)]):

    if not has_console_access(current):

        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Console access required")

    if current.mfa_enabled:

        return MfaSetupResponse(enabled=True, secret=None, message="MFA is already enabled")

    secret = secrets.token_hex(16)

    current.mfa_secret = secret

    return MfaSetupResponse(

        enabled=False,

        secret=secret,

        message="Store this secret in your authenticator app. Call /auth/mfa/verify to enable.",

    )





@router.post("/mfa/verify", response_model=MfaSetupResponse)

async def mfa_verify(

    body: MfaVerifyBody,

    current: Annotated[User, Depends(get_current_user)],

    db: Annotated[AsyncSession, Depends(get_db)],

):

    if not has_console_access(current):

        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Console access required")

    if not current.mfa_secret:

        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Run MFA setup first")

    # TOTP verification hook — production should validate pyotp TOTP here.

    if len(body.code.strip()) < 6:

        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid MFA code")

    current.mfa_enabled = True

    return MfaSetupResponse(enabled=True, secret=None, message="MFA enabled successfully")





@router.post("/google", response_model=TokenResponse)

async def google_auth(

    body: GoogleAuthBody,

    request: Request,

    db: Annotated[AsyncSession, Depends(get_db)],

):

    if not settings.google_client_id:

        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Google auth is not configured")

    flags = await load_feature_flags(db)

    if not feature_enabled(flags, "google_auth"):

        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Google sign-in is disabled")



    query = urlencode({"id_token": body.id_token})

    tokeninfo_url = f"https://oauth2.googleapis.com/tokeninfo?{query}"

    try:

        with urlopen(tokeninfo_url, timeout=10) as resp:  # noqa: S310

            payload = json.loads(resp.read().decode("utf-8"))

    except HTTPError as exc:

        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid Google token") from exc

    except URLError as exc:

        raise HTTPException(

            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,

            detail="Google token verification failed",

        ) from exc



    if payload.get("aud") != settings.google_client_id:

        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Google token audience mismatch")

    if payload.get("email_verified") not in ("true", True):

        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Google email is not verified")



    email = (payload.get("email") or "").strip().lower()

    if not email:

        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Google account email missing")



    full_name = (payload.get("name") or "").strip()

    if not full_name:

        full_name = email.split("@")[0].replace(".", " ").replace("_", " ").title()



    result = await db.execute(select(User).where(User.email == email))

    user = result.scalar_one_or_none()

    if not user:

        user = User(

            email=email,

            password_hash=hash_password(secrets.token_urlsafe(32)),

            full_name=full_name,

            role="user",

        )

        db.add(user)

        await db.flush()

        await db.refresh(user)

    await _ensure_active(user)

    user.last_login_at = datetime.now(timezone.utc)

    await record_login_event(

        db,

        email=email,

        success=True,

        user_id=user.id,

        ip_address=_client_ip(request),

        user_agent=_user_agent(request),

    )

    _reject_consumer_operator_login(request, user)

    return await issue_tokens(db, user, ip_address=_client_ip(request), user_agent=_user_agent(request))


