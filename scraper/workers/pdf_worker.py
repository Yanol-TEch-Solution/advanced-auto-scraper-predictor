import asyncio
import random

from config.settings import settings
from scraper.storage import documents_repo
from scraper.transport.pdf_client import PdfDownloadClient
from scraper.utils.logging import logger
from scraper.utils.signals import attach_shutdown_handlers


async def run_pdfs(limit: int | None = None) -> None:
    if not settings.ENABLE_PDF_DOWNLOAD:
        logger.info("pdf_download_disabled")
        return

    stop_event = asyncio.Event()
    attach_shutdown_handlers(stop_event)

    reset_count = await documents_repo.reset_stale_processing()
    if reset_count:
        logger.info("reset_stale_pdf_jobs", count=reset_count)

    client = PdfDownloadClient()
    remaining = limit
    counter_lock = asyncio.Lock()

    async def _take_slot() -> bool:
        nonlocal remaining
        if remaining is None:
            return True
        async with counter_lock:
            if remaining <= 0:
                return False
            remaining -= 1
            return True

    async def _worker(worker_id: int) -> None:
        while not stop_event.is_set():
            if not await _take_slot():
                break
            claimed = await documents_repo.claim_pending_documents(
                batch_size=1,
                max_attempts=settings.MAX_ATTEMPTS,
            )
            if not claimed:
                break

            doc = claimed[0]
            doc_id = int(doc["id"])
            permit_id = int(doc["permit_id"])
            source_url = str(doc["source_url"])
            dest_path = settings.PDF_STORAGE_DIR / f"{permit_id}.pdf"

            try:
                size, sha256 = await client.download_pdf(source_url, dest_path)
                await documents_repo.mark_document_completed(
                    doc_id=doc_id,
                    file_path=str(dest_path),
                    file_size=size,
                    sha256=sha256,
                )
                logger.info(
                    "pdf_completed",
                    worker_id=worker_id,
                    permit_id=permit_id,
                    size=size,
                )
            except Exception as exc:
                logger.warning(
                    "pdf_failed",
                    worker_id=worker_id,
                    permit_id=permit_id,
                    error=str(exc),
                )
                await documents_repo.mark_document_failed(doc_id, str(exc))

            delay = random.uniform(settings.PDF_MIN_DELAY_SEC, settings.PDF_MAX_DELAY_SEC)
            await asyncio.sleep(delay)

    try:
        workers = [
            asyncio.create_task(_worker(i + 1))
            for i in range(settings.PDF_CONCURRENCY)
        ]
        await asyncio.gather(*workers)
        logger.info("pdf_stage_finished")
    finally:
        await client.close()
