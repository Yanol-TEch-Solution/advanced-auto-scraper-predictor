import asyncio
import os
import time
from pathlib import Path

import httpx
import orjson
from pydantic import BaseModel

from config.settings import settings
from scraper.utils.logging import logger


class AuthenticationError(RuntimeError):
    """Raised when no valid token exists or refresh fails."""


class TokenState(BaseModel):
    access_token: str
    refresh_token: str | None = None
    expires_at: float
    token_type: str = "Bearer"


class SessionManager:
    def __init__(
        self,
        token_state_path: Path | None = None,
        auth_token_url: str | None = None,
        client_id: str | None = None,
        http_client: httpx.AsyncClient | None = None,
    ) -> None:
        self.token_state_path = token_state_path or settings.TOKEN_STATE_PATH
        self.auth_token_url = auth_token_url or settings.AUTH_TOKEN_URL
        self.client_id = client_id or settings.OAUTH_CLIENT_ID
        self._owns_client = http_client is None
        self._http = http_client or httpx.AsyncClient(timeout=30.0)
        self._lock = asyncio.Lock()
        self._state: TokenState | None = None

    def load(self) -> TokenState | None:
        if not self.token_state_path.exists():
            return None
        raw = self.token_state_path.read_bytes()
        data = orjson.loads(raw)
        self._state = TokenState.model_validate(data)
        return self._state

    def save(self, state: TokenState) -> None:
        self.token_state_path.parent.mkdir(parents=True, exist_ok=True)
        tmp_path = self.token_state_path.with_suffix(".tmp")
        tmp_path.write_bytes(orjson.dumps(state.model_dump(), option=orjson.OPT_INDENT_2))
        os.replace(tmp_path, self.token_state_path)
        self._state = state

    def is_access_token_valid(self, skew_seconds: int = 60) -> bool:
        state = self._state or self.load()
        if state is None or not state.access_token:
            return False
        return time.time() + skew_seconds < state.expires_at

    async def get_valid_access_token(self) -> str:
        async with self._lock:
            if self.is_access_token_valid():
                assert self._state is not None
                return self._state.access_token
            return await self._refresh_locked()

    async def force_refresh(self) -> str:
        async with self._lock:
            return await self._refresh_locked()

    async def _refresh_locked(self) -> str:
        state = self._state or self.load()
        if state is None:
            raise AuthenticationError(
                f"Token state not found at {self.token_state_path}. "
                "Run `python -m scripts.run_auth_interactive` first."
            )
        if not state.refresh_token:
            raise AuthenticationError(
                "Access token expired and no refresh_token is available. "
                "Run `python -m scripts.run_auth_interactive` to re-authenticate."
            )

        logger.info("refreshing_oauth_token")
        resp = await self._http.post(
            self.auth_token_url,
            data={
                "grant_type": "refresh_token",
                "client_id": self.client_id,
                "refresh_token": state.refresh_token,
            },
            headers={"Content-Type": "application/x-www-form-urlencoded"},
        )
        if resp.status_code != 200:
            raise AuthenticationError(
                f"Token refresh failed with HTTP {resp.status_code}: {resp.text[:300]}"
            )

        payload = resp.json()
        expires_in = float(payload.get("expires_in", 3600))
        new_state = TokenState(
            access_token=payload["access_token"],
            refresh_token=payload.get("refresh_token") or state.refresh_token,
            expires_at=time.time() + expires_in,
            token_type=payload.get("token_type", "Bearer"),
        )
        self.save(new_state)
        logger.info("oauth_token_refreshed", expires_in=expires_in)
        return new_state.access_token

    async def close(self) -> None:
        if self._owns_client:
            await self._http.aclose()
