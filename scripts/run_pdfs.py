import argparse
import asyncio
import sys

from scraper.storage.connection import pool
from scraper.workers.pdf_worker import run_pdfs


async def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--limit", type=int, default=None)
    args = parser.parse_args()

    await pool.open()
    try:
        await run_pdfs(limit=args.limit)
    finally:
        await pool.close()


if __name__ == "__main__":
    if sys.platform == "win32":
        asyncio.run(main(), loop_factory=asyncio.SelectorEventLoop)
    else:
        asyncio.run(main())
