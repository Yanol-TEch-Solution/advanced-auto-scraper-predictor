"""Stream raw permits into the normalized analytics tables.

    python -m etl.normalize_permits

`permits` is read through a separate connection that PostgreSQL itself keeps read-only.
Rows arrive in batches of 500 from a server-side cursor, so memory stays flat. Every batch
is one idempotent transaction: a re-run updates rows in place and never duplicates them.
"""

import time
from collections import Counter, defaultdict
from collections.abc import Iterator, Sequence
from dataclasses import dataclass, field
from datetime import UTC, date, datetime
from decimal import Decimal
from typing import Any

import orjson
import psycopg
from psycopg import sql
from psycopg.types.json import set_json_loads

from etl.entity_resolver import CanonicalEntity, EntityType, RawEntity, resolve_entities
from etl.pack_parser import classify_storage, parse_dosage, parse_pack
from etl.reference_data import manufacturer_country, supplier_country

BATCH_SIZE = 500
Json = dict[str, Any]

MATERIALIZED_VIEWS = ("mv_monthly_trends", "mv_geo_flows", "mv_sankey_flows", "mv_category_hierarchy")

# Canonical IDs are absent on purpose: they are assigned after all names are known.
PERMIT_COLUMNS = (
    "permit_id", "import_permit_number", "application_id", "performa_invoice_number", "esw_tracker_id", "is_esw",
    "raw_agent_id", "raw_supplier_id", "supplier_country_code", "supplier_country_name",
    "submodule_code", "submodule_name", "status_code", "status_name", "port_code", "port_name", "port_short",
    "shipping_mode", "payment_mode", "original_currency", "original_amount", "amount_usd",
    "product_subtotal_usd", "freight_usd", "freight_pct", "insurance_usd", "discount_usd", "ancillary_costs_usd",
    "line_item_count", "is_broker_intermediated", "requested_at", "assigned_at", "decision_at", "expiry_at",
    "clearance_hours", "decision_month",
)  # fmt: skip
PRODUCT_COLUMNS = (
    "product_id", "brand_name", "generic_name", "full_item_name", "product_status", "inn_id", "inn_name",
    "hs_code_id", "hs_code", "product_category", "pharmacological_class", "atc_codes", "dosage_form",
    "dosage_strength_raw", "dosage_strength_val", "dosage_unit", "admin_route", "storage_condition_raw",
    "storage_class", "shelf_life_str", "intended_use", "registration_date", "expiry_date", "is_expired",
)  # fmt: skip
LINE_ITEM_COLUMNS = (
    "line_item_id", "permit_id", "product_id", "raw_manufacturer_id", "manufacturer_country_id",
    "manufacturer_country_code", "manufacturer_country_name", "presentation_id", "is_accessory", "pack_size",
    "pack_unit", "pack_parse_confidence", "quantity", "original_unit_price", "unit_price_usd",
    "base_unit_price_usd", "line_amount_usd", "decision_month",
)  # fmt: skip


def text(value: Any) -> str | None:
    """Trimmed text; the source uses "-" as an empty marker. NUL bytes are not valid in TEXT."""
    if value is None:
        return None
    cleaned = str(value).replace("\x00", "").strip()
    return cleaned if cleaned and cleaned != "-" else None


def number(value: Any) -> Decimal | None:
    return None if value is None else Decimal(str(value))


def timestamp(value: Any) -> datetime | None:
    if not value:
        return None
    try:
        parsed = datetime.fromisoformat(str(value))
    except ValueError:
        return None
    parsed = parsed if parsed.tzinfo else parsed.replace(tzinfo=UTC)
    return parsed if 1990 <= parsed.year <= 2100 else None


def day(value: Any) -> date | None:
    parsed = timestamp(value)
    return parsed.date() if parsed else None


# The source API uses display names for some currencies.
_ISO_CODES = {"EURO": "EUR", "POUND": "GBP", "BIRR": "ETB"}


def iso_currency(short_name: str | None) -> str | None:
    code = text(short_name)
    return _ISO_CODES.get(code.upper(), code.upper()) if code else None


