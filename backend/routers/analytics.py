"""Aggregated analytics, open to every role."""

from typing import Annotated

from fastapi import APIRouter, Depends, Query

from backend.deps import limit_analytics
from backend.schemas.analytics import (
    AnalyticsFilters,
    BrokerMatrix,
    BulletMonth,
    CompositionQuery,
    CountryFlow,
    Coverage,
    DayHourCell,
    Distributions,
    Funnel,
    GroupSearchQuery,
    Kpis,
    MonthCategoryCell,
    PortBreakdownQuery,
    PriceAnalysis,
    PriceGroup,
    PriceQuery,
    RankedEntity,
    RankingQuery,
    Sankey,
    Slice,
    StackCell,
    Timeline,
    TreeNode,
    TrendPoint,
)
from backend.services import analytics_service as service

router = APIRouter(prefix="/api/v1/analytics", tags=["analytics"], dependencies=[Depends(limit_analytics)])

Filters = Annotated[AnalyticsFilters, Query()]


@router.get("/kpis")
async def analytics_kpis(f: Filters) -> Kpis:
    return await service.kpis(f)


@router.get("/coverage")
async def analytics_coverage(f: Filters) -> Coverage:
    return await service.coverage(f)


@router.get("/rankings")
async def analytics_rankings(f: Annotated[RankingQuery, Query()]) -> list[RankedEntity]:
    return await service.ranking(f.entity, f)


@router.get("/port-breakdown")
async def analytics_port_breakdown(f: Annotated[PortBreakdownQuery, Query()]) -> list[StackCell]:
    return await service.port_breakdown(f.by, f)


@router.get("/composition")
async def analytics_composition(f: Annotated[CompositionQuery, Query()]) -> list[Slice]:
    return await service.composition(f.by, f)


@router.get("/bullet")
async def analytics_bullet(f: Filters) -> list[BulletMonth]:
    return await service.bullet(f)


@router.get("/funnel")
async def analytics_funnel(f: Filters) -> Funnel:
    return await service.funnel(f)


@router.get("/geo-flows")
async def analytics_geo_flows(f: Filters) -> list[CountryFlow]:
    return await service.geo_flows(f)


@router.get("/sankey")
async def analytics_sankey(f: Filters) -> Sankey:
    return await service.sankey(f)


@router.get("/broker-matrix")
async def analytics_broker_matrix(f: Filters) -> BrokerMatrix:
    return await service.broker_matrix(f)


@router.get("/hierarchy")
async def analytics_hierarchy(f: Filters) -> list[TreeNode]:
    return await service.hierarchy(f)


@router.get("/trends")
async def analytics_trends(f: Filters) -> list[TrendPoint]:
    return await service.trends(f)


@router.get("/month-category")
async def analytics_month_category(f: Filters) -> list[MonthCategoryCell]:
    return await service.month_category(f)


@router.get("/day-hour")
async def analytics_day_hour(f: Filters) -> list[DayHourCell]:
    return await service.day_hour(f)


@router.get("/timeline")
async def analytics_timeline(f: Filters) -> Timeline:
    return await service.timeline(f)


@router.get("/price-groups")
async def analytics_price_groups(query: Annotated[GroupSearchQuery, Query()]) -> list[PriceGroup]:
    return await service.price_groups(query.q)


@router.get("/prices")
async def analytics_prices(query: Annotated[PriceQuery, Query()]) -> PriceAnalysis:
    return await service.price_analysis(query)


@router.get("/distributions")
async def analytics_distributions(f: Filters) -> Distributions:
    return await service.distributions(f)
