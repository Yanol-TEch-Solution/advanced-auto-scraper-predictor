"use client";

import { Fragment, useMemo, useState } from "react";
import { ChevronDown, ChevronRight, Search } from "lucide-react";
import { CompleteJsonExplorer } from "@/components/CompleteJsonExplorer";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export function ProductItemsTable({
  items,
  currencySymbol,
  currencyCode,
}: {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  items: Record<string, any>[];
  currencySymbol?: string;
  currencyCode?: string;
}) {
  const [search, setSearch] = useState("");
  const [expandedId, setExpandedId] = useState<number | null>(null);

  const filtered = useMemo(() => {
    if (!search.trim()) return items;
    const q = search.toLowerCase();
    return items.filter((item) => JSON.stringify(item).toLowerCase().includes(q));
  }, [items, search]);

  return (
    <Card className="gap-0 overflow-hidden py-0">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 border-b px-5 py-4">
        <div>
          <CardTitle className="text-base">Products &amp; Line Items ({items.length})</CardTitle>
          <CardDescription className="text-xs">
            Click &ldquo;Inspect Row&rdquo; on any line item to view 100% of its nested product,
            presentation, and manufacturer fields.
          </CardDescription>
        </div>
        <div className="relative w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter products, manufacturer, HS code..."
            className="h-8 pl-8 text-xs"
          />
        </div>
      </CardHeader>

      <CardContent className="p-0">
        <Table>
          <TableHeader className="bg-muted/50">
            <TableRow>
              <TableHead className="px-4 py-3 text-xs uppercase">Item ID</TableHead>
              <TableHead className="px-4 py-3 text-xs uppercase">Product (Brand / Generic)</TableHead>
              <TableHead className="px-4 py-3 text-xs uppercase">Manufacturer &amp; Site</TableHead>
              <TableHead className="px-4 py-3 text-xs uppercase">Status / Reg.</TableHead>
              <TableHead className="px-4 py-3 text-right text-xs uppercase">Qty</TableHead>
              <TableHead className="px-4 py-3 text-right text-xs uppercase">Unit Price</TableHead>
              <TableHead className="px-4 py-3 text-right text-xs uppercase">Amount</TableHead>
              <TableHead className="px-4 py-3 text-xs uppercase">All Fields</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filtered.map((item, idx) => {
              const p = item.product ?? {};
              const mfg = item.manufacturerAddress?.manufacturer ?? {};
              const rowKey = item.id ?? idx;
              const isOpen = expandedId === rowKey;
              return (
                <Fragment key={rowKey}>
                  <TableRow>
                    <TableCell className="px-4 py-3 font-mono text-xs text-muted-foreground">
                      #{rowKey}
                    </TableCell>
                    <TableCell className="max-w-xs whitespace-normal px-4 py-3">
                      <div className="font-medium">
                        {p.brandName || p.name || p.fullItemName || "—"}
                      </div>
                      <div className="text-xs text-muted-foreground">{p.genericName ?? ""}</div>
                      {p.intendedUse && (
                        <div
                          className="mt-0.5 line-clamp-2 text-[11px] text-muted-foreground/80"
                          title={p.intendedUse}
                        >
                          {p.intendedUse}
                        </div>
                      )}
                    </TableCell>
                    <TableCell className="max-w-xs whitespace-normal px-4 py-3 text-xs">
                      <div className="font-medium">{mfg.name ?? "—"}</div>
                      <div className="text-muted-foreground">{mfg.site ?? ""}</div>
                    </TableCell>
                    <TableCell className="px-4 py-3 text-xs">
                      <div className="flex flex-wrap items-center gap-1">
                        <Badge variant="secondary">{p.productStatus ?? "—"}</Badge>
                        {item.isAccessory && (
                          <Badge variant="outline" className="border-indigo-500/20 bg-indigo-500/10 text-indigo-700">
                            Accessory
                          </Badge>
                        )}
                      </div>
                      {p.hsCodeID && (
                        <div className="mt-1 text-muted-foreground">HS ID: {p.hsCodeID}</div>
                      )}
                    </TableCell>
                    <TableCell className="px-4 py-3 text-right font-mono text-xs">
                      {item.quantity ?? "—"}
                    </TableCell>
                    <TableCell className="px-4 py-3 text-right font-mono text-xs">
                      {item.unitPrice != null ? `${currencySymbol ?? ""}${item.unitPrice}` : "—"}
                    </TableCell>
                    <TableCell className="px-4 py-3 text-right font-semibold">
                      {item.amount != null
                        ? `${currencySymbol ?? ""}${item.amount} ${currencyCode ?? ""}`
                        : "—"}
                    </TableCell>
                    <TableCell className="px-4 py-3">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setExpandedId(isOpen ? null : rowKey)}
                      >
                        {isOpen ? (
                          <ChevronDown className="mr-1 h-3.5 w-3.5" />
                        ) : (
                          <ChevronRight className="mr-1 h-3.5 w-3.5" />
                        )}
                        Inspect Row
                      </Button>
                    </TableCell>
                  </TableRow>
                  {isOpen && (
                    <TableRow className="bg-muted/30 hover:bg-muted/30">
                      <TableCell colSpan={8} className="p-4">
                        <CompleteJsonExplorer
                          title={`Complete Nested Fields for Line Item #${rowKey}`}
                          data={item}
                          defaultOpen={true}
                        />
                      </TableCell>
                    </TableRow>
                  )}
                </Fragment>
              );
            })}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}
