from collections.abc import AsyncIterator, Sequence
from contextlib import asynccontextmanager
from typing import Any, LiteralString

import orjson
from psycopg import AsyncConnection
from psycopg.rows import DictRow, dict_row
from psycopg.sql import SQL, Composed
from psycopg.types.json import set_json_dumps, set_json_loads
from psycopg_pool import AsyncConnectionPool

from backend.core.config import settings

set_json_loads(orjson.loads)
set_json_dumps(orjson.dumps)

pool: AsyncConnectionPool[AsyncConnection[DictRow]] = AsyncConnectionPool(
    conninfo=settings.DATABASE_URL,
    min_size=settings.DB_POOL_MIN,
    max_size=settings.DB_POOL_MAX,
    kwargs={"row_factory": dict_row},
    open=False,
)

Row = dict[str, Any]
Query = LiteralString | SQL | Composed  # never a plain runtime string


@asynccontextmanager
async def read_only() -> AsyncIterator[AsyncConnection[DictRow]]:
    """A transaction in which PostgreSQL rejects every write. All permit data is read through it."""
    async with pool.connection() as conn:
        await conn.execute("SET TRANSACTION READ ONLY")
        # The 4 MB default spills the distinct counts to disk. At most DB_POOL_MAX of these run at once.
        await conn.execute("SET LOCAL work_mem = '48MB'")
        yield conn


async def fetch_all(query: Query, params: Sequence[Any] | dict[str, Any] = ()) -> list[Row]:
    async with read_only() as conn:
        return await (await conn.execute(query, params)).fetchall()


async def fetch_one(query: Query, params: Sequence[Any] | dict[str, Any] = ()) -> Row | None:
    async with read_only() as conn:
        return await (await conn.execute(query, params)).fetchone()
