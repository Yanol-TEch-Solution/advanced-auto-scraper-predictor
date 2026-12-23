import { notFound } from "next/navigation";
import { getEntityAction } from "@/actions/entities.actions";
import { EntityTrend, ScorecardRadar } from "@/components/charts/entity";
import { EntityLink } from "@/components/EntityLink";
import { Failure } from "@/components/Failure";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { fmtCompactUsd, fmtCount, fmtMonth, fmtPack, fmtPercent, fmtPrice, fmtUsd } from "@/lib/format";
import { requireSession } from "@/lib/require-session";
import type { EntityKind, PartnerRow, PriceComparison } from "@/lib/types";
import { entityId } from "@/lib/validators/search-params";

const SINGULAR: Record<EntityKind, string> = {
  agents: "Agent / Importer",
  suppliers: "Supplier",
  manufacturers: "Manufacturer",
  products: "Product",
};
const PLURAL: Record<EntityKind, string> = {
  agents: "Agents",
  suppliers: "Suppliers",
  manufacturers: "Manufacturers",
  products: "Products",
};

function HeadRow({ labels }: { labels: string[] }) {
  return (
    <TableHeader className="bg-muted/50">
      <TableRow>
        {labels.map((label) => (
          <TableHead key={label} className="px-4 text-xs uppercase">
            {label}
          </TableHead>
        ))}
      </TableRow>
    </TableHeader>
  );
}

