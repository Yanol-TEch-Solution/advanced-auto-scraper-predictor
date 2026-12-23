import hashlib
import os
from pathlib import Path

import httpx


class InvalidPdfError(ValueError):
    """Raised when a downloaded payload is not a valid PDF document."""


class PdfDownloadClient:
    def __init__(self, http_client: httpx.AsyncClient | None = None) -> None:
        self._owns_client = http_client is None
        self._http = http_client or httpx.AsyncClient(
            timeout=60.0,
            follow_redirects=True,
        )

    async def download_pdf(self, url: str, dest_path: Path) -> tuple[int, str]:
        dest_path.parent.mkdir(parents=True, exist_ok=True)
        tmp_path = dest_path.with_suffix(".pdf.tmp")

        hasher = hashlib.sha256()
        total_bytes = 0
        checked_header = False

        try:
            async with self._http.stream("GET", url) as resp:
                resp.raise_for_status()
                with tmp_path.open("wb") as fh:
                    async for chunk in resp.aiter_bytes(chunk_size=65536):
                        if not chunk:
                            continue
                        if not checked_header:
                            if not chunk.startswith(b"%PDF-"):
                                raise InvalidPdfError(
                                    f"URL {url} did not return a PDF header"
                                )
                            checked_header = True
                        fh.write(chunk)
                        hasher.update(chunk)
                        total_bytes += len(chunk)

            if not checked_header or total_bytes == 0:
                raise InvalidPdfError(f"URL {url} returned an empty response")

            os.replace(tmp_path, dest_path)
            return total_bytes, hasher.hexdigest()
        except Exception:
            if tmp_path.exists():
                tmp_path.unlink(missing_ok=True)
            raise

    async def close(self) -> None:
        if self._owns_client:
            await self._http.aclose()
