"""Prove that the dashboard shows the raw permits and nothing else.

    python -m etl.verify_data

1. Reads the JSON of every row in `permits` again, with plain SQL that shares no code with the
   ETL, and compares each value with the normalized tables, row by row.
2. Recomputes the figures behind the charts from that raw copy and compares them with the
   answers of the API functions, for several filters.

`permits` is only read. Exits with status 1 when anything differs.
"""

import asyncio
import math
import sys
from collections.abc import Iterable
from datetime import date
from typing import Any

import psycopg
from psycopg.rows import dict_row, tuple_row

from backend.core.loop import selector_loop
from backend.db.pool import pool
from backend.repositories import catalog_repo as catalog
from backend.schemas.analytics import AnalyticsFilters, PriceQuery
from backend.schemas.catalog import NamesQuery, ReportQuery
from backend.services import analytics_service as api
from config.settings import settings

FILTERS: list[dict[str, Any]] = [
    {},
    {"from": date(2021, 1, 1)},
    {"from": date(2021, 1, 1), "submodule": "MD"},
    {"from": date(2024, 1, 1), "to": date(2025, 12, 1), "submodule": "MDCN", "country": "IN"},
]

# A copy of the raw values in temporary tables. The time zone is UTC, as in the source.
RAW_COPY = r"""
SET TIME ZONE 'UTC';
CREATE TEMP TABLE raw_permits AS
SELECT p.id, d.agent->>'id' AS agent_id, d.supplier->>'id' AS supplier_id,
       NULLIF(upper(trim(d.supplier->'address'->'country'->>'countryCode')), '') AS supplier_country,
       d.supplier->'address'->'country'->>'id' AS supplier_country_id,
       s."submoduleTypeCode" AS submodule, d.submodule->>'name' AS submodule_name,
       d."importPermitStatus"->>'importPermitStatusCode' AS status,
       trim(d."portOfEntry"->>'shortName') AS port, trim(d."paymentMode"->>'shortName') AS payment,
       CASE c.name WHEN 'EURO' THEN 'EUR' WHEN 'POUND' THEN 'GBP' WHEN 'BIRR' THEN 'ETB' ELSE c.name END AS currency,
       d.amount, d."freightCost" AS freight,
       COALESCE(s."requestedDate", d."requestedDate")::timestamptz AS requested,
       COALESCE(s."assignedDate", d."assignedDate")::timestamptz AS assigned,
       s."decisionDate"::timestamptz AS decided,
       date_trunc('month', s."decisionDate"::timestamptz)::date AS month,
       d."importPermitDetails" AS items
FROM permits p
-- One call per row: each -> on the table column would unpack the whole document again.
CROSS JOIN LATERAL jsonb_to_record(p.detail_raw) AS d(
    agent jsonb, supplier jsonb, submodule jsonb, "importPermitStatus" jsonb, "portOfEntry" jsonb, "paymentMode" jsonb,
    currency jsonb, amount numeric, "freightCost" numeric, "requestedDate" text, "assignedDate" text,
    "importPermitDetails" jsonb)
CROSS JOIN LATERAL jsonb_to_record(p.summary_raw) AS s(
    "submoduleTypeCode" text, "currencySH" text, "requestedDate" text, "assignedDate" text, "decisionDate" text)
CROSS JOIN LATERAL (SELECT upper(trim(COALESCE(d.currency->>'shortName', s."currencySH"))) AS name) c;

CREATE TEMP TABLE raw_items AS
SELECT i.id, p.id AS permit_id, p.month, p.submodule, p.currency, p.supplier_country,
       (i.product->>'id')::bigint AS product_id, p.submodule_name,
       upper(btrim(regexp_replace(i.product->>'genericName', '[\s\u00a0]+', ' ', 'g'))) AS name_key,
       i."manufacturerAddress"->'manufacturer'->>'id' AS maker_id,
       i."manufacturerAddress"->'manufacturer'->>'countryID' AS country_id,
       i.quantity, i."unitPrice" AS unit_price, i.amount
FROM raw_permits p CROSS JOIN LATERAL jsonb_to_recordset(p.items) AS i(
    id bigint, product jsonb, "manufacturerAddress" jsonb, quantity numeric, "unitPrice" numeric, amount numeric);
ALTER TABLE raw_permits DROP COLUMN items;

-- Country of a manufacturer: its ID, looked up among the supplier addresses. ID 1 is the source's unset value.
CREATE TEMP TABLE raw_countries AS
SELECT DISTINCT ON (supplier_country_id) supplier_country_id AS id, supplier_country AS code FROM raw_permits
WHERE supplier_country IS NOT NULL AND supplier_country_id <> '1'
GROUP BY 1, 2 ORDER BY supplier_country_id, COUNT(*) DESC;
ALTER TABLE raw_items ADD COLUMN country TEXT;
UPDATE raw_items SET country = c.code FROM raw_countries c WHERE c.id = raw_items.country_id;

-- Spelling variants that were merged into one agent, supplier or manufacturer.
CREATE TEMP TABLE merged AS
SELECT entity_type AS kind, unnest(source_ids)::text AS source_id, id FROM canonical_entities;
CREATE INDEX ON raw_items (id); CREATE INDEX ON raw_items (permit_id); CREATE INDEX ON raw_permits (id);
ANALYZE raw_permits; ANALYZE raw_items; ANALYZE merged;
"""

