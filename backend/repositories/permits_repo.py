from collections.abc import AsyncIterator
from datetime import UTC, datetime, time, timedelta
from typing import Any

from psycopg.sql import SQL, Composable, Composed

from backend.db.pool import Row, fetch_all, fetch_one, read_only
from backend.schemas.permits import PermitFilters, PermitListQuery

# The indexed expression of migration 002 (idx_permits_search_trgm); must match it exactly.
_SEARCH_TEXT = SQL(
    """(COALESCE(p.import_permit_number, '') || ' ' || COALESCE(p.application_id, '') || ' ' ||
        COALESCE(p.summary_raw->>'performaInvoiceNumber', '') || ' ' ||
        COALESCE(p.summary_raw->>'agentName', '') || ' ' || COALESCE(p.summary_raw->>'supplierName', ''))"""
)

_SORT_COLUMNS = {
    "id": SQL("np.permit_id"),
    "importPermitNumber": SQL("np.import_permit_number"),
    "requestedDate": SQL("np.requested_at"),
    "decisionDate": SQL("np.decision_at"),
    "agentName": SQL("a.canonical_name"),
    "supplierName": SQL("s.canonical_name"),
    "status": SQL("np.status_name"),
}
_AMOUNT_COLUMNS = {"USD": SQL("np.amount_usd"), "ORIGINAL": SQL("np.original_amount")}
_DIRECTIONS = {"asc": SQL("ASC"), "desc": SQL("DESC")}

_FROM = SQL(
    """
    FROM normalized_permits np
    JOIN permits p ON p.id = np.permit_id
    LEFT JOIN canonical_entities a ON a.id = np.canonical_agent_id
    LEFT JOIN canonical_entities s ON s.id = np.canonical_supplier_id
    """
)


def like_contains(value: str) -> str:
    escaped = value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    return f"%{escaped}%"


def _where(f: PermitFilters) -> tuple[Composed, dict[str, Any]]:
    conditions: list[Composable] = [SQL("TRUE")]
    params: dict[str, Any] = {}

    def add(condition: SQL | Composed, **values: Any) -> None:
        conditions.append(condition)
        params.update(values)

    if f.q:
        add(_SEARCH_TEXT + SQL(" ILIKE %(q)s"), q=like_contains(f.q))
    if f.status:
        add(SQL("np.status_code = %(status)s"), status=f.status)
    if f.submodule:
        add(SQL("np.submodule_code = %(submodule)s"), submodule=f.submodule)
    if f.port:
        add(SQL("np.port_short = %(port)s"), port=f.port)
    if f.shipping:
        add(SQL("np.shipping_mode = %(shipping)s"), shipping=f.shipping)
    if f.payment:
        add(SQL("np.payment_mode = %(payment)s"), payment=f.payment)
    if f.date_from:
        add(SQL("np.decision_at >= %(date_from)s"), date_from=datetime.combine(f.date_from, time.min, UTC))
    if f.date_to:
        end = datetime.combine(f.date_to, time.min, UTC) + timedelta(days=1)
        add(SQL("np.decision_at < %(date_to)s"), date_to=end)
    if f.min_amount is not None:
        add(_AMOUNT_COLUMNS[f.currency] + SQL(" >= %(min_amount)s"), min_amount=f.min_amount)
    if f.max_amount is not None:
        add(_AMOUNT_COLUMNS[f.currency] + SQL(" <= %(max_amount)s"), max_amount=f.max_amount)

    # All product conditions must hold for the same line item.
    item = []
    if f.dosage_form:
        item.append(SQL("pr.dosage_form = %(dosage_form)s"))
        params["dosage_form"] = f.dosage_form
    if f.inn:
        item.append(SQL("pr.inn_name ILIKE %(inn)s"))
        params["inn"] = like_contains(f.inn)
    if f.storage:
        item.append(SQL("pr.storage_class = %(storage)s"))
        params["storage"] = f.storage
    if f.accessory is not None:
        item.append(SQL("li.is_accessory = %(accessory)s"))
        params["accessory"] = f.accessory
    if item:
        conditions.append(
            SQL(
                """np.permit_id IN (SELECT li.permit_id FROM normalized_line_items li
                   JOIN normalized_products pr USING (product_id) WHERE {})"""
            ).format(SQL(" AND ").join(item))
        )
    return SQL("WHERE ") + SQL(" AND ").join(conditions), params


async def list_permits(query: PermitListQuery) -> tuple[list[Row], int]:
    where, params = _where(query)
    sort = _AMOUNT_COLUMNS[query.currency] if query.sort_by == "amount" else _SORT_COLUMNS[query.sort_by]
    direction = _DIRECTIONS[query.sort_dir]
    # The page is picked first, so the JSON columns are only read for the rows shown.
    page_sql = SQL(
        """
        WITH page AS MATERIALIZED (
            SELECT np.permit_id, row_number() OVER (ORDER BY {sort} {dir} NULLS LAST, np.permit_id {dir}) AS position
            {source} {where} ORDER BY position LIMIT %(limit)s OFFSET %(offset)s
        )
        SELECT np.permit_id AS id, np.import_permit_number, np.application_id, np.performa_invoice_number,
               np.canonical_agent_id AS agent_id, a.canonical_name AS agent_name,
               np.canonical_supplier_id AS supplier_id, s.canonical_name AS supplier_name,
               np.port_short AS port_of_entry, np.shipping_mode AS shipping_method, np.payment_mode,
               np.original_amount AS amount, np.amount_usd, np.original_currency AS currency,
               p.summary_raw->>'currencySymbol' AS currency_symbol,
               np.status_name AS status, np.status_code, np.submodule_code AS submodule,
               np.requested_at AS requested_date, np.decision_at AS decision_date, np.expiry_at AS expiry_date,
               p.summary_raw->>'assignedUser' AS assigned_user
        {source} JOIN page ON page.permit_id = np.permit_id ORDER BY page.position
        """
    ).format(sort=sort, dir=direction, source=_FROM, where=where)
    async with read_only() as conn:
        total = await (await conn.execute(SQL("SELECT COUNT(*) AS total") + _FROM + where, params)).fetchone()
        page = {"limit": query.page_size, "offset": (query.page - 1) * query.page_size}
        rows = await (await conn.execute(page_sql, params | page)).fetchall()
    assert total is not None
    return rows, total["total"]