function PartnersCard({ kind, rows }: { kind: EntityKind; rows: PartnerRow[] }) {
  return (
    <Card className="gap-0 py-0">
      <CardHeader className="border-b py-4">
        <CardTitle>
          <h2>Top {PLURAL[kind]}</h2>
        </CardTitle>
      </CardHeader>
      <CardContent className="p-0">
        {rows.length === 0 ? (
          <p className="p-4 text-muted-foreground">None on record.</p>
        ) : (
          <Table>
            <HeadRow labels={["Name", "Value", "Permits", "Last"]} />
            <TableBody>
              {rows.map((row) => (
                <TableRow key={row.id}>
                  <TableCell className="max-w-40 px-4">
                    <div className="truncate font-medium" title={row.name}>
                      <EntityLink kind={kind} id={row.id}>
                        {row.name}
                      </EntityLink>
                    </div>
                    <div className="truncate text-xs text-muted-foreground">{row.country}</div>
                  </TableCell>
                  <TableCell className="px-4 tabular-nums">{fmtCompactUsd(row.amountUsd)}</TableCell>
                  <TableCell className="px-4 tabular-nums">{fmtCount(row.permits)}</TableCell>
                  <TableCell className="px-4 text-xs text-muted-foreground">{fmtMonth(row.lastMonth)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}

function PriceBadges({ price }: { price: PriceComparison }) {
  return (
    <div className="flex flex-wrap gap-1">
      {price.isPriceOutlier && <Badge variant="destructive">Price outlier &gt;2× median</Badge>}
      {!price.isPriceOutlier && price.outlierLines > 0 && (
        <Badge variant="outline">{fmtCount(price.outlierLines)} outlier lines</Badge>
      )}
      {price.isBroker && (
        <Badge variant="secondary">
          Broker
          {price.brokerMarkupPct !== null &&
            ` ${price.brokerMarkupPct >= 0 ? "+" : ""}${fmtPercent(price.brokerMarkupPct, 0)} vs direct`}
        </Badge>
      )}
    </div>
  );
}

function PricesCard({ kind, prices }: { kind: EntityKind; prices: PriceComparison[] }) {
  const isProduct = kind === "products";
  return (
    <Card className="gap-0 py-0">
      <CardHeader className="border-b py-4">
        <CardTitle>
          <h2>Pack-Aware Price Comparison</h2>
        </CardTitle>
        <CardDescription className="text-xs">
          Median unit price in USD against everyone who supplied the same product in the same pack. Packs with fewer than
          three prices on record are left out.
        </CardDescription>
      </CardHeader>
      <CardContent className="p-0">
        {prices.length === 0 ? (
          <p className="p-4 text-muted-foreground">Not enough prices to compare.</p>
        ) : (
          <Table>
            <HeadRow
              labels={[isProduct ? "Supplier" : "Product", "Pack", "Prices", "Median here", "Market median", "Ratio", "Flags"]}
            />
            <TableBody>
              {prices.map((price) => (
                <TableRow
                  key={`${price.productId}-${price.presentationId}-${price.packSize}-${price.packUnit}-${price.supplierId}`}
                >
                  <TableCell className="max-w-72 truncate px-4 font-medium">
                    {isProduct ? (
                      <EntityLink kind="suppliers" id={price.supplierId}>
                        {price.supplierName ?? "Unknown supplier"}
                      </EntityLink>
                    ) : (
                      <EntityLink kind="products" id={price.productId}>
                        {price.productName}
                      </EntityLink>
                    )}
                  </TableCell>
                  <TableCell className="px-4 text-xs">{fmtPack(price.packSize, price.packUnit)}</TableCell>
                  <TableCell className="px-4 tabular-nums">
                    {fmtCount(price.lineItems)}{" "}
                    <span className="text-xs text-muted-foreground">of {fmtCount(price.marketLineItems)}</span>
                  </TableCell>
                  <TableCell className="px-4 tabular-nums">{fmtPrice(price.medianPriceUsd)}</TableCell>
                  <TableCell className="px-4 tabular-nums">{fmtPrice(price.marketMedianUsd)}</TableCell>
                  <TableCell className="px-4 tabular-nums">{price.ratio.toFixed(2)}×</TableCell>
                  <TableCell className="px-4">
                    <PriceBadges price={price} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}

/** The 360° profile shared by the four entity routes. */
export async function EntityProfileView({ kind, params }: { kind: EntityKind; params: Promise<{ id: string }> }) {
  const id = entityId.safeParse((await params).id);
  if (!id.success) notFound();
  const result = requireSession(await getEntityAction({ kind, id: id.data }));
  if (!result.ok) return <Failure error={result.error} />;
  const { name, subtitle, country, variants, facts, totals, scorecard, trend, partners, prices } = result.data;

  return (
    <div className="space-y-6">
      <Card>
        <CardContent className="flex flex-wrap items-start justify-between gap-6">
          <div className="max-w-3xl space-y-2">
            <Badge variant="secondary">{SINGULAR[kind]}</Badge>
            <h1 className="text-xl font-bold">{name}</h1>
            {(subtitle || country) && (
              <p className="text-muted-foreground">{[subtitle, country].filter(Boolean).join(" · ")}</p>
            )}
            {variants.length > 0 && (
              <p className="text-xs text-muted-foreground">Also written as: {variants.join("; ")}</p>
            )}
            <dl className="flex flex-wrap gap-x-6 gap-y-1 text-xs">
              {Object.entries(facts).map(([label, value]) => (
                <div key={label} className="flex gap-1.5">
                  <dt className="text-muted-foreground">{label}:</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          </div>
          <dl className="flex flex-wrap gap-x-8 gap-y-3">
            {(
              [
                ["Value", fmtUsd(totals.amountUsd)],
                ["Permits", fmtCount(totals.permits)],
                ["Line items", fmtCount(totals.lineItems)],
                ["Active", `${fmtMonth(totals.firstMonth)} – ${fmtMonth(totals.lastMonth)}`],
              ] as const
            ).map(([label, value]) => (
              <div key={label}>
                <dt className="text-xs text-muted-foreground">{label}</dt>
                <dd className="text-lg font-semibold">{value}</dd>
              </div>
            ))}
          </dl>
        </CardContent>
      </Card>
      <div className="grid gap-6 xl:grid-cols-[2fr_3fr]">
        <ScorecardRadar axes={scorecard} kindLabel={PLURAL[kind].toLowerCase()} />
        <EntityTrend trend={trend} />
      </div>
      <PricesCard kind={kind} prices={prices} />
      <div className="grid items-start gap-6 xl:grid-cols-3">
        {partners.map((partner) => (
          <PartnersCard key={partner.kind} {...partner} />
        ))}
      </div>
    </div>
  );
}
