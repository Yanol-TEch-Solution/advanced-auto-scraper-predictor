"use client";

import type { CustomSeriesRenderItem, EChartsOption } from "echarts";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState, type ReactNode } from "react";
import { ChartCard, type ChartTable } from "@/components/charts/ChartCard";
import { EChart } from "@/components/charts/EChart";
import {
  CHART_TEXT,
  CATEGORY_AXIS,
  colorScale,
  GRID,
  INK,
  LEGEND,
  logUsdScale,
  monthRange,
  MUTED,
  SERIES,
  SUBMODULE_COLORS,
  sum,
  SURFACE,
  tip,
  TOOLTIP,
  valueAxis,
} from "@/components/charts/style";
import { Segmented } from "@/components/Segmented";
import { fmtCompactUsd, fmtCount, fmtDate, fmtDateTime, fmtHours, fmtMonth, fmtPercent, fmtUsd } from "@/lib/format";
import type { DayHourCell, Hierarchy, MonthNameCell, Timeline, TreeNode, TrendPoint } from "@/lib/types";

const LEVELS = ["Submodule", "Generic name", "Brand"];
const PAGES: Record<string, string> = { Medicines: "/medicines", "Medical Devices": "/medical-devices" };

function flatten(nodes: TreeNode[], path: string[] = []): ChartTable["rows"] {
  return nodes.flatMap((node) => {
    const here = [...path, node.name];
    if (node.children.length > 0) return flatten(node.children, here);
    return [[...LEVELS.map((_, level) => here[level] ?? "—"), fmtUsd(node.value)]];
  });
}

/** Share of the drawing below which a block has no room for its name. The tooltip and the table still show it. */
const MIN_LABEL_SHARE = 0.004;

function blockLabel(item: unknown): string {
  const { name, value, treePathInfo } = item as {
    name: string;
    value: number;
    treePathInfo: { value: number }[];
  };
  // A generic name is drawn next to all others, a brand only next to the brands of the same name.
  const whole = treePathInfo[treePathInfo.length > 3 ? treePathInfo.length - 2 : 0]?.value || value;
  return value / whole < MIN_LABEL_SHARE ? "" : `${name}\n${fmtCompactUsd(value)}`;
}

/** White text is not readable on the orange of the devices, so each branch carries its own text colour. */
function withLabelColor(node: TreeNode, color: string): object {
  return {
    ...node,
    label: { color },
    upperLabel: { color },
    children: node.children.map((child) => withLabelColor(child, color)),
  };
}

export function HierarchyChart({ hierarchy }: { hierarchy: Hierarchy }) {
  const { tree, coverage } = hierarchy;
  const [form, setForm] = useState<"treemap" | "sunburst">("treemap");
  const option = useMemo<EChartsOption>(() => {
    const data = tree.map((node) => ({
      ...withLabelColor(node, node.name === "Medicines" ? "#fff" : INK),
      itemStyle: { color: SUBMODULE_COLORS[node.name] ?? SERIES[2] },
    }));
    const tooltip: EChartsOption["tooltip"] = {
      ...TOOLTIP,
      trigger: "item",
      formatter: (item) => {
        const { name, value, treePathInfo } = item as unknown as {
          name: string;
          value: number;
          treePathInfo: { name: string }[];
        };
        const parents = treePathInfo.slice(1, -1).map((parent) => parent.name);
        return tip(name, [["Value", fmtUsd(value)], ...(parents.length ? [["In", parents.join(" › ")] as [string, string]] : [])]);
      },
    };
    if (form === "treemap") {
      return {
        tooltip,
        series: [
          {
            type: "treemap",
            name: "All permits",
            left: 0,
            right: 0,
            top: 0,
            bottom: 32,
            roam: false,
            leafDepth: 2,
            data,
            breadcrumb: { bottom: 0, itemStyle: { color: GRID, textStyle: { color: INK } } },
            drillDownIcon: "",
            label: { overflow: "truncate", formatter: blockLabel },
            upperLabel: { show: true, height: 22 },
            itemStyle: { borderColor: SURFACE, borderWidth: 2, gapWidth: 2 },
            levels: [
              { upperLabel: { show: false } },
              { itemStyle: { borderColorSaturation: 0.6, borderWidth: 3, gapWidth: 2 } },
              { colorSaturation: [0.55, 0.8], itemStyle: { gapWidth: 2, borderColorSaturation: 0.7 } },
              { colorSaturation: [0.55, 0.8] },
            ],
          },
        ],
      };
    }
    return {
      tooltip,
      series: [
        {
          type: "sunburst",
          data,
          radius: ["14%", "96%"],
          nodeClick: "rootToNode",
          itemStyle: { borderColor: SURFACE, borderWidth: 1.5 },
          label: { minAngle: 9, overflow: "truncate", width: 90, fontSize: 13 },
        },
      ],
    };
  }, [form, tree]);
  return (
    <ChartCard
      title="What Is Imported"
      description={
        <>
          {LEVELS.join(" › ")}, with the names exactly as recorded on the permits. Click a name to see its brands; click
          the {form === "treemap" ? "path below" : "centre"} to go back.{" "}
          {coverage
            .filter((part) => part.namesShown > 0)
            .map((part) => (
              <span key={part.submodule}>
                {part.submodule}: the {fmtCount(part.namesShown)} largest of {fmtCount(part.names)} names,{" "}
                {fmtPercent((100 * part.shownUsd) / Math.max(1, part.amountUsd))} of the value (
                <Link href={PAGES[part.submodule] ?? "/"} className="font-bold underline underline-offset-2">
                  see all
                </Link>
                ).{" "}
              </span>
            ))}
        </>
      }
      controls={
        <Segmented
          label="Chart type"
          value={form}
          options={{ treemap: "Treemap", sunburst: "Sunburst" }}
          onChange={setForm}
        />
      }
      table={{ columns: [...LEVELS, "Value"], rows: flatten(tree) }}
    >
      <EChart option={option} height={760} label="USD value by product hierarchy" />
    </ChartCard>
  );
}

