"use client";

import type { EChartsOption } from "echarts";
import { useRouter } from "next/navigation";
import { useCallback, useMemo, useState } from "react";
import { ChartCard } from "@/components/charts/ChartCard";
import { EChart, type ChartClick } from "@/components/charts/EChart";
import {
  CHART_TEXT,
  CATEGORY_AXIS,
  INK,
  LEGEND,
  MUTED,
  OTHER_COLOR,
  SERIES,
  SUBMODULE_COLORS,
  sum,
  SURFACE,
  tip,
  TOOLTIP,
  valueAxis,
} from "@/components/charts/style";
import { Segmented } from "@/components/Segmented";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { fmtCompactUsd, fmtCount, fmtHours, fmtMonth, fmtPercent, fmtUsd } from "@/lib/format";
import type { BulletMonth, Funnel, Kpis, RankedEntity, Slice, StackCell } from "@/lib/types";

export function KpiTiles({ kpis }: { kpis: Kpis }) {
  const [currency, setCurrency] = useState<"USD" | "ORIGINAL">("USD");
  const tiles: [label: string, value: string, note: string][] = [
    ["Permits", fmtCount(kpis.permits), `${fmtCount(kpis.lineItems)} line items`],
    ["Importers / Agents", fmtCount(kpis.agents), "Spelling variants merged"],
    ["Suppliers", fmtCount(kpis.suppliers), "Spelling variants merged"],
    ["Manufacturers", fmtCount(kpis.manufacturers), "Spelling variants merged"],
    [
      "Broker Permits",
      fmtPercent((100 * kpis.brokerPermits) / Math.max(1, kpis.permits)),
      `${fmtCount(kpis.brokerPermits)} shipped from a third country`,
    ],
    ["Median Clearance", fmtHours(kpis.medianClearanceHours), "From request to decision"],
  ];
  return (
    <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
      <Card className="col-span-2 gap-2">
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <CardTitle className="text-xs tracking-wider text-muted-foreground uppercase">Permit Value</CardTitle>
          <Segmented
            label="Currency"
            value={currency}
            options={{ USD: "USD", ORIGINAL: "Original" }}
            onChange={setCurrency}
          />
        </CardHeader>
        <CardContent>
          {currency === "USD" ? (
            <>
              <div className="text-3xl font-bold tracking-tight">{fmtUsd(kpis.amountUsd)}</div>
              <p className="mt-1 text-xs text-muted-foreground">
                Only the permits priced in USD, nothing converted · {fmtCompactUsd(kpis.freightUsd)} freight
              </p>
            </>
          ) : (
            <ul className="grid max-h-24 grid-cols-2 gap-x-6 gap-y-1 overflow-auto text-sm tabular-nums">
              {kpis.originalTotals.map(({ currency: code, amount }) => (
                <li key={code} className="flex justify-between gap-2">
                  <span className="text-muted-foreground">{code}</span>
                  <span className="font-medium">{fmtCount(amount)}</span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
      {tiles.map(([label, value, note]) => (
        <Card key={label} className="gap-2">
          <CardHeader>
            <CardTitle className="text-xs tracking-wider text-muted-foreground uppercase">{label}</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold tracking-tight">{value}</div>
            <p className="mt-1 text-xs text-muted-foreground">{note}</p>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

export function RankingChart({
  agents,
  manufacturers,
  canOpenEntities,
}: {
  agents: RankedEntity[];
  manufacturers: RankedEntity[];
  canOpenEntities: boolean;
}) {
  const router = useRouter();
  const [kind, setKind] = useState<"agents" | "manufacturers">("agents");
  const rows = kind === "agents" ? agents : manufacturers;
  const option = useMemo<EChartsOption>(
    () => ({
      grid: { left: 262, right: 84, top: 4, bottom: 24 },
      tooltip: {
        ...TOOLTIP,
        trigger: "item",
        formatter: (item) => {
          const row = rows[(item as { dataIndex: number }).dataIndex];
          return tip(row.name, [
            ["Value", fmtUsd(row.amountUsd)],
            ["Permits", fmtCount(row.permits)],
            ...(row.country ? [["Country", row.country] as [string, string]] : []),
          ]);
        },
      },
      xAxis: { type: "value", ...valueAxis(fmtCompactUsd) },
      yAxis: {
        ...CATEGORY_AXIS,
        inverse: true,
        data: rows.map((row) => row.name),
        axisLabel: { color: INK, ...CHART_TEXT, width: 248, overflow: "truncate" },
      },
      series: [
        {
          type: "bar",
          data: rows.map((row) => row.amountUsd),
          barMaxWidth: 18,
          itemStyle: { color: SERIES[0], borderRadius: [0, 4, 4, 0] },
          label: {
            show: true,
            position: "right",
            color: MUTED,
            formatter: ({ value }) => fmtCompactUsd(Number(value)),
          },
        },
      ],
    }),
    [rows]
  );
  const open = useCallback(
    ({ dataIndex }: ChartClick) => {
      if (canOpenEntities) router.push(`/entities/${kind}/${rows[dataIndex].id}`);
    },
    [canOpenEntities, kind, router, rows]
  );
  return (
    <ChartCard
      title={kind === "agents" ? "Top 20 Agents" : "Top 20 Manufacturers"}
      description={canOpenEntities ? "By USD value. Click a bar to open the profile." : "By USD value."}
      controls={
        <Segmented
          label="Ranked by"
          value={kind}
          options={{ agents: "Agents", manufacturers: "Manufacturers" }}
          onChange={setKind}
        />
      }
      table={{
        columns: ["Name", "Country", "Value", "Permits"],
        rows: rows.map((r) => [r.name, r.country ?? "—", fmtUsd(r.amountUsd), fmtCount(r.permits)]),
      }}
    >
      <EChart option={option} height={rows.length * 34 + 40} label={`Top ${kind} by USD value`} onSelect={open} />
    </ChartCard>
  );
}

/** A fixed order, so a currency or payment mode keeps its colour whatever the filters are. */
const PORT_SERIES = {
  currency: ["USD", "EUR", "CHF", "GBP", "CNY", "INR", "AED"],
  payment: ["LC", "CAD", "TT", "Franco-valuta", "Donation"],
};

export function PortBreakdownChart({ byCurrency, byPayment }: { byCurrency: StackCell[]; byPayment: StackCell[] }) {
  const [by, setBy] = useState<"currency" | "payment">("currency");
  const [layout, setLayout] = useState<"stacked" | "grouped">("stacked");
  const cells = by === "currency" ? byCurrency : byPayment;
  const option = useMemo<EChartsOption>(() => {
    const known = PORT_SERIES[by];
    const fold = (name: string) => (known.includes(name) ? name : "Other");
    const present = new Set(cells.map((cell) => fold(cell.series)));
    const names = [...known, "Other"].filter((name) => present.has(name));
    // Other currencies have no USD value, so the currency split counts permits.
    const measure = (cell: StackCell) => (by === "currency" ? cell.permits : cell.amountUsd);
    const totalOf = (port: string) => sum(cells.filter((c) => c.category === port).map(measure));
    const ports = [...new Set(cells.map((cell) => cell.category))].sort((a, b) => totalOf(b) - totalOf(a));
    const valueOf = (port: string, name: string) =>
      sum(cells.filter((c) => c.category === port && fold(c.series) === name).map(measure));
    return {
      legend: LEGEND,
      grid: { left: 72, right: 8, top: 36, bottom: 24 },
      tooltip: {
        ...TOOLTIP,
        trigger: "axis",
        axisPointer: { type: "shadow" },
        formatter: (params) => {
          const items = params as { seriesName: string; value: number; color: string; name: string }[];
          return tip(
            items[0].name,
            items
              .filter((item) => item.value > 0)
              .map((item) => [item.seriesName, by === "currency" ? `${fmtCount(item.value)} permits` : fmtUsd(item.value), item.color])
          );
        },
      },
      xAxis: { ...CATEGORY_AXIS, data: ports },
      yAxis: { type: "value", ...valueAxis(by === "currency" ? fmtCount : fmtCompactUsd) },
      series: names.map((name) => ({
        name,
        type: "bar",
        stack: layout === "stacked" ? "total" : undefined,
        barMaxWidth: layout === "stacked" ? 48 : 16,
        barGap: "10%",
        itemStyle: {
          color: name === "Other" ? OTHER_COLOR : SERIES[known.indexOf(name)],
          borderColor: SURFACE,
          borderWidth: 1,
        },
        data: ports.map((port) => valueOf(port, name)),
      })),
    };
  }, [by, cells, layout]);
  return (
    <ChartCard
      title={`Ports by ${by === "currency" ? "Currency" : "Payment Mode"}`}
      description={by === "currency" ? "Number of permits per port of entry." : "USD value of permits per port of entry."}
      controls={
        <>
          <Segmented
            label="Split by"
            value={by}
            options={{ currency: "Currency", payment: "Payment" }}
            onChange={setBy}
          />
          <Segmented
            label="Layout"
            value={layout}
            options={{ stacked: "Stacked", grouped: "Grouped" }}
            onChange={setLayout}
          />
        </>
      }
      table={{
        columns: ["Port", by === "currency" ? "Currency" : "Payment mode", "Value", "Permits"],
        rows: cells.map((c) => [c.category, c.series, fmtUsd(c.amountUsd), fmtCount(c.permits)]),
      }}
    >
      <EChart option={option} height={320} label="Permits per port of entry" />
    </ChartCard>
  );
}

export function CompositionChart({ bySubmodule, byPort }: { bySubmodule: Slice[]; byPort: Slice[] }) {
  const [by, setBy] = useState<"submodule" | "port">("submodule");
  const slices = by === "submodule" ? bySubmodule : byPort;
  const option = useMemo<EChartsOption>(() => {
    const total = sum(slices.map((s) => s.amountUsd));
    return {
      legend: LEGEND,
      title: {
        text: fmtCompactUsd(total),
        subtext: "total value",
        left: "center",
        top: "47%",
        textStyle: { color: INK, fontSize: 28, fontWeight: 900 },
        subtextStyle: { color: MUTED },
        itemGap: 2,
      },
      tooltip: {
        ...TOOLTIP,
        trigger: "item",
        formatter: (item) => {
          const slice = slices[(item as { dataIndex: number }).dataIndex];
          return tip(slice.label, [
            ["Value", fmtUsd(slice.amountUsd)],
            ["Share", fmtPercent((100 * slice.amountUsd) / total)],
            ["Permits", fmtCount(slice.permits)],
          ]);
        },
      },
      series: [
        {
          type: "pie",
          radius: ["52%", "78%"],
          center: ["50%", "55%"],
          itemStyle: { borderColor: SURFACE, borderWidth: 2 },
          label: {
            color: MUTED,
            formatter: ({ percent }) => ((percent ?? 0) >= 2 ? fmtPercent(percent) : ""),
          },
          labelLine: { length: 6, length2: 6 },
          minShowLabelAngle: 7,
          data: slices.map((slice, index) => ({
            name: slice.label,
            value: slice.amountUsd,
            itemStyle: { color: SUBMODULE_COLORS[slice.label] ?? SERIES[index] ?? OTHER_COLOR },
          })),
        },
      ],
    };
  }, [slices]);
  return (
    <ChartCard
      title="Composition of Value"
      controls={
        <Segmented
          label="Split by"
          value={by}
          options={{ submodule: "Submodule", port: "Port" }}
          onChange={setBy}
        />
      }
      table={{
        columns: [by === "submodule" ? "Submodule" : "Port", "Value", "Permits"],
        rows: slices.map((s) => [s.label, fmtUsd(s.amountUsd), fmtCount(s.permits)]),
      }}
    >
      <EChart option={option} height={320} label="Share of USD value" />
    </ChartCard>
  );
}

export function BulletChart({ months }: { months: BulletMonth[] }) {
  const option = useMemo<EChartsOption>(
    () => ({
      legend: LEGEND,
      grid: { left: 72, right: 8, top: 36, bottom: 24 },
      tooltip: {
        ...TOOLTIP,
        trigger: "axis",
        axisPointer: { type: "shadow" },
        formatter: (params) => {
          const month = months[(params as { dataIndex: number }[])[0].dataIndex];
          const { amountUsd, benchmarkUsd } = month;
          return tip(fmtMonth(month.month), [
            ["Value", fmtUsd(amountUsd), SERIES[0]],
            ["Benchmark", fmtUsd(benchmarkUsd), INK],
            ...(benchmarkUsd
              ? [["Difference", fmtPercent((100 * (amountUsd - benchmarkUsd)) / benchmarkUsd)] as [string, string]]
              : []),
          ]);
        },
      },
      xAxis: { ...CATEGORY_AXIS, data: months.map((m) => fmtMonth(m.month)) },
      yAxis: { type: "value", ...valueAxis(fmtCompactUsd) },
      series: [
        {
          name: "Monthly value",
          type: "bar",
          barMaxWidth: 24,
          itemStyle: { color: SERIES[0], borderRadius: [4, 4, 0, 0] },
          data: months.map((m) => m.amountUsd),
        },
        {
          name: "Benchmark",
          type: "scatter",
          symbol: "rect",
          symbolSize: [32, 3],
          itemStyle: { color: INK },
          z: 3,
          data: months.map((m) => m.benchmarkUsd ?? "-"),
        },
      ],
    }),
    [months]
  );
  return (
    <ChartCard
      title="Monthly Value vs Benchmark"
      description="The mark on each month is the average of the 12 months before it."
      table={{
        columns: ["Month", "Value", "Benchmark"],
        rows: months.map((m) => [fmtMonth(m.month), fmtUsd(m.amountUsd), fmtUsd(m.benchmarkUsd)]),
      }}
    >
      <EChart option={option} height={320} label="Monthly USD value against a trailing average" />
    </ChartCard>
  );
}

export function PipelineFunnel({ funnel }: { funnel: Funnel }) {
  const stages = useMemo(
    () =>
      [
        ["Requested", funnel.requested, "#0e3d7e"],
        ["Assigned", funnel.assigned, "#2370cd"],
        ["Approved", funnel.approved, "#6aabf1"],
        ["Rejected", funnel.rejected, SERIES[7]],
      ] as const,
    [funnel]
  );
  const option = useMemo<EChartsOption>(
    () => ({
      tooltip: {
        ...TOOLTIP,
        trigger: "item",
        formatter: (item) => {
          const [name, count] = stages[(item as { dataIndex: number }).dataIndex];
          return tip(name, [
            ["Permits", fmtCount(count)],
            ["Of requested", fmtPercent((100 * count) / Math.max(1, funnel.requested))],
          ]);
        },
      },
      series: [
        {
          type: "funnel",
          // Kept in process order: "Assigned" is smaller than "Approved" in this data.
          sort: "none",
          left: 0,
          right: 190,
          top: 8,
          bottom: 8,
          gap: 2,
          min: 0,
          max: Math.max(1, funnel.requested),
          minSize: "1%",
          label: {
            position: "right",
            color: INK,
            formatter: ({ name, value }) => `${name}: ${fmtCount(Number(value))}`,
          },
          itemStyle: { borderWidth: 0 },
          data: stages.map(([name, value, color]) => ({ name, value, itemStyle: { color } })),
        },
      ],
    }),
    [stages, funnel.requested]
  );
  const skipped = funnel.requested - funnel.assigned;
  return (
    <ChartCard
      title="Permit Pipeline"
      description={
        skipped > 0
          ? `${fmtCount(skipped)} permits carry no assignment date, so "Assigned" is lower than "Approved".`
          : undefined
      }
      table={{
        columns: ["Stage", "Permits"],
        rows: stages.map(([name, value]) => [name, fmtCount(value)]),
      }}
    >
      <EChart option={option} height={320} label="Permits by stage" />
    </ChartCard>
  );
}
