import { KpiCards } from "@/components/KpiCards";
import { PermitsDataTable } from "@/components/PermitsDataTable";
import { getDashboardStatsAndFilters, queryPermits } from "@/lib/permits-queries";
import type { PermitQueryParams } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const pick = (k: string, fallback = "") => {
    const v = sp[k];
    return Array.isArray(v) ? (v[0] ?? fallback) : (v ?? fallback);
  };

  const query: PermitQueryParams = {
    page: Math.max(1, Number(pick("page", "1")) || 1),
    pageSize: Math.min(100, Math.max(10, Number(pick("pageSize", "25")) || 25)),
    q: pick("q").trim(),
    status: pick("status"),
    submodule: pick("submodule"),
    port: pick("port"),
    shipping: pick("shipping"),
    payment: pick("payment"),
    from: pick("from"),
    to: pick("to"),
    minAmount: pick("minAmount"),
    maxAmount: pick("maxAmount"),
    sortBy: pick("sortBy", "id"),
    sortDir: pick("sortDir") === "asc" ? "asc" : "desc",
  };

  const [{ kpis, filters }, listData] = await Promise.all([
    getDashboardStatsAndFilters(),
    queryPermits(query),
  ]);

  return (
    <div className="space-y-6">
      <KpiCards kpis={kpis} filteredTotal={listData.total} />
      <PermitsDataTable
        rows={listData.rows}
        total={listData.total}
        totalPages={listData.totalPages}
        query={query}
        filters={filters}
      />
    </div>
  );
}
