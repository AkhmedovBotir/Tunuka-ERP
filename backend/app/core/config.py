from functools import lru_cache

from pydantic import computed_field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "Tunika ERP"
    app_env: str = "development"
    debug: bool = True
    api_prefix: str = "/api/v1"
    server_host: str = "127.0.0.1"
    server_port: int = 8000

    db_host: str = "localhost"
    db_port: int = 5432
    db_user: str = "postgres"
    db_password: str = "123456"
    db_name: str = "tunukaerp"
    db_sslmode: str = "disable"
    # SQLAlchemy query logging — DEBUG bilan bog'lamang (terminalni sekinlatadi)
    db_echo: bool = False

    # Optional override; if empty, built from DB_* above
    database_url: str | None = None

    # Must include the admin frontend origin(s), e.g. https://admin.milliycrm.uz
    cors_origins: list[str] = [
        "http://localhost:5173",
        "https://admin.milliycrm.uz",
    ]

    jwt_secret_key: str = "change-me-in-production-use-env-jwt-secret"
    jwt_algorithm: str = "HS256"
    jwt_access_token_expire_minutes: int = 60
    jwt_refresh_token_expire_days: int = 30

    upload_dir: str = "uploads"

    # Eskiz SMS
    eskiz_enabled: bool = True
    eskiz_email: str = ""
    eskiz_password: str = ""
    eskiz_from: str = "4546"
    public_app_url: str = "http://localhost:5173"

    @computed_field  # type: ignore[prop-decorator]
    @property
    def sqlalchemy_database_url(self) -> str:
        if self.database_url:
            return self.database_url
        return (
            f"postgresql+asyncpg://{self.db_user}:{self.db_password}"
            f"@{self.db_host}:{self.db_port}/{self.db_name}"
        )

    @property
    def db_ssl_enabled(self) -> bool:
        return self.db_sslmode.lower() not in {"disable", "disabled", "false", "0"}


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
