import type { Metadata } from "next";
import { getDistributionsAction, getPricesAction } from "@/actions/analytics.actions";
import { AnalyticsPage } from "@/components/analytics/AnalyticsPage";
import { PackPicker } from "@/components/analytics/PackPicker";
import {
  CandlestickPrices,
  ClearanceViolin,
  HistogramChart,
  PriceScatter,
  SupplierBoxPlot,
} from "@/components/charts/pricing";
import { Failure } from "@/components/Failure";
import { requireSession } from "@/lib/require-session";
import {
  analyticsFiltersSchema,
  pricingPageSchema,
  pricingQuerySchema,
  type PricingPageQuery,
} from "@/lib/validators/analytics";
import { firstValues, type SearchParams } from "@/lib/validators/search-params";

const TITLE = "Pricing & Distributions";

export const metadata: Metadata = { title: `${TITLE} · EFDA Import Permits Explorer` };

async function PricingCharts({ query }: { query: PricingPageQuery }) {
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

export default async function PricingPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const query = pricingPageSchema.parse(firstValues(await searchParams));
  return (
    <AnalyticsPage title={TITLE} filters={query}>
      <PricingCharts query={query} />
    </AnalyticsPage>
  );
}
