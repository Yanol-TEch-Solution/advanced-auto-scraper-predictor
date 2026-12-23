"""Permit reads, contact-data masking for VIEWER, and CSV streaming."""

import csv
import io
import math
from collections.abc import AsyncIterator
from typing import Any

from backend.core.exceptions import not_found
from backend.deps import CurrentUser
from backend.repositories import permits_repo
from backend.schemas.permits import (
    DashboardKpis,
    FilterOptions,
    PermitDetail,
    PermitFilters,
    PermitItem,
    PermitListQuery,
    PermitListRow,
    PermitOverview,
    PermitPage,
)

MASK = "***"
# Phone and fax variants are included: masking only `phone` would leave the same contact in `phone2`.
_MASKED_FIELDS = {
    "agent": ("email", "phone", "phone2", "phone3", "fax", "tin"),
    "supplier": ("email", "phone", "phone2", "phone3", "fax"),
}


def mask_contact_data(detail_raw: dict[str, Any]) -> dict[str, Any]:
    """A copy of detail_raw with agent, supplier and ESW user contact data replaced by "***"."""
    masked = dict(detail_raw)
    for party, fields in _MASKED_FIELDS.items():
        if isinstance(masked.get(party), dict):
            masked[party] = {
                key: MASK if key in fields and value not in (None, "") else value
                for key, value in masked[party].items()
            }
    if masked.get("eswUserInfo"):
        masked["eswUserInfo"] = MASK
    return masked


async def list_permits(query: PermitListQuery) -> PermitPage:
    rows, total = await permits_repo.list_permits(query)
    return PermitPage(
        rows=[PermitListRow(**row) for row in rows],
        total=total,
        total_pages=max(1, math.ceil(total / query.page_size)),
    )


async def get_overview() -> PermitOverview:
    return PermitOverview(
        kpis=DashboardKpis(**await permits_repo.get_kpis()),
        filters=FilterOptions(**await permits_repo.get_filter_options()),
    )


async def get_permit(permit_id: int, user: CurrentUser) -> PermitDetail:
    row = await permits_repo.get_permit(permit_id)
    if row is None:
        raise not_found("Permit")
    if not user.at_least("ANALYST"):
        row["detail_raw"] = mask_contact_data(row["detail_raw"])
    items = [PermitItem(**item) for item in await permits_repo.get_permit_items(permit_id)]
    return PermitDetail(**row, items=items)


def _csv_cell(value: Any) -> str:
    text = "" if value is None else str(value)
    # A leading formula character would run as a formula when the file is opened in Excel.
    return f"'{text}" if text and text[0] in "=+-@\t\r" else text


async def export_csv(filters: PermitFilters) -> AsyncIterator[str]:
    buffer = io.StringIO()
    writer = csv.writer(buffer)
    writer.writerow([header for header, _ in permits_repo.EXPORT_COLUMNS])
    yield "\ufeff" + buffer.getvalue()  # BOM: Excel needs it to read UTF-8 names
    async for rows in permits_repo.stream_permits(filters):
        buffer.seek(0)
        buffer.truncate()
        writer.writerows([_csv_cell(row[column]) for _, column in permits_repo.EXPORT_COLUMNS] for row in rows)
        yield buffer.getvalue()
