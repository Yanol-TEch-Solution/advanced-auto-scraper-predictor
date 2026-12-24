import asyncio
from typing import Any

import httpx

from config.settings import settings
from scraper.auth.session_manager import SessionManager
from scraper.utils.logging import logger

RETRYABLE_STATUS_CODES = {429, 500, 502, 503, 504}


class EfdaApiError(RuntimeError):
    """Raised when an EFDA API request fails after retries."""


class EfdaApiClient:
    def __init__(
        self,
        session_manager: SessionManager | None = None,
        base_url: str | None = None,
        portal_origin: str | None = None,
        http_client: httpx.AsyncClient | None = None,
        max_retries: int = 4,
    ) -> None:
        self._owns_session = session_manager is None
        self.session_manager = session_manager or SessionManager()
        self.base_url = (base_url or settings.API_BASE_URL).rstrip("/")
        self.portal_origin = (portal_origin or settings.PORTAL_ORIGIN).rstrip("/")
        self._owns_client = http_client is None
        self._http = http_client or httpx.AsyncClient(
            base_url=self.base_url,
            timeout=30.0,
        )
        self.max_retries = max_retries

    async def _request_json(
        self,
        method: str,
        path: str,
        **kwargs: Any,
    ) -> dict[str, Any]:
        refreshed_after_401 = False
        for attempt in range(1, self.max_retries + 1):
            token = await self.session_manager.get_valid_access_token()
            headers = {
                "Authorization": f"Bearer {token}",
                "Origin": self.portal_origin,
                "Referer": f"{self.portal_origin}/",
                "Accept": "application/json",
                **kwargs.pop("headers", {}),
            }
            try:
                resp = await self._http.request(method, path, headers=headers, **kwargs)
            except httpx.TransportError as exc:
                if attempt == self.max_retries:
                    raise EfdaApiError(f"Transport error on {method} {path}: {exc}") from exc
                delay = min(2.0**attempt, 16.0)
                logger.warning(
                    "api_transport_retry",
                    method=method,
                    path=path,
                    attempt=attempt,
                    delay=delay,
                    error=str(exc),
                )
                await asyncio.sleep(delay)
                continue

            if resp.status_code == 401 and not refreshed_after_401:
                refreshed_after_401 = True
                logger.warning("api_unauthorized_refreshing", path=path)
                await self.session_manager.force_refresh()
                continue

            if resp.status_code in RETRYABLE_STATUS_CODES and attempt < self.max_retries:
                delay = min(2.0**attempt, 16.0)
                logger.warning(
                    "api_http_retry",
                    method=method,
                    path=path,
                    status_code=resp.status_code,
                    attempt=attempt,
                    delay=delay,
                )
                await asyncio.sleep(delay)
                continue

            if resp.status_code >= 400:
                raise EfdaApiError(
                    f"HTTP {resp.status_code} on {method} {path}: {resp.text[:300]}"
                )

            data: dict[str, Any] = resp.json()
            return data

        raise EfdaApiError(f"Exhausted retries for {method} {path}")

    async def fetch_permit_list_page(
        self,
        start: int,
        length: int,
        draw: int = 1,
        user_id: int | None = None,
    ) -> dict[str, Any]:
        form_data: dict[str, str] = {
            "start": str(start),
            "length": str(length),
            "search[value]": "",
            "draw": str(draw),
            "submoduleTypeCode": "",
            "userId": str(user_id if user_id is not None else settings.LIST_USER_ID),
        }
        return await self._request_json(
            "POST",
            "/api/ImportPermit/List",
            data=form_data,
        )

    async def fetch_permit_detail(self, permit_id: int) -> dict[str, Any]:
        return await self._request_json("GET", f"/api/ImportPermit/{permit_id}")

    async def close(self) -> None:
        if self._owns_client:
            await self._http.aclose()
        if self._owns_session:
            await self.session_manager.close()
