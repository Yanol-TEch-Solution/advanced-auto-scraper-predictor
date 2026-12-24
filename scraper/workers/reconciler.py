import os

import orjson

from config.settings import settings
from scraper.storage import documents_repo, permits_repo
from scraper.utils.logging import logger


async def run_audit_and_export() -> None:
    permit_stats = await permits_repo.get_audit_stats()
    doc_stats = await documents_repo.get_document_audit_stats()
    logger.info("audit_summary", permits=permit_stats, documents=doc_stats)

    settings.EXPORT_DIR.mkdir(parents=True, exist_ok=True)
    export_path = settings.EXPORT_DIR / "permits_export.jsonl"
    tmp_path = export_path.with_suffix(".jsonl.tmp")

    exported = 0
    with tmp_path.open("wb") as fh:
        async for record in permits_repo.iter_completed_permits():
            fh.write(orjson.dumps(record))
            fh.write(b"\n")
            exported += 1

    os.replace(tmp_path, export_path)
    logger.info("export_completed", path=str(export_path), exported_count=exported)
