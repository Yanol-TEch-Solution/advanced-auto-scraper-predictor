import { notFound, redirect } from "next/navigation";
import type { ActionResult } from "@/lib/action-result";

/** For pages: an ended session goes to the login page and a missing record to the 404 page. */
export function requireSession<T>(result: ActionResult<T>): ActionResult<T> {
  if (!result.ok && result.error.code === "UNAUTHORIZED") redirect("/login");
  if (!result.ok && result.error.code === "NOT_FOUND") notFound();
  return result;
}
