"""Aggregations behind the analytics dashboard.

Unfiltered-by-country requests read the materialized views; a manufacturer-country filter
needs the permit's line items, so those requests fall back to the normalized tables.
"""

from datetime import date
from typing import Any

from psycopg.sql import SQL, Composed, Identifier

from backend.db.pool import Row, fetch_all, fetch_one
from backend.schemas.analytics import AnalyticsFilters, PriceQuery

Params = dict[str, Any]
Fragment = SQL | Composed


def _month(value: date | None) -> date | None:
    return value.replace(day=1) if value else None


def _params(f: AnalyticsFilters) -> Params:
    return {
        "from": _month(f.date_from),
        "to": _month(f.date_to),
        "submodule": f.submodule or None,
        "country": f.country or None,
    }


def _month_range(alias: str, f: AnalyticsFilters) -> Composed:
    """Permits without a decision date only count when no date range is set."""
    column = SQL("{}.decision_month").format(Identifier(alias))
    parts: list[Fragment] = [SQL("TRUE")]
    if f.date_from:
        parts.append(column + SQL(" >= %(from)s"))
    if f.date_to:
        parts.append(column + SQL(" <= %(to)s"))
    return SQL(" AND ").join(parts)


def _submodule(alias: str) -> Composed:
    return SQL("(%(submodule)s::text IS NULL OR {}.submodule_code = %(submodule)s)").format(Identifier(alias))


_MADE_IN = SQL(
    """np.permit_id IN (SELECT c.permit_id FROM normalized_line_items c
                        WHERE c.manufacturer_country_code = %(country)s)"""
)


def _permit_where(f: AnalyticsFilters) -> Composed:
    """Conditions on normalized_permits np."""
    where = _month_range("np", f) + SQL(" AND ") + _submodule("np")
    return where + SQL(" AND ") + _MADE_IN if f.country else where


def _item_where(f: AnalyticsFilters) -> Composed:
    """Conditions on normalized_line_items li joined to normalized_permits np."""
    where = _month_range("li", f) + SQL(" AND ") + _submodule("np")
    return where + SQL(" AND li.manufacturer_country_code = %(country)s") if f.country else where


def _monthly(f: AnalyticsFilters) -> Composed:
    """CTE `t`: monthly permit totals, from the view when it can answer."""
    if f.country:
        return SQL(
            """WITH t AS (SELECT np.*, 1 AS permit_count FROM normalized_permits np
                          WHERE {submodule} AND {made_in})"""
        ).format(submodule=_submodule("np"), made_in=_MADE_IN)
    return SQL("WITH t AS (SELECT * FROM mv_monthly_trends v WHERE {})").format(_submodule("v"))


async def kpis(f: AnalyticsFilters) -> Row:
    row = await fetch_one(
        SQL(
            """
            SELECT COUNT(*) AS permits, COALESCE(SUM(line_item_count), 0) AS line_items,
                   COALESCE(SUM(amount_usd), 0) AS amount_usd, COALESCE(SUM(freight_usd), 0) AS freight_usd,
                   COUNT(DISTINCT canonical_agent_id) AS agents, COUNT(DISTINCT canonical_supplier_id) AS suppliers,
                   COUNT(*) FILTER (WHERE is_broker_intermediated) AS broker_permits,
                   percentile_cont(0.5) WITHIN GROUP (ORDER BY clearance_hours) AS median_clearance_hours
            FROM normalized_permits np WHERE {}
            """
        ).format(_permit_where(f)),
        _params(f),
    )
    manufacturers = await fetch_one(
        SQL(
            """
            SELECT COUNT(DISTINCT li.canonical_manufacturer_id) AS manufacturers
            FROM normalized_line_items li JOIN normalized_permits np USING (permit_id) WHERE {}
            """
        ).format(_item_where(f)),
        _params(f),
    )
    assert row is not None and manufacturers is not None
    return row | manufacturers


