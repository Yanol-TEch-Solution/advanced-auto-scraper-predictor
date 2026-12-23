"use client";

import type { EChartsOption } from "echarts";
import { registerMap } from "echarts/core";
import dynamic from "next/dynamic";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ChartCard } from "@/components/charts/ChartCard";
import { EChart, type ChartClick } from "@/components/charts/EChart";
import {
  CATEGORY_AXIS,
  INK,
  logUsdScale,
  MUTED,
  NO_DATA,
  SERIES,
  SURFACE,
  tip,
  TOOLTIP,
} from "@/components/charts/style";
import { COUNTRIES } from "@/lib/countries";
import { fmtCompactUsd, fmtCount, fmtPercent, fmtUsd } from "@/lib/format";
import type { BrokerMatrix, CountryFlow, Sankey } from "@/lib/types";

const CHART_HEIGHT = 440;
const WORLD_MAP = "world";

const Globe = dynamic(() => import("@/components/charts/Globe"), {
  ssr: false,
  loading: () => <div style={{ height: CHART_HEIGHT }} className="animate-pulse rounded-lg bg-muted" />,
});

const flowTable = (flows: CountryFlow[]) => ({
  columns: ["Country", "Value", "Through brokers", "Line items"],
  rows: flows.map((f) => [f.countryName, fmtUsd(f.amountUsd), fmtUsd(f.brokerAmountUsd), fmtCount(f.lineItems)]),
});

export function SupplyGlobe({ flows }: { flows: CountryFlow[] }) {
  return (
    <ChartCard
      title="Supply Routes to Ethiopia"
      description="Arcs start in the manufacturer's country; a thicker arc is more USD value. Drag to turn the globe."
      table={flowTable(flows)}
    >
      <Globe flows={flows} height={CHART_HEIGHT} />
    </ChartCard>
  );
}

/** Russia and Fiji cross the 180° line. Without this their outlines are drawn back across the whole map. */
function unwrapRing(ring: number[][]): number[][] {
  let shift = 0;
  return ring.map(([lng, lat], index) => {
    if (index > 0) {
      const step = lng - ring[index - 1][0];
      if (step > 180) shift -= 360;
      if (step < -180) shift += 360;
    }
    return [lng + shift, lat];
  });
}

function unwrap(geometry: GeoJSON.Geometry): GeoJSON.Geometry {
  if (geometry.type === "Polygon") return { ...geometry, coordinates: geometry.coordinates.map(unwrapRing) };
  if (geometry.type === "MultiPolygon") {
    return { ...geometry, coordinates: geometry.coordinates.map((polygon) => polygon.map(unwrapRing)) };
  }
  return geometry;
}

let mapLoading: Promise<void> | undefined;

function loadWorldMap(): Promise<void> {
  mapLoading ??= Promise.all([import("topojson-client"), import("world-atlas/countries-50m.json")]).then(
    ([{ feature }, { default: atlas }]) => {
      const codeById = new Map(Object.entries(COUNTRIES).map(([code, [id]]) => [id, code]));
      const topology = atlas as unknown as Parameters<typeof feature>[0];
      const world = feature(topology, topology.objects.countries);
      if (world.type !== "FeatureCollection") throw new Error("Unexpected world atlas format");
      const features = world.features
        .filter((f) => f.properties?.name !== "Antarctica")
        .map((f) => ({
          ...f,
          geometry: unwrap(f.geometry),
          properties: { name: codeById.get(String(f.id)) ?? String(f.properties?.name) },
        }));
      registerMap(WORLD_MAP, { type: "FeatureCollection", features } as Parameters<typeof registerMap>[1]);
    }
  );
  return mapLoading;
}

