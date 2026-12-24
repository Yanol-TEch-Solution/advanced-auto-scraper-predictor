"use server";

import type { ActionResult } from "@/lib/action-result";
import { backendJson, validated } from "@/lib/backend-fetch";
import type { CatalogReport, NamePage } from "@/lib/types";
import { catalogQuerySchema, type CatalogQuery } from "@/lib/validators/catalog";

export async function getCatalogNamesAction(input: CatalogQuery): Promise<ActionResult<NamePage>> {
  return validated(catalogQuerySchema, input, ({ from, to, country, submodule, kind, q, sort, page }) =>
    backendJson<NamePage>("/catalog/names", { query: { from, to, country, submodule, kind, q, sort, page } })
  );
}

export async function getCatalogReportAction(input: CatalogQuery): Promise<ActionResult<CatalogReport>> {
  return validated(catalogQuerySchema, input, ({ from, to, country, submodule, generic, brand }) =>
    backendJson<CatalogReport>("/catalog/report", { query: { from, to, country, submodule, generic, brand } })
  );
}
