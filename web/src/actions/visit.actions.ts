"use server";

import { z } from "zod";
import type { ActionResult } from "@/lib/action-result";
import { backendJson, validated } from "@/lib/backend-fetch";

const visitSchema = z.strictObject({
  path: z.string().startsWith("/").max(300),
  query: z.record(z.string(), z.string()),
});

/** The address and browser come from the request itself, never from the page. */
export async function recordVisitAction(input: z.input<typeof visitSchema>): Promise<ActionResult<null>> {
  return validated(visitSchema, input, (body) => backendJson<null>("/visits", { method: "POST", body }));
}
