import asyncio
import selectors


def selector_loop() -> asyncio.AbstractEventLoop:
    """Event loop factory for uvicorn's --loop option; psycopg async needs it on Windows."""
    return asyncio.SelectorEventLoop(selectors.SelectSelector())
