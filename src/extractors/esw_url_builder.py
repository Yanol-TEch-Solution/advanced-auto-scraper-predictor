from typing import Any
from urllib.parse import urlencode

ESW_REPORT_BASE = "https://esw.et/esw-cbra/dcl/fmhaca/reportPiPerm"


def build_esw_proforma_url(detail_raw: dict[str, Any]) -> str | None:
    esw_id = detail_raw.get("eswTrackerId") or detail_raw.get("applicationId")
    if not esw_id:
        return None
    params = urlencode({
        "oprtTp": "S",
        "apfmRefnoSn": "1",
        "lpcoNo": f"FMHACA/{esw_id}/PI",
        "lpcoSn": "1",
        "reportYn": "Y",
        "lpcoYn": "Y",
        "lpcoTp": "",
    })
    return f"{ESW_REPORT_BASE}?{params}"
