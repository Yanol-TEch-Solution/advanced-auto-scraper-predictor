from typing import Any

from scraper.storage.connection import pool, to_jsonb


async def get_checkpoint(job_name: str) -> tuple[int, int | None] | None:
    async with pool.connection() as conn:
        cur = await conn.execute(
            """
            SELECT last_offset, total_records
            FROM scrape_checkpoints
            WHERE job_name = %s
            """,
            (job_name,),
        )
        row = await cur.fetchone()
        if row is None:
            return None
        return int(row[0]), (int(row[1]) if row[1] is not None else None)


async def upsert_checkpoint(
    job_name: str,
    last_offset: int,
    total_records: int | None = None,
    metadata: dict[str, Any] | None = None,
) -> None:
    async with pool.connection() as conn:
        await conn.execute(
            """
            INSERT INTO scrape_checkpoints (job_name, last_offset, total_records, metadata, updated_at)
            VALUES (%s, %s, %s, %s, NOW())
            ON CONFLICT (job_name) DO UPDATE SET
                last_offset = EXCLUDED.last_offset,
                total_records = COALESCE(EXCLUDED.total_records, scrape_checkpoints.total_records),
                metadata = EXCLUDED.metadata,
                updated_at = NOW()
            """,
            (job_name, last_offset, total_records, to_jsonb(metadata or {})),
        )
