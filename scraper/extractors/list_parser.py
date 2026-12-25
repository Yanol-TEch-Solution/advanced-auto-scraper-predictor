from typing import Any

from scraper.domain.schemas import PermitListResponse, PermitSummaryItem


def parse_list_response(raw: dict[str, Any]) -> PermitListResponse:
    parsed = PermitListResponse.model_validate(raw)
    if parsed.error:
        raise RuntimeError(f"List API error: {parsed.error}")
    for item in parsed.data:
        PermitSummaryItem.model_validate(item)
    return parsed