async def currency_totals(f: AnalyticsFilters) -> list[Row]:
    """Matching permits per currency, in that currency. Only USD goes into the USD figures."""
    return await fetch_all(
        SQL(
            """
            SELECT COALESCE(original_currency, 'Unknown') AS currency, COUNT(*) AS permits,
                   COALESCE(SUM(original_amount), 0) AS amount
            FROM normalized_permits np WHERE {} GROUP BY 1 ORDER BY 2 DESC, 1
            """
        ).format(_permit_where(f)),
        _params(f),
    )


async def count_permits() -> int:
    row = await fetch_one("SELECT COUNT(*) AS permits FROM normalized_permits")
    assert row is not None
    return int(row["permits"])


async def ranking(entity: str, f: AnalyticsFilters) -> list[Row]:
    if entity == "manufacturers":
        totals = SQL(
            """
            SELECT li.canonical_manufacturer_id AS id, SUM(li.line_amount_usd) AS amount_usd,
                   COUNT(DISTINCT li.permit_id) AS permits
            FROM normalized_line_items li JOIN normalized_permits np USING (permit_id)
            WHERE {} GROUP BY 1
            """
        ).format(_item_where(f))
    else:
        column = {"agents": "canonical_agent_id", "suppliers": "canonical_supplier_id"}[entity]
        totals = SQL(
            """
            SELECT np.{} AS id, SUM(np.amount_usd) AS amount_usd, COUNT(*) AS permits
            FROM normalized_permits np WHERE {} GROUP BY 1
            """
        ).format(Identifier(column), _permit_where(f))
    return await fetch_all(
        SQL(
            """
            SELECT e.id, e.canonical_name AS name, e.country_name AS country, t.amount_usd, t.permits
            FROM ({}) t JOIN canonical_entities e USING (id)
            WHERE t.amount_usd IS NOT NULL ORDER BY t.amount_usd DESC, e.id LIMIT 20
            """
        ).format(totals),
        _params(f),
    )


async def port_breakdown(by: str, f: AnalyticsFilters) -> list[Row]:
    series = {"currency": "original_currency", "payment": "payment_mode"}[by]
    return await fetch_all(
        _monthly(f)
        + SQL(
            """
            SELECT COALESCE(port_short, 'Unknown') AS category, COALESCE({}, 'Unknown') AS series,
                   COALESCE(SUM(amount_usd), 0) AS amount_usd, SUM(permit_count) AS permits
            FROM t WHERE {} GROUP BY 1, 2 ORDER BY 3 DESC, 4 DESC
            """
        ).format(Identifier(series), _month_range("t", f)),
        _params(f),
    )


async def composition(by: str, f: AnalyticsFilters) -> list[Row]:
    label = {"submodule": "submodule_name", "port": "port_short"}[by]
    return await fetch_all(
        _monthly(f)
        + SQL(
            """
            SELECT COALESCE({}, 'Unknown') AS label, COALESCE(SUM(amount_usd), 0) AS amount_usd,
                   SUM(permit_count) AS permits
            FROM t WHERE {} GROUP BY 1 ORDER BY 2 DESC
            """
        ).format(Identifier(label), _month_range("t", f)),
        _params(f),
    )


async def bullet(f: AnalyticsFilters) -> list[Row]:
    """The last 12 months of the range, each against the average of the 12 months before it."""
    return await fetch_all(
        _monthly(f)
        + SQL(
            """
            , monthly AS (
                SELECT decision_month AS month, SUM(amount_usd) AS amount_usd FROM t
                WHERE decision_month IS NOT NULL AND (%(to)s::date IS NULL OR decision_month <= %(to)s) GROUP BY 1
            ), compared AS (
                SELECT month, amount_usd,
                       AVG(amount_usd) OVER (ORDER BY month ROWS BETWEEN 12 PRECEDING AND 1 PRECEDING) AS benchmark_usd
                FROM monthly
            ), latest AS (SELECT * FROM compared ORDER BY month DESC LIMIT 12)
            SELECT * FROM latest WHERE (%(from)s::date IS NULL OR month >= %(from)s) ORDER BY month
            """
        ),
        _params(f),
    )


