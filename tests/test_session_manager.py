import time
from pathlib import Path

import httpx
import pytest
import respx

from scraper.auth.session_manager import AuthenticationError, SessionManager, TokenState


@respx.mock
async def test_session_manager_valid_and_refresh(tmp_path: Path) -> None:
    token_path = tmp_path / "token_state.json"
    token_url = "https://id.eris.efda.gov.et/connect/token"

    manager = SessionManager(
        token_state_path=token_path,
        auth_token_url=token_url,
        client_id="eris-portal-spa",
    )
    try:
        manager.save(
            TokenState(
                access_token="expired-token",
                refresh_token="refresh-123",
                expires_at=time.time() - 10,
            )
        )
        assert not manager.is_access_token_valid()

        respx.post(token_url).mock(
            return_value=httpx.Response(
                200,
                json={
                    "access_token": "fresh-token",
                    "refresh_token": "refresh-456",
                    "expires_in": 3600,
                    "token_type": "Bearer",
                },
            )
        )

        token = await manager.get_valid_access_token()
        assert token == "fresh-token"
        assert manager.is_access_token_valid()

        reloaded = SessionManager(
            token_state_path=token_path,
            auth_token_url=token_url,
            client_id="eris-portal-spa",
        )
        try:
            state = reloaded.load()
            assert state is not None
            assert state.access_token == "fresh-token"
            assert state.refresh_token == "refresh-456"
        finally:
            await reloaded.close()
    finally:
        await manager.close()


async def test_session_manager_missing_state_raises(tmp_path: Path) -> None:
    manager = SessionManager(token_state_path=tmp_path / "missing.json")
    try:
        with pytest.raises(AuthenticationError):
            await manager.get_valid_access_token()
    finally:
        await manager.close()