USD = "CASE WHEN currency = 'USD' THEN {} END"

# label -> query that counts rows that differ
ROW_CHECKS = {
    "permits missing or extra": """SELECT COUNT(*) FROM raw_permits r
        FULL JOIN normalized_permits n ON n.permit_id = r.id
        WHERE r.id IS NULL OR n.permit_id IS NULL""",
    "permit amount": "original_amount IS DISTINCT FROM round(r.amount, 4)",
    "permit currency": "original_currency IS DISTINCT FROM r.currency",
    "permit USD amount (USD permits only)": f"amount_usd IS DISTINCT FROM round({USD.format('r.amount')}, 4)",
    "freight": f"freight_usd IS DISTINCT FROM round({USD.format('r.freight')}, 4)",
    "agent": "raw_agent_id::text IS DISTINCT FROM r.agent_id",
    "supplier": "raw_supplier_id::text IS DISTINCT FROM r.supplier_id",
    "supplier country": "supplier_country_code IS DISTINCT FROM r.supplier_country",
    "submodule": "submodule_code IS DISTINCT FROM r.submodule",
    "status": "status_code IS DISTINCT FROM r.status",
    "port": "port_short IS DISTINCT FROM r.port",
    "payment mode": "payment_mode IS DISTINCT FROM r.payment",
    "requested date": "requested_at IS DISTINCT FROM r.requested",
    "assigned date": "assigned_at IS DISTINCT FROM r.assigned",
    "decision date": "decision_at IS DISTINCT FROM r.decided",
    "line items missing or extra": """SELECT COUNT(*) FROM raw_items r FULL JOIN normalized_line_items n
        ON n.line_item_id = r.id AND n.permit_id = r.permit_id WHERE r.id IS NULL OR n.line_item_id IS NULL""",
    "item quantity": "quantity IS DISTINCT FROM round(r.quantity, 4)",
    "item unit price": "original_unit_price IS DISTINCT FROM round(r.unit_price, 6)",
    "item USD amount (USD permits only)": f"line_amount_usd IS DISTINCT FROM round({USD.format('r.amount')}, 4)",
    "item product": "n.product_id IS DISTINCT FROM r.product_id",
    "item manufacturer": "raw_manufacturer_id::text IS DISTINCT FROM r.maker_id",
    "item manufacturer country": "manufacturer_country_code IS DISTINCT FROM r.country",
}


class Report:
    def __init__(self) -> None:
        self.failures = 0

    def add(self, name: str, is_equal: bool, detail: str) -> None:
        self.failures += not is_equal
        print(f"{'OK  ' if is_equal else 'DIFF'} {name}: {detail}", flush=True)

    def compare(self, name: str, shown: dict[Any, Any], raw: dict[Any, Any]) -> None:
        """Both map a key (say port and currency) to a tuple of numbers."""
        wrong = [k for k in shown.keys() | raw.keys() if not _same(shown.get(k), raw.get(k))]
        detail = (
            f"{len(raw)} values match"
            if not wrong
            else f"{len(wrong)} of {len(raw)} differ, e.g. "
            + "; ".join(f"{k}: shown {shown.get(k)}, raw {raw.get(k)}" for k in wrong[:3])
        )
        self.add(name, not wrong, detail)


def _same(shown: Any, raw: Any) -> bool:
    if shown is None or raw is None:
        return shown is raw
    pairs = zip(shown, raw, strict=True)
    # A cent per value, or one part in a billion for sums of thousands of rounded lines.
    return all(a == b or math.isclose(float(a), float(b), rel_tol=1e-9, abs_tol=0.02) for a, b in pairs)


