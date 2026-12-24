from typing import Any

from scraper.domain.enums import DocumentStatus
from scraper.storage.connection import pool


async def enqueue_document(permit_id: int, doc_type: str, source_url: str) -> None:
    async with pool.connection() as conn:
        await conn.execute(
            """
            INSERT INTO permit_documents (permit_id, doc_type, source_url, status, updated_at)
            VALUES (%s, %s, %s, %s, NOW())
            ON CONFLICT (permit_id, doc_type) DO UPDATE SET
                source_url = EXCLUDED.source_url,
                updated_at = NOW()
            """,
            (permit_id, doc_type, source_url, DocumentStatus.PENDING.value),
        )


async def reset_stale_processing() -> int:
    async with pool.connection() as conn:
        cur = await conn.execute(
            """
            UPDATE permit_documents
            SET status = %s, updated_at = NOW()
            WHERE status = %s
            """,
            (DocumentStatus.PENDING.value, DocumentStatus.PROCESSING.value),
        )
        return cur.rowcount or 0


async def claim_pending_documents(batch_size: int, max_attempts: int) -> list[dict[str, Any]]:
    async with pool.connection() as conn:
        cur = await conn.execute(
            """
            WITH candidates AS (
                SELECT id
                FROM permit_documents
                WHERE status IN (%s, %s)
                  AND attempts < %s
                ORDER BY id ASC
                LIMIT %s
                FOR UPDATE SKIP LOCKED
            )
            UPDATE permit_documents d
            SET status = %s,
                attempts = d.attempts + 1,
                updated_at = NOW()
            FROM candidates c
            WHERE d.id = c.id
            RETURNING d.id, d.permit_id, d.doc_type, d.source_url
            """,
            (
                DocumentStatus.PENDING.value,
                DocumentStatus.FAILED.value,
                max_attempts,
                batch_size,
                DocumentStatus.PROCESSING.value,
            ),
        )
        rows = await cur.fetchall()
        return [
            {
                "id": int(r[0]),
                "permit_id": int(r[1]),
                "doc_type": str(r[2]),
                "source_url": str(r[3]),
            }
            for r in rows
        ]


async def mark_document_completed(
    doc_id: int,
    file_path: str,
    file_size: int,
    sha256: str,
) -> None:
    async with pool.connection() as conn:
        await conn.execute(
            """
            UPDATE permit_documents
            SET file_path = %s,
                file_size = %s,
                sha256 = %s,
                status = %s,
                last_error = NULL,
                downloaded_at = NOW(),
                updated_at = NOW()
            WHERE id = %s
            """,
            (file_path, file_size, sha256, DocumentStatus.COMPLETED.value, doc_id),
        )


async def mark_document_failed(doc_id: int, error: str) -> None:
    async with pool.connection() as conn:
        await conn.execute(
            """
            UPDATE permit_documents
            SET status = %s,
                last_error = %s,
                updated_at = NOW()
            WHERE id = %s
            """,
            (DocumentStatus.FAILED.value, error[:2000], doc_id),
        )


async def get_document_audit_stats() -> dict[str, int]:
    async with pool.connection() as conn:
        cur = await conn.execute(
            """
            SELECT
                COUNT(*) AS total,
                COUNT(*) FILTER (WHERE status = 'COMPLETED') AS completed,
                COUNT(*) FILTER (WHERE status = 'PENDING') AS pending,
                COUNT(*) FILTER (WHERE status = 'PROCESSING') AS processing,
                COUNT(*) FILTER (WHERE status = 'FAILED') AS failed
            FROM permit_documents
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
