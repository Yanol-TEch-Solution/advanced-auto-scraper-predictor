import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { getMeAction } from "@/actions/auth.actions";
import { getCatalogNamesAction, getCatalogReportAction } from "@/actions/catalog.actions";
import { AnalyticsPage } from "@/components/analytics/AnalyticsPage";
import { CatalogTrend } from "@/components/catalog/CatalogTrend";
import { NamePicker, SelectedNames } from "@/components/catalog/NamePicker";
import { EntityLink } from "@/components/EntityLink";
import { Failure } from "@/components/Failure";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { fmtCompactUsd, fmtCount, fmtDate, fmtMonth, fmtPack, fmtPercent, fmtPrice, fmtUsd } from "@/lib/format";
import { requireSession } from "@/lib/require-session";
import { hasRole, type CatalogRank, type CatalogReport, type EntityKind, type NameKind } from "@/lib/types";
import { parseCatalogQuery, type CatalogQuery } from "@/lib/validators/catalog";
import type { SearchParams } from "@/lib/validators/search-params";

const EMPTY = "—";

function Panel({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h3>{title}</h3>
        </CardTitle>
        {note && <CardDescription className="text-xs">{note}</CardDescription>}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

/** Names in full, with their value and permits. Long product names would not fit beside a chart axis. */
function Ranking({
  title,
  rows,
  count,
  total,
  href,
}: {
  title: string;
  rows: CatalogRank[];
  /** How many exist, when the list shows only the largest. */
  count?: number;
  total: number;
  href?: (row: CatalogRank) => string;
}) {
  const largest = Math.max(1, ...rows.map((row) => row.amountUsd));
  const note = count && count > rows.length ? `The ${rows.length} largest of ${fmtCount(count)}` : undefined;
  return (
    <Panel title={title} note={note}>
      {rows.length === 0 ? (
        <p className="py-6 text-center text-muted-foreground">Nothing recorded.</p>
      ) : (
        <ol className="space-y-3">
          {rows.map((row) => (
            <li key={row.key} className="text-sm">
              <div className="flex items-start justify-between gap-3">
                <span className="min-w-0 font-bold break-words">
                  {href ? (
                    <Link href={href(row)} prefetch={false} className="underline-offset-4 hover:underline">
                      {row.name}
                    </Link>
                  ) : (
                    row.name
                  )}
                </span>
                <span className="shrink-0 text-right font-bold tabular-nums">
                  {fmtCompactUsd(row.amountUsd)}
                  <span className="block text-xs text-muted-foreground">
                    {fmtPercent((100 * row.amountUsd) / Math.max(1, total))} · {fmtCount(row.permits)} permits
                  </span>
                </span>
              </div>
              <div className="mt-1 h-2 rounded-full bg-muted">
                <div
                  className="h-full rounded-full bg-[#257de0]"
                  style={{ width: `${(100 * row.amountUsd) / largest}%` }}
                />
              </div>
            </li>
          ))}
        </ol>
      )}
    </Panel>
  );
}

function Tiles({ totals }: { totals: CatalogReport["totals"] }) {
  const period = totals.firstMonth ? `${fmtMonth(totals.firstMonth)} to ${fmtMonth(totals.lastMonth)}` : "No decision date";
  const tiles: [string, string, string?][] = [
    [
      "USD value",
      fmtUsd(totals.amountUsd),
      totals.otherCurrencyLines > 0
        ? `${fmtCount(totals.otherCurrencyLines)} lines in another currency are not in this value`
        : "Every line is priced in USD",
    ],
    ["Permits", fmtCount(totals.permits), `${fmtCount(totals.lineItems)} permit lines`],
    ["Generic names", fmtCount(totals.names), `${fmtCount(totals.brands)} brand names`],
    ["Importers", fmtCount(totals.agents), `${fmtCount(totals.suppliers)} suppliers`],
    ["Manufacturers", fmtCount(totals.manufacturers), `in ${fmtCount(totals.countries)} countries`],
    ["Period", period],
  ];
  return (
    <dl className="grid gap-4 sm:grid-cols-2 2xl:grid-cols-3">
      {tiles.map(([label, value, note]) => (
        <div key={label} className="rounded-xl bg-card p-5 ring-1 ring-foreground/10">
          <dt className="text-sm text-muted-foreground">{label}</dt>
          <dd className="text-2xl font-bold tracking-tight tabular-nums">{value}</dd>
          {note && <dd className="text-xs text-muted-foreground">{note}</dd>}
        </div>
      ))}
    </dl>
  );
}

function Prices({ rows, canOpenEntities }: { rows: CatalogReport["prices"]; canOpenEntities: boolean }) {
  return (
    <Panel
      title="Unit Prices"
      note={`Prices as stated on the permits, in USD.${rows.length === 50 ? " The 50 products with the most prices." : ""}`}
    >
      {rows.length === 0 ? (
        <p className="py-6 text-center text-muted-foreground">No USD unit price is recorded.</p>
      ) : (
        <Table>
          <TableHeader className="bg-muted">
            <TableRow>
              {["Product", "Form and strength", "Pack", "Prices", "Lowest", "Middle", "Highest", "Latest"].map((name) => (
                <TableHead key={name}>{name}</TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={`${row.productId}|${row.packSize}|${row.packUnit}`}>
                <TableCell className="min-w-56 whitespace-normal">
                  <div className="font-bold">
                    <EntityLink kind="products" id={canOpenEntities ? row.productId : null}>
                      {row.brand ?? row.name}
                    </EntityLink>
                  </div>
                  <div className="text-xs text-muted-foreground">{row.name}</div>
                </TableCell>
                <TableCell className="whitespace-normal">
                  {[row.dosageForm, row.strength, row.dosageUnit].filter(Boolean).join(" ") || EMPTY}
                </TableCell>
                <TableCell>{fmtPack(row.packSize, row.packUnit)}</TableCell>
                <TableCell className="tabular-nums">{fmtCount(row.prices)}</TableCell>
                <TableCell className="tabular-nums">{fmtPrice(row.low)}</TableCell>
                <TableCell className="font-bold tabular-nums">{fmtPrice(row.median)}</TableCell>
                <TableCell className="tabular-nums">{fmtPrice(row.high)}</TableCell>
                <TableCell className="tabular-nums">
                  {fmtPrice(row.last)}
                  <div className="text-xs text-muted-foreground">{fmtMonth(row.lastMonth)}</div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </Panel>
  );
}

function LatestPermits({ rows }: { rows: CatalogReport["permits"] }) {
  return (
    <Panel title="Latest Permit Lines" note="The 50 most recent. Open a permit for its full record.">
      <Table>
        <TableHeader className="bg-muted">
          <TableRow>
            {["Permit", "Decided", "Product", "Quantity", "Unit price", "Importer", "Supplier", "Manufacturer"].map((name) => (
              <TableHead key={name}>{name}</TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row, index) => (
            <TableRow key={index}>
              <TableCell>
                <Link
                  href={`/permits/${row.permitId}`}
                  prefetch={false}
                  className="font-bold underline underline-offset-4"
                >
                  {row.importPermitNumber ?? `#${row.permitId}`}
                </Link>
              </TableCell>
              <TableCell>{fmtDate(row.decidedAt)}</TableCell>
              <TableCell className="min-w-56 whitespace-normal">
                <div className="font-bold">{row.brand ?? row.name}</div>
                <div className="text-xs text-muted-foreground">{row.name}</div>
              </TableCell>
              <TableCell className="tabular-nums">{fmtCount(row.quantity)}</TableCell>
              <TableCell className="tabular-nums">
                {row.unitPrice === null ? EMPTY : `${fmtPrice(row.unitPrice).replace("$", "")} ${row.currency ?? ""}`}
              </TableCell>
              <TableCell className="min-w-48 whitespace-normal">{row.agent ?? EMPTY}</TableCell>
              <TableCell className="min-w-48 whitespace-normal">{row.supplier ?? EMPTY}</TableCell>
              <TableCell className="min-w-48 whitespace-normal">{row.manufacturer ?? EMPTY}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Panel>
  );
}

async function Names({ query, noun }: { query: CatalogQuery; noun: string }) {
  const result = requireSession(await getCatalogNamesAction(query));
  return result.ok ? <NamePicker noun={noun} names={result.data} query={query} /> : <Failure error={result.error} />;
}

async function Report({ query, noun, path }: { query: CatalogQuery; noun: string; path: string }) {
  const [result, me] = await Promise.all([getCatalogReportAction(query), getMeAction()]);
  requireSession(result);
  if (!result.ok) return <Failure error={result.error} />;
  const report = result.data;
  const { totals } = report;
  const canOpenEntities = me.ok && hasRole(me.data.role, "ANALYST");
  if (totals.lineItems === 0) {
    return (
      <div className="space-y-4">
        <SelectedNames selected={report.selected} noun={noun} />
        <p className="rounded-xl border bg-card py-20 text-center text-lg">
          No permit in this period has these names. Try “All years”.
        </p>
      </div>
    );
  }

  /** Opens the report of one name, keeping the dates and the country. */
  const byName = (kind: NameKind) => (row: CatalogRank) => {
    const params = new URLSearchParams({ from: query.from });
    if (query.to) params.set("to", query.to);
    if (query.country) params.set("country", query.country);
    params.set("kind", kind);
    params.set(kind, row.key);
    return `${path}?${params}`;
  };
  const toProfile = (kind: EntityKind) =>
    canOpenEntities ? (row: CatalogRank) => `/entities/${kind}/${row.key}` : undefined;
  const usd = totals.amountUsd;

  return (
    <div className="min-w-0 space-y-6">
      <SelectedNames selected={report.selected} noun={noun} />
      <Tiles totals={totals} />
      {report.trend.length > 0 && <CatalogTrend trend={report.trend} />}
      <div className="gap-6 *:mb-6 *:break-inside-avoid lg:columns-2">
        <Ranking title="Generic Names" rows={report.names} count={totals.names} total={usd} href={byName("generic")} />
        <Ranking title="Brand Names" rows={report.brands} count={totals.brands} total={usd} href={byName("brand")} />
        <Ranking title="Importers" rows={report.agents} count={totals.agents} total={usd} href={toProfile("agents")} />
        <Ranking
          title="Suppliers"
          rows={report.suppliers}
          count={totals.suppliers}
          total={usd}
          href={toProfile("suppliers")}
        />
        <Ranking
          title="Manufacturers"
          rows={report.manufacturers}
          count={totals.manufacturers}
          total={usd}
          href={toProfile("manufacturers")}
        />
        <Ranking title="Made In" rows={report.countries} count={totals.countries} total={usd} />
        {report.forms.length > 0 && <Ranking title="Dosage Forms" rows={report.forms} total={usd} />}
        <Ranking title="Ports of Entry" rows={report.ports} total={usd} />
      </div>
      <Prices rows={report.prices} canOpenEntities={canOpenEntities} />
      <LatestPermits rows={report.permits} />
    </div>
  );
}

/** One page for medicines and one for medical devices: a searchable list of names and a report of the chosen ones. */
export async function CatalogPage({
  title,
  noun,
  path,
  submodule,
  searchParams,
}: {
  title: string;
  noun: string;
  path: string;
  submodule: "MDCN" | "MD";
  searchParams: Promise<SearchParams>;
}) {
  const query = parseCatalogQuery(await searchParams, submodule);
  const { from, to, country } = query;
  return (
    <AnalyticsPage title={title} filters={{ from, to, country, submodule }} isWide hasFixedType>
      <div className="grid items-start gap-6 xl:grid-cols-[27rem_minmax(0,1fr)]">
        <Suspense fallback={<div className="h-96 animate-pulse rounded-xl bg-muted" />}>
          <Names query={query} noun={noun} />
        </Suspense>
        <Suspense fallback={<div className="h-96 animate-pulse rounded-xl bg-muted" />}>
          <Report query={query} noun={noun} path={path} />
        </Suspense>
      </div>
    </AnalyticsPage>
  );
}
