"use client";

import type { EChartsOption } from "echarts";
import { useMemo, useState } from "react";
import { ChartCard } from "@/components/charts/ChartCard";
import { EChart } from "@/components/charts/EChart";
import { CATEGORY_AXIS, LEGEND, monthRange, SERIES, tip, TOOLTIP, valueAxis } from "@/components/charts/style";
import { Segmented } from "@/components/Segmented";
import { fmtCompactUsd, fmtCount, fmtMonth, fmtUsd } from "@/lib/format";
import type { CatalogReport } from "@/lib/types";

/** Bars for one series, one line per name when several are compared. */
export function CatalogTrend({ trend }: { trend: CatalogReport["trend"] }) {
  const [measure, setMeasure] = useState<"amountUsd" | "permits">("amountUsd");
  const option = useMemo<EChartsOption>(() => {
    const months = monthRange(trend.map((point) => point.month));
    const names = [...new Set(trend.map((point) => point.series))].sort();
    const values = new Map(trend.map((point) => [`${point.series}|${point.month}`, point[measure]]));
    const format = measure === "amountUsd" ? fmtUsd : fmtCount;
    const isSingle = names.length === 1;
    return {
      grid: { left: 76, right: 16, top: isSingle ? 12 : 44, bottom: 64 },
      tooltip: {
        ...TOOLTIP,
        trigger: "axis",
        axisPointer: { type: isSingle ? "shadow" : "line" },
        formatter: (params) => {
          const items = params as unknown as { dataIndex: number; seriesName: string; value: number; color: string }[];
          return tip(
            fmtMonth(months[items[0].dataIndex]),
            items.map((item) => [item.seriesName, format(item.value), item.color])
          );
        },
      },
      ...(!isSingle && { legend: LEGEND }),
      xAxis: { ...CATEGORY_AXIS, data: months.map(fmtMonth) },
      yAxis: { type: "value", ...valueAxis(measure === "amountUsd" ? fmtCompactUsd : fmtCount) },
      dataZoom: [{ type: "slider", height: 20, bottom: 8 }],
      series: names.map((name, index) => ({
        name,
        ...(isSingle
          ? { type: "bar" as const, barMaxWidth: 24, itemStyle: { color: SERIES[0], borderRadius: [4, 4, 0, 0] } }
          : {
              type: "line" as const,
              showSymbol: false,
              lineStyle: { width: 3 },
              itemStyle: { color: SERIES[index] },
            }),
        data: months.map((month) => values.get(`${name}|${month}`) ?? 0),
      })),
    };
  }, [measure, trend]);
  return (
    <ChartCard
      title="Month by Month"
      description="By decision month."
      controls={
        <Segmented
          label="Measure"
          value={measure}
          options={{ amountUsd: "USD value", permits: "Permits" }}
          onChange={setMeasure}
        />
      }
      table={{
        columns: ["Month", "Name", "Value", "Permits"],
        rows: trend.map((p) => [fmtMonth(p.month), p.series, fmtUsd(p.amountUsd), fmtCount(p.permits)]),
      }}
    >
      <EChart option={option} height={380} label="Monthly value of the chosen names" />
    </ChartCard>
  );
}