def _in_usd(amount: Decimal | None, currency: str | None) -> Decimal | None:
    """Only amounts stated in USD. The source has no exchange rates, so nothing is converted."""
    return amount if currency == "USD" else None


def _sum(values: Iterator[Decimal | None]) -> Decimal | None:
    known = [v for v in values if v is not None]
    return sum(known, Decimal(0)) if known else None


@dataclass
class NameCounts:
    """What the final step needs to know about the whole dataset. A few thousand names."""

    entities: Counter[RawEntity] = field(default_factory=Counter)
    inn: dict[int, Counter[str]] = field(default_factory=lambda: defaultdict(Counter))
    pharma_class: dict[int, Counter[str]] = field(default_factory=lambda: defaultdict(Counter))
    category: dict[int, Counter[str]] = field(default_factory=lambda: defaultdict(Counter))

    def add_entity(
        self, kind: EntityType, source_id: int | None, name: str | None, country: tuple[str | None, str | None]
    ) -> None:
        if source_id is not None and name:
            self.entities[RawEntity(kind, source_id, name, *country)] += 1


@dataclass
class Batch:
    permits: list[tuple[Any, ...]] = field(default_factory=list)
    products: dict[int, tuple[Any, ...]] = field(default_factory=dict)
    line_items: list[tuple[Any, ...]] = field(default_factory=list)


def product_row(product: Json) -> tuple[Any, ...]:
    dosage_form = text(product.get("dosageFormStr")) or text((product.get("dosageFormObj") or {}).get("name"))
    strength = text(product.get("dosageStrengthStr")) or text(product.get("dosageStrength"))
    dosage_unit = text(product.get("dosageUnitName")) or text(product.get("dosageUnit"))
    dosage = parse_dosage(strength, dosage_unit, product.get("fullItemName"))
    storage = text(product.get("storageCondition"))
    pharma_id = product.get("pharmacologicalClassificationID")
    category_id = product.get("productCategoryID")
    route_id = product.get("adminRouteID")
    generic = text(product.get("genericName"))
    atc_codes = [c for a in product.get("productATCs") or [] if (c := text(a.get("atcCode") or a.get("code")))]
    return (
        product["id"],
        text(product.get("brandName")) or text(product.get("name")),
        generic,
        text(product.get("fullItemName")),
        text(product.get("productStatus")),
        product.get("innid"),
        " ".join(generic.upper().split()) if generic else None,
        product.get("hsCodeID"),
        text(product.get("hsCode")),
        "No category" if category_id is None else f"Category {category_id}",
        f"Class {pharma_id}" if pharma_id is not None else None,
        atc_codes,
        " ".join(dosage_form.upper().split()) if dosage_form else None,
        strength,
        dosage.value,
        dosage.unit,
        None if route_id is None else f"Route {route_id}",
        storage,
        classify_storage(storage),
        text(product.get("shelfLifeStr")) or text(product.get("shelfLife")),
        text(product.get("intendedUse")),
        day(product.get("registrationDate")),
        day(product.get("expiryDate")),
        product.get("isExpired"),
    )


