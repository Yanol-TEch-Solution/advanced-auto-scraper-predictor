"use server";

import { revalidatePath } from "next/cache";
import type { ActionResult } from "@/lib/action-result";
import { backendJson, validated } from "@/lib/backend-fetch";
import type { AdminUser, AuditLog, AuditReport, Page, Role, TotpSetup } from "@/lib/types";
import {
  auditQuerySchema,
  createUserSchema,
  updateUserSchema,
  userIdSchema,
  type AuditQuery,
} from "@/lib/validators/admin";

const USERS_PAGE = "/admin/users";

export async function listUsersAction(): Promise<ActionResult<AdminUser[]>> {
  return backendJson<AdminUser[]>("/admin/users");
}

export async function createUserAction(input: {
  email: string;
  fullName: string;
  role: Role;
  password: string;
}): Promise<ActionResult<TotpSetup>> {
  return validated(createUserSchema, input, async (body) => {
    const result = await backendJson<TotpSetup>("/admin/users", { method: "POST", body });
    if (result.ok) revalidatePath(USERS_PAGE);
    return result;
  });
}

export async function updateUserAction(input: {
  id: number;
  role?: Role;
  isActive?: boolean;
}): Promise<ActionResult<AdminUser>> {
  return validated(updateUserSchema, input, async ({ id, ...body }) => {
    const result = await backendJson<AdminUser>(`/admin/users/${id}`, { method: "PATCH", body });
    if (result.ok) revalidatePath(USERS_PAGE);
    return result;
  });
}

export async function resetTotpAction(id: number): Promise<ActionResult<TotpSetup>> {
  return validated(userIdSchema, id, (value) =>
    backendJson<TotpSetup>(`/admin/users/${value}/reset-totp`, { method: "POST" })
  );
}

export async function listAuditLogsAction(input: AuditQuery): Promise<ActionResult<Page<AuditLog>>> {
  return validated(auditQuerySchema, input, (query) => backendJson<Page<AuditLog>>("/admin/audit-logs", { query }));
}

export async function getAuditReportAction(days: AuditQuery["days"]): Promise<ActionResult<AuditReport>> {
  return validated(auditQuerySchema.shape.days, days, (value) =>
    backendJson<AuditReport>("/admin/audit-report", { query: { days: value } })
  );
}
