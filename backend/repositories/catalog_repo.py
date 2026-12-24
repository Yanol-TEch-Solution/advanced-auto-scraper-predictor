"""Queries behind the medicines and medical devices pages. All of them read mv_product_lines."""

from typing import Any

from psycopg.sql import SQL, Composed, Identifier

from backend.db.pool import Row, fetch_all, fetch_one
from backend.schemas.catalog import CatalogFilters, NamesQuery, ReportQuery

Params = dict[str, Any]

# kind -> (key column, label column, key column of the other kind)
_KINDS = {"generic": ("name_key", "name", "brand_key"), "brand": ("brand_key", "brand", "name_key")}
_SORTS = {
    "value": SQL("amount_usd DESC, permits DESC, name"),
    "permits": SQL("permits DESC, amount_usd DESC, name"),
    "name": SQL("name"),
    "recent": SQL("last_month DESC NULLS LAST, amount_usd DESC, name"),
}
# Value and permits per group. Adding up each permit first is several times faster than COUNT(DISTINCT).
_GROUPED = SQL(
    """
    SELECT key, MAX(name) AS name, COALESCE(SUM(usd), 0) AS amount_usd, COUNT(*) AS permits,
           SUM(lines)::bigint AS line_items, MAX(month) AS last_month
    FROM (SELECT {key} AS key, MAX({label}) AS name, v.permit_id, SUM(v.line_amount_usd) AS usd,
                 COUNT(*) AS lines, MAX(v.decision_month) AS month
          FROM mv_product_lines v WHERE {where} AND {key} IS NOT NULL GROUP BY 1, v.permit_id) p
    GROUP BY 1
    """
)


def _slice(f: CatalogFilters) -> tuple[Composed, Params]:
    parts = [SQL("v.submodule_code = %(submodule)s")]
    if f.date_from:
        parts.append(SQL("v.decision_month >= %(from)s"))
    if f.date_to:
        parts.append(SQL("v.decision_month <= %(to)s"))
    if f.country:
        parts.append(SQL("v.manufacturer_country_code = %(country)s"))
    params = {
        "submodule": f.submodule,
        "from": f.date_from and f.date_from.replace(day=1),
        "to": f.date_to and f.date_to.replace(day=1),
        "country": f.country,
    }
    return SQL(" AND ").join(parts), params


def _selection(f: ReportQuery) -> tuple[Composed, Params]:
    where, params = _slice(f)
    params |= {"generic": f.generic, "brand": f.brand}
    if f.generic or f.brand:
        where += SQL(" AND (v.name_key = ANY(%(generic)s) OR v.brand_key = ANY(%(brand)s))")
    return where, params


async def names(query: NamesQuery, pattern: str | None) -> tuple[list[Row], int]:
    key, label, other = _KINDS[query.kind]
    where, params = _slice(query)
    params |= {"pattern": pattern, "limit": query.page_size, "offset": (query.page - 1) * query.page_size}
    if pattern:
        # A brand is also found by its generic name, and the other way round.
        where += SQL(" AND (v.name ILIKE %(pattern)s OR v.brand ILIKE %(pattern)s)")
    rows = await fetch_all(
        SQL(
            """
            WITH page AS (
                SELECT *, COUNT(*) OVER () AS total FROM ({grouped}) g
                ORDER BY {sort} LIMIT %(limit)s OFFSET %(offset)s
            )
            SELECT page.*, (SELECT COUNT(DISTINCT v.{other}) FROM mv_product_lines v
                            WHERE v.{key} = page.key AND {where}) AS related
            FROM page ORDER BY {sort}
            """
        ).format(
            grouped=_GROUPED.format(key=Identifier("v", key), label=Identifier("v", label), where=where),
            key=Identifier(key),
            other=Identifier(other),
            where=where,
            sort=_SORTS[query.sort],
        ),
        params,
    )
    return rows, rows[0]["total"] if rows else 0


async def selected(f: ReportQuery) -> list[Row]:
    return await fetch_all(
        """
        SELECT DISTINCT 'generic' AS kind, name_key AS key, name FROM mv_product_lines
        WHERE submodule_code = %(submodule)s AND name_key = ANY(%(generic)s)
        UNION ALL
        SELECT DISTINCT 'brand', brand_key, brand FROM mv_product_lines
        WHERE submodule_code = %(submodule)s AND brand_key = ANY(%(brand)s) ORDER BY 1 DESC, 3
        """,
        _selection(f)[1],
    )