def add_permit(batch: Batch, names: NameCounts, row: tuple[Any, ...]) -> None:
    permit_id, permit_number, application_id, esw_tracker_id, summary, detail = row
    agent, supplier = detail.get("agent") or {}, detail.get("supplier") or {}
    port, status = detail.get("portOfEntry") or {}, detail.get("importPermitStatus") or {}
    submodule = detail.get("submodule") or {}

    country = (supplier.get("address") or {}).get("country") or {}
    supplier_code, supplier_country_name = supplier_country(country.get("countryCode"), country.get("name"))
    names.add_entity("AGENT", agent.get("id"), text(agent.get("name")), (None, None))
    names.add_entity("SUPPLIER", supplier.get("id"), text(supplier.get("name")), (supplier_code, supplier_country_name))

    requested_at = timestamp(summary.get("requestedDate") or detail.get("requestedDate"))
    decision_at = timestamp(summary.get("decisionDate"))
    decision_month = decision_at.astimezone(UTC).date().replace(day=1) if decision_at else None
    currency = iso_currency((detail.get("currency") or {}).get("shortName") or summary.get("currencySH"))

    items: list[Json] = detail.get("importPermitDetails") or []
    is_broker = False
    for item in items:
        product = item["product"]
        product_id = product["id"]
        batch.products[product_id] = product_row(product)
        if generic := batch.products[product_id][6]:
            if product.get("innid") is not None:
                names.inn[product["innid"]][generic] += 1
            if product.get("pharmacologicalClassificationID") is not None:
                names.pharma_class[product["pharmacologicalClassificationID"]][generic] += 1
            if product.get("productCategoryID") is not None:
                names.category[product["productCategoryID"]][generic] += 1

        manufacturer = (item.get("manufacturerAddress") or {}).get("manufacturer") or {}
        mfg_code, mfg_country_name = manufacturer_country(manufacturer.get("countryID"))
        names.add_entity(
            "MANUFACTURER", manufacturer.get("id"), text(manufacturer.get("name")), (mfg_code, mfg_country_name)
        )
        is_broker = is_broker or bool(mfg_code and supplier_code and mfg_code != supplier_code)

        # `presentation` is always empty in this source; `containerType` carries the pack text.
        presentation = product.get("presentation") or product.get("containerType")
        pack = parse_pack(presentation, product.get("fullItemName"), product.get("description"))
        unit_price = number(item.get("unitPrice"))
        unit_price_usd = _in_usd(unit_price, currency)
        batch.line_items.append(
            (
                item["id"],
                permit_id,
                product_id,
                manufacturer.get("id"),
                manufacturer.get("countryID"),
                mfg_code,
                mfg_country_name,
                item.get("mdDevicePresentationID"),
                bool(item.get("isAccessory")),
                pack.size,
                pack.unit,
                pack.confidence,
                number(item.get("quantity")),
                unit_price,
                unit_price_usd,
                None if unit_price_usd is None else unit_price_usd / pack.size,
                _in_usd(number(item.get("amount")), currency),
                decision_month,
            )
        )

    amount = number(detail.get("amount"))
    subtotal = _sum(number(item.get("amount")) for item in items)
    freight = number(detail.get("freightCost"))
    ancillary = _sum(number(detail.get(k)) for k in ("maintenanceCost", "installationCost", "turnkeyCost"))
    clearance = (decision_at - requested_at).total_seconds() / 3600 if decision_at and requested_at else None
    batch.permits.append(
        (
            permit_id,
            permit_number,
            application_id,
            text(detail.get("performaInvoiceNumber") or summary.get("performaInvoiceNumber")),
            esw_tracker_id,
            bool(esw_tracker_id or detail.get("eswUserInfo")),
            agent.get("id"),
            supplier.get("id"),
            supplier_code,
            supplier_country_name,
            text(summary.get("submoduleTypeCode")),
            text(submodule.get("name")),
            text(status.get("importPermitStatusCode") or summary.get("importPermitStatusCode")),
            text(status.get("displayName") or summary.get("importPermitStatusDisplayName")),
            text(port.get("portCode")),
            text(port.get("name")),
            text(port.get("shortName")),
            text((detail.get("shippingMethod") or {}).get("shortName")),
            text((detail.get("paymentMode") or {}).get("shortName")),
            currency,
            amount,
            _in_usd(amount, currency),
            _in_usd(subtotal, currency),
            _in_usd(freight, currency),
            freight / subtotal * 100 if freight is not None and subtotal else None,
            _in_usd(number(detail.get("insurance")), currency),
            _in_usd(number(detail.get("discount")), currency),
            _in_usd(ancillary, currency),
            len(items),
            is_broker,
            requested_at,
            timestamp(summary.get("assignedDate") or detail.get("assignedDate")),
            decision_at,
            timestamp(detail.get("expiryDate") or summary.get("expiryDate")),
            clearance if clearance is not None and clearance >= 0 else None,
            decision_month,
        )
    )


