import { Suspense, type ReactNode } from "react";
import { getCoverageAction } from "@/actions/analytics.actions";
import { FilterBar } from "@/components/analytics/FilterBar";
import { fmtCount } from "@/lib/format";
import { sumBy } from "@/lib/sum-by";
import { analyticsFiltersSchema, type AnalyticsFilters } from "@/lib/validators/analytics";

/** States which database records the figures on the page are made of. */
async function CoverageNote({ filters }: { filters: AnalyticsFilters }) {
  const result = await getCoverageAction(analyticsFiltersSchema.parse(filters));
  if (!result.ok) return null; // the charts below report the same problem
  const { allPermits, currencies } = result.data;
  const matching = sumBy(currencies, (c) => c.permits);
  const others = currencies.filter((c) => c.currency !== "USD");
  return (
    <p className="text-xs text-muted-foreground">
      Made from {fmtCount(matching)} of the {fmtCount(allPermits)} permits in the database. USD values add up the{" "}
      {fmtCount(matching - sumBy(others, (c) => c.permits))} permits priced in USD.
      {others.length > 0 &&
        ` Not included in USD values, because the database has no exchange rates: ${others
          .map((c) => `${c.currency} ${fmtCount(c.amount)} (${fmtCount(c.permits)} ${c.permits === 1 ? "permit" : "permits"})`)
          .join(", ")}.`}
    </p>
  );
}

/**
 * Title, filters and data note shared by the analytics pages. A page with one large chart is wide:
 * it uses the whole window, and the note moves below the chart to leave it more room.
 */
export function AnalyticsPage({
  title,
  filters,
  isWide = false,
  hasFixedType = false,
  children,
}: {
  title: string;
  filters: AnalyticsFilters;
  isWide?: boolean;
  /** The page is about medicines or devices only, so the type cannot be changed. */
  hasFixedType?: boolean;
  children: ReactNode;
}) {
  const note = (
    <Suspense fallback={<p className="text-xs text-muted-foreground">Counting permits…</p>}>
      <CoverageNote filters={filters} />
    </Suspense>
  );
  const heading = <h1 className="text-2xl font-bold tracking-tight">{title}</h1>;
  const chart = <Suspense fallback={<div className="h-96 animate-pulse rounded-xl bg-muted" />}>{children}</Suspense>;
  if (isWide) {
    return (
      <div data-wide className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
          {heading}
          <FilterBar filters={filters} hasFixedType={hasFixedType} />
        </div>
        {chart}
        {note}
      </div>
    );
  }
  return (
    <div className="space-y-6">
      {heading}
      <div className="space-y-3">
        <FilterBar filters={filters} hasFixedType={hasFixedType} />
        {note}
      </div>
      {chart}
    </div>
  );
}
