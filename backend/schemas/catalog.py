"""Medicines and medical devices by their recorded names."""

from datetime import date, datetime
from typing import Annotated, Literal

from pydantic import Field

from backend.schemas.analytics import AnalyticsFilters
from backend.schemas.base import Dto

NameKey = Annotated[str, Field(min_length=1, max_length=1000)]
NameKind = Literal["generic", "brand"]


class CatalogFilters(AnalyticsFilters):
    submodule: Literal["MDCN", "MD"]  # required here: a page is one or the other


class NamesQuery(CatalogFilters):
    kind: NameKind = "generic"
    q: str = Field(default="", max_length=200)
    sort: Literal["value", "permits", "name", "recent"] = "value"
    page: int = Field(default=1, ge=1, le=10_000)
    page_size: int = Field(default=50, ge=10, le=100)


class ReportQuery(CatalogFilters):
    """A line counts when its generic name or its brand is selected. Nothing selected means every line."""

    generic: list[NameKey] = Field(default=[], max_length=8)
    brand: list[NameKey] = Field(default=[], max_length=8)


class NameRow(Dto):
    key: str
    name: str
    amount_usd: float
    permits: int
    line_items: int
    # Brands of a generic name, or generic names of a brand
    related: int
    last_month: date | None


class NamePage(Dto):
    rows: list[NameRow]
    total: int
    total_pages: int


class SelectedName(Dto):
    kind: NameKind
    key: str
    name: str


class CatalogTotals(Dto):
    amount_usd: float
    permits: int
    line_items: int
    other_currency_lines: int
    names: int
    brands: int
    agents: int
    suppliers: int
    manufacturers: int
    countries: int
    first_month: date | None
    last_month: date | None


class CatalogTrend(Dto):
    month: date
    series: str
    amount_usd: float
    permits: int


class CatalogRank(Dto):
    key: str
    name: str
    amount_usd: float
    permits: int


class CatalogPrice(Dto):
    """Unit prices of one product in one pack, as stated on the permits."""

    product_id: int
    brand: str | None
    name: str | None
    dosage_form: str | None
    strength: str | None
    dosage_unit: str | None
    pack_size: float
    pack_unit: str
    prices: int
    low: float
    median: float
    high: float
    last: float
    last_month: date | None


class CatalogPermit(Dto):
    permit_id: int
    import_permit_number: str | None
    decided_at: datetime | None
    agent: str | None
    supplier: str | None
    manufacturer: str | None
    brand: str | None
    name: str | None
    quantity: float | None
    unit_price: float | None
    currency: str | None


class CatalogReport(Dto):
    selected: list[SelectedName]
    totals: CatalogTotals
    trend: list[CatalogTrend]
    names: list[CatalogRank]
    brands: list[CatalogRank]
    forms: list[CatalogRank]
    agents: list[CatalogRank]
    suppliers: list[CatalogRank]
    manufacturers: list[CatalogRank]
    countries: list[CatalogRank]
    ports: list[CatalogRank]
    prices: list[CatalogPrice]
    permits: list[CatalogPermit]
