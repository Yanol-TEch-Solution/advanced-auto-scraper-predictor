
YOU STOPPED IN PHASE 6 LIEK THE CODE PART IS EMPTY WHY IS THAT ???OR HAEV YOU FINISHED
12:09 PM
Yes — Phase 6 was the end of the Implementation Plan specification, because that document was the architectural blueprint for your Antigravity agent to write the code from.
If you want the complete, ready-to-run Python codebase right now instead of having Antigravity generate it from scratch, here is every single file matching that exact specification:
1. Project Setup Files
.gitignore
Gitignore
.env
runtime/
data/
__pycache__/
*.pyc
.pytest_cache/
.mypy_cache/
.ruff_cache/
.env.example
Ini
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/efda_scraper
TOKEN_STATE_PATH=runtime/token_state.json

API_BASE_URL=https://api.eris.efda.gov.et
AUTH_TOKEN_URL=https://id.eris.efda.gov.et/connect/token
PORTAL_ORIGIN=https://portal.eris.efda.gov.et
OAUTH_CLIENT_ID=eris-portal-spa

TARGET_USERNAME=
TARGET_PASSWORD=

LIST_USER_ID=32000
LIST_PAGE_SIZE=100

DETAIL_CONCURRENCY=4
DETAIL_MIN_DELAY_SEC=0.7
DETAIL_MAX_DELAY_SEC=1.4

ENABLE_PDF_DOWNLOAD=true
PDF_CONCURRENCY=3
PDF_MIN_DELAY_SEC=1.0
PDF_MAX_DELAY_SEC=2.0
PDF_STORAGE_DIR=data/pdfs

MAX_ATTEMPTS=4
EXPORT_DIR=data/exports
docker-compose.yml
Yaml
services:
  postgres:
    image: postgres:16-alpine
    container_name: efda_postgres
    restart: unless-stopped
    environment:
      POSTGRES_USER: postgres
      POSTGRES_PASSWORD: postgres
      POSTGRES_DB: efda_scraper
    ports:
      - "5432:5432"
    volumes:
      - pgdata:/var/lib/postgresql/data
      - ./migrations:/docker-entrypoint-initdb.d:ro
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U postgres -d efda_scraper"]
      interval: 5s
      timeout: 5s
      retries: 5

volumes:
  pgdata:
pyproject.toml
Toml
migrations/001_initial_schema.sql
SQL
2. Config & Domain Layer
(Create empty __init__.py files inside config/, src/, src/domain/, src/auth/, src/storage/, src/transport/, src/extractors/, src/workers/, src/utils/, and scripts/.)
config/settings.py
Python
src/domain/enums.py
Python
from enum import StrEnum


class ScrapeStatus(StrEnum):
    PENDING = "PENDING"
    PROCESSING = "PROCESSING"
    COMPLETED = "COMPLETED"
    FAILED = "FAILED"


class DocumentStatus(StrEnum):
    PENDING = "PENDING"
    PROCESSING = "PROCESSING"
    COMPLETED = "COMPLETED"
    FAILED = "FAILED"
src/domain/schemas.py
Python
from typing import Any
from pydantic import BaseModel, Field


class PermitSummaryItem(BaseModel):
    id: int
    rowGuid: str | None = None
    importPermitNumber: str | None = None
    applicationId: str | None = None


class PermitListResponse(BaseModel):
    recordsTotal: int = Field(ge=0)
    recordsFiltered: int = Field(ge=0)
    draw: int = 0
    error: str | None = None
    data: list[dict[str, Any]]


class PermitDetailEnvelope(BaseModel):
    id: int
    applicationId: str | None = None
    eswTrackerId: str | None = None
    importPermitDetails: list[dict[str, Any]] | None = None
3. Utils & Auth Layer
src/utils/logging.py
Python
src/utils/signals.py
Python
import asyncio
import signal
from src.utils.logging import logger


def attach_shutdown_handlers(stop_event: asyncio.Event) -> None:
    def _handler() -> None:
        if not stop_event.is_set():
            logger.warning("shutdown_signal_received")
            stop_event.set()

    loop = asyncio.get_running_loop()
    for sig in (signal.SIGINT, signal.SIGTERM):
        try:
            loop.add_signal_handler(sig, _handler)
        except NotImplementedError:
            pass
src/auth/session_manager.py
Python
4. Storage Layer (src/storage/)
src/storage/connection.py
Python
from typing import Any
import orjson
from psycopg.types.json import Jsonb
from psycopg_pool import AsyncConnectionPool
from config.settings import settings

pool = AsyncConnectionPool(conninfo=settings.DATABASE_URL, min_size=2, max_size=12, open=False)


def to_jsonb(obj: Any) -> Jsonb:
    return Jsonb(obj, dumps=lambda x: orjson.dumps(x).decode("utf-8"))
src/storage/checkpoints_repo.py
Python
src/storage/permits_repo.py
Python
src/storage/documents_repo.py
Python
5. Transport & Extractors Layer
src/transport/api_client.py
Python
src/transport/pdf_client.py
Python
src/extractors/list_parser.py
Python
from typing import Any
from src.domain.schemas import PermitListResponse, PermitSummaryItem


def parse_list_response(raw: dict[str, Any]) -> PermitListResponse:
    parsed = PermitListResponse.model_validate(raw)
    if parsed.error:
        raise RuntimeError(f"List API error: {parsed.error}")
    for item in parsed.data:
        PermitSummaryItem.model_validate(item)
    return parsed
