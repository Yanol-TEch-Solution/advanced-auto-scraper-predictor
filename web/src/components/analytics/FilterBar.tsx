"use client";

import { RotateCcw, X } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTransition } from "react";
import { Segmented } from "@/components/Segmented";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { AnalyticsPageQuery, AnalyticsTab } from "@/lib/validators/analytics";

const TAB_LABELS: Record<AnalyticsTab, string> = {
  overview: "Overview & Rankings",
  geography: "Geography & Flows",
  trends: "Hierarchy & Trends",
  pricing: "Pricing & Distributions",
};

const REGION_NAMES = new Intl.DisplayNames("en", { type: "region" });

/** Tabs and one row of filters. Both live in the URL, so a view can be bookmarked and shared. */
export function FilterBar({ query }: { query: AnalyticsPageQuery }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [isPending, startTransition] = useTransition();

  const hrefWith = (patch: Record<string, string | null>) => {
    const params = new URLSearchParams(searchParams);
    for (const [key, value] of Object.entries(patch)) {
      if (value === null) params.delete(key);
      else params.set(key, value);
    }
    return `${pathname}?${params}`;
  };
  const apply = (patch: Record<string, string | null>) =>
    startTransition(() => router.push(hrefWith(patch), { scroll: false }));
  const firstOfMonth = (month: string) => (month ? `${month}-01` : "");

  return (
    <div className="space-y-4" aria-busy={isPending}>
      <nav aria-label="Analytics sections" className="flex flex-wrap gap-1 border-b pb-3">
        {(Object.keys(TAB_LABELS) as AnalyticsTab[]).map((tab) => (
          <Link
            key={tab}
            href={hrefWith({ tab })}
            scroll={false}
            aria-current={query.tab === tab ? "page" : undefined}
            className={buttonVariants({ variant: query.tab === tab ? "default" : "ghost" })}
          >
            {TAB_LABELS[tab]}
          </Link>
        ))}
      </nav>
      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1">
          <Label htmlFor="filter-from" className="text-xs text-muted-foreground">
            From month
          </Label>
          <Input
            id="filter-from"
            type="month"
            value={query.from.slice(0, 7)}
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
            value={query.to.slice(0, 7)}
            onChange={(e) => apply({ to: firstOfMonth(e.target.value) || null })}
            className="w-40 bg-background"
          />
        </div>
        <Segmented
          label="Submodule"
          value={query.submodule as "" | "MDCN" | "MD"}
          options={{ "": "All types", MDCN: "Medicines", MD: "Medical devices" }}
          onChange={(submodule) => apply({ submodule: submodule || null })}
        />
        {query.country && (
          <Button type="button" variant="secondary" onClick={() => apply({ country: null })}>
            Made in {REGION_NAMES.of(query.country)} <X aria-label="Clear country" />
          </Button>
        )}
        {query.from !== "" && (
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
    </div>
  );
}
