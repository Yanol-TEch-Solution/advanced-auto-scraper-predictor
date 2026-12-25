from datetime import date, datetime
from decimal import Decimal
from typing import Any, Literal

from pydantic import Field

from backend.schemas.base import Dto, InputDto

CurrencyMode = Literal["USD", "ORIGINAL"]
StorageClass = Literal["COLD_CHAIN", "FROZEN", "AMBIENT", "UNKNOWN"]
SortKey = Literal[
    "id", "importPermitNumber", "amount", "requestedDate", "decisionDate", "agentName", "supplierName", "status"
]


class PermitFilters(InputDto):
    q: str = Field(default="", max_length=200)
    status: str = Field(default="", max_length=20)
    submodule: str = Field(default="", max_length=20)
    port: str = Field(default="", max_length=60)
    shipping: str = Field(default="", max_length=60)
    payment: str = Field(default="", max_length=60)
    date_from: date | None = Field(default=None, alias="from")
    date_to: date | None = Field(default=None, alias="to")
    currency: CurrencyMode = "USD"
    min_amount: Decimal | None = Field(default=None, ge=0)
    max_amount: Decimal | None = Field(default=None, ge=0)
    dosage_form: str = Field(default="", max_length=200)
    inn: str = Field(default="", max_length=200)
    storage: StorageClass | None = None
    accessory: bool | None = None


class PermitListQuery(PermitFilters):
    page: int = Field(default=1, ge=1, le=100_000)
    page_size: int = Field(default=25, ge=10, le=100)
    sort_by: SortKey = "id"
    sort_dir: Literal["asc", "desc"] = "desc"


class PermitListRow(Dto):
    id: int
    import_permit_number: str | None
    application_id: str | None
    performa_invoice_number: str | None
    agent_id: int | None
    agent_name: str | None
    supplier_id: int | None
    supplier_name: str | None
    port_of_entry: str | None
    shipping_method: str | None
    payment_mode: str | None
    amount: float | None
    amount_usd: float | None
    currency: str | None
    currency_symbol: str | None
    status: str | None
    status_code: str | None
    submodule: str | None
    requested_date: datetime | None
    decision_date: datetime | None
    expiry_date: datetime | None
    assigned_user: str | None


class PermitPage(Dto):
    rows: list[PermitListRow]
    total: int
    total_pages: int


class StatusOption(Dto):
    code: str
    label: str


class FilterOptions(Dto):
    statuses: list[StatusOption]
    submodules: list[str]
    ports: list[str]
    shipping_methods: list[str]
    payment_modes: list[str]
    dosage_forms: list[str]


class DashboardKpis(Dto):
    total_permits: int
    unique_agents: int
    unique_suppliers: int
    total_usd: float


class PermitOverview(Dto):
    kpis: DashboardKpis
    filters: FilterOptions


class PermitItem(Dto):
    line_item_id: int
    product_id: int
    brand_name: str | None
    generic_name: str | None
    dosage_form: str | None
    storage_class: StorageClass
    manufacturer_id: int | None
    manufacturer_name: str | None
    manufacturer_country: str | None
    is_accessory: bool
    pack_size: float
    pack_unit: str
    pack_parse_confidence: str
    quantity: float | None
    original_unit_price: float | None
    unit_price_usd: float | None
    base_unit_price_usd: float | None
    line_amount_usd: float | None


class PermitDetail(Dto):
    id: int
    row_guid: str | None
    import_permit_number: str | None
    application_id: str | None
    agent_id: int | None
    supplier_id: int | None
    original_currency: str | None
    amount_usd: float | None
    freight_usd: float | None
    freight_pct: float | None
    is_broker_intermediated: bool
    clearance_hours: float | None
    items: list[PermitItem]
    summary_raw: dict[str, Any]
    detail_raw: dict[str, Any]
