from collections.abc import AsyncIterator
from typing import Any

from scraper.domain.enums import ScrapeStatus
from scraper.storage.connection import pool, to_jsonb


async def upsert_permit_summaries(items: list[dict[str, Any]]) -> int:
    if not items:
        return 0
    rows = [
        (
            int(item["id"]),
            item.get("rowGuid"),
            item.get("importPermitNumber"),
            item.get("applicationId"),
            to_jsonb(item),
        )
        for item in items
    ]
    async with pool.connection() as conn, conn.cursor() as cur:
        await cur.executemany(
            """
                INSERT INTO permits (
                    id, row_guid, import_permit_number, application_id, summary_raw, updated_at
                )
                VALUES (%s, %s, %s, %s, %s, NOW())
                ON CONFLICT (id) DO UPDATE SET
                    row_guid = COALESCE(EXCLUDED.row_guid, permits.row_guid),
                    import_permit_number = COALESCE(
                        EXCLUDED.import_permit_number, permits.import_permit_number
                    ),
                    application_id = COALESCE(EXCLUDED.application_id, permits.application_id),
                    summary_raw = EXCLUDED.summary_raw,
                    updated_at = NOW()
                """,
            rows,
        )
    return len(rows)


async def reset_stale_processing() -> int:
    async with pool.connection() as conn:
        cur = await conn.execute(
            """
            UPDATE permits
            SET detail_status = %s, updated_at = NOW()
            WHERE detail_status = %s
            """,
            (ScrapeStatus.PENDING.value, ScrapeStatus.PROCESSING.value),
        )
        return cur.rowcount or 0


async def claim_pending_permits(batch_size: int, max_attempts: int) -> list[int]:
    async with pool.connection() as conn:
        cur = await conn.execute(
            """
            WITH candidates AS (
                SELECT id
                FROM permits
                WHERE detail_status IN (%s, %s)
                  AND detail_attempts < %s
                ORDER BY id ASC
                LIMIT %s
                FOR UPDATE SKIP LOCKED
            )
            UPDATE permits p
            SET detail_status = %s,
                detail_attempts = p.detail_attempts + 1,
                updated_at = NOW()
            FROM candidates c
            WHERE p.id = c.id
            RETURNING p.id
            """,
            (
                ScrapeStatus.PENDING.value,
                ScrapeStatus.FAILED.value,
                max_attempts,
                batch_size,
                ScrapeStatus.PROCESSING.value,
            ),
        )
        rows = await cur.fetchall()
        return [int(r[0]) for r in rows]


async def mark_detail_completed(
    permit_id: int,
    detail_raw: dict[str, Any],
    esw_tracker_id: str | None,
    application_id: str | None,
) -> None:
    async with pool.connection() as conn:
        await conn.execute(
            """
            UPDATE permits
            SET detail_raw = %s,
                esw_tracker_id = COALESCE(%s, esw_tracker_id),
                application_id = COALESCE(%s, application_id),
                detail_status = %s,
                detail_last_error = NULL,
                detail_fetched_at = NOW(),
                updated_at = NOW()
            WHERE id = %s
            """,
            (
                to_jsonb(detail_raw),
                esw_tracker_id,
                application_id,
                ScrapeStatus.COMPLETED.value,
                permit_id,
            ),
        )


async def mark_detail_failed(permit_id: int, error: str) -> None:
    async with pool.connection() as conn:
        await conn.execute(
            """
            UPDATE permits
            SET detail_status = %s,
                detail_last_error = %s,
                updated_at = NOW()
            WHERE id = %s
            """,
            (ScrapeStatus.FAILED.value, error[:2000], permit_id),
        )


async def get_audit_stats() -> dict[str, int]:
    async with pool.connection() as conn:
        cur = await conn.execute(
            """
            SELECT
                COUNT(*) AS total,
                COUNT(*) FILTER (WHERE detail_status = 'COMPLETED') AS completed,
                COUNT(*) FILTER (WHERE detail_status = 'PENDING') AS pending,
                COUNT(*) FILTER (WHERE detail_status = 'PROCESSING') AS processing,
                COUNT(*) FILTER (WHERE detail_status = 'FAILED') AS failed
            FROM permits
            """
        )
        row = await cur.fetchone()
        assert row is not None
        return {
            "total": int(row[0]),
            "completed": int(row[1]),
            "pending": int(row[2]),
            "processing": int(row[3]),
            "failed": int(row[4]),
        }


async def iter_completed_permits(batch_size: int = 500) -> AsyncIterator[dict[str, Any]]:
    last_id = 0
    while True:
        async with pool.connection() as conn:
            cur = await conn.execute(
                """
                SELECT
                    p.id,
                    p.row_guid,
                    p.import_permit_number,
                    p.application_id,
                    p.esw_tracker_id,
                    p.summary_raw,
                    p.detail_raw,
                    d.source_url,
                    d.file_path,
                    d.file_size,
                    d.sha256,
                    d.status AS document_status
                FROM permits p
                LEFT JOIN permit_documents d
                  ON d.permit_id = p.id AND d.doc_type = 'ESW_PROFORMA'
                WHERE p.detail_status = %s
                  AND p.id > %s
                ORDER BY p.id ASC
                LIMIT %s
                """,
                (ScrapeStatus.COMPLETED.value, last_id, batch_size),
            )
            rows = await cur.fetchall()
        if not rows:
            break
        for r in rows:
            last_id = int(r[0])
            yield {
                "id": last_id,
                "row_guid": r[1],
                "import_permit_number": r[2],
                "application_id": r[3],
                "esw_tracker_id": r[4],
                "summary_raw": r[5],
                "detail_raw": r[6],
                "document": {
                    "source_url": r[7],
                    "file_path": r[8],
                    "file_size": r[9],
                    "sha256": r[10],
                    "status": r[11],
                }
                if r[7] is not None
                else None,
            }
