"use client";

import { RotateCcw, X } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTransition } from "react";
import { Segmented } from "@/components/Segmented";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { AnalyticsFilters } from "@/lib/validators/analytics";

const REGION_NAMES = new Intl.DisplayNames("en", { type: "region" });

/** One row of filters. They live in the URL, so a view can be bookmarked and shared. */
export function FilterBar({ filters, hasFixedType }: { filters: AnalyticsFilters; hasFixedType: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [isPending, startTransition] = useTransition();

  const apply = (patch: Record<string, string | null>) => {
    const params = new URLSearchParams(searchParams);
    for (const [key, value] of Object.entries(patch)) {
      if (value === null) params.delete(key);
      else params.set(key, value);
    }
    startTransition(() => router.push(`${pathname}?${params}`, { scroll: false }));
  };
  const firstOfMonth = (month: string) => (month ? `${month}-01` : "");

  return (
    <div className="flex flex-wrap items-end gap-3" aria-busy={isPending}>
      <div className="space-y-1">
        <Label htmlFor="filter-from" className="text-xs text-muted-foreground">
          From month
        </Label>
        <Input
          id="filter-from"
          type="month"
          value={filters.from.slice(0, 7)}
          onChange={(e) => apply({ from: firstOfMonth(e.target.value) })}
          className="w-40 bg-background"
        />
      </div>
      <div className="space-y-1">
        <Label htmlFor="filter-to" className="text-xs text-muted-foreground">
          To month
        </Label>
        <Input
          id="filter-to"
          type="month"
          value={filters.to.slice(0, 7)}
          onChange={(e) => apply({ to: firstOfMonth(e.target.value) || null })}
          className="w-40 bg-background"
        />
      </div>
      {!hasFixedType && (
        <Segmented
          label="Submodule"
          value={filters.submodule as "" | "MDCN" | "MD"}
          options={{ "": "All types", MDCN: "Medicines", MD: "Medical devices" }}
          onChange={(submodule) => apply({ submodule: submodule || null })}
        />
      )}
      {filters.country && (
        <Button type="button" variant="secondary" onClick={() => apply({ country: null })}>
          Made in {REGION_NAMES.of(filters.country)} <X aria-label="Clear country" />
        </Button>
      )}
      {filters.from !== "" && (
        <Button type="button" variant="ghost" onClick={() => apply({ from: "", to: null })}>
          All years
        </Button>
      )}
      <Button
        type="button"
        variant="ghost"
        onClick={() => apply({ from: null, to: null, submodule: null, country: null })}
      >
        <RotateCcw /> Reset
      </Button>
      {isPending && (
        <span role="status" className="pb-1.5 text-xs text-muted-foreground">
          Loading…
        </span>
      )}
    </div>
  );
}
