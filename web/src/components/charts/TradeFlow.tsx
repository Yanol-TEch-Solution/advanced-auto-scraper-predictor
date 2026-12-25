"use client";

import type { EChartsOption } from "echarts";
import { X } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useMemo, useState } from "react";
import { ChartCard } from "@/components/charts/ChartCard";
import { EChart, type ChartClick } from "@/components/charts/EChart";
import { CHART_TEXT, INK, SERIES, sum, tip, TOOLTIP } from "@/components/charts/style";
import { Segmented } from "@/components/Segmented";
import { Button } from "@/components/ui/button";
import { fmtCompactUsd, fmtPercent, fmtUsd } from "@/lib/format";
import type { CountryFlow, Sankey } from "@/lib/types";

const LAYERS = ["Manufacturer country", "Supplier country", "Port", "Submodule"];
/** In the clear view no flow is drawn thinner than this, in pixels. */
const MIN_THICKNESS = 9;
const NODE_GAP = 20;
const NODE_WIDTH = 30;
const LEFT = 6;
/** Room for the names after the last column. */
const RIGHT = 170;

type SankeyLink = Sankey["links"][number];
type Selection = { kind: "node"; id: string } | { kind: "link"; source: string; target: string };

const layerOf = (nodeId: string) => Number(nodeId.split(":")[0]);

/** How tall the drawing is, and how much is added to every flow so that thin ones can be clicked. */
function measure(sankey: Sankey) {
  const layers = LAYERS.map((_, layer) => ({
    nodes: sankey.nodes.filter((node) => node.layer === layer).length,
    links: sankey.links.filter((link) => layerOf(link.source) === layer).length,
  }));
  const mostLinks = Math.max(1, ...layers.map((layer) => layer.links));
  const gaps = NODE_GAP * Math.max(1, ...layers.map((layer) => layer.nodes));
  const floor = mostLinks * MIN_THICKNESS;
  const height = Math.min(1700, Math.max(820, Math.round(floor * 1.7 + gaps)));
  const total = sum(sankey.links.filter((link) => layerOf(link.source) === 0).map((link) => link.amountUsd));
  // Solves: extra / (total + links * extra) * free height = MIN_THICKNESS
  const free = height - gaps;
  return { height, extra: (total * MIN_THICKNESS) / Math.max(free - floor, free * 0.2) };
}

