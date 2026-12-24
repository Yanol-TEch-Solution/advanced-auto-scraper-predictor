import type { Metadata } from "next";
import { getCountryFlowsAction } from "@/actions/analytics.actions";
import { AnalyticsPage } from "@/components/analytics/AnalyticsPage";
import { GlobeExplorer } from "@/components/charts/GlobeExplorer";
import { Failure } from "@/components/Failure";
import { requireSession } from "@/lib/require-session";
import { analyticsFiltersSchema, type AnalyticsFilters } from "@/lib/validators/analytics";
import { firstValues, type SearchParams } from "@/lib/validators/search-params";

const TITLE = "Globe";

export const metadata: Metadata = { title: `${TITLE} · EFDA Import Permits Explorer` };

async function GlobeChart({ query }: { query: AnalyticsFilters }) {
  const result = requireSession(await getCountryFlowsAction(query));
  if (!result.ok) return <Failure error={result.error} />;
  return <GlobeExplorer flows={result.data} country={query.country} />;
}

export default async function GlobePage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const query = analyticsFiltersSchema.parse(firstValues(await searchParams));
  return (
    <AnalyticsPage title={TITLE} filters={query} isWide>
      <GlobeChart query={query} />
    </AnalyticsPage>
  );
}