def _upsert(cur: psycopg.Cursor, table: str, columns: Sequence[str], rows: Sequence[tuple[Any, ...]]) -> None:
    """COPY into a transaction-scoped staging table, then merge on the primary key."""
    if not rows:
        return
    key, *rest = columns
    names = sql.SQL(", ").join(map(sql.Identifier, columns))
    ids = {"target": sql.Identifier(table), "staging": sql.Identifier(f"staging_{table}"), "columns": names}
    cur.execute(
        sql.SQL("CREATE TEMP TABLE {staging} ON COMMIT DROP AS SELECT {columns} FROM {target} WITH NO DATA").format(
            **ids
        )
    )
    with cur.copy(sql.SQL("COPY {staging} ({columns}) FROM STDIN").format(**ids)) as copy:
        for row in rows:
            copy.write_row(row)
    cur.execute(
        sql.SQL(
            "INSERT INTO {target} ({columns}) SELECT {columns} FROM {staging} ON CONFLICT ({key}) DO UPDATE SET {sets}"
        ).format(
            **ids,
            key=sql.Identifier(key),
            sets=sql.SQL(", ").join(sql.SQL("{0} = EXCLUDED.{0}").format(sql.Identifier(c)) for c in rest),
        )
    )


def write_batch(conn: psycopg.Connection, batch: Batch) -> None:
    with conn.transaction(), conn.cursor() as cur:
        _upsert(cur, "normalized_permits", PERMIT_COLUMNS, batch.permits)
        _upsert(cur, "normalized_products", PRODUCT_COLUMNS, list(batch.products.values()))
        # A re-scraped permit can lose line items; drop the ones no longer in the source.
        cur.execute(
            "DELETE FROM normalized_line_items WHERE permit_id = ANY(%s) AND line_item_id <> ALL(%s)",
            ([row[0] for row in batch.permits], [row[0] for row in batch.line_items]),
        )
        _upsert(cur, "normalized_line_items", LINE_ITEM_COLUMNS, batch.line_items)


def read_permits(conn: psycopg.Connection) -> Iterator[list[tuple[Any, ...]]]:
    with conn.transaction(), conn.cursor(name="raw_permits") as cur:
        cur.itersize = BATCH_SIZE
        cur.execute(
            """
            SELECT id, import_permit_number, application_id, esw_tracker_id, summary_raw, detail_raw
            FROM permits WHERE detail_status = 'COMPLETED' ORDER BY id
            """
        )
        while rows := cur.fetchmany(BATCH_SIZE):
            yield rows


def assign_canonical_ids(conn: psycopg.Connection, entities: list[CanonicalEntity]) -> None:
    with conn.transaction(), conn.cursor() as cur:
        cur.execute(
            "CREATE TEMP TABLE entity_map (entity_type TEXT, source_id BIGINT, canonical_id BIGINT) ON COMMIT DROP"
        )
        mapping: list[tuple[str, int, int]] = []
        for entity in entities:
            cur.execute(
                """
                INSERT INTO canonical_entities
                    (entity_type, canonical_name, normalized_key, country_code, country_name, source_ids, raw_variants)
                VALUES (%s, %s, %s, %s, %s, %s, %s)
                ON CONFLICT (entity_type, normalized_key) DO UPDATE SET
                    canonical_name = EXCLUDED.canonical_name, country_code = EXCLUDED.country_code,
                    country_name = EXCLUDED.country_name, source_ids = EXCLUDED.source_ids,
                    raw_variants = EXCLUDED.raw_variants
                RETURNING id
                """,
                (
                    entity.entity_type,
                    entity.canonical_name,
                    entity.normalized_key,
                    *entity.country,
                    sorted(entity.source_ids),
                    sorted(entity.names),
                ),
            )
            row = cur.fetchone()
            assert row is not None
            mapping += [(entity.entity_type, source_id, row[0]) for source_id in entity.source_ids]
        with cur.copy("COPY entity_map FROM STDIN") as copy:
            for mapped in mapping:
                copy.write_row(mapped)

        for table, kind, raw_column, canonical_column in (
            ("normalized_permits", "AGENT", "raw_agent_id", "canonical_agent_id"),
            ("normalized_permits", "SUPPLIER", "raw_supplier_id", "canonical_supplier_id"),
            ("normalized_line_items", "MANUFACTURER", "raw_manufacturer_id", "canonical_manufacturer_id"),
        ):
            cur.execute(
                sql.SQL(
                    """
                    UPDATE {table} t SET {canonical} = m.canonical_id FROM entity_map m
                    WHERE m.entity_type = %s AND m.source_id = t.{raw} AND t.{canonical} IS DISTINCT FROM m.canonical_id
                    """
                ).format(
                    table=sql.Identifier(table),
                    canonical=sql.Identifier(canonical_column),
                    raw=sql.Identifier(raw_column),
                ),
                (kind,),
            )
        # Entities that merged into another one since the previous run.
        cur.execute(
            """
            DELETE FROM canonical_entities c
            WHERE NOT EXISTS (SELECT 1 FROM entity_map m WHERE m.canonical_id = c.id)
            """
        )


