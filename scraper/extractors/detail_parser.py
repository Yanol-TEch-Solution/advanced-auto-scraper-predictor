from typing import Any

from scraper.domain.schemas import PermitDetailEnvelope


def validate_detail_payload(expected_id: int, raw: dict[str, Any]) -> PermitDetailEnvelope:
    envelope = PermitDetailEnvelope.model_validate(raw)
    if envelope.id != expected_id:
        raise ValueError(f"Permit ID mismatch: expected {expected_id}, got {envelope.id}")
    return envelope
