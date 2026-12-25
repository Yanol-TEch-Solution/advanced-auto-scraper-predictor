"use client";

import {
  BarChart,
  BoxplotChart,
  CandlestickChart,
  CustomChart,
  FunnelChart,
  HeatmapChart,
  LineChart,
  MapChart,
  PieChart,
  RadarChart,
  SankeyChart,
  ScatterChart,
  SunburstChart,
  TreemapChart,
} from "echarts/charts";
import {
  DataZoomComponent,
  GeoComponent,
  GridComponent,
  LegendComponent,
  MarkLineComponent,
  RadarComponent,
  TitleComponent,
  TooltipComponent,
  VisualMapComponent,
} from "echarts/components";
import * as echarts from "echarts/core";
import { CanvasRenderer } from "echarts/renderers";
import type { EChartsOption } from "echarts";
import { useEffect, useRef } from "react";
import { CHART_TEXT } from "@/components/charts/style";

echarts.use([
  BarChart,
  BoxplotChart,
  CandlestickChart,
  CustomChart,
  FunnelChart,
  HeatmapChart,
  LineChart,
  MapChart,
  PieChart,
  RadarChart,
  SankeyChart,
  ScatterChart,
  SunburstChart,
  TreemapChart,
  DataZoomComponent,
  GeoComponent,
  GridComponent,
  LegendComponent,
  MarkLineComponent,
  RadarComponent,
  TitleComponent,
  TooltipComponent,
  VisualMapComponent,
  CanvasRenderer,
]);

export interface ChartClick {
  name: string;
  dataIndex: number;
  /** "node" or "edge" in a flow chart. */
  dataType?: string;
  /** The item as it was given to the series. */
  data?: unknown;
}

/** False while the page hides the chart, for example when new filters are loading. */
const hasSize = (element: HTMLElement) => element.clientWidth > 0 && element.clientHeight > 0;

export function EChart({
  option,
  height,
  label,
  onSelect,
}: {
  option: EChartsOption;
  height: number;
  /** What a screen reader announces. The figures themselves are in the card's table view. */
  label: string;
  onSelect?: (click: ChartClick) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<echarts.ECharts | null>(null);
  const pendingOptionRef = useRef<EChartsOption | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const chart = echarts.init(container);
    chartRef.current = chart;
    // At zero size the map and the sankey have no scale, and ECharts throws on both.
    const observer = new ResizeObserver(() => {
      if (!hasSize(container)) return;
      chart.resize();
      if (pendingOptionRef.current) chart.setOption(pendingOptionRef.current, { notMerge: true });
      pendingOptionRef.current = null;
    });
    observer.observe(container);
    return () => {
      observer.disconnect();
      // ECharts paints heatmaps over several frames, and a frame left over after dispose() throws.
      // Painting an empty chart cancels it.
      const canvas = chart.getZr();
      canvas.clear();
      canvas.refreshImmediately();
      chart.dispose();
      chartRef.current = null;
    };
  }, []);

  useEffect(() => {
    const animation = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const container = containerRef.current;
    if (!container) return;
    const { fontFamily } = getComputedStyle(container);
    const full = { animation, textStyle: { fontFamily, ...CHART_TEXT }, ...option };
    if (hasSize(container)) chartRef.current?.setOption(full, { notMerge: true });
    pendingOptionRef.current = hasSize(container) ? null : full;
  }, [option]);

  useEffect(() => {
    const chart = chartRef.current;
    if (!chart || !onSelect) return;
    const handler = ({ name, dataIndex, dataType, data }: ChartClick) =>
      onSelect({ name, dataIndex, dataType, data });
    chart.on("click", handler);
    return () => {
      if (!chart.isDisposed()) chart.off("click", handler);
    };
  }, [onSelect]);

  return <div ref={containerRef} role="img" aria-label={label} style={{ height }} className="w-full" />;
}
