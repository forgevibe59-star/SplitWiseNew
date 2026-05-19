from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    app_name: str = "splitmate-api"
    secret_key: str = "change-me-in-production-use-openssl-rand-hex-32"
    database_url: str = "postgresql+asyncpg://splitmate:splitmate@127.0.0.1:5432/splitmate"
    access_token_expire_minutes: int = 60 * 24 * 7  # 7 days


settings = Settings()
