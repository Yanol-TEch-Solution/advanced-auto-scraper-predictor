import type { Metadata } from "next";
import { getTradeFlowAction } from "@/actions/analytics.actions";
import { AnalyticsPage } from "@/components/analytics/AnalyticsPage";
import { TradeFlow } from "@/components/charts/TradeFlow";
import { Failure } from "@/components/Failure";
import { requireSession } from "@/lib/require-session";
import { analyticsFiltersSchema, type AnalyticsFilters } from "@/lib/validators/analytics";
import { firstValues, type SearchParams } from "@/lib/validators/search-params";

const TITLE = "Trade Flow";

export const metadata: Metadata = { title: `${TITLE} · EFDA Import Permits Explorer` };

async function TradeFlowChart({ query }: { query: AnalyticsFilters }) {
  const result = requireSession(await getTradeFlowAction(query));
  if (!result.ok) return <Failure error={result.error} />;
  return <TradeFlow {...result.data} country={query.country} />;
}

export default async function TradeFlowPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const query = analyticsFiltersSchema.parse(firstValues(await searchParams));
  return (
    <AnalyticsPage title={TITLE} filters={query} isWide>
      <TradeFlowChart query={query} />
    </AnalyticsPage>
  );
}
