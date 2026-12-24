import asyncio
import random

from config.settings import settings
from scraper.extractors.detail_parser import validate_detail_payload
from scraper.extractors.esw_url_builder import build_esw_proforma_url
from scraper.storage import documents_repo, permits_repo
from scraper.transport.api_client import EfdaApiClient
from scraper.utils.logging import logger
from scraper.utils.signals import attach_shutdown_handlers


async def run_details(limit: int | None = None) -> None:
    stop_event = asyncio.Event()
    attach_shutdown_handlers(stop_event)

    reset_count = await permits_repo.reset_stale_processing()
    if reset_count:
        logger.info("reset_stale_detail_jobs", count=reset_count)

    client = EfdaApiClient()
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
            claimed = await permits_repo.claim_pending_permits(
                batch_size=1,
                max_attempts=settings.MAX_ATTEMPTS,
            )
            if not claimed:
                break

            permit_id = claimed[0]
            try:
                raw = await client.fetch_permit_detail(permit_id)
                envelope = validate_detail_payload(permit_id, raw)
                await permits_repo.mark_detail_completed(
                    permit_id=permit_id,
                    detail_raw=raw,
                    esw_tracker_id=envelope.eswTrackerId,
                    application_id=envelope.applicationId,
                )
                if settings.ENABLE_PDF_DOWNLOAD:
                    pdf_url = build_esw_proforma_url(raw)
                    if pdf_url:
                        await documents_repo.enqueue_document(
                            permit_id=permit_id,
                            doc_type="ESW_PROFORMA",
                            source_url=pdf_url,
                        )
                logger.info("detail_completed", worker_id=worker_id, permit_id=permit_id)
            except Exception as exc:
                logger.warning(
                    "detail_failed",
                    worker_id=worker_id,
                    permit_id=permit_id,
                    error=str(exc),
                )
                await permits_repo.mark_detail_failed(permit_id, str(exc))

            delay = random.uniform(settings.DETAIL_MIN_DELAY_SEC, settings.DETAIL_MAX_DELAY_SEC)
            await asyncio.sleep(delay)

    try:
        workers = [
            asyncio.create_task(_worker(i + 1))
            for i in range(settings.DETAIL_CONCURRENCY)
        ]
        await asyncio.gather(*workers)
        logger.info("detail_stage_finished")
    finally:
        await client.close()
