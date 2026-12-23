import { Building2, DollarSign, FileCheck2, Globe2 } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { DashboardKpis } from "@/lib/types";

export function KpiCards({
  kpis,
  filteredTotal,
}: {
  kpis: DashboardKpis;
  filteredTotal: number;
}) {
  const cards = [
    {
      label: "Total Permits",
      value: kpis.total_permits.toLocaleString("en-US"),
      sub:
        filteredTotal !== kpis.total_permits
          ? `${filteredTotal.toLocaleString("en-US")} matching filters`
          : "All synced records",
      icon: FileCheck2,
    },
    {
      label: "Unique Importers / Agents",
      value: kpis.unique_agents.toLocaleString("en-US"),
      sub: "Distinct registered agent IDs",
      icon: Building2,
    },
    {
      label: "Unique Suppliers",
      value: kpis.unique_suppliers.toLocaleString("en-US"),
      sub: "Distinct global suppliers",
      icon: Globe2,
    },
    {
      label: "Total USD Volume",
      value: new Intl.NumberFormat("en-US", {
        style: "currency",
        currency: "USD",
        maximumFractionDigits: 0,
      }).format(kpis.total_usd),
      sub: "Sum of USD-denominated permits",
      icon: DollarSign,
    },
  ];

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {cards.map((card) => {
        const Icon = card.icon;
        return (
          <Card key={card.label} className="gap-2 py-5">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-1">
              <CardTitle className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                {card.label}
              </CardTitle>
              <Icon className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold tracking-tight">{card.value}</div>
              <p className="mt-1 text-xs text-muted-foreground">{card.sub}</p>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}
