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

/** Title, filters and data note shared by the four analytics pages. */
export function AnalyticsPage({
  title,
  filters,
  children,
}: {
  title: string;
  filters: AnalyticsFilters;
  children: ReactNode;
}) {
  return (
    <div className="space-y-6">
      <h1 className="text-xl font-bold">{title}</h1>
      <div className="space-y-3">
        <FilterBar filters={filters} />
        <Suspense fallback={<p className="text-xs text-muted-foreground">Counting permits…</p>}>
          <CoverageNote filters={filters} />
        </Suspense>
      </div>
      <Suspense fallback={<div className="h-96 animate-pulse rounded-xl bg-muted" />}>{children}</Suspense>
    </div>
  );
}
