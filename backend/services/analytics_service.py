"""Shapes the repository aggregates into chart-ready DTOs."""

import math
from collections import defaultdict
from collections.abc import Iterable
from statistics import quantiles

from backend.db.pool import Row
from backend.repositories import analytics_repo as repo
from backend.repositories.permits_repo import like_contains
from backend.schemas.analytics import (
    AnalyticsFilters,
    BrokerCell,
    BrokerMatrix,
    BulletMonth,
    Candle,
    ClearanceDensity,
    CountryFlow,
    Coverage,
    CurrencyTotal,
    DayHourCell,
    DensityPoint,
    Distributions,
    Funnel,
    Histogram,
    HistogramBin,
    Kpis,
    LifecycleBar,
    MonthCategoryCell,
    PriceAnalysis,
    PriceGroup,
    PriceQuery,
    RankedEntity,
    RegistrationBar,
    Sankey,
    SankeyLink,
    SankeyNode,
    ScatterPoint,
    Slice,
    StackCell,
    SupplierBox,
    Timeline,
    TreeNode,
    TrendPoint,
)

OTHER = "Other"
UNKNOWN = "Unknown"


async def kpis(f: AnalyticsFilters) -> Kpis:
    totals = [CurrencyTotal(**row) for row in await repo.currency_totals(f)]
    return Kpis(**await repo.kpis(f), original_totals=totals)


async def coverage(f: AnalyticsFilters) -> Coverage:
    return Coverage(
        all_permits=await repo.count_permits(),
        currencies=[CurrencyTotal(**row) for row in await repo.currency_totals(f)],
    )


async def ranking(entity: str, f: AnalyticsFilters) -> list[RankedEntity]:
    return [RankedEntity(**row) for row in await repo.ranking(entity, f)]


async def port_breakdown(by: str, f: AnalyticsFilters) -> list[StackCell]:
    return [StackCell(**row) for row in await repo.port_breakdown(by, f)]


async def composition(by: str, f: AnalyticsFilters) -> list[Slice]:
    return [Slice(**row) for row in await repo.composition(by, f)]


async def bullet(f: AnalyticsFilters) -> list[BulletMonth]:
    return [BulletMonth(**row) for row in await repo.bullet(f)]


async def funnel(f: AnalyticsFilters) -> Funnel:
    return Funnel(**await repo.funnel(f))


async def geo_flows(f: AnalyticsFilters) -> list[CountryFlow]:
    return [CountryFlow(**row) for row in await repo.geo_flows(f)]


def _top(rows: Iterable[Row], column: str, limit: int) -> set[str]:
    totals: defaultdict[str, float] = defaultdict(float)
    for row in rows:
        if row[column]:
            totals[row[column]] += float(row["amount_usd"])
    return set(sorted(totals, key=lambda name: (-totals[name], name))[:limit])


def build_sankey(rows: list[Row], top: int = 10) -> Sankey:
    """Manufacturer country -> supplier country -> port -> submodule; small countries fold into Other."""
    layers = ("manufacturer_country_name", "supplier_country_name", "port_short", "submodule_name")
    kept = [_top(rows, column, top) for column in layers]
    links: defaultdict[tuple[str, str], float] = defaultdict(float)
    nodes: dict[str, SankeyNode] = {}
    for row in rows:
        amount = float(row["amount_usd"])
        if amount <= 0:
            continue
        path = []
        for layer, column in enumerate(layers):
            value = row[column] or UNKNOWN
            label = value if value in kept[layer] or value == UNKNOWN else OTHER
            node_id = f"{layer}:{label}"  # the same country appears in two layers
            nodes.setdefault(node_id, SankeyNode(id=node_id, label=label, layer=layer))
            path.append(node_id)
        for source, target in zip(path, path[1:], strict=False):
            links[(source, target)] += amount
    return Sankey(
        nodes=list(nodes.values()),
        links=[SankeyLink(source=s, target=t, amount_usd=v) for (s, t), v in links.items()],
    )


