"""EFDA analytics API.

    uvicorn backend.main:app --loop backend.core.loop:selector_loop

The --loop option is needed on Windows only: psycopg's async mode does not work on the
Proactor loop that uvicorn picks there.
"""

import asyncio
import sys
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from backend.core.audit import AuditMiddleware, flush_audit
from backend.core.config import settings
from backend.core.exceptions import install_exception_handlers
from backend.db.pool import pool
from backend.routers import admin, analytics, auth, catalog, entities, health, permits, visits


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    if sys.platform == "win32" and isinstance(asyncio.get_running_loop(), asyncio.ProactorEventLoop):
        raise RuntimeError("On Windows, start with: uvicorn backend.main:app --loop backend.core.loop:selector_loop")
    await pool.open(wait=True, timeout=15)
    preparing = asyncio.create_task(catalog.prepare_default_pages())
    try:
        yield
    finally:
        preparing.cancel()
        await flush_audit()
        await pool.close()


app = FastAPI(title="EFDA Permits Analytics API", version="1.0.0", lifespan=lifespan)

app.add_middleware(AuditMiddleware)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PATCH"],
    allow_headers=["Content-Type"],
)
install_exception_handlers(app)

for module in (health, auth, permits, analytics, catalog, entities, admin, visits):
    app.include_router(module.router)
