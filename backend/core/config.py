from typing import Self

from pydantic import Field, SecretStr, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class BackendSettings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    DATABASE_URL: str

    # Required, no default: a guessable key would let anyone mint an ADMIN token.
    JWT_SECRET: SecretStr = Field(min_length=32)
    JWT_ALGORITHM: str = Field(default="HS256", pattern="^HS(256|384|512)$")
    ACCESS_TOKEN_MINUTES: int = 10
    MFA_CHALLENGE_MINUTES: int = 5
    REFRESH_TOKEN_DAYS: int = 7

    # Set to true wherever the site is served over HTTPS.
    COOKIE_SECURE: bool = False
    CORS_ORIGINS: list[str] = ["http://localhost:3000", "http://127.0.0.1:3000"]
    # Peers whose X-Forwarded-For header is believed (the Next.js server).
    TRUSTED_PROXIES: list[str] = ["127.0.0.1", "::1"]

    MAX_FAILED_ATTEMPTS: int = 5
    LOCKOUT_MINUTES: int = 15
    TOTP_ISSUER: str = "EFDA Permits"
    # Development only: a fixed 6-digit code accepted for every user. Empty means authenticator codes only.
    DEV_MFA_CODE: str = Field(default="", pattern=r"^(\d{6})?$")

    DB_POOL_MIN: int = 2
    DB_POOL_MAX: int = 8

    @model_validator(mode="after")
    def _no_fixed_code_in_production(self) -> Self:
        if self.DEV_MFA_CODE and self.COOKIE_SECURE:
            raise ValueError("DEV_MFA_CODE must be empty when COOKIE_SECURE is true (a deployed site)")
        return self


settings = BackendSettings()  # type: ignore[call-arg]  # values come from the environment
