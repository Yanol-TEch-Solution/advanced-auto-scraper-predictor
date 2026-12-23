import type { Metadata } from "next";
import { getOverviewAction } from "@/actions/analytics.actions";
import { getMeAction } from "@/actions/auth.actions";
import { AnalyticsPage } from "@/components/analytics/AnalyticsPage";
import {
  BulletChart,
  CompositionChart,
  KpiTiles,
  PipelineFunnel,
  PortBreakdownChart,
  RankingChart,
} from "@/components/charts/overview";
import { Failure } from "@/components/Failure";
import { requireSession } from "@/lib/require-session";
import { hasRole } from "@/lib/types";
import { analyticsFiltersSchema, type AnalyticsFilters } from "@/lib/validators/analytics";
import { firstValues, type SearchParams } from "@/lib/validators/search-params";

const TITLE = "Overview & Rankings";

export const metadata: Metadata = { title: `${TITLE} · EFDA Import Permits Explorer` };

async function OverviewCharts({ query }: { query: AnalyticsFilters }) {
  const [overview, me] = await Promise.all([
    getOverviewAction(query),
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

export default async function OverviewPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const query = analyticsFiltersSchema.parse(firstValues(await searchParams));
  return (
    <AnalyticsPage title={TITLE} filters={query}>
      <OverviewCharts query={query} />
    </AnalyticsPage>
  );
}
