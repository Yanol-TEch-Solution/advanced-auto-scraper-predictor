"""360-degree entity profiles, built from line items so all four kinds share one definition of value."""

from psycopg.sql import SQL, Composed, Identifier

from backend.db.pool import Row, fetch_all, fetch_one
from backend.schemas.entities import EntityKind

# The column that identifies each kind; the only identifiers ever placed into the SQL below.
_COLUMNS: dict[EntityKind, Composed] = {
    "agents": SQL("{}").format(Identifier("np", "canonical_agent_id")),
    "suppliers": SQL("{}").format(Identifier("np", "canonical_supplier_id")),
    "manufacturers": SQL("{}").format(Identifier("li", "canonical_manufacturer_id")),
    "products": SQL("{}").format(Identifier("li", "product_id")),
}
ENTITY_TYPES: dict[EntityKind, str] = {"agents": "AGENT", "suppliers": "SUPPLIER", "manufacturers": "MANUFACTURER"}

_LINES = SQL("normalized_line_items li JOIN normalized_permits np USING (permit_id)")


async def get_entity(kind: EntityKind, entity_id: int) -> Row | None:
    return await fetch_one(
        """
        SELECT id, canonical_name AS name, country_name AS country, raw_variants AS variants, source_ids
        FROM canonical_entities WHERE id = %s AND entity_type = %s
        """,
        (entity_id, ENTITY_TYPES[kind]),
    )


async def get_product(product_id: int) -> Row | None:
    return await fetch_one("SELECT * FROM normalized_products WHERE product_id = %s", (product_id,))


async def totals(kind: EntityKind, entity_id: int) -> Row:
    row = await fetch_one(
        SQL(
            """
            SELECT COALESCE(SUM(li.line_amount_usd), 0) AS amount_usd, COUNT(DISTINCT li.permit_id) AS permits,
                   COUNT(*) AS line_items, MIN(li.decision_month) AS first_month, MAX(li.decision_month) AS last_month
            FROM {lines} WHERE {column} = %s
            """
        ).format(lines=_LINES, column=_COLUMNS[kind]),
        (entity_id,),
    )
    assert row is not None
    return row


async def scorecard(kind: EntityKind, entity_id: int) -> Row | None:
    """Raw measure and percentile rank for the five axes."""
    partner = _COLUMNS["agents" if kind == "suppliers" else "suppliers"]
    breadth = _COLUMNS["agents" if kind == "products" else "products"]
    return await fetch_one(
        SQL(
            """
            WITH per_entity AS (
                SELECT {column} AS id, COALESCE(SUM(li.line_amount_usd), 0) AS value,
                       COUNT(DISTINCT li.permit_id) AS permits, COUNT(DISTINCT {partner}) AS partners,
                       COUNT(DISTINCT {breadth}) AS breadth, COUNT(DISTINCT li.decision_month) AS months
                FROM {lines} WHERE {column} IS NOT NULL GROUP BY 1
            ), ranked AS (
                SELECT *, percent_rank() OVER (ORDER BY value) AS value_rank,
                       percent_rank() OVER (ORDER BY permits) AS permits_rank,
                       percent_rank() OVER (ORDER BY partners) AS partners_rank,
                       percent_rank() OVER (ORDER BY breadth) AS breadth_rank,
                       percent_rank() OVER (ORDER BY months) AS months_rank
                FROM per_entity
            )
            SELECT * FROM ranked WHERE id = %s
            """
        ).format(lines=_LINES, column=_COLUMNS[kind], partner=partner, breadth=breadth),
        (entity_id,),
    )


async def trend(kind: EntityKind, entity_id: int) -> list[Row]:
    return await fetch_all(
        SQL(
            """
            SELECT li.decision_month AS month, COALESCE(SUM(li.line_amount_usd), 0) AS amount_usd,
                   COUNT(DISTINCT li.permit_id) AS permits
            FROM {lines} WHERE {column} = %s AND li.decision_month IS NOT NULL GROUP BY 1 ORDER BY 1
            """
        ).format(lines=_LINES, column=_COLUMNS[kind]),
        (entity_id,),
    )


