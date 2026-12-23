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
}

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

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const chart = echarts.init(container);
    chartRef.current = chart;
    const observer = new ResizeObserver(() => chart.resize());
    observer.observe(container);
    return () => {
      observer.disconnect();
      chart.dispose();
      chartRef.current = null;
    };
  }, []);

  useEffect(() => {
    const animation = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const fontFamily = containerRef.current ? getComputedStyle(containerRef.current).fontFamily : undefined;
    chartRef.current?.setOption({ animation, textStyle: { fontFamily }, ...option }, { notMerge: true });
  }, [option]);

  useEffect(() => {
    const chart = chartRef.current;
    if (!chart || !onSelect) return;
    const handler = (event: { name: string; dataIndex: number }) =>
      onSelect({ name: event.name, dataIndex: event.dataIndex });
    chart.on("click", handler);
    return () => {
      if (!chart.isDisposed()) chart.off("click", handler);
    };
  }, [onSelect]);

  return <div ref={containerRef} role="img" aria-label={label} style={{ height }} className="w-full" />;
}
