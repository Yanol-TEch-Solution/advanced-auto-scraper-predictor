import asyncio
import time
from typing import Any

from playwright.async_api import Response, async_playwright

from config.settings import settings
from scraper.auth.session_manager import SessionManager, TokenState
from scraper.utils.logging import logger


async def main() -> None:
    session_manager = SessionManager()
    captured: TokenState | None = None
    token_event = asyncio.Event()

    async def _on_response(response: Response) -> None:
        nonlocal captured
        if settings.AUTH_TOKEN_URL in response.url and response.status == 200:
            try:
                payload: dict[str, Any] = await response.json()
                if "access_token" in payload:
                    expires_in = float(payload.get("expires_in", 3600))
                    captured = TokenState(
                        access_token=str(payload["access_token"]),
                        refresh_token=payload.get("refresh_token"),
                        expires_at=time.time() + expires_in,
                        token_type=str(payload.get("token_type", "Bearer")),
                    )
                    token_event.set()
            except Exception as exc:
                logger.warning("token_response_parse_failed", error=str(exc))

    async with async_playwright() as pw:
        browser = await pw.chromium.launch(headless=False)
        context = await browser.new_context()
        page = await context.new_page()
        page.on("response", _on_response)

        logger.info("opening_portal_for_interactive_login", url=settings.PORTAL_ORIGIN)
        await page.goto(settings.PORTAL_ORIGIN, wait_until="domcontentloaded")

        if settings.TARGET_USERNAME:
            username_input = page.locator("input[name='Username'], input[type='email']").first
            if await username_input.count() > 0:
                await username_input.fill(settings.TARGET_USERNAME)
        if settings.TARGET_PASSWORD:
            password_input = page.locator("input[name='Password'], input[type='password']").first
            if await password_input.count() > 0:
                await password_input.fill(settings.TARGET_PASSWORD)

        print(
            "Complete login in the opened browser window "
            "(solve CAPTCHA and click 'Skip for now' if prompted). Waiting up to 5 minutes..."
        )
        await asyncio.wait_for(token_event.wait(), timeout=300.0)
        await browser.close()

    if captured is None:
        raise RuntimeError("Failed to capture OAuth token state from browser session.")

    session_manager.save(captured)
    logger.info("token_state_saved", path=str(session_manager.token_state_path))


if __name__ == "__main__":
    asyncio.run(main())
