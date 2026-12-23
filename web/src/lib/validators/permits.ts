import { z } from "zod";
import { entityId, isoDate, pageNumber, text } from "@/lib/validators/search-params";

const amount = z
  .string()
  .regex(/^\d{1,15}(\.\d{1,4})?$/)
  .or(z.literal(""))
  .default("")
  .catch("");

export const PAGE_SIZES = [25, 50, 100] as const;

const SORT_KEYS = [
  "id",
  "importPermitNumber",
  "amount",
  "requestedDate",
  "decisionDate",
  "agentName",
  "supplierName",
  "status",
] as const;

/** Bad values in a hand-edited URL fall back to "no filter" instead of breaking the page. */
export const permitFiltersSchema = z.object({
  q: text(200),
  status: text(20),
  submodule: text(20),
  port: text(60),
  shipping: text(60),
  payment: text(60),
  from: isoDate,
  to: isoDate,
  currency: z.enum(["USD", "ORIGINAL"]).default("USD").catch("USD"),
  minAmount: amount,
  maxAmount: amount,
  dosageForm: text(200),
  inn: text(200),
  storage: z.enum(["", "COLD_CHAIN", "FROZEN", "AMBIENT", "UNKNOWN"]).default("").catch(""),
  accessory: z.enum(["", "true", "false"]).default("").catch(""),
});

export const permitListSchema = permitFiltersSchema.extend({
  page: pageNumber,
  pageSize: z.coerce.number().int().min(10).max(100).default(25).catch(25),
  sortBy: z.enum(SORT_KEYS).default("id").catch("id"),
  sortDir: z.enum(["asc", "desc"]).default("desc").catch("desc"),
});

export type PermitQuery = z.output<typeof permitListSchema>;

export const permitIdSchema = entityId;