export function TrendChart({ points }: { points: TrendPoint[] }) {
  const [form, setForm] = useState<"area" | "line">("area");
  const option = useMemo<EChartsOption>(() => {
    const months = monthRange(points.map((p) => p.month));
    const names = Object.keys(SUBMODULE_COLORS).filter((name) => points.some((p) => p.series === name));
    const measure = form === "area" ? "amountUsd" : "permits";
    const format = form === "area" ? fmtUsd : fmtCount;
    const values = new Map(points.map((p) => [`${p.series}|${p.month}`, p[measure]]));
    return {
      legend: LEGEND,
      grid: { left: 72, right: 16, top: 36, bottom: 64 },
      dataZoom: [{ type: "slider", height: 20, bottom: 4, borderColor: GRID, fillerColor: "rgba(37,125,224,0.12)" }],
      tooltip: {
        ...TOOLTIP,
        trigger: "axis",
        formatter: (params) => {
          const items = params as { dataIndex: number; seriesName: string; value: number; color: string }[];
          return tip(fmtMonth(months[items[0].dataIndex]), [
            ...items.map((i) => [i.seriesName, format(i.value), i.color] as [string, string, string]),
            ...(items.length > 1 ? [["Total", format(sum(items.map((i) => i.value)))] as [string, string]] : []),
          ]);
        },
      },
      xAxis: { ...CATEGORY_AXIS, boundaryGap: false, data: months.map(fmtMonth) },
      yAxis: { type: "value", ...valueAxis(form === "area" ? fmtCompactUsd : fmtCount) },
      series: names.map((name) => ({
        name,
        type: "line",
        showSymbol: false,
        lineStyle: { width: 2 },
        itemStyle: { color: SUBMODULE_COLORS[name] },
        ...(form === "area" && { stack: "total", areaStyle: { opacity: 0.35 } }),
        data: months.map((month) => values.get(`${name}|${month}`) ?? 0),
      })),
    };
  }, [form, points]);
  return (
    <ChartCard
      title={form === "area" ? "Monthly Value" : "Monthly Permits"}
      description={form === "area" ? "USD value by decision month, stacked." : "Number of permits by decision month."}
      controls={
        <Segmented
          label="Measure"
          value={form}
          options={{ area: "Value (area)", line: "Permits (line)" }}
          onChange={setForm}
        />
      }
      table={{
        columns: ["Month", "Submodule", "Value", "Permits"],
        rows: points.map((p) => [fmtMonth(p.month), p.series, fmtUsd(p.amountUsd), fmtCount(p.permits)]),
      }}
    >
      <EChart option={option} height={360} label="Monthly trend by submodule" />
    </ChartCard>
  );
}