function FlowList({
  title,
  links,
  end,
  total,
  labels,
  onSelect,
}: {
  title: string;
  links: SankeyLink[];
  end: "source" | "target" | "both";
  total: number;
  labels: Map<string, string>;
  onSelect: (selection: Selection) => void;
}) {
  if (links.length === 0) return null;
  return (
    <div>
      <h4 className="mb-1.5 text-sm font-bold">{title}</h4>
      <ul className="space-y-1">
        {links.map((link) => (
          <li key={`${link.source}|${link.target}`}>
            <button
              type="button"
              onClick={() => onSelect({ kind: "link", source: link.source, target: link.target })}
              className="flex w-full items-baseline justify-between gap-3 rounded-lg border px-3 py-2 text-left text-sm hover:bg-muted"
            >
              <span className="min-w-0 truncate">
                {end === "both"
                  ? `${labels.get(link.source)} → ${labels.get(link.target)}`
                  : labels.get(link[end])}
              </span>
              <span className="shrink-0 font-bold tabular-nums">
                {fmtCompactUsd(link.amountUsd)} · {fmtPercent((100 * link.amountUsd) / Math.max(1, total))}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function TradeFlow({ sankey, flows, country }: { sankey: Sankey; flows: CountryFlow[]; country: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [scale, setScale] = useState<"clear" | "true">("clear");
  const [selection, setSelection] = useState<Selection | null>(null);
  const labels = useMemo(() => new Map(sankey.nodes.map((node) => [node.id, node.label])), [sankey]);
  const { height, extra } = useMemo(() => measure(sankey), [sankey]);

  // After a filter change the selected flow may no longer exist.
  const exists =
    selection?.kind === "node"
      ? labels.has(selection.id)
      : sankey.links.some((link) => link.source === selection?.source && link.target === selection?.target);
  const selected = exists ? selection : null;

  const option = useMemo<EChartsOption>(() => {
    const isSelected = (link: SankeyLink) =>
      selected?.kind === "node"
        ? link.source === selected.id || link.target === selected.id
        : link.source === selected?.source && link.target === selected?.target;
    const nodeTotal = (id: string) =>
      Math.max(
        sum(sankey.links.filter((link) => link.source === id).map((link) => link.amountUsd)),
        sum(sankey.links.filter((link) => link.target === id).map((link) => link.amountUsd))
      );
    return {
      tooltip: {
        ...TOOLTIP,
        trigger: "item",
        formatter: (item) => {
          const { dataType, data } = item as unknown as {
            dataType: string;
            data: { source: string; target: string; id: string; amountUsd: number };
          };
          // The drawn size can be larger than the amount, so the amount always comes from the data.
          return dataType === "edge"
            ? tip(`${labels.get(data.source)} → ${labels.get(data.target)}`, [["Value", fmtUsd(data.amountUsd)]])
            : tip(labels.get(data.id) ?? "", [["Value", fmtUsd(nodeTotal(data.id))]]);
        },
      },
      series: [
        {
          type: "sankey",
          left: LEFT,
          right: RIGHT,
          top: 10,
          bottom: 10,
          nodeWidth: NODE_WIDTH,
          nodeGap: NODE_GAP,
          nodeAlign: "left",
          draggable: false, // a click must not turn into a drag
          layoutIterations: 64,
          emphasis: { focus: "trajectory", lineStyle: { opacity: 0.8 } },
          blur: { lineStyle: { opacity: 0.06 }, itemStyle: { opacity: 0.35 } },
          lineStyle: { color: "source", curveness: 0.5 },
          label: {
            color: INK,
            ...CHART_TEXT,
            fontSize: 16,
            fontWeight: 800,
            formatter: ({ name }) => labels.get(name) ?? name,
            width: 160,
            overflow: "truncate",
            textBorderColor: "#ffffff",
            textBorderWidth: 3,
          },
          data: sankey.nodes.map((node) => ({
            id: node.id,
            name: node.id,
            depth: node.layer,
            itemStyle: { color: SERIES[node.layer], borderWidth: 0 },
          })),
          links: sankey.links.map((link) => ({
            source: link.source,
            target: link.target,
            value: scale === "clear" ? link.amountUsd + extra : link.amountUsd,
            amountUsd: link.amountUsd,
            lineStyle: { opacity: !selected ? 0.42 : isSelected(link) ? 0.85 : 0.08 },
          })),
        },
      ],
    };
  }, [extra, labels, sankey, scale, selected]);

  const select = useCallback(({ dataType, data }: ChartClick) => {
    const { id, source, target } = data as { id: string; source: string; target: string };
    setSelection(dataType === "edge" ? { kind: "link", source, target } : { kind: "node", id });
  }, []);

  const showCountry = (code: string | null) => {
    const params = new URLSearchParams(searchParams);
    if (code) params.set("country", code);
    else params.delete("country");
    setSelection(null);
    router.push(`${pathname}?${params}`, { scroll: false });
  };

  const byValue = (links: SankeyLink[]) => [...links].sort((a, b) => b.amountUsd - a.amountUsd);
  const from = (id: string) => byValue(sankey.links.filter((link) => link.source === id));
  const into = (id: string) => byValue(sankey.links.filter((link) => link.target === id));
  const amount = (links: SankeyLink[]) => sum(links.map((link) => link.amountUsd));
  const firstLayer = byValue(sankey.links.filter((link) => layerOf(link.source) === 0));

  let details = (
    <FlowList
      title="Biggest flows"
      links={firstLayer.slice(0, 15)}
      end="both"
      total={amount(firstLayer)}
      labels={labels}
      onSelect={setSelection}
    />
  );
  let heading = "Click a flow or a block";
  let subheading = "Its amounts are shown here. Or start from this list.";
  if (selected?.kind === "node") {
    const [incoming, outgoing] = [into(selected.id), from(selected.id)];
    const total = Math.max(amount(incoming), amount(outgoing));
    const maker = layerOf(selected.id) === 0 && flows.find((flow) => flow.countryName === labels.get(selected.id));
    heading = labels.get(selected.id) ?? "";
    subheading = `${LAYERS[layerOf(selected.id)]} · ${fmtUsd(total)}`;
    details = (
      <>
        {maker && maker.countryCode !== country && (
          <Button type="button" size="sm" onClick={() => showCountry(maker.countryCode)}>
            Show only {maker.countryName}
          </Button>
        )}
        <FlowList title="Comes from" links={incoming} end="source" total={total} labels={labels} onSelect={setSelection} />
        <FlowList title="Goes to" links={outgoing} end="target" total={total} labels={labels} onSelect={setSelection} />
      </>
    );
  } else if (selected) {
    const { source, target } = selected;
    const value = amount(sankey.links.filter((link) => link.source === source && link.target === target));
    heading = `${labels.get(source)} → ${labels.get(target)}`;
    subheading = `${LAYERS[layerOf(source)]} to ${LAYERS[layerOf(target)].toLowerCase()} · ${fmtUsd(value)}`;
    details = (
      <>
        <dl className="space-y-2 text-sm">
          <div className="flex justify-between gap-3">
            <dt>Part of everything from {labels.get(source)}</dt>
            <dd className="font-bold tabular-nums">{fmtPercent((100 * value) / Math.max(1, amount(from(source))))}</dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt>Part of everything into {labels.get(target)}</dt>
            <dd className="font-bold tabular-nums">{fmtPercent((100 * value) / Math.max(1, amount(into(target))))}</dd>
          </div>
        </dl>
        <div className="flex flex-wrap gap-2">
          {[source, target].map((id) => (
            <Button key={id} type="button" variant="outline" size="sm" onClick={() => setSelection({ kind: "node", id })}>
              All of {labels.get(id)} ({LAYERS[layerOf(id)].toLowerCase()})
            </Button>
          ))}
        </div>
      </>
    );
  }

  return (
    <ChartCard
      title="Trade Flow"
      description={
        scale === "clear"
          ? "Point at a flow to follow it from end to end, click it for its amounts. Thin flows are drawn thicker than their share so they can be clicked; every amount shown is the real one."
          : "Point at a flow to follow it from end to end, click it for its amounts. Thickness is exactly in proportion to USD value."
      }
      controls={
        <Segmented
          label="Thickness of the flows"
          value={scale}
          options={{ clear: "Easy to click", true: "True to scale" }}
          onChange={setScale}
        />
      }
      table={{
        columns: ["From", "To", "Value"],
        rows: sankey.links.map((l) => [labels.get(l.source) ?? "", labels.get(l.target) ?? "", fmtUsd(l.amountUsd)]),
      }}
    >
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="min-w-0 overflow-x-auto">
          <div className="min-w-[900px]">
            <div className="relative mb-2 h-6 text-base font-bold">
              {LAYERS.map((layer, index) => (
                <span
                  key={layer}
                  className="absolute whitespace-nowrap"
                  style={{ left: `calc(${LEFT}px + ${index} * (100% - ${LEFT + RIGHT + NODE_WIDTH}px) / 3)` }}
                >
                  {layer}
                </span>
              ))}
            </div>
            <EChart
              option={option}
              height={height}
              label="Trade flow between countries, ports and submodules"
              onSelect={select}
            />
          </div>
        </div>
        <aside
          aria-live="polite"
          className="space-y-4 rounded-xl border bg-background p-4 xl:sticky xl:top-32 xl:max-h-[calc(100vh-9rem)] xl:overflow-y-auto"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-xl font-bold">{heading}</h3>
              <p className="text-sm text-muted-foreground">{subheading}</p>
            </div>
            {selected && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Clear the selection"
                onClick={() => setSelection(null)}
              >
                <X />
              </Button>
            )}
          </div>
          {details}
        </aside>
      </div>
    </ChartCard>
  );
}
