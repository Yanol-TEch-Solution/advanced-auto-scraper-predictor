"use client";

import { Search } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTransition, type FormEvent } from "react";
import type { PricesData } from "@/actions/analytics.actions";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { fmtCount, fmtPack } from "@/lib/format";
import type { PriceGroup } from "@/lib/types";

/** Prices are only comparable within one product, presentation and pack size. */
export function PackPicker({ data, search }: { data: PricesData; search: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [isPending, startTransition] = useTransition();
  const { groups, selected } = data;

  const go = (patch: Record<string, string>) => {
    const params = new URLSearchParams(searchParams);
    for (const key of ["product", "presentation", "pack"]) params.delete(key);
    for (const [key, value] of Object.entries(patch)) params.set(key, value);
    startTransition(() => router.push(`${pathname}?${params}`, { scroll: false }));
  };
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    go({ search: String(new FormData(event.currentTarget).get("search") ?? "") });
  };
  const choose = (group: PriceGroup) =>
    go({
      product: String(group.productId),
      pack: String(group.packSize),
      ...(group.presentationId !== null && { presentation: String(group.presentationId) }),
    });
  const isSelected = (group: PriceGroup) =>
    selected !== null &&
    group.productId === selected.productId &&
    group.presentationId === selected.presentationId &&
    group.packSize === selected.packSize;

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
        <div>
          <CardTitle>
            <h2>Product and Pack</h2>
          </CardTitle>
          <CardDescription className="text-xs">
            The three price charts below compare one product in one pack size, over all years.
          </CardDescription>
        </div>
        <form onSubmit={submit} className="flex gap-2">
          <Input
            key={search}
            name="search"
            defaultValue={search}
            placeholder="Brand, generic or INN"
            aria-label="Search products"
            className="w-64"
          />
          <Button type="submit" variant="outline" disabled={isPending}>
            <Search /> Search
          </Button>
        </form>
      </CardHeader>
      <CardContent>
        {groups.length === 0 ? (
          <p className="text-muted-foreground">No priced product matches “{search}”.</p>
        ) : (
          <ul className={`flex max-h-44 flex-wrap gap-2 overflow-auto ${isPending ? "opacity-60" : ""}`}>
            {groups.map((group) => (
              <li key={`${group.productId}-${group.presentationId}-${group.packSize}-${group.packUnit}`}>
                <Button
                  type="button"
                  size="sm"
                  variant={isSelected(group) ? "default" : "outline"}
                  aria-pressed={isSelected(group)}
                  title={`${fmtCount(group.lineItems)} prices from ${fmtCount(group.suppliers)} suppliers over ${fmtCount(group.months)} months`}
                  onClick={() => choose(group)}
                >
                  {group.brandName ?? group.genericName ?? `#${group.productId}`}
                  <span className="font-normal opacity-70">
                    {fmtPack(group.packSize, group.packUnit)} · {fmtCount(group.lineItems)} prices
                  </span>
                </Button>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
