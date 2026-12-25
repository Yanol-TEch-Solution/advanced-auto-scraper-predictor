import asyncio
import signal

from scraper.utils.logging import logger


def attach_shutdown_handlers(stop_event: asyncio.Event) -> None:
    def _handler() -> None:
        if not stop_event.is_set():
            logger.warning("shutdown_signal_received")
            stop_event.set()

    loop = asyncio.get_running_loop()
    for sig in (signal.SIGINT, signal.SIGTERM):
        try:
            loop.add_signal_handler(sig, _handler)
        except NotImplementedError:
            pass
