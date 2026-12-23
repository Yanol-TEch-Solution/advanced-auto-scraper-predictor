"use server";

import type { ActionResult } from "@/lib/action-result";
import { backendJson, validated } from "@/lib/backend-fetch";
import type { Page, PermitDetail, PermitListRow, PermitOverview } from "@/lib/types";
import { permitIdSchema, permitListSchema, type PermitQuery } from "@/lib/validators/permits";

export async function listPermitsAction(input: PermitQuery): Promise<ActionResult<Page<PermitListRow>>> {
  return validated(permitListSchema, input, (query) => backendJson<Page<PermitListRow>>("/permits", { query }));
}

export async function getPermitOverviewAction(): Promise<ActionResult<PermitOverview>> {
  return backendJson<PermitOverview>("/permits/overview");
}

export async function getPermitAction(id: number): Promise<ActionResult<PermitDetail>> {
  return validated(permitIdSchema, id, (value) => backendJson<PermitDetail>(`/permits/${value}`));
}