async def sankey(f: AnalyticsFilters) -> Sankey:
    return build_sankey(await repo.trade_routes(f))


async def broker_matrix(f: AnalyticsFilters) -> BrokerMatrix:
    rows = await repo.trade_routes(f)
    direct = broker = unknown = 0.0
    makers, suppliers = _top(rows, "manufacturer_country_name", 12), _top(rows, "supplier_country_name", 12)
    cells: defaultdict[tuple[str, str], list[float]] = defaultdict(lambda: [0.0, 0])
    for row in rows:
        maker, supplier, amount = (
            row["manufacturer_country_name"],
            row["supplier_country_name"],
            float(row["amount_usd"]),
        )
        if maker is None or supplier is None:
            unknown += amount
            continue
        if maker == supplier:
            direct += amount
        else:
            broker += amount
        if maker in makers and supplier in suppliers:
            cell = cells[(maker, supplier)]
            cell[0] += amount
            cell[1] += int(row["line_items"])
    return BrokerMatrix(
        direct_usd=direct,
        broker_usd=broker,
        unknown_usd=unknown,
        cells=[
            BrokerCell(manufacturer_country=m, supplier_country=s, amount_usd=amount, line_items=int(count))
            for (m, s), (amount, count) in cells.items()
        ],
    )


def build_tree(rows: list[Row], limits: tuple[int, ...] = (4, 8, 6, 6)) -> list[TreeNode]:
    """Submodule -> category -> pharmacological class -> INN, folding each level's tail into Other.

    A missing level (devices have no pharmacological class) is skipped instead of shown as Unknown.
    """
    levels = ("submodule_name", "product_category", "pharmacological_class", "inn_name")

    def build(subset: list[Row], depth: int) -> list[TreeNode]:
        if depth == len(levels):
            return []
        groups: defaultdict[str | None, list[Row]] = defaultdict(list)
        for row in subset:
            groups[row[levels[depth]]].append(row)
        if set(groups) == {None}:
            return build(subset, depth + 1)

        totals = {name: sum(float(r["amount_usd"]) for r in members) for name, members in groups.items()}
        ranked = sorted((n for n in groups if n is not None), key=lambda n: (-totals[n], n))
        kept, tail = ranked[: limits[depth]], ranked[limits[depth] :]
        nodes = [TreeNode(name=n, value=totals[n], children=build(groups[n], depth + 1)) for n in kept]
        rest = sum(totals[n] for n in tail) + totals.get(None, 0.0)
        return [*nodes, TreeNode(name=OTHER, value=rest)] if rest > 0 else nodes

    return build(rows, 0)


async def hierarchy(f: AnalyticsFilters) -> list[TreeNode]:
    return build_tree(await repo.category_hierarchy(f))


async def trends(f: AnalyticsFilters) -> list[TrendPoint]:
    return [TrendPoint(**row) for row in await repo.trends(f)]


async def month_category(f: AnalyticsFilters) -> list[MonthCategoryCell]:
    return [MonthCategoryCell(**row) for row in await repo.month_category(f)]


async def day_hour(f: AnalyticsFilters) -> list[DayHourCell]:
    return [DayHourCell(**row) for row in await repo.day_hour(f)]


async def timeline(f: AnalyticsFilters) -> Timeline:
    return Timeline(
        permits=[LifecycleBar(**row) for row in await repo.permit_lifecycles(f)],
        registrations=[RegistrationBar(**row) for row in await repo.registration_expiries(f)],
    )


async def price_groups(search: str) -> list[PriceGroup]:
    term = search.strip()
    return [PriceGroup(**row) for row in await repo.price_groups(like_contains(term) if term else None)]


def build_candles(lines: list[Row]) -> list[Candle]:
    """Monthly open/high/low/close. Lines must be in decision order."""
    by_month: defaultdict[object, list[float]] = defaultdict(list)
    for line in lines:
        by_month[line["month"]].append(float(line["unit_price_usd"]))
    return [
        Candle(month=month, open=prices[0], high=max(prices), low=min(prices), close=prices[-1], line_items=len(prices))  # type: ignore[arg-type]
        for month, prices in sorted(by_month.items(), key=lambda item: str(item[0]))
    ]


