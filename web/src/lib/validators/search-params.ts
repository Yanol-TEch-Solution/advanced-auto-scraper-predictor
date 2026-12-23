import { z } from "zod";

export type SearchParams = Record<string, string | string[] | undefined>;

/** Takes the first value when a parameter is repeated. */
export function firstValues(params: SearchParams): Record<string, string | undefined> {
  return Object.fromEntries(Object.entries(params).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]));
}

export const text = (max: number) => z.string().trim().max(max).default("").catch("");

export const isoDate = z.union([z.literal(""), z.iso.date()]).default("").catch("");

export const pageNumber = z.coerce.number().int().min(1).max(100_000).default(1).catch(1);

export const entityId = z.coerce.number().int().min(1).max(Number.MAX_SAFE_INTEGER);