/** The largest names of one submodule at a time, with a switch when both have data. */
export function MonthNameHeatmap({ cells }: { cells: MonthNameCell[] }) {
  const available = Object.keys(PAGES).filter((name) => cells.some((cell) => cell.submodule === name));
  const [choice, setChoice] = useState("Medicines");
  const submodule = available.includes(choice) ? choice : (available[0] ?? "Medicines");
  return (
    <NameHeatmap
      cells={cells}
      submodule={submodule}
      controls={
        available.length > 1 && (
          <Segmented
            label="Type"
            value={submodule}
            options={Object.fromEntries(available.map((name) => [name, name]))}
            onChange={setChoice}
          />
        )
      }
    />
  );
}

function NameHeatmap({
  cells,
  submodule,
  controls,
}: {
  cells: MonthNameCell[];
  submodule: string;
  controls: ReactNode;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const shown = useMemo(
    () => cells.filter((cell) => cell.submodule === submodule && cell.amountUsd > 0),
    [cells, submodule]
  );
  const option = useMemo<EChartsOption>(() => {
    const months = monthRange(shown.map((cell) => cell.month));
    const totals = new Map<string, number>();
    for (const cell of shown) totals.set(cell.name, (totals.get(cell.name) ?? 0) + cell.amountUsd);
    const names = [...totals.keys()].sort((a, b) => (totals.get(b) ?? 0) - (totals.get(a) ?? 0));
    const monthIndex = new Map(months.map((month, index) => [month, index]));
    const nameIndex = new Map(names.map((name, index) => [name, index]));
    return {
      grid: { left: 420, right: 8, top: 4, bottom: 76 },
      tooltip: {
        ...TOOLTIP,
        trigger: "item",
        formatter: (item) => {
          const cell = shown[(item as { dataIndex: number }).dataIndex];
          return tip(cell.name, [[fmtMonth(cell.month), fmtUsd(cell.amountUsd)]]);
        },
      },
      visualMap: logUsdScale(shown.map((cell) => cell.amountUsd), fmtCompactUsd),
      xAxis: { ...CATEGORY_AXIS, data: months.map(fmtMonth) },
      yAxis: {
        ...CATEGORY_AXIS,
        inverse: true,
        data: names,
        axisLabel: { color: INK, ...CHART_TEXT, width: 406, overflow: "truncate", interval: 0 },
      },
      series: [
        {
          type: "heatmap",
          itemStyle: { borderColor: SURFACE, borderWidth: 1 },
          data: shown.map((cell) => [
            monthIndex.get(cell.month) ?? 0,
            nameIndex.get(cell.name) ?? 0,
            Math.log10(cell.amountUsd),
          ]),
        },
      ],
    };
  }, [shown]);
  const openReport = ({ dataIndex }: { dataIndex: number }) => {
    const params = new URLSearchParams([...searchParams].filter(([key]) => ["from", "to", "country"].includes(key)));
    params.set("generic", shown[dataIndex].key);
    router.push(`${PAGES[submodule]}?${params}`);
  };
  return (
    <ChartCard
      title={`Value by Month: the 25 Largest ${submodule}`}
      description="Generic names exactly as recorded on the permits. Darker is more USD value, on a logarithmic scale. White means no USD value. Click a square to open the report of that name."
      controls={controls}
      table={{
        columns: ["Month", "Generic name", "Value"],
        rows: shown.map((c) => [fmtMonth(c.month), c.name, fmtUsd(c.amountUsd)]),
      }}
    >
      <EChart option={option} height={760} label={`USD value by month and name of ${submodule}`} onSelect={openReport} />
    </ChartCard>
  );
}

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const HOURS = Array.from({ length: 24 }, (_, hour) => `${String(hour).padStart(2, "0")}:00`);

export function DayHourHeatmap({ cells }: { cells: DayHourCell[] }) {
  const option = useMemo<EChartsOption>(
    () => ({
      grid: { left: 44, right: 8, top: 4, bottom: 76 },
      tooltip: {
        ...TOOLTIP,
        trigger: "item",
        formatter: (item) => {
          const cell = cells[(item as { dataIndex: number }).dataIndex];
          return tip(`${WEEKDAYS[cell.weekday - 1]} ${HOURS[cell.hour]}`, [["Requests", fmtCount(cell.permits)]]);
        },
      },
      visualMap: colorScale(0, Math.max(1, ...cells.map((cell) => cell.permits)), fmtCount),
      xAxis: { ...CATEGORY_AXIS, data: HOURS },
      yAxis: { ...CATEGORY_AXIS, inverse: true, data: WEEKDAYS },
      series: [
        {
          type: "heatmap",
          itemStyle: { borderColor: SURFACE, borderWidth: 2, borderRadius: 3 },
          data: cells.map((cell) => [cell.hour, cell.weekday - 1, cell.permits]),
        },
      ],
    }),
    [cells]
  );
  return (
    <ChartCard
      title="When Permits Are Requested"
      description="Number of requests by weekday and hour, Addis Ababa time."
      table={{
        columns: ["Day", "Hour", "Requests"],
        rows: cells.map((c) => [WEEKDAYS[c.weekday - 1], HOURS[c.hour], fmtCount(c.permits)]),
      }}
    >
      <EChart option={option} height={340} label="Requests by weekday and hour" />
    </ChartCard>
  );
}

/** One bar per row from value[1] to value[2]. */
const renderBar: CustomSeriesRenderItem = (params, api) => {
  const start = api.coord([api.value(1), api.value(0)]);
  const end = api.coord([api.value(2), api.value(0)]);
  const bandHeight = (api.size?.([0, 1]) as number[])[1];
  const height = Math.min(14, bandHeight * 0.6);
  const area = params.coordSys as unknown as { x: number; width: number };
  const left = Math.max(start[0], area.x);
  const right = Math.min(end[0], area.x + area.width);
  return {
    type: "rect",
    shape: { x: left, y: start[1] - height / 2, width: Math.max(2, right - left), height, r: 4 },
    style: { fill: api.visual("color") as string },
  };
};

export function GanttChart({ timeline }: { timeline: Timeline }) {
  const [kind, setKind] = useState<"permits" | "registrations">("permits");
  const [now] = useState(() => Date.now());
  const rows = useMemo(
    () =>
      kind === "permits"
        ? timeline.permits.map((p) => ({
            label: p.label,
            start: p.requestedAt,
            end: p.expiryAt,
            details: [
              ["Requested", fmtDateTime(p.requestedAt)],
              ["Decided", fmtDateTime(p.decisionAt)],
              ["Clearance", fmtHours((Date.parse(p.decisionAt) - Date.parse(p.requestedAt)) / 3_600_000)],
              ["Expires", fmtDate(p.expiryAt)],
            ] as [string, string][],
          }))
        : timeline.registrations.map((r) => ({
            label: r.label,
            start: r.registrationDate,
            end: r.expiryDate,
            details: [
              ["Registered", fmtDate(r.registrationDate)],
              ["Expires", fmtDate(r.expiryDate)],
              ["Permit value", fmtUsd(r.amountUsd)],
            ] as [string, string][],
          })),
    [kind, timeline]
  );
  const option = useMemo<EChartsOption>(
    () => ({
      grid: { left: 190, right: 24, top: 24, bottom: 24 },
      tooltip: {
        ...TOOLTIP,
        trigger: "item",
        formatter: (item) => {
          const row = rows[(item as { dataIndex: number }).dataIndex];
          return row ? tip(row.label, row.details) : "";
        },
      },
      xAxis: { type: "time", ...valueAxis(() => ""), axisLabel: { color: MUTED, ...CHART_TEXT, hideOverlap: true } },
      yAxis: {
        ...CATEGORY_AXIS,
        inverse: true,
        data: rows.map((row) => row.label),
        axisLabel: { color: INK, ...CHART_TEXT, width: 175, overflow: "truncate", interval: 0 },
      },
      series: [
        {
          type: "custom",
          renderItem: renderBar,
          encode: { x: [1, 2], y: 0 },
          itemStyle: { color: SERIES[0] },
          data: rows.map((row, index) => [index, Date.parse(row.start), Date.parse(row.end)]),
          markLine: {
            symbol: "none",
            silent: true,
            lineStyle: { color: INK, type: "dashed", width: 1.5 },
            label: { formatter: "Today", color: INK, position: "start" },
            data: [{ xAxis: now }],
          },
        },
      ],
    }),
    [now, rows]
  );
  return (
    <ChartCard
      title={kind === "permits" ? "Permit Lifecycle" : "Product Registration Expiry"}
      description={
        kind === "permits"
          ? "The largest permits by value, from request to expiry. Hover for the decision time."
          : "The most imported products whose registration ends within the next 12 months."
      }
      controls={
        <Segmented
          label="Timeline of"
          value={kind}
          options={{ permits: "Permits", registrations: "Registrations" }}
          onChange={setKind}
        />
      }
      table={{
        columns: [kind === "permits" ? "Permit" : "Product", "From", "To"],
        rows: rows.map((row) => [row.label, fmtDate(row.start), fmtDate(row.end)]),
      }}
    >
      <EChart option={option} height={Math.max(160, rows.length * 24 + 56)} label="Timeline bars" />
    </ChartCard>
  );
}
