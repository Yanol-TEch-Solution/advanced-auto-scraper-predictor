"""Medicines and medical devices by name, open to every role."""

import asyncio
import math
from datetime import date
from typing import Annotated

from fastapi import APIRouter, Depends, Query

from backend.core.cache import remember
from backend.db.pool import Row
from backend.deps import limit_analytics
from backend.repositories import catalog_repo as repo
from backend.repositories.permits_repo import like_contains
from backend.schemas.catalog import (
    CatalogPermit,
    CatalogPrice,
    CatalogRank,
    CatalogReport,
    CatalogTotals,
    CatalogTrend,
    NamePage,
    NameRow,
    NamesQuery,
    ReportQuery,
    SelectedName,
)
from scraper.utils.logging import logger

# The same as DEFAULT_FROM in web/src/lib/validators/analytics.ts
DEFAULT_FROM = date(2021, 1, 1)

router = APIRouter(prefix="/api/v1/catalog", tags=["catalog"], dependencies=[Depends(limit_analytics)])


@router.get("/names")
async def catalog_names(query: Annotated[NamesQuery, Query()]) -> NamePage:
    return await remember(("names", query.model_dump_json()), lambda: _names(query))


async def _names(query: NamesQuery) -> NamePage:
    term = query.q.strip()
    rows, total = await repo.names(query, like_contains(term) if term else None)
    return NamePage(
        rows=[NameRow(**row) for row in rows], total=total, total_pages=max(1, math.ceil(total / query.page_size))
    )


def _ranks(rows: list[Row]) -> list[CatalogRank]:
    return [CatalogRank(**row) for row in rows]


@router.get("/report")
async def catalog_report(query: Annotated[ReportQuery, Query()]) -> CatalogReport:
    return await remember(("report", query.model_dump_json()), lambda: _report(query))


async def _report(query: ReportQuery) -> CatalogReport:
    (selected, totals, trend), (names, brands, forms, countries, ports), (agents, suppliers, makers), rest = (
        await asyncio.gather(
            asyncio.gather(repo.selected(query), repo.totals(query), repo.trend(query)),
            asyncio.gather(
                repo.ranked(query, "name_key", "name"),
                repo.ranked(query, "brand_key", "brand"),
                repo.ranked(query, "dosage_form", "dosage_form"),
                repo.ranked(query, "manufacturer_country_code", "manufacturer_country_name"),
                repo.ranked(query, "port_short", "port_short"),
            ),
            asyncio.gather(*(repo.ranked_entities(query, c) for c in ("agent_id", "supplier_id", "manufacturer_id"))),
            asyncio.gather(repo.prices(query), repo.latest_permits(query)),
        )
    )
    prices, permits = rest
    return CatalogReport(
        selected=[SelectedName(**row) for row in selected],
        totals=CatalogTotals(**totals),
        trend=[CatalogTrend(**row) for row in trend],
        names=_ranks(names),
        brands=_ranks(brands),
        forms=_ranks(forms),
        agents=_ranks(agents),
        suppliers=_ranks(suppliers),
        manufacturers=_ranks(makers),
        countries=_ranks(countries),
        ports=_ranks(ports),
        prices=[CatalogPrice(**row) for row in prices],
        permits=[CatalogPermit(**row) for row in permits],
    )


async def prepare_default_pages() -> None:
    """Runs after the start of the API: what both pages show first covers every permit line and is slow to add up."""
    try:
        for submodule in ("MDCN", "MD"):
            default = {"submodule": submodule, "from": DEFAULT_FROM}
            await catalog_names(NamesQuery.model_validate(default))
            await catalog_report(ReportQuery.model_validate(default))
    except Exception as exc:  # the pages still work, only slower
        logger.error("default_pages_not_prepared", error=str(exc))
