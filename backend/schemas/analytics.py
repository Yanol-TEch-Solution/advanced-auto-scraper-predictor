from datetime import date, datetime
from typing import Literal

from pydantic import Field

from backend.schemas.base import Dto, InputDto


class AnalyticsFilters(InputDto):
    """One slice shared by every chart on the page. Months are inclusive."""

    date_from: date | None = Field(default=None, alias="from")
    date_to: date | None = Field(default=None, alias="to")
    submodule: str = Field(default="", max_length=20)
    country: str = Field(default="", pattern=r"^([A-Z]{2})?$")  # manufacturer country


class RankingQuery(AnalyticsFilters):
    entity: Literal["agents", "suppliers", "manufacturers"] = "agents"


class PortBreakdownQuery(AnalyticsFilters):
    by: Literal["currency", "payment"] = "currency"


class CompositionQuery(AnalyticsFilters):
    by: Literal["submodule", "port"] = "submodule"


class GroupSearchQuery(InputDto):
    q: str = Field(default="", max_length=100)


class PriceQuery(InputDto):
    """A comparable price series: the same product, presentation and pack size."""

    product_id: int = Field(ge=1)
    presentation_id: int | None = Field(default=None, ge=1)
    pack_size: float = Field(gt=0)


class CurrencyTotal(Dto):
    currency: str
    permits: int
    amount: float


class Coverage(Dto):
    """Which permits the figures on a page are made of."""

    all_permits: int
    currencies: list[CurrencyTotal]


class Kpis(Dto):
    permits: int
    line_items: int
    amount_usd: float
    freight_usd: float
    agents: int
    suppliers: int
    manufacturers: int
    broker_permits: int
    median_clearance_hours: float | None
    original_totals: list[CurrencyTotal]


class RankedEntity(Dto):
    id: int
    name: str
    country: str | None
    amount_usd: float
    permits: int


class StackCell(Dto):
    category: str
    series: str
    amount_usd: float
    permits: int


class Slice(Dto):
    label: str
    amount_usd: float
    permits: int


class BulletMonth(Dto):
    month: date
    amount_usd: float
    benchmark_usd: float | None


class Funnel(Dto):
    requested: int
    assigned: int
    approved: int
    rejected: int


class CountryFlow(Dto):
    country_code: str
    country_name: str
    amount_usd: float
    broker_amount_usd: float
    line_items: int


class SankeyNode(Dto):
    id: str
    label: str
    layer: int


class SankeyLink(Dto):
    source: str
    target: str
    amount_usd: float


class Sankey(Dto):
    nodes: list[SankeyNode]
    links: list[SankeyLink]


class BrokerCell(Dto):
    manufacturer_country: str
    supplier_country: str
    amount_usd: float
    line_items: int


class BrokerMatrix(Dto):
    direct_usd: float
    broker_usd: float
    unknown_usd: float
    cells: list[BrokerCell]


class TreeNode(Dto):
    name: str
    value: float
    children: list["TreeNode"] = []


class NameCoverage(Dto):
    """How much of a submodule the names in the tree stand for."""

    submodule: str
    names: int
    names_shown: int
    amount_usd: float
    shown_usd: float


class Hierarchy(Dto):
    tree: list[TreeNode]
    coverage: list[NameCoverage]


class TrendPoint(Dto):
    month: date
    series: str
    amount_usd: float
    permits: int


class MonthNameCell(Dto):
    month: date
    submodule: str
    key: str
    name: str
    amount_usd: float


class DayHourCell(Dto):
    weekday: int  # 1 = Monday
    hour: int
    permits: int


class LifecycleBar(Dto):
    permit_id: int
    label: str
    requested_at: datetime
    decision_at: datetime
    expiry_at: datetime


class RegistrationBar(Dto):
    product_id: int
    label: str
    registration_date: date
    expiry_date: date
    amount_usd: float


class Timeline(Dto):
    permits: list[LifecycleBar]
    registrations: list[RegistrationBar]


class PriceGroup(Dto):
    product_id: int
    presentation_id: int | None
    pack_size: float
    pack_unit: str
    pack_parse_confidence: str
    brand_name: str | None
    generic_name: str | None
    line_items: int
    months: int
    suppliers: int


class Candle(Dto):
    month: date
    open: float
    high: float
    low: float
    close: float
    line_items: int


class SupplierBox(Dto):
    supplier_id: int
    supplier: str
    low: float
    q1: float
    median: float
    q3: float
    high: float
    outliers: list[float]
    line_items: int


class ScatterPoint(Dto):
    permit_id: int
    quantity: float
    base_unit_price_usd: float
    amount_usd: float
    supplier: str | None


class PriceAnalysis(Dto):
    pack_unit: str
    candles: list[Candle]
    boxes: list[SupplierBox]
    points: list[ScatterPoint]


class DensityPoint(Dto):
    hours: float
    density: float


class ClearanceDensity(Dto):
    port: str
    permits: int
    q1: float
    median: float
    q3: float
    points: list[DensityPoint]


class HistogramBin(Dto):
    low: float
    high: float
    permits: int


class Histogram(Dto):
    bins: list[HistogramBin]
    excluded: int  # permits with no usable value


class Distributions(Dto):
    clearance: list[ClearanceDensity]
    freight_pct: Histogram
    order_size_usd: Histogram
