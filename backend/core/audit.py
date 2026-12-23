"""Append-only audit trail, written in the background after each response."""

import asyncio
import re
import time
from typing import Any

from psycopg.types.json import Jsonb
from starlette.datastructures import QueryParams
from starlette.requests import Request
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from backend.core.config import settings
from backend.db.pool import pool
from src.utils.logging import logger

_pending: set[asyncio.Task[None]] = set()
_MAX_VALUE_LENGTH = 200


def client_ip(request: Request) -> str:
    peer = request.client.host if request.client else "unknown"
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded and peer in settings.TRUSTED_PROXIES:
        return forwarded.split(",")[0].strip()[:64] or peer
    return peer


def summarize_query(params: QueryParams) -> dict[str, str]:
    return {k[:64]: v[:_MAX_VALUE_LENGTH] for k, v in params.items() if v}


async def _write(row: tuple[Any, ...]) -> None:
    try:
        async with pool.connection() as conn:
            await conn.execute(
                """
                INSERT INTO audit_logs (user_id, user_email, user_role, ip_address, method, path, action_name,
                                        query_summary, status_code, latency_ms)
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                """,
                row,
            )
    except Exception as exc:
        logger.error("audit_write_failed", action=row[6], error=str(exc))


async def flush_audit() -> None:
    """Wait for queued rows; used at shutdown and in tests."""
    while _pending:
        await asyncio.gather(*_pending)


class AuditMiddleware:
    """Logs every authenticated request and every /auth request, including failed ones.

    `request.state.user` is set by the auth dependency. `request.state.audit` lets a route add
    details such as the email of a failed sign-in.
    """

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        request = Request(scope)
        started = time.perf_counter()
        status = 500

        async def send_and_record(message: Message) -> None:
            nonlocal status
            if message["type"] == "http.response.start":
                status = message["status"]
            await send(message)

        try:
            await self.app(scope, receive, send_and_record)
        finally:
            self._enqueue(request, status, round((time.perf_counter() - started) * 1000))

    @staticmethod
    def _enqueue(request: Request, status: int, latency_ms: int) -> None:
        path = request.url.path
        user = getattr(request.state, "user", None)
        if request.method == "OPTIONS" or (user is None and not path.startswith("/api/v1/auth/")):
            return
        extra: dict[str, Any] = getattr(request.state, "audit", {})
        route = request.scope.get("route")
        action = extra.get("action") or getattr(route, "name", None) or re.sub(r"\W+", "_", path).strip("_")
        summary = summarize_query(request.query_params) | extra.get("details", {})
        row = (
            user.id if user else None,
            user.email if user else extra.get("email"),
            user.role if user else None,
            client_ip(request),
            request.method,
            path,
            action,
            Jsonb(summary),
            status,
            latency_ms,
        )
        task = asyncio.get_running_loop().create_task(_write(row))
        _pending.add(task)
        task.add_done_callback(_pending.discard)