EXPORT_COLUMNS = (
    ("ID", "id"),
    ("Permit Number", "import_permit_number"),
    ("Application ID", "application_id"),
    ("Proforma Invoice", "performa_invoice_number"),
    ("Status", "status_name"),
    ("Submodule", "submodule_code"),
    ("Agent", "agent_name"),
    ("Supplier", "supplier_name"),
    ("Port", "port_short"),
    ("Shipping", "shipping_mode"),
    ("Payment", "payment_mode"),
    ("Amount", "original_amount"),
    ("Currency", "original_currency"),
    ("Amount USD", "amount_usd"),
    ("Requested Date", "requested_at"),
    ("Decision Date", "decision_at"),
)


async def stream_permits(filters: PermitFilters) -> AsyncIterator[list[Row]]:
    where, params = _where(filters)
    query = (
        SQL(
            """
            SELECT np.permit_id AS id, np.import_permit_number, np.application_id, np.performa_invoice_number,
                   np.status_name, np.submodule_code, a.canonical_name AS agent_name, s.canonical_name AS supplier_name,
                   np.port_short, np.shipping_mode, np.payment_mode, np.original_amount, np.original_currency,
                   np.amount_usd, np.requested_at, np.decision_at
            """
        )
        + _FROM
        + where
        + SQL(" ORDER BY np.permit_id DESC")
    )
    async with read_only() as conn, conn.cursor(name="permits_export") as cur:
        await cur.execute(query, params)
        while rows := await cur.fetchmany(500):
            yield rows


async def get_kpis() -> Row:
    row = await fetch_one(
        """
        SELECT COUNT(*) AS total_permits, COUNT(DISTINCT canonical_agent_id) AS unique_agents,
               COUNT(DISTINCT canonical_supplier_id) AS unique_suppliers, COALESCE(SUM(amount_usd), 0) AS total_usd
        FROM normalized_permits
        """
    )
    assert row is not None
    return row


async def get_filter_options() -> Row:
    row = await fetch_one(
        """
        SELECT
            (SELECT COALESCE(jsonb_agg(DISTINCT jsonb_build_object('code', status_code, 'label', status_name)), '[]')
               FROM normalized_permits WHERE status_code IS NOT NULL) AS statuses,
            ARRAY(SELECT DISTINCT submodule_code FROM normalized_permits
                  WHERE submodule_code IS NOT NULL ORDER BY 1) AS submodules,
            ARRAY(SELECT DISTINCT port_short FROM normalized_permits WHERE port_short IS NOT NULL ORDER BY 1) AS ports,
            ARRAY(SELECT DISTINCT shipping_mode FROM normalized_permits
                  WHERE shipping_mode IS NOT NULL ORDER BY 1) AS shipping_methods,
            ARRAY(SELECT DISTINCT payment_mode FROM normalized_permits
                  WHERE payment_mode IS NOT NULL ORDER BY 1) AS payment_modes,
            ARRAY(SELECT DISTINCT dosage_form FROM normalized_products
                  WHERE dosage_form IS NOT NULL ORDER BY 1) AS dosage_forms
        """
    )
    assert row is not None
    return row


async def get_permit(permit_id: int) -> Row | None:
    return await fetch_one(
        """
        SELECT p.id, p.row_guid, p.import_permit_number, p.application_id, p.summary_raw,
               COALESCE(p.detail_raw, '{}'::jsonb) AS detail_raw,
               np.canonical_agent_id AS agent_id, np.canonical_supplier_id AS supplier_id, np.original_currency,
               np.amount_usd, np.freight_usd, np.freight_pct, np.is_broker_intermediated, np.clearance_hours
        FROM permits p JOIN normalized_permits np ON np.permit_id = p.id
        WHERE p.id = %s
        """,
        (permit_id,),
    )


async def get_permit_items(permit_id: int) -> list[Row]:
    return await fetch_all(
        """
        SELECT li.line_item_id, li.product_id, pr.brand_name, pr.generic_name, pr.dosage_form, pr.storage_class,
               li.canonical_manufacturer_id AS manufacturer_id, m.canonical_name AS manufacturer_name,
               li.manufacturer_country_name AS manufacturer_country, li.is_accessory, li.pack_size, li.pack_unit,
               li.pack_parse_confidence, li.quantity, li.original_unit_price, li.unit_price_usd,
               li.base_unit_price_usd, li.line_amount_usd
        FROM normalized_line_items li
        JOIN normalized_products pr USING (product_id)
        LEFT JOIN canonical_entities m ON m.id = li.canonical_manufacturer_id
        WHERE li.permit_id = %s ORDER BY li.line_item_id
        """,
        (permit_id,),
    )
