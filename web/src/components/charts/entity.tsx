"use client";

import type { EChartsOption } from "echarts";
import { useMemo } from "react";
import { ChartCard } from "@/components/charts/ChartCard";
import { EChart } from "@/components/charts/EChart";
import {
  AXIS,
  CATEGORY_AXIS,
  GRID,
  INK,
  monthRange,
  SERIES,
  tip,
  TOOLTIP,
  valueAxis,
} from "@/components/charts/style";
import { fmtCompactUsd, fmtCount, fmtMonth, fmtUsd } from "@/lib/format";
import type { MonthValue, ScoreAxis } from "@/lib/types";

export function ScorecardRadar({ axes, kindLabel }: { axes: ScoreAxis[]; kindLabel: string }) {
  const option = useMemo<EChartsOption>(
    () => ({
      tooltip: {
        ...TOOLTIP,
        trigger: "item",
        formatter: () => tip("Score out of 100", axes.map((axis) => [axis.axis, fmtCount(axis.score)])),
      },
      radar: {
        indicator: axes.map((axis) => ({ name: axis.axis, max: 100 })),
        radius: "68%",
        axisName: { color: INK },
        splitArea: { show: false },
        splitLine: { lineStyle: { color: GRID } },
        axisLine: { lineStyle: { color: AXIS } },
      },
      series: [
        {
          type: "radar",
          symbolSize: 8,
          lineStyle: { width: 2 },
          itemStyle: { color: SERIES[0] },
          areaStyle: { opacity: 0.2 },
          data: [{ value: axes.map((axis) => axis.score), name: "Score" }],
        },
      ],
    }),
    [axes]
  );
  return (
    <ChartCard
      title="Scorecard"
      description={`Rank among all ${kindLabel}: 100 is the highest, 50 is the middle.`}
      table={{
        columns: ["Axis", "Score", "Value"],
        rows: axes.map((a) => [a.axis, fmtCount(a.score), a.axis === "Trade value" ? fmtUsd(a.value) : fmtCount(a.value)]),
      }}
    >
      <EChart option={option} height={320} label="Five-axis scorecard" />
    </ChartCard>
  );
}

export function EntityTrend({ trend }: { trend: MonthValue[] }) {
  const option = useMemo<EChartsOption>(() => {
    const months = monthRange(trend.map((point) => point.month));
    const byMonth = new Map(trend.map((point) => [point.month, point]));
    return {
      grid: { left: 72, right: 16, top: 12, bottom: 28 },
      tooltip: {
        ...TOOLTIP,
        trigger: "axis",
        axisPointer: { type: "shadow" },
        formatter: (params) => {
          const month = months[(params as { dataIndex: number }[])[0].dataIndex];
          const point = byMonth.get(month);
          return tip(fmtMonth(month), [
            ["Value", fmtUsd(point?.amountUsd ?? 0)],
            ["Permits", fmtCount(point?.permits ?? 0)],
          ]);
        },
      },
      xAxis: { ...CATEGORY_AXIS, data: months.map(fmtMonth) },
      yAxis: { type: "value", ...valueAxis(fmtCompactUsd) },
      series: [
        {
          type: "bar",
          barMaxWidth: 24,
          itemStyle: { color: SERIES[0], borderRadius: [4, 4, 0, 0] },
          data: months.map((month) => byMonth.get(month)?.amountUsd ?? 0),
        },
      ],
    };
  }, [trend]);
  return (
    <ChartCard
      title="Monthly Value"
      description="USD value of line items by decision month."
      table={{
        columns: ["Month", "Value", "Permits"],
        rows: trend.map((p) => [fmtMonth(p.month), fmtUsd(p.amountUsd), fmtCount(p.permits)]),
      }}
    >
      <EChart option={option} height={320} label="Monthly USD value" />
    </ChartCard>
  );
}