def check_rows(conn: psycopg.Connection[dict[str, Any]], report: Report) -> None:
    for name, check in ROW_CHECKS.items():
        if not check.startswith("SELECT"):
            raw, table, key = (
                ("raw_items", "normalized_line_items", "line_item_id")
                if name.startswith("item")
                else ("raw_permits", "normalized_permits", "permit_id")
            )
            condition = check.replace("currency = ", "r.currency = ")
            check = f"SELECT COUNT(*) FROM {raw} r JOIN {table} n ON n.{key} = r.id WHERE n.{condition}".replace(
                "n.n.", "n."
            )
        row = conn.execute(check).fetchone()
        assert row is not None
        report.add(name, row["count"] == 0, f"{row['count']} rows differ")


async def check_charts(conn: psycopg.Connection[dict[str, Any]], report: Report, values: dict[str, Any]) -> None:
    f = AnalyticsFilters(**values)
    params = {"from": f.date_from, "to": f.date_to, "submodule": f.submodule or None, "country": f.country or None}
    period = "TRUE" + (" AND month >= %(from)s" if f.date_from else "") + (" AND month <= %(to)s" if f.date_to else "")
    period += " AND (%(submodule)s::text IS NULL OR submodule = %(submodule)s)"
    made_in = " AND (%(country)s::text IS NULL OR {})"
    permits = (
        "raw_permits r WHERE "
        + period
        + made_in.format("r.id IN (SELECT permit_id FROM raw_items WHERE country = %(country)s)")
    )
    items = "raw_items r WHERE " + period + made_in.format("country = %(country)s")
    usd = f"COALESCE(SUM({USD.format('amount')}), 0)"
    direct = f"COALESCE(SUM({USD.format('amount')}) FILTER (WHERE country = supplier_country), 0)"
    broker = direct.replace("country = ", "country <> ")

    def rows(query: str) -> list[dict[str, Any]]:
        return conn.execute(query, params).fetchall()

    def table(query: str, keys: int) -> dict[Any, Any]:
        found = conn.cursor(row_factory=tuple_row).execute(query, params).fetchall()
        return {row[:keys] if keys > 1 else row[0]: row[keys:] for row in found}

    label = " [" + (", ".join(f"{k}={v}" for k, v in values.items()) or "all permits") + "]"

    k = await api.kpis(f)
    [raw] = rows(
        f"""SELECT COUNT(*) AS permits, {usd} AS usd, COALESCE(SUM({USD.format("freight")}), 0) AS freight,
                   COUNT(DISTINCT a.id) AS agents, COUNT(DISTINCT s.id) AS suppliers,
                   percentile_cont(0.5) WITHIN GROUP (ORDER BY EXTRACT(EPOCH FROM decided - requested) / 3600)
                       FILTER (WHERE decided >= requested) AS median_hours,
                   COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM raw_items i
                       WHERE i.permit_id = r.id AND i.country <> r.supplier_country)) AS brokers
            FROM (SELECT * FROM {permits}) r
            LEFT JOIN merged a ON a.kind = 'AGENT' AND a.source_id = r.agent_id
            LEFT JOIN merged s ON s.kind = 'SUPPLIER' AND s.source_id = r.supplier_id"""
    )
    shown = (k.permits, k.amount_usd, k.freight_usd, k.agents, k.suppliers, k.broker_permits)
    report.compare(
        f"KPI tiles{label}",
        {"tiles": shown, "median": (round(k.median_clearance_hours or 0, 5),)},
        {
            "tiles": tuple(raw[c] for c in ("permits", "usd", "freight", "agents", "suppliers", "brokers")),
            "median": (round(raw["median_hours"] or 0, 5),),
        },
    )
    print(f"     permits {raw['permits']:,} | USD total {raw['usd']:,.2f}")
    report.compare(
        f"Totals per currency{label}",
        {c.currency: (c.permits, c.amount) for c in k.original_totals},
        table(f"SELECT currency, COUNT(*), SUM(amount) FROM {permits} GROUP BY 1", 1),
    )
    for entity, kind, column, source in (
        ("agents", "AGENT", "agent_id", permits),
        ("suppliers", "SUPPLIER", "supplier_id", permits),
        ("manufacturers", "MANUFACTURER", "maker_id", items),
    ):
        report.compare(
            f"Top 20 {entity}{label}",
            {e.id: (e.amount_usd,) for e in await api.ranking(entity, f)},
            table(
                f"""SELECT m.id, {usd} AS usd FROM (SELECT * FROM {source}) r
                    JOIN merged m ON m.kind = '{kind}' AND m.source_id = r.{column}
                    GROUP BY 1 HAVING COUNT({USD.format("amount")}) > 0 ORDER BY 2 DESC, 1 LIMIT 20""",
                1,
            ),
        )
    for by, column in (("currency", "currency"), ("payment", "payment")):
        report.compare(
            f"Ports by {by}{label}",
            {(c.category, c.series): (c.amount_usd, c.permits) for c in await api.port_breakdown(by, f)},
            table(
                f"""SELECT COALESCE(port, 'Unknown'), COALESCE({column}, 'Unknown'), {usd}, COUNT(*)
                    FROM {permits} GROUP BY 1, 2""",
                2,
            ),
        )
    for by, column in (("submodule", "submodule_name"), ("port", "port")):
        report.compare(
            f"Composition by {by}{label}",
            {c.label: (c.amount_usd, c.permits) for c in await api.composition(by, f)},
            table(f"SELECT COALESCE({column}, 'Unknown'), {usd}, COUNT(*) FROM {permits} GROUP BY 1", 1),
        )
    funnel = await api.funnel(f)
    report.compare(
        f"Pipeline{label}",
        {"stages": (funnel.requested, funnel.assigned, funnel.approved, funnel.rejected)},
        {
            "stages": tuple(
                rows(
                    f"""SELECT COUNT(requested) AS a, COUNT(assigned) AS b, COUNT(*) FILTER (WHERE status = 'APR') AS c,
                               COUNT(*) FILTER (WHERE status IN ('REJ', 'CNL')) AS d FROM {permits}"""
                )[0].values()
            )
        },
    )
    monthly = table(
        f"SELECT month, submodule_name, {usd}, COUNT(*) FROM {permits} AND month IS NOT NULL GROUP BY 1, 2", 2
    )
    report.compare(
        f"Monthly trend{label}", {(p.month, p.series): (p.amount_usd, p.permits) for p in await api.trends(f)}, monthly
    )
    by_month = _sum_first(((month, value[0]) for (month, _), value in monthly.items()))
    report.compare(
        f"Monthly value against benchmark{label}",
        {m.month: (m.amount_usd,) for m in await api.bullet(f)},
        {month: (by_month[month],) for month in sorted(by_month)[-12:]},
    )

    # The map shows every country, so it ignores the country filter.
    report.compare(
        f"Map and globe{label}",
        {c.country_code: (c.amount_usd, c.broker_amount_usd, c.line_items) for c in await api.geo_flows(f)},
        table(
            f"""SELECT country, {usd}, {broker}, COUNT(*) FROM raw_items
                WHERE {period} AND country IS NOT NULL GROUP BY 1""",
            1,
        ),
    )
    matrix, sankey, names = await api.broker_matrix(f), await api.sankey(f), await api.hierarchy(f)
    [routes] = rows(f"SELECT {usd} AS total, {direct} AS direct, {broker} AS broker FROM {items}")
    report.compare(
        f"Direct against broker, trade flow, name totals{label}",
        {
            "routes": (matrix.direct_usd, matrix.broker_usd),
            "matrix": (matrix.direct_usd + matrix.broker_usd + matrix.unknown_usd,),
            "sankey": (sum(link.amount_usd for link in sankey.links if link.source.startswith("0:")),),
            "names": (sum(part.amount_usd for part in names.coverage),),
        },
        {
            "routes": (routes["direct"], routes["broker"]),
            "matrix": (routes["total"],),
            "sankey": (routes["total"],),
            "names": (routes["total"],),
        },
    )
    largest = f"""SELECT submodule_name, name_key, {usd} AS usd, ROW_NUMBER() OVER (
                      PARTITION BY submodule_name ORDER BY SUM({USD.format("amount")}) DESC NULLS LAST, name_key)
                      AS rank
                  FROM {items}"""
    report.compare(
        f"Treemap, every name{label}",
        {
            (part.name, " ".join(node.name.upper().split())): (node.value,)
            for part in names.tree
            for node in part.children
        },
        table(
            f"SELECT submodule_name, name_key, usd FROM ({largest} GROUP BY 1, 2) t WHERE rank <= 200 AND usd > 0",
            2,
        ),
    )
    report.compare(
        f"Month by name{label}",
        {(c.month, c.submodule, c.key): (c.amount_usd,) for c in await api.month_names(f)},
        table(
            f"""SELECT r.month, r.submodule_name, r.name_key, {usd}
                FROM (SELECT * FROM {items} AND month IS NOT NULL) r
                JOIN ({largest} AND month IS NOT NULL GROUP BY 1, 2) t USING (submodule_name, name_key)
                WHERE t.rank <= 25 AND t.usd > 0 GROUP BY 1, 2, 3""",
            3,
        ),
    )
    report.compare(
        f"Weekday by hour{label}",
        {(c.weekday, c.hour): (c.permits,) for c in await api.day_hour(f)},
        table(
            f"""SELECT EXTRACT(ISODOW FROM local)::int, EXTRACT(HOUR FROM local)::int, COUNT(*)
                FROM (SELECT requested + INTERVAL '3 hours' AS local FROM {permits} AND requested::time <> '00:00') t
                GROUP BY 1, 2""",
            2,
        ),
    )
    spread = await api.distributions(f)
    orders: dict[Any, int] = {}
    for row in rows(f"SELECT {USD.format('amount')}::float8 AS usd FROM {permits}"):
        value = row["usd"]
        bin_ = min(max(math.floor((math.log10(value) - 1) * 4) + 1, 1), 32) if value and value > 0 else None
        orders[bin_] = orders.get(bin_, 0) + 1
    report.compare(
        f"Order sizes{label}",
        {i + 1: (b.permits,) for i, b in enumerate(spread.order_size_usd.bins) if b.permits}
        | ({None: (spread.order_size_usd.excluded,)} if spread.order_size_usd.excluded else {}),
        {bin_: (count,) for bin_, count in orders.items()},
    )


