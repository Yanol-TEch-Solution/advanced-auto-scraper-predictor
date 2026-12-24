import "server-only";

import { cookies, headers } from "next/headers";
import type { z } from "zod";
import { failure, success, type ActionResult } from "@/lib/action-result";
import { parseSetCookies } from "@/lib/session-cookies";

const BASE_URL = process.env.BACKEND_API_URL ?? "http://127.0.0.1:8000";
const TIMEOUT_MS = 30_000;

/** An array becomes a repeated parameter. */
export type Query = Record<string, string | number | boolean | string[] | null | undefined>;

export interface BackendRequest {
  method?: "GET" | "POST" | "PATCH";
  query?: Query;
  body?: unknown;
  signal?: AbortSignal;
}

/** A request to FastAPI as the signed-in user. Empty query values are left out. */
async function buildRequest(
  path: string,
  { method = "GET", query = {}, body, signal }: BackendRequest = {}
): Promise<Request> {
  const url = new URL(`/api/v1${path}`, BASE_URL);
  for (const [key, value] of Object.entries(query)) {
    if (Array.isArray(value)) value.forEach((item) => url.searchParams.append(key, item));
    else if (value !== undefined && value !== null && value !== "") url.searchParams.set(key, String(value));
  }
  const [cookieStore, incoming] = await Promise.all([cookies(), headers()]);
  const outgoing = new Headers({ cookie: cookieStore.toString() });
  for (const name of ["user-agent", "x-forwarded-for"]) {
    const value = incoming.get(name);
    if (value) outgoing.set(name, value);
  }
  if (body !== undefined) outgoing.set("content-type", "application/json");
  return new Request(url, {
    method,
    headers: outgoing,
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
    signal: signal ?? AbortSignal.timeout(TIMEOUT_MS),
  });
}

export async function backendFetch(path: string, request?: BackendRequest): Promise<Response> {
  return fetch(await buildRequest(path, request));
}

async function readError(response: Response): Promise<ActionResult<never>> {
  const payload = await response.json().catch(() => null);
  return failure(
    payload?.error?.code ?? "BACKEND_ERROR",
    payload?.error?.message ?? `The API answered with status ${response.status}.`
  );
}

async function call<T>(path: string, request?: BackendRequest): Promise<[ActionResult<T>, Headers | null]> {
  // Outside the try: during a build, cookies() throws a signal that Next.js itself must catch.
  const outgoing = await buildRequest(path, request);
  let response: Response;
  try {
    response = await fetch(outgoing);
  } catch (error) {
    console.error(`API request failed: ${path}`, error);
    return [failure("BACKEND_UNAVAILABLE", "The API cannot be reached. Check that the backend is running."), null];
  }
  if (!response.ok) return [await readError(response), response.headers];
  const data = response.status === 204 ? null : await response.json();
  return [success(data as T), response.headers];
}

export async function backendJson<T>(path: string, request?: BackendRequest): Promise<ActionResult<T>> {
  return (await call<T>(path, request))[0];
}

/** For sign-in, MFA and sign-out: also hands the session cookies to the browser. */
export async function backendSession<T>(path: string, body?: unknown): Promise<ActionResult<T>> {
  const [result, responseHeaders] = await call<T>(path, { method: "POST", body });
  if (responseHeaders) {
    const store = await cookies();
    for (const { name, value, options } of parseSetCookies(responseHeaders)) store.set(name, value, options);
  }
  return result;
}

/** Validates Server Action arguments, which any client can forge, before they are used. */
export async function validated<S extends z.ZodType, T>(
  schema: S,
  input: unknown,
  run: (value: z.output<S>) => Promise<ActionResult<T>>
): Promise<ActionResult<T>> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    return failure("VALIDATION_ERROR", parsed.error.issues[0]?.message ?? "Some fields are not valid.");
  }
  return run(parsed.data);
}

type Loaders = Record<string, Promise<ActionResult<unknown>>>;
type Loaded<L extends Loaders> = {
  [K in keyof L]: L[K] extends Promise<ActionResult<infer T>> ? T : never;
};

/** Waits for requests that were started together. The first failure becomes the result. */
export async function loadAll<L extends Loaders>(loaders: L): Promise<ActionResult<Loaded<L>>> {
  const names = Object.keys(loaders);
  const results = await Promise.all(Object.values(loaders));
  const data: Record<string, unknown> = {};
  for (const [index, result] of results.entries()) {
    if (!result.ok) return result;
    data[names[index]] = result.data;
  }
  return success(data as Loaded<L>);
}
