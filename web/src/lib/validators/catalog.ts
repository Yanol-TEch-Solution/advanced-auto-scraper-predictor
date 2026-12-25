import { z } from "zod";
import { analyticsFiltersSchema } from "@/lib/validators/analytics";
import { firstValues, pageNumber, text, type SearchParams } from "@/lib/validators/search-params";

/** How many names one report can compare. */
export const MAX_SELECTED = 8;

const nameKeys = z.array(z.string().min(1).max(1000)).max(MAX_SELECTED);

export const catalogQuerySchema = analyticsFiltersSchema.extend({
  submodule: z.enum(["MDCN", "MD"]),
  kind: z.enum(["generic", "brand"]).default("generic").catch("generic"),
  q: text(200),
  sort: z.enum(["value", "permits", "name", "recent"]).default("value").catch("value"),
  page: pageNumber,
  generic: nameKeys,
  brand: nameKeys,
});

export type CatalogQuery = z.output<typeof catalogQuerySchema>;

/** `generic` and `brand` may be repeated in the URL, once per chosen name. */
export function parseCatalogQuery(params: SearchParams, submodule: CatalogQuery["submodule"]): CatalogQuery {
  const all = (key: string) => [...new Set([params[key] ?? []].flat())].filter((name) => name && name.length <= 1000);
  const generic = all("generic").slice(0, MAX_SELECTED);
  const brand = all("brand").slice(0, MAX_SELECTED - generic.length);
  return catalogQuerySchema.parse({ ...firstValues(params), submodule, generic, brand });
}