def label_products(conn: psycopg.Connection, names: NameCounts) -> None:
    """Give each INN, pharmacological class and category one label.

    The source has only IDs for them. An INN takes its most used generic name; a class or a
    category is its ID plus its most used generic name ("Class 68 (e.g. METRONIDAZOLE)").
    """

    def top(counts: Counter[str]) -> str:
        return min(counts, key=lambda n: (-counts[n], n))

    with conn.transaction(), conn.cursor() as cur:
        cur.executemany(
            "UPDATE normalized_products SET inn_name = %s WHERE inn_id = %s AND inn_name IS DISTINCT FROM %s",
            [(top(c), inn_id, top(c)) for inn_id, c in names.inn.items()],
        )
        for column, word, groups in (
            ("pharmacological_class", "Class", names.pharma_class),
            ("product_category", "Category", names.category),
        ):
            cur.executemany(
                sql.SQL("UPDATE normalized_products SET {0} = %s WHERE {0} = %s").format(sql.Identifier(column)),
                [(f"{word} {i} (e.g. {top(c)[:60]})", f"{word} {i}") for i, c in groups.items()],
            )


def refresh_views(conn: psycopg.Connection) -> None:
    for table in ("normalized_permits", "normalized_products", "normalized_line_items", "canonical_entities"):
        conn.execute(sql.SQL("VACUUM ANALYZE {}").format(sql.Identifier(table)))
    for view in MATERIALIZED_VIEWS:
        conn.execute(sql.SQL("REFRESH MATERIALIZED VIEW {}").format(sql.Identifier(view)))
        conn.execute(sql.SQL("ANALYZE {}").format(sql.Identifier(view)))


def run(database_url: str) -> dict[str, int]:
    names = NameCounts()
    started = time.monotonic()
    done = 0
    with (
        psycopg.connect(database_url, options="-c default_transaction_read_only=on") as source,
        psycopg.connect(database_url, autocommit=True) as target,
    ):
        set_json_loads(orjson.loads, source)
        for rows in read_permits(source):
            batch = Batch()
            for row in rows:
                add_permit(batch, names, row)
            write_batch(target, batch)
            done += len(rows)
            print(f"normalized {done} permits ({time.monotonic() - started:.0f}s)", flush=True)

        raw = [
            RawEntity(e.entity_type, e.source_id, e.name, e.country_code, e.country_name, count)
            for e, count in names.entities.items()
        ]
        entities = resolve_entities(raw)
        assign_canonical_ids(target, entities)
        label_products(target, names)
        refresh_views(target)

        counts: dict[str, int] = {}
        for table in ("normalized_permits", "normalized_products", "normalized_line_items", "canonical_entities"):
            result = target.execute(sql.SQL("SELECT COUNT(*) FROM {}").format(sql.Identifier(table))).fetchone()
            assert result is not None
            counts[table] = result[0]
    print(f"done in {time.monotonic() - started:.0f}s: {counts}")
    return counts


if __name__ == "__main__":
    from config.settings import settings

    run(settings.DATABASE_URL)