def build_box(supplier_id: int, supplier: str, prices: list[float]) -> SupplierBox:
    """Tukey box: whiskers end at the furthest price within 1.5 x IQR."""
    q1, median, q3 = quantiles(prices, n=4, method="inclusive") if len(prices) > 1 else (prices[0],) * 3
    reach = 1.5 * (q3 - q1)
    inside = [p for p in prices if q1 - reach <= p <= q3 + reach]
    return SupplierBox(
        supplier_id=supplier_id,
        supplier=supplier,
        low=min(inside),
        q1=q1,
        median=median,
        q3=q3,
        high=max(inside),
        outliers=sorted(p for p in prices if not q1 - reach <= p <= q3 + reach),
        line_items=len(prices),
    )


async def price_analysis(query: PriceQuery) -> PriceAnalysis:
    lines = await repo.price_lines(query)
    by_supplier: defaultdict[tuple[int, str], list[float]] = defaultdict(list)
    for line in lines:
        if line["supplier_id"] is not None:
            by_supplier[(line["supplier_id"], line["supplier"])].append(float(line["unit_price_usd"]))
    busiest = sorted(by_supplier.items(), key=lambda item: (-len(item[1]), item[0]))[:12]
    return PriceAnalysis(
        pack_unit=lines[0]["pack_unit"] if lines else "UNIT",
        candles=build_candles(lines),
        boxes=[build_box(supplier_id, name, prices) for (supplier_id, name), prices in busiest],
        points=[
            ScatterPoint(
                permit_id=line["permit_id"],
                quantity=line["quantity"],
                base_unit_price_usd=line["base_unit_price_usd"],
                amount_usd=line["amount_usd"],
                supplier=line["supplier"],
            )
            for line in lines[-2000:]
            if line["quantity"]
        ],
    )


_LOG_LOW, _LOG_HIGH, _LOG_BINS = -5.0, 4.0, 72  # 0.04 s to 10,000 h
_BANDWIDTH = 1.5  # bins


def _density(buckets: list[int]) -> list[DensityPoint]:
    """Gaussian-smoothed share of permits per log10(hours) bin, scaled so the peak is 1."""
    counts = [0] * _LOG_BINS
    for bucket in buckets:
        counts[bucket - 1] += 1
    smooth = [
        sum(c * math.exp(-0.5 * ((i - j) / _BANDWIDTH) ** 2) for j, c in enumerate(counts) if c)
        for i in range(_LOG_BINS)
    ]
    peak = max(smooth)
    width = (_LOG_HIGH - _LOG_LOW) / _LOG_BINS
    return [
        DensityPoint(hours=10 ** (_LOG_LOW + (i + 0.5) * width), density=value / peak) for i, value in enumerate(smooth)
    ]


async def distributions(f: AnalyticsFilters) -> Distributions:
    clearance = await repo.clearance_histogram(f, ["Bole", "Mojo"], _LOG_LOW, _LOG_HIGH, _LOG_BINS)
    freight = {row["bucket"]: row["permits"] for row in await repo.freight_histogram(f)}
    sizes = {row["bucket"]: row["permits"] for row in await repo.order_size_histogram(f)}
    return Distributions(
        clearance=[
            ClearanceDensity(**{k: v for k, v in row.items() if k != "buckets"}, points=_density(row["buckets"]))
            for row in clearance
        ],
        freight_pct=Histogram(
            # The last bin is open-ended: everything above 50 %.
            bins=[HistogramBin(low=(b - 1) * 2, high=b * 2, permits=freight.get(b, 0)) for b in range(1, 27)],
            excluded=freight.get(None, 0),
        ),
        order_size_usd=Histogram(
            bins=[
                HistogramBin(low=10 ** (1 + (b - 1) / 4), high=10 ** (1 + b / 4), permits=sizes.get(b, 0))
                for b in range(1, 33)
            ],
            excluded=sizes.get(None, 0),
        ),
    )
