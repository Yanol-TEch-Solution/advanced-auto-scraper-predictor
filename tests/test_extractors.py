import pytest

from scraper.extractors.detail_parser import validate_detail_payload
from scraper.extractors.esw_url_builder import ESW_REPORT_BASE, build_esw_proforma_url
from scraper.extractors.list_parser import parse_list_response


def test_parse_list_response_valid() -> None:
    raw = {
        "recordsTotal": 2,
        "recordsFiltered": 2,
        "draw": 1,
        "error": None,
        "data": [
            {"id": 101, "importPermitNumber": "IP-101", "applicationId": "APP-101"},
            {"id": 102, "rowGuid": "abc-123"},
        ],
    }
    parsed = parse_list_response(raw)
    assert parsed.recordsTotal == 2
    assert len(parsed.data) == 2


def test_parse_list_response_error_raises() -> None:
    raw = {
        "recordsTotal": 0,
        "recordsFiltered": 0,
        "draw": 1,
        "error": "Internal error",
        "data": [],
    }
    with pytest.raises(RuntimeError, match="List API error"):
        parse_list_response(raw)


def test_validate_detail_payload_valid_and_mismatch() -> None:
    raw = {"id": 555, "applicationId": "APP-555", "eswTrackerId": "ESW-555"}
    envelope = validate_detail_payload(555, raw)
    assert envelope.id == 555
    assert envelope.eswTrackerId == "ESW-555"

    with pytest.raises(ValueError, match="Permit ID mismatch"):
        validate_detail_payload(999, raw)


def test_build_esw_proforma_url() -> None:
    url = build_esw_proforma_url({"eswTrackerId": "12345", "applicationId": "99999"})
    assert url is not None
    assert url.startswith(ESW_REPORT_BASE)
    assert "lpcoNo=FMHACA%2F12345%2FPI" in url

    fallback_url = build_esw_proforma_url({"applicationId": "99999"})
    assert fallback_url is not None
    assert "lpcoNo=FMHACA%2F99999%2FPI" in fallback_url

    assert build_esw_proforma_url({}) is None