async def funnel(f: AnalyticsFilters) -> Row:
    row = await fetch_one(
        SQL(
            """
            SELECT COUNT(requested_at) AS requested, COUNT(assigned_at) AS assigned,
                   COUNT(*) FILTER (WHERE status_code = 'APR') AS approved,
                   COUNT(*) FILTER (WHERE status_code IN ('REJ', 'CNL')) AS rejected
            FROM normalized_permits np WHERE {}
            """
        ).format(_permit_where(f)),
        _params(f),
    )
    assert row is not None
    return row


async def geo_flows(f: AnalyticsFilters) -> list[Row]:
    """Every origin country. The country filter is ignored so the map keeps its other countries."""
    return await fetch_all(
        SQL(
            """
            SELECT manufacturer_country_code AS country_code, manufacturer_country_name AS country_name,
                   SUM(amount_usd) AS amount_usd, SUM(broker_amount_usd) AS broker_amount_usd,
                   SUM(line_item_count) AS line_items
            FROM mv_geo_flows v
            WHERE manufacturer_country_code IS NOT NULL AND {} AND {}
            GROUP BY 1, 2 ORDER BY 3 DESC
            """
        ).format(_month_range("v", f), _submodule("v")),
        _params(f),
    )


async def trade_routes(f: AnalyticsFilters) -> list[Row]:
    return await fetch_all(
        SQL(
            """
            SELECT manufacturer_country_name, supplier_country_name, port_short, submodule_name,
                   SUM(amount_usd) AS amount_usd, SUM(line_item_count) AS line_items
            FROM mv_sankey_flows v
            WHERE {} AND {} AND (%(country)s::text IS NULL OR manufacturer_country_code = %(country)s)
            GROUP BY 1, 2, 3, 4 ORDER BY 5 DESC
            """
        ).format(_month_range("v", f), _submodule("v")),
        _params(f),
    )


_LINES_WHERE = SQL("{} AND {} AND (%(country)s::text IS NULL OR v.manufacturer_country_code = %(country)s)")


async def largest_names(f: AnalyticsFilters, limit: int) -> list[Row]:
    """The generic names with the most value in each submodule, split by brand."""
    return await fetch_all(
        SQL(
            """
            WITH lines AS (SELECT v.* FROM mv_product_lines v WHERE {}),
            names AS (
                SELECT submodule_code, name_key, SUM(line_amount_usd) AS amount_usd,
                       ROW_NUMBER() OVER (PARTITION BY submodule_code ORDER BY SUM(line_amount_usd) DESC, name_key)
                           AS rank
                FROM lines GROUP BY 1, 2 HAVING SUM(line_amount_usd) > 0
            )
            SELECT l.submodule_name, l.name, COALESCE(l.brand, 'No brand recorded') AS brand,
                   SUM(l.line_amount_usd) AS amount_usd
            FROM lines l JOIN names n USING (submodule_code, name_key) WHERE n.rank <= %(limit)s
            GROUP BY 1, 2, 3 HAVING SUM(l.line_amount_usd) > 0 ORDER BY 4 DESC
            """
        ).format(_LINES_WHERE.format(_month_range("v", f), _submodule("v"))),
        _params(f) | {"limit": limit},
    )


async def name_totals(f: AnalyticsFilters) -> list[Row]:
    return await fetch_all(
        SQL(
            """
            SELECT submodule_name AS submodule, COUNT(DISTINCT name_key) AS names,
                   COALESCE(SUM(line_amount_usd), 0) AS amount_usd
            FROM mv_product_lines v WHERE {} GROUP BY 1 ORDER BY 1
            """
        ).format(_LINES_WHERE.format(_month_range("v", f), _submodule("v"))),
        _params(f),
    )


async def trends(f: AnalyticsFilters) -> list[Row]:
    return await fetch_all(
        _monthly(f)
        + SQL(
            """
            SELECT decision_month AS month, COALESCE(submodule_name, 'Unknown') AS series,
                   COALESCE(SUM(amount_usd), 0) AS amount_usd, SUM(permit_count) AS permits
            FROM t WHERE decision_month IS NOT NULL AND {} GROUP BY 1, 2 ORDER BY 1, 2
            """
        ).format(_month_range("t", f)),
        _params(f),
    )


