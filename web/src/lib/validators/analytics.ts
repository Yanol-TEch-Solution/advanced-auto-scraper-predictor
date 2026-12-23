import { z } from "zod";
import { isoDate, text } from "@/lib/validators/search-params";

export const TABS = ["overview", "geography", "trends", "pricing"] as const;
export type AnalyticsTab = (typeof TABS)[number];

export const DEFAULT_FROM = "2021-01-01";

export const analyticsFiltersSchema = z.object({
  // A missing `from` means the default range. An empty one means "since the first permit".
  from: z.union([z.literal(""), z.iso.date()]).default(DEFAULT_FROM).catch(DEFAULT_FROM),
  to: isoDate,
  submodule: text(20),
  country: z
    .string()
    .regex(/^([A-Z]{2})?$/)
    .default("")
    .catch(""),
});

export type AnalyticsFilters = z.output<typeof analyticsFiltersSchema>;

const optionalId = z.coerce.number().int().min(1).optional().catch(undefined);

export const pricingQuerySchema = z.object({
  search: text(100),
  product: optionalId,
  presentation: optionalId,
  pack: z.coerce.number().positive().optional().catch(undefined),
});

export type PricingQuery = z.output<typeof pricingQuerySchema>;

export const analyticsPageSchema = analyticsFiltersSchema.extend({
  ...pricingQuerySchema.shape,
  tab: z.enum(TABS).default("overview").catch("overview"),
});

export type AnalyticsPageQuery = z.output<typeof analyticsPageSchema>;
