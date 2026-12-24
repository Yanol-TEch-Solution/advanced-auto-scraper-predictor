"""Remembers finished reports until the ETL has written new data."""

import asyncio
from collections.abc import Awaitable, Callable, Hashable
from typing import Any

from backend.db.pool import fetch_one

MAX_ENTRIES = 300

_entries: dict[Hashable, asyncio.Task[Any]] = {}


async def _data_version() -> int:
    """PostgreSQL gives a materialized view a new file on every refresh, and the ETL ends with one."""
    row = await fetch_one("SELECT pg_relation_filenode('mv_product_lines') AS version")
    assert row is not None
    return int(row["version"])


async def remember[T](key: Hashable, make: Callable[[], Awaitable[T]]) -> T:
    """The remembered result for the key, or a new one. Requests that arrive together share one query."""
    versioned = (await _data_version(), key)
    task = _entries.get(versioned)
    if task is None:

        async def run() -> T:
            return await make()

        task = _entries[versioned] = asyncio.create_task(run())
        while len(_entries) > MAX_ENTRIES:
            del _entries[next(iter(_entries))]
    try:
        # A visitor who leaves must not cancel the query for the others.
        result: T = await asyncio.shield(task)
        return result
    except Exception:
        _entries.pop(versioned, None)
        raise


def forget_all() -> None:
    _entries.clear()
