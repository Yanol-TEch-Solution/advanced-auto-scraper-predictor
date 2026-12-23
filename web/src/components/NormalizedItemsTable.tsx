import { EntityLink } from "@/components/EntityLink";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { fmtCount, fmtPack, fmtPrice, fmtUsd, STORAGE_LABELS } from "@/lib/format";
import type { PermitItem } from "@/lib/types";

export function NormalizedItemsTable({ items, canOpenEntities }: { items: PermitItem[]; canOpenEntities: boolean }) {
  return (
    <Card className="gap-0 overflow-hidden py-0">
      <CardHeader className="border-b px-5 py-4">
        <CardTitle className="text-base">Pack-Normalized Prices ({items.length})</CardTitle>
        <CardDescription className="text-xs">
          USD prices, per invoiced unit and per single unit inside the pack. &ldquo;Assumed&rdquo; means the source
          gives no pack size, so one unit is used. Permits in other currencies are not converted and show a dash.
        </CardDescription>
      </CardHeader>
      <CardContent className="p-0">
        <Table>
          <TableHeader className="bg-muted/50">
            <TableRow>
              <TableHead className="px-4 py-3 text-xs uppercase">Product</TableHead>
              <TableHead className="px-4 py-3 text-xs uppercase">Manufacturer</TableHead>
              <TableHead className="px-4 py-3 text-xs uppercase">Storage</TableHead>
              <TableHead className="px-4 py-3 text-xs uppercase">Pack</TableHead>
              <TableHead className="px-4 py-3 text-right text-xs uppercase">Qty</TableHead>
              <TableHead className="px-4 py-3 text-right text-xs uppercase">Unit Price</TableHead>
              <TableHead className="px-4 py-3 text-right text-xs uppercase">Price / Base Unit</TableHead>
              <TableHead className="px-4 py-3 text-right text-xs uppercase">Amount</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map((item) => (
              <TableRow key={item.lineItemId}>
                <TableCell className="max-w-xs px-4 py-3 whitespace-normal">
                  <div className="font-medium">
                    <EntityLink kind="products" id={canOpenEntities ? item.productId : null}>
                      {item.brandName ?? item.genericName ?? `Product #${item.productId}`}
                    </EntityLink>
                    {item.isAccessory && (
                      <Badge variant="outline" className="ml-2">
                        Accessory
                      </Badge>
                    )}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {[item.genericName, item.dosageForm].filter(Boolean).join(" · ")}
                  </div>
                </TableCell>
                <TableCell className="max-w-xs px-4 py-3 text-xs whitespace-normal">
                  <div className="font-medium">
                    <EntityLink kind="manufacturers" id={canOpenEntities ? item.manufacturerId : null}>
                      {item.manufacturerName ?? "—"}
                    </EntityLink>
                  </div>
                  <div className="text-muted-foreground">{item.manufacturerCountry ?? "Country unknown"}</div>
                </TableCell>
                <TableCell className="px-4 py-3 text-xs">{STORAGE_LABELS[item.storageClass]}</TableCell>
                <TableCell className="px-4 py-3 text-xs">
                  {fmtPack(item.packSize, item.packUnit)}
                  {item.packParseConfidence === "FALLBACK" && (
                    <span className="ml-1.5 text-muted-foreground">(assumed)</span>
                  )}
                </TableCell>
                <TableCell className="px-4 py-3 text-right font-mono text-xs">{fmtCount(item.quantity)}</TableCell>
                <TableCell className="px-4 py-3 text-right font-mono text-xs">{fmtPrice(item.unitPriceUsd)}</TableCell>
                <TableCell className="px-4 py-3 text-right font-mono text-xs">
                  {fmtPrice(item.baseUnitPriceUsd)}
                </TableCell>
                <TableCell className="px-4 py-3 text-right font-semibold">{fmtUsd(item.lineAmountUsd, 2)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}
