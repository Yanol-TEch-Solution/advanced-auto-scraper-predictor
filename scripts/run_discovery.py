import argparse
import asyncio
import sys

from scraper.storage.connection import pool
from scraper.workers.discovery_worker import run_discovery


async def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--verify-tail-only", action="store_true")
    args = parser.parse_args()

    await pool.open()
    try:
        await run_discovery(verify_tail_only=args.verify_tail_only)
    finally:
        await pool.close()


if __name__ == "__main__":
    if sys.platform == "win32":
        asyncio.run(main(), loop_factory=asyncio.SelectorEventLoop)
    else:
        asyncio.run(main())
