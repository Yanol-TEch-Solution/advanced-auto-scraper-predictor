"use server";

import type { ActionResult } from "@/lib/action-result";
import { success } from "@/lib/action-result";
import { backendJson, loadAll, validated } from "@/lib/backend-fetch";
import type {
  BrokerMatrix,
  BulletMonth,
  CountryFlow,
  Coverage,
  DayHourCell,
  Distributions,
  Funnel,
  Kpis,
  MonthCategoryCell,
  PriceAnalysis,
  PriceGroup,
  RankedEntity,
  Sankey,
  Slice,
  StackCell,
  Timeline,
  TreeNode,
  TrendPoint,
} from "@/lib/types";
import {
  analyticsFiltersSchema,
  pricingQuerySchema,
  type AnalyticsFilters,
  type PricingQuery,
} from "@/lib/validators/analytics";

/*
 * One action per page. Next.js runs a client's Server Actions one after another, so an action per
 * chart would load them in a queue; inside one action the requests run side by side.
 */

export async function getCoverageAction(filters: AnalyticsFilters): Promise<ActionResult<Coverage>> {
  return validated(analyticsFiltersSchema, filters, (query) =>
    backendJson<Coverage>("/analytics/coverage", { query })
  );
}

export interface OverviewData {
  kpis: Kpis;
  agents: RankedEntity[];
  manufacturers: RankedEntity[];
  portByCurrency: StackCell[];
  portByPayment: StackCell[];
  bySubmodule: Slice[];
  byPort: Slice[];
  bullet: BulletMonth[];
  funnel: Funnel;
}

export async function getOverviewAction(filters: AnalyticsFilters): Promise<ActionResult<OverviewData>> {
  return validated(analyticsFiltersSchema, filters, (query) => {
    const get = <T>(path: string, extra = {}) => backendJson<T>(`/analytics${path}`, { query: { ...query, ...extra } });
    return loadAll({
      kpis: get<Kpis>("/kpis"),
      agents: get<RankedEntity[]>("/rankings", { entity: "agents" }),
      manufacturers: get<RankedEntity[]>("/rankings", { entity: "manufacturers" }),
      portByCurrency: get<StackCell[]>("/port-breakdown", { by: "currency" }),
      portByPayment: get<StackCell[]>("/port-breakdown", { by: "payment" }),
      bySubmodule: get<Slice[]>("/composition", { by: "submodule" }),
      byPort: get<Slice[]>("/composition", { by: "port" }),
      bullet: get<BulletMonth[]>("/bullet"),
      funnel: get<Funnel>("/funnel"),
    });
  });
}

export interface GeographyData {
  flows: CountryFlow[];
  brokers: BrokerMatrix;
}

export async function getGeographyAction(filters: AnalyticsFilters): Promise<ActionResult<GeographyData>> {
  return validated(analyticsFiltersSchema, filters, (query) =>
    loadAll({
      flows: backendJson<CountryFlow[]>("/analytics/geo-flows", { query }),
      brokers: backendJson<BrokerMatrix>("/analytics/broker-matrix", { query }),
    })
  );
}

export async function getCountryFlowsAction(filters: AnalyticsFilters): Promise<ActionResult<CountryFlow[]>> {
  return validated(analyticsFiltersSchema, filters, (query) =>
    backendJson<CountryFlow[]>("/analytics/geo-flows", { query })
  );
}

export interface TradeFlowData {
  sankey: Sankey;
  /** Gives the country codes that the flow chart itself does not carry. */
  flows: CountryFlow[];
}

export async function getTradeFlowAction(filters: AnalyticsFilters): Promise<ActionResult<TradeFlowData>> {
  return validated(analyticsFiltersSchema, filters, (query) =>
    loadAll({
      sankey: backendJson<Sankey>("/analytics/sankey", { query }),
      flows: backendJson<CountryFlow[]>("/analytics/geo-flows", { query }),
    })
  );
}

export interface TrendsData {
  hierarchy: TreeNode[];
  trends: TrendPoint[];
  monthCategory: MonthCategoryCell[];
  dayHour: DayHourCell[];
  timeline: Timeline;
}

export async function getTrendsAction(filters: AnalyticsFilters): Promise<ActionResult<TrendsData>> {
  return validated(analyticsFiltersSchema, filters, (query) =>
    loadAll({
      hierarchy: backendJson<TreeNode[]>("/analytics/hierarchy", { query }),
      trends: backendJson<TrendPoint[]>("/analytics/trends", { query }),
      monthCategory: backendJson<MonthCategoryCell[]>("/analytics/month-category", { query }),
      dayHour: backendJson<DayHourCell[]>("/analytics/day-hour", { query }),
      timeline: backendJson<Timeline>("/analytics/timeline", { query }),
    })
  );
}

/** Packs matching the search, and the prices of the chosen one (the first match by default). */
export interface PricesData {
  groups: PriceGroup[];
  selected: Pick<PriceGroup, "productId" | "presentationId" | "packSize"> | null;
  prices: PriceAnalysis | null;
}

export async function getPricesAction(input: PricingQuery): Promise<ActionResult<PricesData>> {
  return validated(pricingQuerySchema, input, async ({ search, product, presentation, pack }): Promise<ActionResult<PricesData>> => {
    const groups = await backendJson<PriceGroup[]>("/analytics/price-groups", { query: { q: search } });
    if (!groups.ok) return groups;
    const selected =
      product && pack
        ? { productId: product, presentationId: presentation ?? null, packSize: pack }
        : (groups.data[0] ?? null);
    if (!selected) return success({ groups: groups.data, selected: null, prices: null });
    const { productId, presentationId, packSize } = selected;
    const prices = await backendJson<PriceAnalysis>("/analytics/prices", {
      query: { productId, presentationId, packSize },
    });
    if (!prices.ok) return prices;
    return success({
      groups: groups.data,
      selected: { productId, presentationId, packSize },
      prices: prices.data,
    });
  });
}

export async function getDistributionsAction(filters: AnalyticsFilters): Promise<ActionResult<Distributions>> {
  return validated(analyticsFiltersSchema, filters, (query) =>
    backendJson<Distributions>("/analytics/distributions", { query })
  );
}
