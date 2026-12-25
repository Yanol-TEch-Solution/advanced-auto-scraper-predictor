import asyncio

from config.settings import settings
from scraper.extractors.list_parser import parse_list_response
from scraper.storage.checkpoints_repo import get_checkpoint, upsert_checkpoint
from scraper.storage.permits_repo import upsert_permit_summaries
from scraper.transport.api_client import EfdaApiClient
from scraper.utils.logging import logger
from scraper.utils.signals import attach_shutdown_handlers

JOB_NAME = "discovery_permits"


async def run_discovery(verify_tail_only: bool = False) -> None:
    stop_event = asyncio.Event()
    attach_shutdown_handlers(stop_event)

    client = EfdaApiClient()
    page_size = settings.LIST_PAGE_SIZE

    try:
        if verify_tail_only:
            head_raw = await client.fetch_permit_list_page(start=0, length=1, draw=1)
            head = parse_list_response(head_raw)
            tail_offset = max(0, head.recordsTotal - page_size)
            tail_raw = await client.fetch_permit_list_page(
                start=tail_offset,
                length=page_size,
                draw=2,
            )
            tail = parse_list_response(tail_raw)
            logger.info(
                "tail_pagination_verified",
                records_total=head.recordsTotal,
                tail_offset=tail_offset,
                tail_count=len(tail.data),
            )
            return

        checkpoint = await get_checkpoint(JOB_NAME)
        offset = checkpoint[0] if checkpoint is not None else 0
        draw = 1

        logger.info("discovery_started", start_offset=offset, page_size=page_size)

        while not stop_event.is_set():
            raw = await client.fetch_permit_list_page(
                start=offset,
                length=page_size,
                draw=draw,
            )
            parsed = parse_list_response(raw)
            if not parsed.data:
                logger.info("discovery_no_more_rows", offset=offset)
                break

            upserted = await upsert_permit_summaries(parsed.data)
            offset += len(parsed.data)
            draw += 1
            await upsert_checkpoint(JOB_NAME, offset, parsed.recordsTotal)

            logger.info(
                "discovery_page_completed",
                offset=offset,
                records_total=parsed.recordsTotal,
                upserted=upserted,
            )

            if offset >= parsed.recordsTotal:
                break

        logger.info("discovery_finished", final_offset=offset)
    finally:
        await client.close()
