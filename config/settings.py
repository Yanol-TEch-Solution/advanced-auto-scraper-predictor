from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    DATABASE_URL: str = "postgresql://postgres:postgres@localhost:5433/efda_scraper"
    TOKEN_STATE_PATH: Path = Path("runtime/token_state.json")

    API_BASE_URL: str = "https://api.eris.efda.gov.et"
    AUTH_TOKEN_URL: str = "https://id.eris.efda.gov.et/connect/token"
    PORTAL_ORIGIN: str = "https://portal.eris.efda.gov.et"
    OAUTH_CLIENT_ID: str = "eris-portal-spa"

    TARGET_USERNAME: str = ""
    TARGET_PASSWORD: str = ""

    LIST_USER_ID: int = 32000
    LIST_PAGE_SIZE: int = 100

    DETAIL_CONCURRENCY: int = 4
    DETAIL_MIN_DELAY_SEC: float = 0.7
    DETAIL_MAX_DELAY_SEC: float = 1.4

    ENABLE_PDF_DOWNLOAD: bool = True
    PDF_CONCURRENCY: int = 3
    PDF_MIN_DELAY_SEC: float = 1.0
    PDF_MAX_DELAY_SEC: float = 2.0
    PDF_STORAGE_DIR: Path = Path("data/pdfs")

    MAX_ATTEMPTS: int = 4
    EXPORT_DIR: Path = Path("data/exports")


settings = Settings()