async def partners(kind: EntityKind, entity_id: int, partner: EntityKind) -> list[Row]:
    if partner == "products":
        lookup = SQL(
            """SELECT product_id AS id, COALESCE(brand_name, generic_name, product_id::text) AS name,
                      product_category AS country FROM normalized_products"""
        )
    else:
        lookup = SQL("SELECT id, canonical_name AS name, country_name AS country FROM canonical_entities")
    return await fetch_all(
        SQL(
            """
            SELECT e.id, e.name, e.country, t.amount_usd, t.permits, t.last_month
            FROM (SELECT {partner} AS id, COALESCE(SUM(li.line_amount_usd), 0) AS amount_usd,
                         COUNT(DISTINCT li.permit_id) AS permits, MAX(li.decision_month) AS last_month
                  FROM {lines} WHERE {column} = %s GROUP BY 1) t
            JOIN ({lookup}) e USING (id)
            ORDER BY t.amount_usd DESC, e.id LIMIT 15
            """
        ).format(lines=_LINES, column=_COLUMNS[kind], partner=_COLUMNS[partner], lookup=lookup),
        (entity_id,),
    )


async def price_comparisons(kind: EntityKind, entity_id: int) -> list[Row]:
    """The entity's most traded packs against the market for the same product, presentation and pack.

    On a product page each row is one supplier. The market median needs at least three lines,
    otherwise "twice the median" says nothing. `direct_median` covers lines shipped by a supplier
    in the manufacturer's own country; it is the reference for the broker markup.
    """
    supplier = _COLUMNS["suppliers"] if kind == "products" else SQL("NULL::bigint")
    return await fetch_all(
        SQL(
            """
            WITH mine AS (
                SELECT li.product_id, li.presentation_id, li.pack_size, li.pack_unit, {supplier} AS supplier_id,
                       array_agg(li.unit_price_usd) AS prices, COUNT(*) AS line_items,
                       percentile_cont(0.5) WITHIN GROUP (ORDER BY li.unit_price_usd) AS median_price_usd,
                       percentile_cont(0.5) WITHIN GROUP (ORDER BY li.unit_price_usd) FILTER (
                           WHERE li.manufacturer_country_code <> np.supplier_country_code) AS broker_median
                FROM {lines} WHERE {column} = %(id)s AND li.unit_price_usd > 0
                GROUP BY 1, 2, 3, 4, 5 ORDER BY COUNT(*) DESC, li.product_id LIMIT 25
            ), market AS (
                SELECT li.product_id, li.presentation_id, li.pack_size, COUNT(*) AS market_line_items,
                       percentile_cont(0.5) WITHIN GROUP (ORDER BY li.unit_price_usd) AS market_median_usd,
                       percentile_cont(0.5) WITHIN GROUP (ORDER BY li.unit_price_usd) FILTER (
                           WHERE li.manufacturer_country_code = np.supplier_country_code) AS direct_median
                FROM {lines}
                WHERE li.product_id IN (SELECT product_id FROM mine) AND li.unit_price_usd > 0
                GROUP BY 1, 2, 3 HAVING COUNT(*) >= 3
            )
            SELECT mine.product_id, COALESCE(p.brand_name, p.generic_name, p.product_id::text) AS product_name,
                   mine.presentation_id, mine.pack_size, mine.pack_unit, mine.supplier_id,
                   s.canonical_name AS supplier_name, mine.line_items, mine.median_price_usd,
                   market.market_median_usd, market.market_line_items,
                   mine.median_price_usd / market.market_median_usd AS ratio,
                   (SELECT COUNT(*) FROM unnest(mine.prices) price
                     WHERE price > 2 * market.market_median_usd) AS outlier_lines,
                   mine.broker_median IS NOT NULL AS is_broker,
                   (mine.broker_median / market.direct_median - 1) * 100 AS broker_markup_pct
            FROM mine
            JOIN market ON market.product_id = mine.product_id AND market.pack_size = mine.pack_size
                       AND market.presentation_id IS NOT DISTINCT FROM mine.presentation_id
            JOIN normalized_products p ON p.product_id = mine.product_id
            LEFT JOIN canonical_entities s ON s.id = mine.supplier_id
            ORDER BY mine.line_items DESC, mine.product_id
            """
        ).format(lines=_LINES, column=_COLUMNS[kind], supplier=supplier),
        {"id": entity_id},
    )
