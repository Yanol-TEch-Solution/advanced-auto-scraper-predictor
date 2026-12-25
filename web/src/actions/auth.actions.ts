"use server";

import { redirect } from "next/navigation";
import type { ActionResult } from "@/lib/action-result";
import { backendJson, backendSession, validated } from "@/lib/backend-fetch";
import type { LoginResult, User } from "@/lib/types";
import { loginSchema, mfaSchema } from "@/lib/validators/auth";

export async function loginAction(input: { email: string; password: string }): Promise<ActionResult<LoginResult>> {
  return validated(loginSchema, input, (body) => backendSession<LoginResult>("/auth/login", body));
}

export async function verifyMfaAction(input: { code: string }): Promise<ActionResult<LoginResult>> {
  return validated(mfaSchema, input, (body) => backendSession<LoginResult>("/auth/mfa-verify", body));
}

export async function getMeAction(): Promise<ActionResult<User>> {
  return backendJson<User>("/auth/me");
}

/** Bound to the sign-out form. Leaving for /login is the result. */
export async function logoutAction(): Promise<void> {
  await backendSession("/auth/logout");
  redirect("/login");
}
