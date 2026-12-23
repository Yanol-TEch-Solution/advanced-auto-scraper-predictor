import asyncio
from typing import Any

from backend.core.exceptions import not_found
from backend.db.pool import Row
from backend.repositories import entities_repo as repo
from backend.schemas.entities import (
    EntityKind,
    EntityProfile,
    EntityTotals,
    MonthValue,
    PartnerRow,
    PartnerTable,
    PriceComparison,
    ScoreAxis,
)

_PARTNERS: dict[EntityKind, tuple[EntityKind, ...]] = {
    "agents": ("suppliers", "manufacturers", "products"),
    "suppliers": ("agents", "manufacturers", "products"),
    "manufacturers": ("suppliers", "agents", "products"),
    "products": ("suppliers", "manufacturers", "agents"),
}


def _axis_labels(kind: EntityKind) -> dict[str, str]:
    return {
        "value": "Trade value",
        "permits": "Permit volume",
        "partners": "Importer reach" if kind == "suppliers" else "Supplier network",
        "breadth": "Importer reach" if kind == "products" else "Product range",
        "months": "Active months",
    }


def _scorecard(kind: EntityKind, row: Row | None) -> list[ScoreAxis]:
    if row is None:
        return []
    return [
        ScoreAxis(axis=label, score=round(row[f"{column}_rank"] * 100, 1), value=row[column])
        for column, label in _axis_labels(kind).items()
    ]


def _comparison(row: Row) -> PriceComparison:
    return PriceComparison(**row, is_price_outlier=row["ratio"] > 2)


def _product_header(row: Row) -> dict[str, Any]:
    facts = {
        "INN": row["inn_name"],
        "Status": row["product_status"],
        "Category": row["product_category"],
        "Pharmacological class": row["pharmacological_class"],
        "Dosage form": row["dosage_form"],
        "Strength": row["dosage_strength_raw"],
        "HS code": row["hs_code"],
        "Storage": row["storage_condition_raw"],
        "Storage class": row["storage_class"],
        "Shelf life": row["shelf_life_str"],
        "Registered": row["registration_date"],
        "Registration expires": row["expiry_date"],
    }
    return {
        "name": row["brand_name"] or row["generic_name"] or f"Product {row['product_id']}",
        "subtitle": row["generic_name"],
        "country": None,
        "variants": [],
        "facts": {label: str(value) for label, value in facts.items() if value is not None},
    }


def _entity_header(row: Row) -> dict[str, Any]:
    variants = [name for name in row["variants"] if name != row["name"]]
    return {
        "name": row["name"],
        "subtitle": None,
        "country": row["country"],
        "variants": variants,
        "facts": {"Source IDs": ", ".join(map(str, row["source_ids"]))},
    }


async def get_profile(kind: EntityKind, entity_id: int) -> EntityProfile:
    if kind == "products":
        product = await repo.get_product(entity_id)
        header = _product_header(product) if product else None
    else:
        entity = await repo.get_entity(kind, entity_id)
        header = _entity_header(entity) if entity else None
    if header is None:
        raise not_found(kind[:-1].capitalize())

    async def load_partners() -> list[PartnerTable]:
        return [
            PartnerTable(kind=p, rows=[PartnerRow(**row) for row in await repo.partners(kind, entity_id, p)])
            for p in _PARTNERS[kind]
        ]

    totals, scorecard, trend, partners, prices = await asyncio.gather(
        repo.totals(kind, entity_id),
        repo.scorecard(kind, entity_id),
        repo.trend(kind, entity_id),
        load_partners(),
        repo.price_comparisons(kind, entity_id),
    )
    return EntityProfile(
        id=entity_id,
        kind=kind,
        **header,
        totals=EntityTotals(**totals),
        scorecard=_scorecard(kind, scorecard),
        trend=[MonthValue(**row) for row in trend],
        partners=partners,
        prices=[_comparison(row) for row in prices],
    )