async def totals(f: ReportQuery) -> Row:
    where, params = _selection(f)
    row = await fetch_one(
        SQL(
            """
            SELECT COALESCE(SUM(v.line_amount_usd), 0) AS amount_usd, COUNT(DISTINCT v.permit_id) AS permits,
                   COUNT(*) AS line_items,
                   COUNT(*) FILTER (WHERE v.original_currency IS DISTINCT FROM 'USD') AS other_currency_lines,
                   COUNT(DISTINCT v.name_key) AS names, COUNT(DISTINCT v.brand_key) AS brands,
                   COUNT(DISTINCT v.agent_id) AS agents, COUNT(DISTINCT v.supplier_id) AS suppliers,
                   COUNT(DISTINCT v.manufacturer_id) AS manufacturers,
                   COUNT(DISTINCT v.manufacturer_country_code) AS countries,
                   MIN(v.decision_month) AS first_month, MAX(v.decision_month) AS last_month
            FROM mv_product_lines v WHERE {where}
            """
        ).format(where=where),
        params,
    )
    assert row is not None
    return row


async def trend(f: ReportQuery) -> list[Row]:
    """One series per selected name, or one for everything. A line that matches both goes to its brand."""
    where, params = _selection(f)
    if f.generic or f.brand:
        series = SQL("CASE WHEN v.brand_key = ANY(%(brand)s) THEN v.brand ELSE v.name END")
    else:
        series = SQL("v.submodule_name")
    return await fetch_all(
        SQL(
            """
            SELECT month, series, COALESCE(SUM(usd), 0) AS amount_usd, COUNT(*) AS permits
            FROM (SELECT v.decision_month AS month, {series} AS series, SUM(v.line_amount_usd) AS usd
                  FROM mv_product_lines v WHERE {where} AND v.decision_month IS NOT NULL
                  GROUP BY 1, 2, v.permit_id) p
            GROUP BY 1, 2 ORDER BY 1, 2
            """
        ).format(series=series, where=where),
        params,
    )


async def ranked(f: ReportQuery, key: str, label: str, limit: int = 15) -> list[Row]:
    where, params = _selection(f)
    return await fetch_all(
        SQL(
            """
            SELECT key, name, amount_usd, permits FROM ({grouped}) g
            ORDER BY amount_usd DESC, permits DESC, name LIMIT %(limit)s
            """
        ).format(grouped=_GROUPED.format(key=Identifier("v", key), label=Identifier("v", label), where=where)),
        params | {"limit": limit},
    )


async def ranked_entities(f: ReportQuery, column: str) -> list[Row]:
    where, params = _selection(f)
    return await fetch_all(
        SQL(
            """
            SELECT t.key::text AS key, e.canonical_name AS name, t.amount_usd, t.permits
            FROM (SELECT * FROM ({grouped}) g ORDER BY amount_usd DESC, permits DESC, key LIMIT 15) t
            JOIN canonical_entities e ON e.id = t.key ORDER BY t.amount_usd DESC, t.permits DESC, t.key
            """
        ).format(grouped=_GROUPED.format(key=Identifier("v", column), label=SQL("NULL::text"), where=where)),
        params,
    )


async def prices(f: ReportQuery) -> list[Row]:
    where, params = _selection(f)
    return await fetch_all(
        SQL(
            """
            SELECT v.product_id, v.pack_size, v.pack_unit, MAX(v.brand) AS brand, MAX(v.name) AS name,
                   MAX(v.dosage_form) AS dosage_form, MAX(v.dosage_strength_raw) AS strength,
                   MAX(v.dosage_unit) AS dosage_unit, COUNT(*) AS prices,
                   MIN(v.unit_price_usd) AS low, MAX(v.unit_price_usd) AS high,
                   percentile_cont(0.5) WITHIN GROUP (ORDER BY v.unit_price_usd) AS median,
                   (array_agg(v.unit_price_usd ORDER BY v.decision_month DESC NULLS LAST, v.line_item_id DESC))[1]
                       AS last,
                   MAX(v.decision_month) AS last_month
            FROM mv_product_lines v WHERE {where} AND v.unit_price_usd > 0
            GROUP BY 1, 2, 3 ORDER BY prices DESC, v.product_id LIMIT 50
            """
        ).format(where=where),
        params,
    )


async def latest_permits(f: ReportQuery) -> list[Row]:
    where, params = _selection(f)
    return await fetch_all(
        SQL(
            """
            SELECT np.permit_id, np.import_permit_number, np.decision_at AS decided_at,
                   a.canonical_name AS agent, s.canonical_name AS supplier, m.canonical_name AS manufacturer,
                   t.brand, t.name, t.quantity, t.original_unit_price AS unit_price, t.original_currency AS currency
            FROM (SELECT v.* FROM mv_product_lines v WHERE {where}
                  ORDER BY v.decision_month DESC NULLS LAST, v.permit_id DESC, v.line_item_id LIMIT 50) t
            JOIN normalized_permits np USING (permit_id)
            LEFT JOIN canonical_entities a ON a.id = t.agent_id
            LEFT JOIN canonical_entities s ON s.id = t.supplier_id
            LEFT JOIN canonical_entities m ON m.id = t.manufacturer_id
            ORDER BY np.decision_at DESC NULLS LAST, np.permit_id DESC, t.line_item_id
            """
        ).format(where=where),
        params,
    )
