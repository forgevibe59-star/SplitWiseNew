from pydantic import BaseModel, EmailStr, Field


class RegisterBody(BaseModel):
    email: EmailStr
    password: str = Field(min_length=6)
    full_name: str = Field(min_length=1, max_length=255)


class LoginBody(BaseModel):
    email: EmailStr
    password: str


class TokenResponse(BaseModel):
    access_token: str
    refresh_token: str | None = None
    token_type: str = "bearer"
    expires_in: int | None = None


class RefreshBody(BaseModel):
    refresh_token: str = Field(min_length=20)


class MfaSetupResponse(BaseModel):
    enabled: bool
    secret: str | None = None
    message: str


class MfaVerifyBody(BaseModel):
    code: str = Field(min_length=6, max_length=8)


class GoogleAuthBody(BaseModel):
    id_token: str = Field(min_length=10)


class UpdateProfileBody(BaseModel):
    upi_id: str | None = Field(default=None, max_length=128)
