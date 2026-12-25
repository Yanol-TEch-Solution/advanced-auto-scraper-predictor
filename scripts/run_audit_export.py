import asyncio
import sys

from scraper.storage.connection import pool
from scraper.workers.reconciler import run_audit_and_export


async def main() -> None:
    await pool.open()
    try:
        await run_audit_and_export()
    finally:
        await pool.close()


if __name__ == "__main__":
    if sys.platform == "win32":
        asyncio.run(main(), loop_factory=asyncio.SelectorEventLoop)
    else:
        asyncio.run(main())
