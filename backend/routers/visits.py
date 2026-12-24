"""Page visits, sent by the web app each time a page opens. The audit middleware stores them."""

from fastapi import APIRouter, Request

from backend.core.audit import VISIT, client_ip
from backend.core.exceptions import ApiError
from backend.core.rate_limit import limiter
from backend.deps import get_current_user
from backend.schemas.auth import VisitRequest

router = APIRouter(prefix="/api/v1/visits", tags=["visits"])


@router.post("", status_code=204)
async def page_visit(request: Request, body: VisitRequest) -> None:
    """Open to visitors who are not signed in, so the sign-in page is counted too."""
    limiter.check("visits", client_ip(request), limit=240, window_seconds=60)
    try:
        await get_current_user(request)
    except ApiError:
        pass
    request.state.audit = {"action": VISIT, "method": "VISIT", "path": body.path, "details": body.query}
