"use client";

import type { CustomSeriesRenderItem, EChartsOption } from "echarts";
import { useRouter } from "next/navigation";
import { useCallback, useMemo, useState } from "react";
import { ChartCard } from "@/components/charts/ChartCard";
import { EChart, type ChartClick } from "@/components/charts/EChart";
import { CHART_TEXT, CATEGORY_AXIS, INK, MUTED, SERIES, SURFACE, tip, TOOLTIP, valueAxis } from "@/components/charts/style";
import { Segmented } from "@/components/Segmented";
import { fmtCompactUsd, fmtCount, fmtHours, fmtMonth, fmtPercent, fmtPrice, fmtUsd } from "@/lib/format";
import type { Candle, ClearanceDensity, Distributions, Histogram, ScatterPoint, SupplierBox } from "@/lib/types";

const UP = SERIES[7];
const DOWN = SERIES[0];

/** A linear axis hides everything but the largest price once prices spread this far apart. */
function priceAxisType(values: number[]): "log" | "value" {
  const positive = values.filter((value) => value > 0);
  return positive.length > 0 && Math.max(...positive) / Math.min(...positive) > 30 ? "log" : "value";
}

export function CandlestickPrices({ candles }: { candles: Candle[] }) {
  const option = useMemo<EChartsOption>(
    () => ({
      grid: { left: 76, right: 16, top: 12, bottom: 64 },
      dataZoom: [{ type: "slider", height: 20, bottom: 4 }],
      tooltip: {
        ...TOOLTIP,
        trigger: "axis",
        axisPointer: { type: "cross", label: { show: false } },
        formatter: (params) => {
          const candle = candles[(params as { dataIndex: number }[])[0].dataIndex];
          return tip(fmtMonth(candle.month), [
            ["Open", fmtPrice(candle.open)],
            ["High", fmtPrice(candle.high)],
            ["Low", fmtPrice(candle.low)],
            ["Close", fmtPrice(candle.close)],
            ["Line items", fmtCount(candle.lineItems)],
          ]);
        },
      },
      xAxis: { ...CATEGORY_AXIS, data: candles.map((candle) => fmtMonth(candle.month)) },
      yAxis: { type: priceAxisType(candles.flatMap((c) => [c.low, c.high])), scale: true, ...valueAxis(fmtPrice) },
      series: [
        {
          type: "candlestick",
          barMaxWidth: 16,
          itemStyle: { color: UP, borderColor: UP, color0: DOWN, borderColor0: DOWN, borderColorDoji: INK },
          data: candles.map((c) => [c.open, c.close, c.low, c.high]),
        },
      ],
    }),
    [candles]
  );
  return (
    <ChartCard
      title="Monthly Unit Price"
      description="First, highest, lowest and last price of each month with permits. Red: the price rose. Blue: it fell."
      table={{
        columns: ["Month", "Open", "High", "Low", "Close", "Line items"],
        rows: candles.map((c) => [
          fmtMonth(c.month),
          fmtPrice(c.open),
          fmtPrice(c.high),
          fmtPrice(c.low),
          fmtPrice(c.close),
          fmtCount(c.lineItems),
        ]),
      }}
    >
      <EChart option={option} height={360} label="Monthly open, high, low and close unit price" />
    </ChartCard>
  );
}

export function SupplierBoxPlot({ boxes }: { boxes: SupplierBox[] }) {
  const option = useMemo<EChartsOption>(() => {
    const outliers = boxes.flatMap((box, index) => box.outliers.map((price) => [price, index]));
    return {
      grid: { left: 190, right: 24, top: 8, bottom: 28 },
      tooltip: {
        ...TOOLTIP,
        trigger: "item",
        formatter: (item) => {
          const { seriesType, dataIndex, value } = item as { seriesType: string; dataIndex: number; value: number[] };
          if (seriesType === "scatter") return tip(boxes[value[1]].supplier, [["Outlier price", fmtPrice(value[0])]]);
          const box = boxes[dataIndex];
          return tip(box.supplier, [
            ["Highest", fmtPrice(box.high)],
            ["Upper quartile", fmtPrice(box.q3)],
            ["Median", fmtPrice(box.median)],
            ["Lower quartile", fmtPrice(box.q1)],
            ["Lowest", fmtPrice(box.low)],
            ["Line items", fmtCount(box.lineItems)],
          ]);
        },
      },
      xAxis: {
        type: priceAxisType(boxes.flatMap((b) => [b.low, b.high, ...b.outliers])),
        scale: true,
        ...valueAxis(fmtPrice),
      },
      yAxis: {
        ...CATEGORY_AXIS,
        inverse: true,
        data: boxes.map((box) => box.supplier),
        axisLabel: { color: INK, ...CHART_TEXT, width: 175, overflow: "truncate", interval: 0 },
      },
      series: [
        {
          type: "boxplot",
          boxWidth: [8, 20],
          itemStyle: { color: "#cce3fd", borderColor: SERIES[0], borderWidth: 1.5 },
          data: boxes.map((box) => [box.low, box.q1, box.median, box.q3, box.high]),
        },
        {
          type: "scatter",
          symbolSize: 8,
          itemStyle: { color: SERIES[1], borderColor: SURFACE, borderWidth: 1 },
          data: outliers,
        },
      ],
    };
  }, [boxes]);
  return (
    <ChartCard
      title="Price Spread by Supplier"
      description="The box holds the middle half of the prices. Orange dots are outliers."
      table={{
        columns: ["Supplier", "Lowest", "Median", "Highest", "Outliers", "Line items"],
        rows: boxes.map((b) => [
          b.supplier,
          fmtPrice(b.low),
          fmtPrice(b.median),
          fmtPrice(b.high),
          b.outliers.length,
          fmtCount(b.lineItems),
        ]),
      }}
    >
      <EChart option={option} height={Math.max(200, boxes.length * 34 + 48)} label="Price spread by supplier" />
    </ChartCard>
  );
}