async def month_names(f: AnalyticsFilters, limit: int) -> list[Row]:
    """Monthly value of the largest generic names in each submodule."""
    return await fetch_all(
        SQL(
            """
            WITH lines AS (SELECT v.* FROM mv_product_lines v WHERE v.decision_month IS NOT NULL AND {}),
            names AS (
                SELECT submodule_code, name_key,
                       ROW_NUMBER() OVER (PARTITION BY submodule_code ORDER BY SUM(line_amount_usd) DESC, name_key)
                           AS rank
                FROM lines GROUP BY 1, 2 HAVING SUM(line_amount_usd) > 0
            )
            SELECT l.decision_month AS month, l.submodule_name AS submodule, l.name_key AS key, l.name,
                   COALESCE(SUM(l.line_amount_usd), 0) AS amount_usd
            FROM lines l JOIN names n USING (submodule_code, name_key) WHERE n.rank <= %(limit)s
            GROUP BY 1, 2, 3, 4 ORDER BY 1, 2, 4
            """
        ).format(_LINES_WHERE.format(_month_range("v", f), _submodule("v"))),
        _params(f) | {"limit": limit},
    )


async def day_hour(f: AnalyticsFilters) -> list[Row]:
    """Request times in Addis Ababa. Exact-midnight UTC stamps are date-only records, so they are skipped."""
    return await fetch_all(
        SQL(
            """
            SELECT EXTRACT(ISODOW FROM local)::int AS weekday, EXTRACT(HOUR FROM local)::int AS hour,
                   COUNT(*) AS permits
            FROM (SELECT requested_at AT TIME ZONE 'Africa/Addis_Ababa' AS local FROM normalized_permits np
                  WHERE requested_at IS NOT NULL
                    AND (requested_at AT TIME ZONE 'UTC')::time <> '00:00' AND {}) r
            GROUP BY 1, 2 ORDER BY 1, 2
            """
        ).format(_permit_where(f)),
        _params(f),
    )


async def permit_lifecycles(f: AnalyticsFilters) -> list[Row]:
    return await fetch_all(
        SQL(
            """
            SELECT permit_id, COALESCE(import_permit_number, permit_id::text) AS label,
                   requested_at, decision_at, expiry_at
            FROM normalized_permits np
            WHERE requested_at IS NOT NULL AND decision_at >= requested_at AND expiry_at > decision_at AND {}
            ORDER BY amount_usd DESC NULLS LAST LIMIT 20
            """
        ).format(_permit_where(f)),
        _params(f),
    )


async def registration_expiries(f: AnalyticsFilters) -> list[Row]:
    """The most imported products whose registration ends in the next 12 months."""
    return await fetch_all(
        SQL(
            """
            SELECT p.product_id, COALESCE(p.brand_name, p.generic_name, p.product_id::text) AS label,
                   p.registration_date, p.expiry_date, SUM(li.line_amount_usd) AS amount_usd
            FROM normalized_products p
            JOIN normalized_line_items li USING (product_id)
            JOIN normalized_permits np USING (permit_id)
            WHERE p.registration_date < p.expiry_date
              AND p.expiry_date BETWEEN CURRENT_DATE AND CURRENT_DATE + INTERVAL '12 months' AND {}
            GROUP BY p.product_id HAVING SUM(li.line_amount_usd) > 0
            ORDER BY amount_usd DESC LIMIT 20
            """
        ).format(_item_where(f)),
        _params(f),
    )


