"use client";

import { Check, Search, X } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { Segmented } from "@/components/Segmented";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { fmtCompactUsd, fmtCount } from "@/lib/format";
import type { NameKind, NamePage, SelectedName } from "@/lib/types";
import { MAX_SELECTED, type CatalogQuery } from "@/lib/validators/catalog";

const SORTS: Record<CatalogQuery["sort"], string> = {
  value: "Highest value first",
  permits: "Most permits first",
  recent: "Most recent first",
  name: "A to Z",
};

/** Every recorded name, searchable. Choosing names filters the report next to it; the choice lives in the URL. */
export function NamePicker({
  noun,
  names,
  query,
}: {
  /** "medicines" or "medical devices" */
  noun: string;
  names: NamePage;
  query: CatalogQuery;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [isPending, startTransition] = useTransition();
  const [search, setSearch] = useState(query.q);

  const go = (change: (params: URLSearchParams) => void) => {
    const params = new URLSearchParams(searchParams);
    change(params);
    startTransition(() => router.push(`${pathname}?${params}`, { scroll: false }));
  };

  useEffect(() => {
    if (search.trim() === query.q) return;
    const timer = setTimeout(() => {
      go((params) => {
        params.set("q", search.trim());
        params.delete("page");
      });
    }, 350);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only typing starts a search
  }, [search]);

  const chosen = query.kind === "generic" ? query.generic : query.brand;
  const isFull = query.generic.length + query.brand.length >= MAX_SELECTED;
  const other = query.kind === "generic" ? "brands" : "generic names";

  return (
    <Card className={`gap-3 ${isPending ? "opacity-70" : ""}`} aria-busy={isPending}>
      <CardHeader className="space-y-3">
        <CardTitle>
          <h2>
            {fmtCount(names.total)} {query.kind === "generic" ? "generic names" : "brand names"}
          </h2>
        </CardTitle>
        <div className="relative">
          <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2" />
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={`Search ${noun} by name`}
            aria-label={`Search ${noun} by name`}
            maxLength={200}
            className="h-11 pl-9 text-base md:text-base"
          />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Segmented
            label="Kind of name"
            value={query.kind}
            options={{ generic: "Generic name", brand: "Brand name" }}
            onChange={(kind) =>
              go((params) => {
                params.set("kind", kind);
                params.delete("page");
              })
            }
          />
          <select
            value={query.sort}
            aria-label="Order of the names"
            onChange={(event) =>
              go((params) => {
                params.set("sort", event.target.value);
                params.delete("page");
              })
            }
            className="h-9.5 rounded-lg border border-input bg-background px-2 text-sm"
          >
            {Object.entries(SORTS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <p className="text-xs text-muted-foreground">
          Click names to filter the report. Up to {MAX_SELECTED} can be compared.
        </p>
      </CardHeader>
      <CardContent className="space-y-3">
        {names.rows.length === 0 ? (
          <p className="py-10 text-center">No name matches “{query.q}” in this period.</p>
        ) : (
          <ul className="max-h-[62rem] space-y-1 overflow-y-auto pr-1">
            {names.rows.map((row) => {
              const isChosen = chosen.includes(row.key);
              return (
                <li key={row.key}>
                  <button
                    type="button"
                    aria-pressed={isChosen}
                    disabled={isFull && !isChosen}
                    onClick={() =>
                      go((params) => {
                        if (isChosen) params.delete(query.kind, row.key);
                        else params.append(query.kind, row.key);
                      })
                    }
                    className={`w-full rounded-lg border px-3 py-2 text-left text-sm transition-colors disabled:opacity-50 ${
                      isChosen ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted"
                    }`}
                  >
                    <span className="flex items-start justify-between gap-3">
                      <span className="min-w-0 font-bold break-words">{row.name}</span>
                      <span className="flex shrink-0 items-center gap-1 font-bold tabular-nums">
                        {isChosen && <Check className="size-4" />}
                        {fmtCompactUsd(row.amountUsd)}
                      </span>
                    </span>
                    <span className="mt-0.5 block text-xs opacity-80">
                      {fmtCount(row.permits)} permits · {fmtCount(row.related)} {other}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        <div className="flex items-center justify-between gap-2 text-sm">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={query.page <= 1}
            onClick={() => go((params) => params.set("page", String(query.page - 1)))}
          >
            Previous
          </Button>
          <span>
            Page {query.page} of {fmtCount(names.totalPages)}
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={query.page >= names.totalPages}
            onClick={() => go((params) => params.set("page", String(query.page + 1)))}
          >
            Next
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

/** The chosen names, each with a button to remove it. */
export function SelectedNames({ selected, noun }: { selected: SelectedName[]; noun: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [isPending, startTransition] = useTransition();
  const remove = (names: { kind: NameKind; key: string }[]) => {
    const params = new URLSearchParams(searchParams);
    for (const { kind, key } of names) params.delete(kind, key);
    startTransition(() => router.push(`${pathname}?${params}`, { scroll: false }));
  };
  if (selected.length === 0) {
    return <p className="text-lg font-bold">Report of all {noun}. Choose names in the list to narrow it down.</p>;
  }
  return (
    <div className="flex flex-wrap items-center gap-2" aria-busy={isPending}>
      <span className="text-lg font-bold">Report of</span>
      {selected.map((name) => (
        <Button
          key={`${name.kind}|${name.key}`}
          type="button"
          className="h-auto min-h-9.5 max-w-full py-1.5 whitespace-normal"
          onClick={() => remove([name])}
        >
          <span className="text-left">
            {name.name} <span className="opacity-70">({name.kind === "generic" ? "generic" : "brand"})</span>
          </span>
          <X aria-label={`Remove ${name.name}`} />
        </Button>
      ))}
      {selected.length > 1 && (
        <Button type="button" variant="ghost" onClick={() => remove(selected)}>
          Clear all
        </Button>
      )}
    </div>
  );
}