def _sum_first(pairs: Iterable[tuple[date, Any]]) -> dict[date, Any]:
    totals: dict[date, Any] = {}
    for month, value in pairs:
        totals[month] = totals.get(month, 0) + value
    return totals


async def check_prices(conn: psycopg.Connection[dict[str, Any]], report: Report) -> None:
    """The packs offered first on the pricing page: monthly high, low and count of the raw unit prices."""
    for group in (await api.price_groups(""))[:10]:
        query = PriceQuery(
            product_id=group.product_id, presentation_id=group.presentation_id, pack_size=group.pack_size
        )
        raw = conn.execute(
            """SELECT r.month, MAX(r.unit_price) AS high, MIN(r.unit_price) AS low, COUNT(*) AS lines
               FROM raw_items r JOIN normalized_line_items n ON n.line_item_id = r.id
               WHERE r.product_id = %s AND n.pack_size = %s AND n.presentation_id IS NOT DISTINCT FROM %s
                 AND r.currency = 'USD' AND r.unit_price > 0 AND r.month IS NOT NULL GROUP BY 1""",
            (group.product_id, group.pack_size, group.presentation_id),
        ).fetchall()
        report.compare(
            f"Prices of {group.brand_name or group.generic_name}",
            {c.month: (c.high, c.low, c.line_items) for c in (await api.price_analysis(query)).candles},
            {r["month"]: (r["high"], r["low"], r["lines"]) for r in raw},
        )


