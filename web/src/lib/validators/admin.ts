import { z } from "zod";
import { ROLES } from "@/lib/types";
import { emailSchema } from "@/lib/validators/auth";
import { entityId, pageNumber, text } from "@/lib/validators/search-params";

export const createUserSchema = z.strictObject({
  email: emailSchema,
  fullName: z.string().trim().min(1, "Enter a name.").max(120),
  role: z.enum(ROLES),
  password: z.string().min(12, "Use at least 12 characters for the password.").max(128),
});

export const updateUserSchema = z.strictObject({
  id: entityId,
  role: z.enum(ROLES).optional(),
  isActive: z.boolean().optional(),
});

export const userIdSchema = entityId;

export const auditQuerySchema = z.object({
  page: pageNumber,
  q: text(200),
  outcome: z.enum(["", "success", "failure"]).default("").catch(""),
});

export type AuditQuery = z.output<typeof auditQuerySchema>;
