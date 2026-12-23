import type { Metadata } from "next";
import { getGeographyAction } from "@/actions/analytics.actions";
import { AnalyticsPage } from "@/components/analytics/AnalyticsPage";
import { BrokerChart, SankeyChart, SupplyGlobe, WorldMap } from "@/components/charts/geography";
import { Failure } from "@/components/Failure";
import { requireSession } from "@/lib/require-session";
import { analyticsFiltersSchema, type AnalyticsFilters } from "@/lib/validators/analytics";
import { firstValues, type SearchParams } from "@/lib/validators/search-params";

const TITLE = "Geography & Flows";

export const metadata: Metadata = { title: `${TITLE} · EFDA Import Permits Explorer` };

async function GeographyCharts({ query }: { query: AnalyticsFilters }) {
  const result = requireSession(await getGeographyAction(query));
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

export default async function GeographyPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const query = analyticsFiltersSchema.parse(firstValues(await searchParams));
  return (
    <AnalyticsPage title={TITLE} filters={query}>
      <GeographyCharts query={query} />
    </AnalyticsPage>
  );
}