async def price_groups(pattern: str | None) -> list[Row]:
    return await fetch_all(
        """
        SELECT g.*, p.brand_name, p.generic_name
        FROM (SELECT li.product_id, li.presentation_id, li.pack_size, li.pack_unit,
                     MIN(li.pack_parse_confidence) AS pack_parse_confidence, COUNT(*) AS line_items,
                     COUNT(DISTINCT li.decision_month) AS months,
                     COUNT(DISTINCT np.canonical_supplier_id) AS suppliers
              FROM normalized_line_items li JOIN normalized_permits np USING (permit_id)
              WHERE li.unit_price_usd > 0 AND li.decision_month IS NOT NULL
                AND (%(pattern)s::text IS NULL OR li.product_id IN (
                    SELECT product_id FROM normalized_products
                    WHERE concat_ws(' ', brand_name, generic_name, inn_name) ILIKE %(pattern)s))
              GROUP BY 1, 2, 3, 4
              ORDER BY months DESC, line_items DESC, li.product_id LIMIT 25) g
        JOIN normalized_products p USING (product_id)
        ORDER BY g.months DESC, g.line_items DESC, g.product_id
        """,
        {"pattern": pattern},
    )


async def price_lines(query: PriceQuery) -> list[Row]:
    return await fetch_all(
        """
        SELECT li.permit_id, li.decision_month AS month, li.quantity, li.unit_price_usd, li.base_unit_price_usd,
               li.line_amount_usd AS amount_usd, li.pack_unit,
               np.canonical_supplier_id AS supplier_id, s.canonical_name AS supplier
        FROM normalized_line_items li
        JOIN normalized_permits np USING (permit_id)
        LEFT JOIN canonical_entities s ON s.id = np.canonical_supplier_id
        WHERE li.product_id = %(product_id)s AND li.presentation_id IS NOT DISTINCT FROM %(presentation_id)s
          AND li.pack_size = %(pack_size)s::numeric AND li.unit_price_usd > 0 AND li.decision_month IS NOT NULL
        ORDER BY np.decision_at, li.line_item_id
        """,
        query.model_dump(),
    )


async def clearance_histogram(f: AnalyticsFilters, ports: list[str], low: float, high: float, bins: int) -> list[Row]:
    """Permits per port and log10(hours) bin, with quartiles. Values outside the range go to the end bins."""
    return await fetch_all(
        SQL(
            """
            SELECT port_short AS port, COUNT(*) AS permits,
                   percentile_cont(0.25) WITHIN GROUP (ORDER BY clearance_hours) AS q1,
                   percentile_cont(0.5) WITHIN GROUP (ORDER BY clearance_hours) AS median,
                   percentile_cont(0.75) WITHIN GROUP (ORDER BY clearance_hours) AS q3,
                   array_agg(LEAST(GREATEST(width_bucket(log(GREATEST(clearance_hours, 1e-9)::float8),
                             %(low)s::float8, %(high)s::float8, %(bins)s), 1), %(bins)s)) AS buckets
            FROM normalized_permits np
            WHERE clearance_hours IS NOT NULL AND port_short = ANY(%(ports)s) AND {}
            GROUP BY 1 ORDER BY 1
            """
        ).format(_permit_where(f)),
        _params(f) | {"ports": ports, "low": low, "high": high, "bins": bins},
    )


async def freight_histogram(f: AnalyticsFilters) -> list[Row]:
    """2-point bins from 0 to 50 %; bucket 26 holds everything above. NULL bucket = no freight stated."""
    return await fetch_all(
        SQL(
            """
            SELECT CASE WHEN freight_pct > 0 THEN width_bucket(freight_pct, 0, 50, 25) END AS bucket,
                   COUNT(*) AS permits
            FROM normalized_permits np WHERE {} GROUP BY 1 ORDER BY 1
            """
        ).format(_permit_where(f)),
        _params(f),
    )


async def order_size_histogram(f: AnalyticsFilters) -> list[Row]:
    """Quarter-decade bins of the USD amount from $10 to $1B. NULL bucket = no positive amount."""
    return await fetch_all(
        SQL(
            """
            SELECT CASE WHEN amount_usd > 0
                        THEN LEAST(GREATEST(width_bucket(log(amount_usd::float8), 1, 9, 32), 1), 32) END AS bucket,
                   COUNT(*) AS permits
            FROM normalized_permits np WHERE {} GROUP BY 1 ORDER BY 1
            """
        ).format(_permit_where(f)),
        _params(f),
    )