export function WorldMap({ flows, selected }: { flows: CountryFlow[]; selected: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [isReady, setIsReady] = useState(false);

  useEffect(() => {
    let isMounted = true;
    void loadWorldMap().then(() => isMounted && setIsReady(true));
    return () => {
      isMounted = false;
    };
  }, []);

  const option = useMemo<EChartsOption>(() => {
    const byCode = new Map(flows.map((flow) => [flow.countryCode, flow]));
    return {
      tooltip: {
        ...TOOLTIP,
        trigger: "item",
        formatter: (item) => {
          const flow = byCode.get((item as { name: string }).name);
          if (!flow) return "";
          return tip(flow.countryName, [
            ["Value", fmtUsd(flow.amountUsd)],
            ["Through brokers", fmtUsd(flow.brokerAmountUsd)],
            ["Line items", fmtCount(flow.lineItems)],
          ]);
        },
      },
      visualMap: logUsdScale(flows.map((flow) => flow.amountUsd), fmtCompactUsd),
      series: [
        {
          type: "map",
          map: WORLD_MAP,
          top: 0,
          bottom: 48,
          left: 0,
          right: 0,
          selectedMode: false,
          itemStyle: { areaColor: NO_DATA, borderColor: SURFACE, borderWidth: 0.6 },
          emphasis: { label: { show: false }, itemStyle: { areaColor: undefined, borderColor: INK, borderWidth: 1 } },
          data: flows
            .filter((flow) => flow.amountUsd > 0)
            .map((flow) => ({
              name: flow.countryCode,
              value: Math.log10(flow.amountUsd),
              ...(flow.countryCode === selected && { itemStyle: { borderColor: SERIES[1], borderWidth: 2.5 } }),
            })),
        },
      ],
    };
  }, [flows, selected]);

  const toggleCountry = useCallback(
    ({ name }: ChartClick) => {
      if (!flows.some((flow) => flow.countryCode === name)) return;
      const params = new URLSearchParams(searchParams);
      if (name === selected) params.delete("country");
      else params.set("country", name);
      router.push(`${pathname}?${params}`, { scroll: false });
    },
    [flows, pathname, router, searchParams, selected]
  );

  return (
    <ChartCard
      title="Value by Manufacturer Country"
      description="Click a country to filter by it, here and on the other analytics pages. Click it again to clear."
      table={flowTable(flows)}
    >
      {isReady ? (
        <EChart option={option} height={CHART_HEIGHT} label="World map of USD value" onSelect={toggleCountry} />
      ) : (
        <div style={{ height: CHART_HEIGHT }} className="animate-pulse rounded-lg bg-muted" />
      )}
    </ChartCard>
  );
}

const LAYERS = ["Manufacturer country", "Supplier country", "Port", "Submodule"];

export function SankeyChart({ sankey }: { sankey: Sankey }) {
  const option = useMemo<EChartsOption>(() => {
    const labels = new Map(sankey.nodes.map((node) => [node.id, node.label]));
    return {
      tooltip: {
        ...TOOLTIP,
        trigger: "item",
        formatter: (item) => {
          const { dataType, data, value } = item as unknown as {
            dataType: string;
            data: { source: string; target: string; id: string };
            value: number;
          };
          const title =
            dataType === "edge"
              ? `${labels.get(data.source)} → ${labels.get(data.target)}`
              : (labels.get(data.id) ?? "");
          return tip(title, [["Value", fmtUsd(value)]]);
        },
      },
      series: [
        {
          type: "sankey",
          left: 4,
          right: 130,
          top: 8,
          bottom: 8,
          nodeWidth: 12,
          nodeGap: 9,
          nodeAlign: "left",
          layoutIterations: 64,
          emphasis: { focus: "adjacency" },
          lineStyle: { color: "source", opacity: 0.28, curveness: 0.5 },
          label: { color: INK, formatter: ({ name }) => labels.get(name) ?? name, width: 120, overflow: "truncate" },
          data: sankey.nodes.map((node) => ({
            id: node.id,
            name: node.id,
            depth: node.layer,
            itemStyle: { color: SERIES[node.layer], borderWidth: 0 },
          })),
          links: sankey.links.map((link) => ({ source: link.source, target: link.target, value: link.amountUsd })),
        },
      ],
    };
  }, [sankey]);
  const labels = new Map(sankey.nodes.map((node) => [node.id, node.label]));
  return (
    <ChartCard
      title="Trade Flow"
      description={`From left to right: ${LAYERS.join(" → ")}.`}
      table={{
        columns: ["From", "To", "Value"],
        rows: sankey.links.map((l) => [labels.get(l.source) ?? "", labels.get(l.target) ?? "", fmtUsd(l.amountUsd)]),
      }}
    >
      <EChart option={option} height={520} label="Trade flow between countries, ports and submodules" />
    </ChartCard>
  );
}

export function BrokerChart({ brokers }: { brokers: BrokerMatrix }) {
  const total = brokers.directUsd + brokers.brokerUsd + brokers.unknownUsd;
  const option = useMemo<EChartsOption>(() => {
    const byValue = (pick: (cell: BrokerMatrix["cells"][number]) => string) => {
      const totals = new Map<string, number>();
      for (const cell of brokers.cells) totals.set(pick(cell), (totals.get(pick(cell)) ?? 0) + cell.amountUsd);
      return [...totals.keys()].sort((a, b) => (totals.get(b) ?? 0) - (totals.get(a) ?? 0));
    };
    const makers = byValue((cell) => cell.manufacturerCountry);
    const suppliers = byValue((cell) => cell.supplierCountry);
    const cells = brokers.cells.filter((cell) => cell.amountUsd > 0);
    return {
      grid: { left: 120, right: 8, top: 8, bottom: 130 },
      tooltip: {
        ...TOOLTIP,
        trigger: "item",
        formatter: (item) => {
          const cell = cells[(item as { dataIndex: number }).dataIndex];
          const isDirect = cell.manufacturerCountry === cell.supplierCountry;
          return tip(`Made in ${cell.manufacturerCountry}, sold from ${cell.supplierCountry}`, [
            ["Route", isDirect ? "Direct" : "Broker"],
            ["Value", fmtUsd(cell.amountUsd)],
            ["Line items", fmtCount(cell.lineItems)],
          ]);
        },
      },
      visualMap: logUsdScale(cells.map((cell) => cell.amountUsd), fmtCompactUsd),
      xAxis: {
        ...CATEGORY_AXIS,
        data: suppliers,
        name: "Supplier country",
        nameLocation: "middle",
        nameGap: 76,
        nameTextStyle: { color: MUTED },
        axisLabel: { color: MUTED, rotate: 40, interval: 0 },
      },
      yAxis: { ...CATEGORY_AXIS, inverse: true, data: makers, axisLabel: { color: MUTED, interval: 0 } },
      series: [
        {
          type: "heatmap",
          itemStyle: { borderColor: SURFACE, borderWidth: 2, borderRadius: 3 },
          data: cells.map((cell) => ({
            value: [
              suppliers.indexOf(cell.supplierCountry),
              makers.indexOf(cell.manufacturerCountry),
              Math.log10(cell.amountUsd),
            ],
          })),
        },
      ],
    };
  }, [brokers]);
  const share = (value: number) => fmtPercent((100 * value) / Math.max(1, total));
  return (
    <ChartCard
      title="Direct vs Broker Supply"
      description="Rows are where goods are made, columns where they are sold from. A different country means a broker."
      table={{
        columns: ["Made in", "Sold from", "Route", "Value", "Line items"],
        rows: brokers.cells.map((c) => [
          c.manufacturerCountry,
          c.supplierCountry,
          c.manufacturerCountry === c.supplierCountry ? "Direct" : "Broker",
          fmtUsd(c.amountUsd),
          fmtCount(c.lineItems),
        ]),
      }}
    >
      <dl className="mb-4 grid grid-cols-3 gap-3 text-xs">
        {(
          [
            ["Direct from the maker's country", brokers.directUsd],
            ["Through another country", brokers.brokerUsd],
            ["Origin unknown", brokers.unknownUsd],
          ] as const
        ).map(([label, value]) => (
          <div key={label}>
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="text-base font-semibold">
              {fmtCompactUsd(value)} <span className="text-xs font-normal text-muted-foreground">{share(value)}</span>
            </dd>
          </div>
        ))}
      </dl>
      <EChart option={option} height={452} label="USD value by manufacturer and supplier country" />
    </ChartCard>
  );
}
