"""Remembers finished reports for a while. The data only changes when the ETL runs."""

import asyncio
import time
from collections.abc import Awaitable, Callable, Hashable
from typing import Any

TTL_SECONDS = 600
MAX_ENTRIES = 200

_entries: dict[Hashable, tuple[float, asyncio.Task[Any]]] = {}


async def remember[T](key: Hashable, make: Callable[[], Awaitable[T]]) -> T:
    """The remembered result for the key, or a new one. Requests that arrive together share one query."""
    now = time.monotonic()
    entry = _entries.get(key)
    if entry is None or entry[0] < now:

        async def run() -> T:
            return await make()

        entry = (now + TTL_SECONDS, asyncio.create_task(run()))
        _entries.pop(key, None)
        _entries[key] = entry
        while len(_entries) > MAX_ENTRIES:
            _entries.pop(next(iter(_entries)))
    try:
        # A visitor who leaves must not cancel the query for the others.
        result: T = await asyncio.shield(entry[1])
        return result
    except Exception:
        if _entries.get(key) is entry:
            del _entries[key]
        raise


def forget_all() -> None:
    _entries.clear()