export function PriceScatter({ points, packUnit }: { points: ScatterPoint[]; packUnit: string }) {
  const router = useRouter();
  const option = useMemo<EChartsOption>(() => {
    const largest = Math.max(1, ...points.map((point) => point.amountUsd));
    return {
      grid: { left: 72, right: 24, top: 12, bottom: 48 },
      tooltip: {
        ...TOOLTIP,
        trigger: "item",
        formatter: (item) => {
          const point = points[(item as { dataIndex: number }).dataIndex];
          return tip(point.supplier ?? "Unknown supplier", [
            ["Price per base unit", fmtPrice(point.baseUnitPriceUsd)],
            ["Quantity", fmtCount(point.quantity)],
            ["Amount", fmtUsd(point.amountUsd)],
          ]);
        },
      },
      xAxis: { type: "log", ...valueAxis(fmtCount, "Quantity") },
      yAxis: {
        type: priceAxisType(points.map((p) => p.baseUnitPriceUsd)),
        scale: true,
        ...valueAxis(fmtPrice),
      },
      series: [
        {
          type: "scatter",
          itemStyle: { color: SERIES[0], opacity: 0.55, borderColor: SURFACE, borderWidth: 1 },
          data: points.map((point) => ({
            value: [point.quantity, point.baseUnitPriceUsd],
            symbolSize: 8 + 32 * Math.sqrt(point.amountUsd / largest),
          })),
        },
      ],
    };
  }, [points]);
  const open = useCallback(
    ({ dataIndex }: ChartClick) => router.push(`/permits/${points[dataIndex].permitId}`),
    [points, router]
  );
  return (
    <ChartCard
      title="Quantity vs Price"
      description={`Price per single base unit (${packUnit.toLowerCase()}). Bubble size is the amount. Click a bubble to open its permit.`}
      table={{
        columns: ["Permit", "Supplier", "Quantity", "Price / base unit", "Amount"],
        rows: points.map((p) => [
          `#${p.permitId}`,
          p.supplier ?? "—",
          fmtCount(p.quantity),
          fmtPrice(p.baseUnitPriceUsd),
          fmtUsd(p.amountUsd),
        ]),
      }}
    >
      <EChart option={option} height={360} label="Quantity against price per base unit" onSelect={open} />
    </ChartCard>
  );
}

const PORT_NAMES: Record<string, string> = { Bole: "Bole (air)", Mojo: "Modjo (dry port)" };

