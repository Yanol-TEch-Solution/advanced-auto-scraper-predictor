from typing import Any

import orjson
from psycopg.types.json import Jsonb
from psycopg_pool import AsyncConnectionPool

from config.settings import settings

pool = AsyncConnectionPool(conninfo=settings.DATABASE_URL, min_size=2, max_size=12, open=False)


def to_jsonb(obj: Any) -> Jsonb:
    return Jsonb(obj, dumps=lambda x: orjson.dumps(x).decode("utf-8"))