async def check_names(conn: psycopg.Connection[dict[str, Any]], report: Report) -> None:
    """Every medicine and device name, and the full report of the largest ones, against the raw lines."""
    usd = f"COALESCE(SUM({USD.format('amount')}), 0)"
    for submodule in ("MDCN", "MD"):
        cur = conn.cursor(row_factory=tuple_row)
        raw = cur.execute(
            f"""SELECT name_key, {usd}, COUNT(DISTINCT permit_id), COUNT(*) FROM raw_items
                WHERE submodule = %s GROUP BY 1""",
            (submodule,),
        ).fetchall()
        shown: dict[Any, Any] = {}
        page = pages = 1
        while page <= pages:
            query = NamesQuery(submodule=submodule, page=page, page_size=100, sort="name")
            found, total = await catalog.names(query, None)
            pages = math.ceil(total / 100)
            shown |= {r["key"]: (r["amount_usd"], r["permits"], r["line_items"]) for r in found}
            page += 1
        report.compare(f"Every generic name [{submodule}]", shown, {row[0]: row[1:] for row in raw})
        for name in sorted(raw, key=lambda row: -row[1])[:5]:
            totals = await catalog.totals(ReportQuery(submodule=submodule, generic=[name[0]]))
            report.compare(
                f"Report of {name[0][:50]}",
                {"totals": (totals["amount_usd"], totals["permits"], totals["line_items"])},
                {"totals": name[1:]},
            )


async def main() -> int:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    report = Report()
    await pool.open(wait=True, timeout=15)
    try:
        with psycopg.connect(settings.DATABASE_URL, autocommit=True, row_factory=dict_row) as conn:
            print("Reading every raw permit again...", flush=True)
            conn.execute(RAW_COPY)
            check_rows(conn, report)
            for values in FILTERS:
                await check_charts(conn, report, values)
            await check_prices(conn, report)
            await check_names(conn, report)
    finally:
        await pool.close()
    print("\nEverything matches the raw permits." if not report.failures else f"\n{report.failures} checks differ.")
    return 1 if report.failures else 0


if __name__ == "__main__":
    sys.exit(asyncio.run(main(), loop_factory=selector_loop))
