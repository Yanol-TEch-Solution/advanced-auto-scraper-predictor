import { getMeAction } from "@/actions/auth.actions";
import { getPermitOverviewAction, listPermitsAction } from "@/actions/permits.actions";
import { Failure } from "@/components/Failure";
import { KpiCards } from "@/components/KpiCards";
import { PermitsDataTable } from "@/components/PermitsDataTable";
import { requireSession } from "@/lib/require-session";
import { hasRole } from "@/lib/types";
import { permitListSchema } from "@/lib/validators/permits";
import { firstValues, type SearchParams } from "@/lib/validators/search-params";

export default async function PermitsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const query = permitListSchema.parse(firstValues(await searchParams));
  const [overview, list, me] = await Promise.all([getPermitOverviewAction(), listPermitsAction(query), getMeAction()]);
  for (const result of [overview, list, me]) requireSession<unknown>(result);
  if (!overview.ok) return <Failure error={overview.error} />;
  if (!list.ok) return <Failure error={list.error} />;
  if (!me.ok) return <Failure error={me.error} />;

  const isAnalyst = hasRole(me.data.role, "ANALYST");
  return (
    <div className="space-y-6">
      <KpiCards kpis={overview.data.kpis} filteredTotal={list.data.total} />
      <PermitsDataTable
        rows={list.data.rows}
        total={list.data.total}
        totalPages={list.data.totalPages}
        query={query}
        filters={overview.data.filters}
        canOpenEntities={isAnalyst}
        canExport={isAnalyst}
      />
    </div>
  );
}