export function ClearanceViolin({ ports }: { ports: ClearanceDensity[] }) {
  const option = useMemo<EChartsOption>(() => {
    const renderViolin: CustomSeriesRenderItem = (params, api) => {
      const { points, q1, median, q3 } = ports[params.dataIndex];
      const halfWidth = ((api.size?.([1, 0]) as number[])[0] / 2) * 0.8;
      const at = (hours: number) => api.coord([params.dataIndex, hours]);
      const center = at(median)[0];
      const visible = points.filter((point) => point.density > 0.002);
      const right = visible.map((p) => [center + p.density * halfWidth, at(p.hours)[1]]);
      const left = visible.map((p) => [center - p.density * halfWidth, at(p.hours)[1]]).reverse();
      const top = at(q3)[1];
      return {
        type: "group",
        children: [
          {
            type: "polygon",
            shape: { points: [...right, ...left] },
            style: { fill: SERIES[0], opacity: 0.35, stroke: SERIES[0], lineWidth: 1.5 },
          },
          {
            type: "rect",
            shape: { x: center - 5, y: top, width: 10, height: at(q1)[1] - top, r: 2 },
            style: { fill: INK },
          },
          {
            type: "circle",
            shape: { cx: center, cy: at(median)[1], r: 4 },
            style: { fill: SURFACE, stroke: INK, lineWidth: 1.5 },
          },
        ],
      };
    };
    const hours = ports.flatMap((port) => port.points.filter((p) => p.density > 0.002).map((p) => p.hours));
    return {
      grid: { left: 76, right: 16, top: 12, bottom: 28 },
      tooltip: {
        ...TOOLTIP,
        trigger: "item",
        formatter: (item) => {
          const port = ports[(item as { dataIndex: number }).dataIndex];
          return tip(PORT_NAMES[port.port] ?? port.port, [
            ["Upper quartile", fmtHours(port.q3)],
            ["Median", fmtHours(port.median)],
            ["Lower quartile", fmtHours(port.q1)],
            ["Permits", fmtCount(port.permits)],
          ]);
        },
      },
      xAxis: { ...CATEGORY_AXIS, data: ports.map((port) => PORT_NAMES[port.port] ?? port.port) },
      yAxis: {
        type: "log",
        min: 10 ** Math.floor(Math.log10(Math.min(...hours))),
        max: 10 ** Math.ceil(Math.log10(Math.max(...hours))),
        ...valueAxis(fmtHours),
      },
      series: [
        { type: "custom", renderItem: renderViolin, data: ports.map((port, index) => [index, port.median]) },
      ],
    };
  }, [ports]);
  return (
    <ChartCard
      title="Clearance Time: Bole vs Modjo"
      description="Wider means more permits took that long. Logarithmic scale, because most are decided within seconds."
      table={{
        columns: ["Port", "Lower quartile", "Median", "Upper quartile", "Permits"],
        rows: ports.map((p) => [
          PORT_NAMES[p.port] ?? p.port,
          fmtHours(p.q1),
          fmtHours(p.median),
          fmtHours(p.q3),
          fmtCount(p.permits),
        ]),
      }}
    >
      <EChart option={option} height={380} label="Distribution of clearance time at two ports" />
    </ChartCard>
  );
}

export function HistogramChart({ distributions }: { distributions: Distributions }) {
  const [kind, setKind] = useState<"orders" | "freight">("orders");
  const histogram: Histogram = kind === "orders" ? distributions.orderSizeUsd : distributions.freightPct;
  const labels = useMemo(
    () =>
      histogram.bins.map((bin, index) => {
        if (kind === "orders") return `${fmtCompactUsd(bin.low)} – ${fmtCompactUsd(bin.high)}`;
        return index === histogram.bins.length - 1 ? `Over ${fmtPercent(bin.low)}` : `${bin.low} – ${fmtPercent(bin.high)}`;
      }),
    [histogram, kind]
  );
  const option = useMemo<EChartsOption>(
    () => ({
      grid: { left: 72, right: 16, top: 12, bottom: 28 },
      tooltip: {
        ...TOOLTIP,
        trigger: "axis",
        axisPointer: { type: "shadow" },
        formatter: (params) => {
          const index = (params as { dataIndex: number }[])[0].dataIndex;
          return tip(labels[index], [["Permits", fmtCount(histogram.bins[index].permits)]]);
        },
      },
      xAxis: {
        ...CATEGORY_AXIS,
        data: labels,
        axisLabel: {
          color: MUTED,
          // Four bins make one decade of the order-size scale.
          interval: (index: number) => index % (kind === "orders" ? 4 : 5) === 0,
          formatter: (_: string, index: number) =>
            kind === "orders" ? fmtCompactUsd(histogram.bins[index].low) : fmtPercent(histogram.bins[index].low),
        },
      },
      yAxis: { type: "value", ...valueAxis(fmtCount) },
      series: [
        {
          type: "bar",
          barCategoryGap: 2,
          itemStyle: { color: SERIES[0], borderRadius: [4, 4, 0, 0] },
          data: histogram.bins.map((bin) => bin.permits),
        },
      ],
    }),
    [histogram, kind, labels]
  );
  const excluded =
    histogram.excluded > 0
      ? ` ${fmtCount(histogram.excluded)} permits ${kind === "orders" ? "without a USD amount" : "that state no freight"} are left out.`
      : "";
  return (
    <ChartCard
      title={kind === "orders" ? "Order Size" : "Freight Share"}
      description={
        (kind === "orders"
          ? "Permits by USD amount. Each bin is about 1.8 times the one before."
          : "Freight as a percentage of the product subtotal.") + excluded
      }
      controls={
        <Segmented
          label="Distribution of"
          value={kind}
          options={{ orders: "Order size", freight: "Freight %" }}
          onChange={setKind}
        />
      }
      table={{
        columns: ["Range", "Permits"],
        rows: histogram.bins.map((bin, index) => [labels[index], fmtCount(bin.permits)]),
      }}
    >
      <EChart option={option} height={380} label="Histogram of permits" />
    </ChartCard>
  );
}
