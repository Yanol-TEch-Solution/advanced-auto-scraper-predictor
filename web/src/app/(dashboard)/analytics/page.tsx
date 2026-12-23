import type { Metadata } from "next";
import { Suspense } from "react";
import {
  getDistributionsAction,
  getGeographyAction,
  getOverviewAction,
  getPricesAction,
  getTrendsAction,
} from "@/actions/analytics.actions";
import { getMeAction } from "@/actions/auth.actions";
import { FilterBar } from "@/components/analytics/FilterBar";
import { PackPicker } from "@/components/analytics/PackPicker";
import { BrokerChart, SankeyChart, SupplyGlobe, WorldMap } from "@/components/charts/geography";
import {
  BulletChart,
  CompositionChart,
  KpiTiles,
  PipelineFunnel,
  PortBreakdownChart,
  RankingChart,
} from "@/components/charts/overview";
import {
  CandlestickPrices,
  ClearanceViolin,
  HistogramChart,
  PriceScatter,
  SupplierBoxPlot,
} from "@/components/charts/pricing";
import {
  DayHourHeatmap,
  GanttChart,
  HierarchyChart,
  MonthCategoryHeatmap,
  TrendChart,
} from "@/components/charts/trends";
import { Failure } from "@/components/Failure";
import { requireSession } from "@/lib/require-session";
import { hasRole } from "@/lib/types";
import {
  analyticsFiltersSchema,
  analyticsPageSchema,
  pricingQuerySchema,
  type AnalyticsPageQuery,
  type AnalyticsTab,
} from "@/lib/validators/analytics";
import { firstValues, type SearchParams } from "@/lib/validators/search-params";

export const metadata: Metadata = { title: "Analytics · EFDA Import Permits Explorer" };

interface TabProps {
  query: AnalyticsPageQuery;
}

async function OverviewTab({ query }: TabProps) {
  const [overview, me] = await Promise.all([
    getOverviewAction(analyticsFiltersSchema.parse(query)),
    getMeAction(),
  ]);
  const result = requireSession(overview);
  if (!result.ok) return <Failure error={result.error} />;
  const { data } = result;
  return (
    <div className="space-y-6">
      <KpiTiles kpis={data.kpis} />
      <div className="grid gap-6 xl:grid-cols-2">
        <RankingChart
          agents={data.agents}
          manufacturers={data.manufacturers}
          canOpenEntities={me.ok && hasRole(me.data.role, "ANALYST")}
        />
        <div className="space-y-6">
          <PortBreakdownChart byCurrency={data.portByCurrency} byPayment={data.portByPayment} />
          <CompositionChart bySubmodule={data.bySubmodule} byPort={data.byPort} />
        </div>
        <BulletChart months={data.bullet} />
        <PipelineFunnel funnel={data.funnel} />
      </div>
    </div>
  );
}

async function GeographyTab({ query }: TabProps) {
  const result = requireSession(await getGeographyAction(analyticsFiltersSchema.parse(query)));
  if (!result.ok) return <Failure error={result.error} />;
  const { flows, sankey, brokers } = result.data;
  return (
    <div className="grid gap-6 xl:grid-cols-2">
      <SupplyGlobe flows={flows} />
      <WorldMap flows={flows} selected={query.country} />
      <SankeyChart sankey={sankey} />
      <BrokerChart brokers={brokers} />
    </div>
  );
}

async function TrendsTab({ query }: TabProps) {
  const result = requireSession(await getTrendsAction(analyticsFiltersSchema.parse(query)));
  if (!result.ok) return <Failure error={result.error} />;
  const { data } = result;
  return (
    <div className="space-y-6">
      <HierarchyChart tree={data.hierarchy} />
      <TrendChart points={data.trends} />
      <MonthCategoryHeatmap cells={data.monthCategory} />
      <div className="grid items-start gap-6 xl:grid-cols-2">
        <DayHourHeatmap cells={data.dayHour} />
        <GanttChart timeline={data.timeline} />
      </div>
    </div>
  );
}

async function PricingTab({ query }: TabProps) {
  const [pricing, spread] = await Promise.all([
    getPricesAction(pricingQuerySchema.parse(query)),
    getDistributionsAction(analyticsFiltersSchema.parse(query)),
  ]);
  const prices = requireSession(pricing);
  const distributions = requireSession(spread);
  if (!prices.ok) return <Failure error={prices.error} />;
  if (!distributions.ok) return <Failure error={distributions.error} />;
  const analysis = prices.data.prices;
  return (
    <div className="space-y-6">
      <PackPicker data={prices.data} search={query.search} />
      <div className="grid gap-6 xl:grid-cols-2">
        {analysis && (
          <>
            <CandlestickPrices candles={analysis.candles} />
            <PriceScatter points={analysis.points} packUnit={analysis.packUnit} />
            <div className="xl:col-span-2">
              <SupplierBoxPlot boxes={analysis.boxes} />
            </div>
          </>
        )}
        <ClearanceViolin ports={distributions.data.clearance} />
        <HistogramChart distributions={distributions.data} />
      </div>
    </div>
  );
}

const TAB_CONTENT: Record<AnalyticsTab, typeof OverviewTab> = {
  overview: OverviewTab,
  geography: GeographyTab,
  trends: TrendsTab,
  pricing: PricingTab,
};

export default async function AnalyticsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const query = analyticsPageSchema.parse(firstValues(await searchParams));
  const Tab = TAB_CONTENT[query.tab];
  return (
    <div className="space-y-6">
      <h1 className="text-xl font-bold">Import Analytics</h1>
      <FilterBar query={query} />
      {/* The key shows the placeholder for a new tab. A filter change keeps the old charts until the new ones arrive. */}
      <Suspense key={query.tab} fallback={<div className="h-96 animate-pulse rounded-xl bg-muted" />}>
        <Tab query={query} />
      </Suspense>
    </div>
  );
}
