import { z } from "zod";

export const emailSchema = z.string().trim().toLowerCase().max(254).pipe(z.email("Enter a valid email address."));

export const loginSchema = z.strictObject({
  email: emailSchema,
  password: z.string().min(1, "Enter your password.").max(128, "The password is too long."),
});

export const mfaSchema = z.strictObject({
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, "Enter the 6-digit code from your authenticator app."),
});

/** Only paths on this site, so a crafted link cannot send a user elsewhere after sign-in. */
export function safeNextPath(value: unknown): string {
  return typeof value === "string" && /^\/(?![/\\])/.test(value) ? value : "/";
}
