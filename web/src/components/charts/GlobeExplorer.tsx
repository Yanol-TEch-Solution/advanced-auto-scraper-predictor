"use client";

import { Pause, Play, Table2, X } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState, useSyncExternalStore, type CSSProperties } from "react";
import { flowTable } from "@/components/charts/geography";
import { sum } from "@/components/charts/style";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { fmtCompactUsd, fmtCount, fmtPercent, fmtUsd } from "@/lib/format";
import type { CountryFlow } from "@/lib/types";

const Globe = dynamic(() => import("@/components/charts/Globe"), {
  ssr: false,
  loading: () => <p className="absolute inset-0 grid place-items-center text-lg text-white">Loading the globe…</p>,
});

/** Width of the country list in pixels. */
const LIST_WIDTH = 352;

function CountryDetails({ flow, share, onClose }: { flow: CountryFlow; share: number; onClose: () => void }) {
  const searchParams = useSearchParams();
  const withCountry = (path: string) => {
    const params = new URLSearchParams(searchParams);
    params.set("country", flow.countryCode);
    return `${path}?${params}`;
  };
  const figures = [
    ["Value", fmtUsd(flow.amountUsd)],
    ["Share of all value", fmtPercent(share)],
    ["Through brokers", fmtUsd(flow.brokerAmountUsd)],
    ["Line items", fmtCount(flow.lineItems)],
  ];
  return (
    <section aria-label={`Details of ${flow.countryName}`} className="space-y-3 rounded-lg bg-white p-4 text-neutral-900">
      <div className="flex items-start justify-between gap-2">
        <h3 className="text-xl font-bold">{flow.countryName} → Ethiopia</h3>
        <Button type="button" variant="ghost" size="icon" aria-label="Close the details" onClick={onClose}>
          <X />
        </Button>
      </div>
      <dl className="space-y-1.5 text-sm">
        {figures.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-3">
            <dt>{label}</dt>
            <dd className="font-bold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      <div className="flex flex-wrap gap-2">
        <Link href={withCountry("/tradeflow")} className={buttonVariants({ size: "sm" })}>
          Trade flow
        </Link>
        <Link href={withCountry("/analytics/overview")} className={buttonVariants({ variant: "outline", size: "sm" })}>
          Overview
        </Link>
        <Link href={withCountry("/analytics/trends")} className={buttonVariants({ variant: "outline", size: "sm" })}>
          Trends
        </Link>
      </div>
    </section>
  );
}

function RouteTable({ flows }: { flows: CountryFlow[] }) {
  const { columns, rows } = flowTable(flows);
  return (
    <Card id="route-table" className="scroll-mt-32">
      <CardHeader>
        <CardTitle>
          <h2>All routes as a table</h2>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader className="bg-muted">
            <TableRow>
              {columns.map((column) => (
                <TableHead key={column}>{column}</TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row[0]}>
                {row.map((cell, index) => (
                  <TableCell key={index} className="tabular-nums">
                    {cell}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

function subscribeToMotion(onChange: () => void) {
  const query = window.matchMedia(REDUCED_MOTION);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

/** The globe over the whole window, with every route in a list that does the same as clicking its arc. */
export function GlobeExplorer({ flows, country }: { flows: CountryFlow[]; country: string }) {
  const [selected, setSelected] = useState<string | null>(country || null);
  const [hovered, setHovered] = useState<string | null>(null);
  // Moves by default, unless the visitor's system asks for less motion. The button overrides both.
  const [choice, setChoice] = useState<boolean | null>(null);
  const isReduced = useSyncExternalStore(
    subscribeToMotion,
    () => window.matchMedia(REDUCED_MOTION).matches,
    () => false
  );
  const isMoving = choice ?? !isReduced;
  const total = Math.max(1, sum(flows.map((flow) => flow.amountUsd)));
  const largest = Math.max(1, ...flows.map((flow) => flow.amountUsd));
  const details = flows.find((flow) => flow.countryCode === selected);

  if (flows.length === 0) {
    return <p className="py-24 text-center text-lg text-muted-foreground">No data for these filters.</p>;
  }
  return (
    <>
      <div className="relative flex flex-col overflow-hidden rounded-xl bg-[#0b1220] lg:block">
        <div className="absolute top-3 left-3 z-10 flex gap-2">
          <Button type="button" variant="secondary" onClick={() => setChoice(!isMoving)}>
            {isMoving ? <Pause /> : <Play />} {isMoving ? "Pause" : "Play"}
          </Button>
          <a href="#route-table" className={buttonVariants({ variant: "secondary" })}>
            <Table2 /> Table
          </a>
        </div>
        <p className="pointer-events-none absolute bottom-3 left-4 z-10 hidden max-w-xs text-sm text-white lg:block">
          A thicker route is more USD value. Point at a route to see it, click it for details. Drag to turn, scroll to
          zoom.
        </p>
        <div className="relative h-[70vh] min-h-[480px] lg:h-[calc(100vh-14.5rem)] lg:min-h-[640px]">
          <Globe
            flows={flows}
            selected={selected}
            hovered={hovered}
            isMoving={isMoving}
            offsetX={-LIST_WIDTH / 2}
            onSelect={setSelected}
            onHover={setHovered}
          />
        </div>
        <aside
          style={{ "--list-width": `${LIST_WIDTH}px` } as CSSProperties}
          className="lg:w-(--list-width) flex max-h-[600px] flex-col gap-3 p-3 text-white lg:absolute lg:inset-y-3 lg:right-3 lg:max-h-none lg:rounded-xl lg:bg-[#0b1220]/80 lg:backdrop-blur">
          {details && (
            <CountryDetails
              flow={details}
              share={(100 * details.amountUsd) / total}
              onClose={() => setSelected(null)}
            />
          )}
          <h3 className="px-1 text-base font-bold">{fmtCount(flows.length)} countries by value</h3>
          <ol className="min-h-0 flex-1 space-y-1 overflow-y-auto pr-1">
            {flows.map((flow, index) => {
              const isActive = flow.countryCode === (hovered ?? selected);
              return (
                <li key={flow.countryCode}>
                  <button
                    type="button"
                    aria-pressed={flow.countryCode === selected}
                    onClick={() => setSelected(flow.countryCode === selected ? null : flow.countryCode)}
                    onMouseEnter={() => setHovered(flow.countryCode)}
                    onMouseLeave={() => setHovered(null)}
                    className={`w-full rounded-lg px-3 py-2 text-left text-sm transition-colors ${
                      isActive ? "bg-white/25" : "hover:bg-white/15"
                    }`}
                  >
                    <span className="flex justify-between gap-3">
                      <span className="truncate">
                        {index + 1}. {flow.countryName}
                      </span>
                      <span className="font-bold tabular-nums">{fmtCompactUsd(flow.amountUsd)}</span>
                    </span>
                    <span className="mt-1.5 block h-1.5 rounded-full bg-white/15">
                      <span
                        className="block h-full rounded-full bg-[#f47230]"
                        style={{ width: `${Math.max(1, (100 * flow.amountUsd) / largest)}%` }}
                      />
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </aside>
      </div>
      <RouteTable flows={flows} />
    </>
  );
}
