from pathlib import Path

import httpx
import pytest
import respx

from scraper.transport.pdf_client import InvalidPdfError, PdfDownloadClient


@respx.mock
async def test_pdf_download_valid_and_invalid(tmp_path: Path) -> None:
    respx.get("https://esw.et/good.pdf").mock(return_value=httpx.Response(200, content=b"%PDF-1.4\nhello"))
    respx.get("https://esw.et/bad.pdf").mock(return_value=httpx.Response(200, content=b"<html>error</html>"))

    client = PdfDownloadClient()
    try:
        good_path = tmp_path / "good.pdf"
        size, sha = await client.download_pdf("https://esw.et/good.pdf", good_path)
        assert size == len(b"%PDF-1.4\nhello")
        assert len(sha) == 64
        assert good_path.exists()

        bad_path = tmp_path / "bad.pdf"
        with pytest.raises(InvalidPdfError):
            await client.download_pdf("https://esw.et/bad.pdf", bad_path)
        assert not bad_path.exists()
        assert not bad_path.with_suffix(".pdf.tmp").exists()
    finally:
        await client.close()
