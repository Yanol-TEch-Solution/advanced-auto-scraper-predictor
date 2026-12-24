import { format } from "echarts/core";

/** Chart text is drawn on a canvas, so it does not follow the CSS. */
export const CHART_TEXT = { fontSize: 14, fontWeight: 700 as const };

/** Colour-blind-safe categorical order. Assign from the start and never cycle past the eighth. */
export const SERIES = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#ec4647"];
export const OTHER_COLOR = "#9c9c9c";
/** One hue, light to dark, for magnitudes. */
export const SEQUENTIAL = ["#cce3fd", "#9dc8f7", "#6aabf1", "#338ced", "#2370cd", "#1757ac", "#0e3d7e"];
export const NO_DATA = "#efefef";

export const INK = "#191919";
export const MUTED = "#404040";
export const GRID = "#e7e7e7";
export const AXIS = "#c2c2c2";
export const SURFACE = "#ffffff";

/** The two submodules keep their colour in every chart. */
export const SUBMODULE_COLORS: Record<string, string> = {
  Medicines: SERIES[0],
  "Medical Devices": SERIES[1],
};

export const TOOLTIP = {
  confine: true,
  borderColor: GRID,
  backgroundColor: SURFACE,
  textStyle: { color: INK, ...CHART_TEXT },
};

export const LEGEND = {
  top: 0,
  left: 0,
  type: "scroll" as const,
  icon: "roundRect",
  itemWidth: 10,
  itemHeight: 10,
  textStyle: { color: MUTED, ...CHART_TEXT },
};

export const CATEGORY_AXIS = {
  type: "category" as const,
  axisLine: { lineStyle: { color: AXIS } },
  axisTick: { show: false },
  axisLabel: { color: MUTED, ...CHART_TEXT },
};

export function valueAxis(format: (value: number) => string, name?: string) {
  return {
    axisLabel: { color: MUTED, ...CHART_TEXT, formatter: format, hideOverlap: true },
    splitLine: { lineStyle: { color: GRID } },
    axisLine: { show: false },
    axisTick: { show: false },
    ...(name && { name, nameTextStyle: { color: MUTED, ...CHART_TEXT }, nameGap: 32, nameLocation: "middle" as const }),
  };
}

/** Tooltip markup. Names come from the scraped data, so all text is escaped. */
export function tip(title: string, rows: [label: string, value: string, color?: string][]): string {
  const lines = rows.map(([label, value, color]) => {
    const dot = color
      ? `<span style="display:inline-block;width:8px;height:8px;border-radius:2px;margin-right:6px;background:${color}"></span>`
      : "";
    return `<div style="display:flex;justify-content:space-between;gap:16px"><span style="color:${MUTED}">${dot}${format.encodeHTML(label)}</span><b>${format.encodeHTML(value)}</b></div>`;
  });
  return `<div style="font-weight:900;font-size:15px;margin-bottom:4px;max-width:320px;white-space:normal">${format.encodeHTML(title)}</div>${lines.join("")}`;
}

export function sum(values: number[]): number {
  return values.reduce((total, value) => total + value, 0);
}

/** A colour bar for a heatmap or map, with the ends of the scale written next to it. */
export function colorScale(min: number, max: number, format: (value: number) => string) {
  return {
    min,
    max,
    orient: "horizontal" as const,
    left: "center",
    bottom: 0,
    itemWidth: 12,
    itemHeight: 160,
    inRange: { color: SEQUENTIAL },
    text: [format(max), format(min)],
    textStyle: { color: MUTED, ...CHART_TEXT },
  };
}

/** For USD values that span many orders of magnitude: plot log10(value), label dollars. */
export function logUsdScale(values: number[], format: (value: number) => string) {
  const logs = values.filter((value) => value > 0).map(Math.log10);
  const min = logs.length > 0 ? Math.floor(Math.min(...logs)) : 0;
  const max = logs.length > 0 ? Math.max(min + 1, Math.ceil(Math.max(...logs))) : 1;
  return colorScale(min, max, (value) => format(10 ** value));
}

/** Every month from first to last, so gaps in the data are drawn as gaps. */
export function monthRange(months: string[]): string[] {
  if (months.length === 0) return [];
  const sorted = [...months].sort();
  const range: string[] = [];
  const month = new Date(sorted[0]);
  const last = new Date(sorted[sorted.length - 1]);
  while (month <= last) {
    range.push(month.toISOString().slice(0, 10));
    month.setUTCMonth(month.getUTCMonth() + 1);
  }
  return range;
}