src/extractors/detail_parser.py
Python
from typing import Any
from src.domain.schemas import PermitDetailEnvelope


def validate_detail_payload(expected_id: int, raw: dict[str, Any]) -> PermitDetailEnvelope:
    envelope = PermitDetailEnvelope.model_validate(raw)
    if envelope.id != expected_id:
        raise ValueError(f"Permit ID mismatch: expected {expected_id}, got {envelope.id}")
    return envelope
src/extractors/esw_url_builder.py
Python
from typing import Any
from urllib.parse import urlencode

ESW_REPORT_BASE = "https://esw.et/esw-cbra/dcl/fmhaca/reportPiPerm"


def build_esw_proforma_url(detail_raw: dict[str, Any]) -> str | None:
    esw_id = detail_raw.get("eswTrackerId") or detail_raw.get("applicationId")
    if not esw_id:
        return None
    params = urlencode({
        "oprtTp": "S",
        "apfmRefnoSn": "1",
        "lpcoNo": f"FMHACA/{esw_id}/PI",
        "lpcoSn": "1",
        "reportYn": "Y",
        "lpcoYn": "Y",
        "lpcoTp": "",
    })
    return f"{ESW_REPORT_BASE}?{params}"
6. Workers Layer (src/workers/)
src/workers/discovery_worker.py
Python
src/workers/detail_worker.py
Python
src/workers/pdf_worker.py
Python
src/workers/reconciler.py
Python
7. CLI Entrypoints (scripts/)
scripts/run_auth_interactive.py
Python
scripts/run_discovery.py
Python
import argparse
import asyncio
from src.storage.connection import pool
from src.workers.discovery_worker import run_discovery


async def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--verify-tail-only", action="store_true")
    args = parser.parse_args()

    await pool.open()
    try:
        await run_discovery(verify_tail_only=args.verify_tail_only)
    finally:
        await pool.close()


if __name__ == "__main__":
    asyncio.run(main())
scripts/run_details.py
Python
import argparse
import asyncio
from src.storage.connection import pool
from src.workers.detail_worker import run_details


async def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--limit", type=int, default=None)
    args = parser.parse_args()

    await pool.open()
    try:
        await run_details(limit=args.limit)
    finally:
        await pool.close()


if __name__ == "__main__":
    asyncio.run(main())
scripts/run_pdfs.py
Python
import argparse
import asyncio
from src.storage.connection import pool
from src.workers.pdf_worker import run_pdfs


async def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--limit", type=int, default=None)
    args = parser.parse_args()

    await pool.open()
    try:
        await run_pdfs(limit=args.limit)
    finally:
        await pool.close()


if __name__ == "__main__":
    asyncio.run(main())
scripts/run_audit_export.py
Python
import asyncio
from src.storage.connection import pool
from src.workers.reconciler import run_audit_and_export


async def main() -> None:
    await pool.open()
    try:
        await run_audit_and_export()
    finally:
        await pool.close()


if __name__ == "__main__":
    asyncio.run(main())
8. Unit Tests (tests/)
tests/test_extractors.py
Python
tests/test_session_manager.py
Python
tests/test_api_client.py
Python
tests/test_pdf_client.py
Python
from pathlib import Path
import httpx
import pytest
import respx
from src.transport.pdf_client import InvalidPdfError, PdfDownloadClient


@respx.mock
async def test_pdf_download_valid_and_invalid(tmp_path: Path) -> None:
    respx.get("https://esw.et/good.pdf").mock(return_value=httpx.Response(200, content=b"%PDF-1.4\nhello"))
    respx.get("https://esw.et/bad.pdf").mock(return_value=httpx.Response(200, content=b"<html>error</html>"))

    client = PdfDownloadClient()
    try:
        good_path = tmp_path / "good.pdf"
        size, sha = await client.download_pdf("https://esw.et/good.pdf", good_path)
        assert size == len(b"%PDF-1.4\nhello")
        assert len(sha) == 64
        assert good_path.exists()

        bad_path = tmp_path / "bad.pdf"
        with pytest.raises(InvalidPdfError):
            await client.download_pdf("https://esw.et/bad.pdf", bad_path)
        assert not bad_path.exists()
        assert not bad_path.with_suffix(".pdf.tmp").exists()
    finally:
        await client.close()
Run Commands (Exact Execution Order)
Bash
# 1. Start PostgreSQL & install dependencies
cp .env.example .env
docker compose up -d
pip install -e ".[dev]"

# 2. Run all offline tests, lint, and type checks
pytest && ruff check . && mypy src

# 3. Bootstrap login once (solve CAPTCHA + click 'Skip for now')
python -m scripts.run_auth_interactive

# 4. Verify tail pagination & run Stage 1 Discovery (~6 min)
python -m scripts.run_discovery --verify-tail-only
python -m scripts.run_discovery

# 5. Smoke test 10 details, then run full Stage 2 (~2.5 hrs)
python -m scripts.run_details --limit 10
python -m scripts.run_details

# 6. Smoke test 10 PDFs, then run full Stage 3
python -m scripts.run_pdfs --limit 10
python -m scripts.run_pdfs

# 7. Audit 100% completeness & export lossless JSONL for ML
python -m scripts.run_audit_export