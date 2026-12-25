import time
from pathlib import Path

import httpx
import respx

from scraper.auth.session_manager import SessionManager, TokenState
from scraper.transport.api_client import EfdaApiClient


@respx.mock
async def test_api_client_401_triggers_refresh_and_retry(tmp_path: Path) -> None:
    token_path = tmp_path / "token_state.json"
    token_url = "https://id.eris.efda.gov.et/connect/token"
    api_base = "https://api.eris.efda.gov.et"

    session = SessionManager(
        token_state_path=token_path,
        auth_token_url=token_url,
        client_id="eris-portal-spa",
    )
    session.save(
        TokenState(
            access_token="stale-token",
            refresh_token="refresh-abc",
            expires_at=time.time() + 3600,
        )
    )

    respx.post(token_url).mock(
        return_value=httpx.Response(
            200,
            json={
                "access_token": "new-token",
                "refresh_token": "refresh-def",
                "expires_in": 3600,
            },
        )
    )

    detail_route = respx.get(f"{api_base}/api/ImportPermit/42").mock(
        side_effect=[
            httpx.Response(401, json={"error": "unauthorized"}),
            httpx.Response(200, json={"id": 42, "applicationId": "APP-42"}),
        ]
    )

    client = EfdaApiClient(session_manager=session, base_url=api_base)
    try:
        data = await client.fetch_permit_detail(42)
        assert data["id"] == 42
        assert detail_route.call_count == 2
    finally:
        await client.close()
        await session.close()


@respx.mock
async def test_api_client_fetch_permit_list_page(tmp_path: Path) -> None:
    token_path = tmp_path / "token_state.json"
    api_base = "https://api.eris.efda.gov.et"

    session = SessionManager(token_state_path=token_path)
    session.save(
        TokenState(
            access_token="valid-token",
            refresh_token="refresh-abc",
            expires_at=time.time() + 3600,
        )
    )

    respx.post(f"{api_base}/api/ImportPermit/List").mock(
        return_value=httpx.Response(
            200,
            json={
                "recordsTotal": 1,
                "recordsFiltered": 1,
                "draw": 1,
                "error": None,
                "data": [{"id": 1}],
            },
        )
    )

    client = EfdaApiClient(session_manager=session, base_url=api_base)
    try:
        res = await client.fetch_permit_list_page(start=0, length=10, draw=1, user_id=32000)
        assert res["recordsTotal"] == 1
        assert res["data"][0]["id"] == 1
    finally:
        await client.close()
        await session.close()
