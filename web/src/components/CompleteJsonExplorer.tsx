"use client";

import { useMemo, useState } from "react";
import { Check, ChevronDown, ChevronRight, Copy, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

function flattenEntries(
  obj: unknown,
  prefix = "",
  includeNulls = false
): { path: string; value: string; isNull: boolean }[] {
  if (obj === null || obj === undefined) {
    return includeNulls ? [{ path: prefix || "(root)", value: "null", isNull: true }] : [];
  }
  if (typeof obj !== "object") {
    return [{ path: prefix, value: String(obj), isNull: false }];
  }
  if (Array.isArray(obj)) {
    if (obj.length === 0) {
      return includeNulls ? [{ path: prefix, value: "[] (empty array)", isNull: true }] : [];
    }
    return obj.flatMap((item, idx) => flattenEntries(item, `${prefix}[${idx}]`, includeNulls));
  }
  return Object.entries(obj as Record<string, unknown>).flatMap(([k, v]) =>
    flattenEntries(v, prefix ? `${prefix}.${k}` : k, includeNulls)
  );
}

export function CompleteJsonExplorer({
  title,
  data,
  defaultOpen = false,
}: {
  title: string;
  data: unknown;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const [filter, setFilter] = useState("");
  const [showNulls, setShowNulls] = useState(false);
  const [copied, setCopied] = useState(false);

  const entries = useMemo(() => {
    if (!open) return [];
    const all = flattenEntries(data, "", showNulls);
    if (!filter.trim()) return all;
    const q = filter.toLowerCase();
    return all.filter(
      (e) => e.path.toLowerCase().includes(q) || e.value.toLowerCase().includes(q)
    );
  }, [data, filter, showNulls, open]);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(JSON.stringify(data, null, 2));
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <Card className="gap-0 overflow-hidden py-0">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 px-5 py-3">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => setOpen((v) => !v)}
          className="-ml-2 h-8 px-2 text-sm font-semibold"
        >
          {open ? (
            <ChevronDown className="mr-1.5 h-4 w-4" />
          ) : (
            <ChevronRight className="mr-1.5 h-4 w-4" />
          )}
          {title}
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={handleCopy}>
          {copied ? (
            <Check className="mr-1.5 h-3.5 w-3.5 text-emerald-600" />
          ) : (
            <Copy className="mr-1.5 h-3.5 w-3.5" />
          )}
          {copied ? "Copied JSON" : "Copy Raw JSON"}
        </Button>
      </CardHeader>
      {open && (
        <CardContent className="space-y-3 border-t p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative min-w-[240px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                type="text"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder="Filter any field key or nested value..."
                className="h-8 pl-8 text-xs"
              />
            </div>
            <div className="flex items-center gap-2">
              <Checkbox
                id={`show-nulls-${title}`}
                checked={showNulls}
                onCheckedChange={(v) => setShowNulls(Boolean(v))}
              />
              <Label
                htmlFor={`show-nulls-${title}`}
                className="cursor-pointer text-xs font-normal text-muted-foreground"
              >
                Include null / empty fields
              </Label>
            </div>
            <span className="text-xs text-muted-foreground">{entries.length} fields</span>
          </div>
          <div className="max-h-[520px] overflow-auto rounded-lg border">
            <Table>
              <TableHeader className="sticky top-0 bg-muted/70">
                <TableRow>
                  <TableHead className="w-2/5 px-3 py-2 text-xs font-semibold">
                    JSON Field Path
                  </TableHead>
                  <TableHead className="px-3 py-2 text-xs font-semibold">Exact Value</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {entries.map((e) => (
                  <TableRow key={e.path}>
                    <TableCell className="break-all px-3 py-1.5 font-mono text-[11px] text-muted-foreground">
                      {e.path}
                    </TableCell>
                    <TableCell
                      className={`whitespace-normal break-words px-3 py-1.5 text-xs ${
                        e.isNull ? "italic text-muted-foreground" : ""
                      }`}
                    >
                      {e.value}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      )}
    </Card>
  );
}
