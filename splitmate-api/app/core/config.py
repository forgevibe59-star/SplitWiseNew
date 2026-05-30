from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

_ROOT_DIR = Path(__file__).resolve().parents[2]
_ENV_PATH = _ROOT_DIR / ".env"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=str(_ENV_PATH), env_file_encoding="utf-8", extra="ignore")

    app_name: str = "splitmate-api"
    secret_key: str = "change-me-in-production-use-openssl-rand-hex-32"
    database_url: str = "postgresql+asyncpg://splitmate:splitmate@127.0.0.1:5432/splitmate"
    google_client_id: str = ""
    access_token_expire_minutes: int = 60
    refresh_token_expire_days: int = 7
    cors_origins: str = (
        "http://127.0.0.1:5173,http://localhost:5173,"
        "http://127.0.0.1:5174,http://localhost:5174,"
        "http://192.168.3.105:5173"
    )
    mobile_config_signing_key: str = ""


settings = Settings()
