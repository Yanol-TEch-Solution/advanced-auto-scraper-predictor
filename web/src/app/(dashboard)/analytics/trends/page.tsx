import type { Metadata } from "next";
import { getTrendsAction } from "@/actions/analytics.actions";
import { AnalyticsPage } from "@/components/analytics/AnalyticsPage";
import {
  DayHourHeatmap,
  GanttChart,
  HierarchyChart,
  MonthCategoryHeatmap,
  TrendChart,
} from "@/components/charts/trends";
import { Failure } from "@/components/Failure";
import { requireSession } from "@/lib/require-session";
import { analyticsFiltersSchema, type AnalyticsFilters } from "@/lib/validators/analytics";
import { firstValues, type SearchParams } from "@/lib/validators/search-params";

const TITLE = "Hierarchy & Trends";

export const metadata: Metadata = { title: `${TITLE} · EFDA Import Permits Explorer` };

async function TrendsCharts({ query }: { query: AnalyticsFilters }) {
  const result = requireSession(await getTrendsAction(query));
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

export default async function TrendsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const query = analyticsFiltersSchema.parse(firstValues(await searchParams));
  return (
    <AnalyticsPage title={TITLE} filters={query}>
      <TrendsCharts query={query} />
    </AnalyticsPage>
  );
}
