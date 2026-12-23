from datetime import date
from typing import Literal

from backend.schemas.base import Dto

EntityKind = Literal["agents", "suppliers", "manufacturers", "products"]


class EntityTotals(Dto):
    amount_usd: float
    permits: int
    line_items: int
    first_month: date | None
    last_month: date | None


class ScoreAxis(Dto):
    """Percentile rank (0-100) among all entities of the same kind."""

    axis: str
    score: float
    value: float


class PartnerRow(Dto):
    id: int
    name: str
    country: str | None
    amount_usd: float
    permits: int
    last_month: date | None


class PartnerTable(Dto):
    kind: EntityKind
    rows: list[PartnerRow]


class MonthValue(Dto):
    month: date
    amount_usd: float
    permits: int


class PriceComparison(Dto):
    """This entity's prices for one pack group, against every other supply of the same pack."""

    product_id: int
    product_name: str
    presentation_id: int | None
    pack_size: float
    pack_unit: str
    supplier_id: int | None
    supplier_name: str | None
    line_items: int
    median_price_usd: float
    market_median_usd: float
    market_line_items: int
    ratio: float
    outlier_lines: int  # lines priced above twice the market median
    is_price_outlier: bool
    is_broker: bool
    broker_markup_pct: float | None


class EntityProfile(Dto):
    id: int
    kind: EntityKind
    name: str
    subtitle: str | None
    country: str | None
    variants: list[str]
    facts: dict[str, str]
    totals: EntityTotals
    scorecard: list[ScoreAxis]
    trend: list[MonthValue]
    partners: list[PartnerTable]
    prices: list[PriceComparison]
