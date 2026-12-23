import { NextResponse, type NextRequest } from "next/server";
import { ACCESS_COOKIE, REFRESH_COOKIE, parseSetCookies, type SessionCookie } from "@/lib/session-cookies";

const BASE_URL = process.env.BACKEND_API_URL ?? "http://127.0.0.1:8000";

/**
 * A refresh token works once, and using it twice ends the session. A page load can send several
 * requests with the same old token, so they share one refresh and its result for a few seconds.
 */
const REUSE_MS = 20_000;
const refreshes = new Map<string, Promise<SessionCookie[] | null>>();

async function requestTokens(token: string, request: NextRequest): Promise<SessionCookie[] | null> {
  try {
    const response = await fetch(`${BASE_URL}/api/v1/auth/refresh`, {
      method: "POST",
      headers: {
        cookie: `${REFRESH_COOKIE}=${token}`,
        "user-agent": request.headers.get("user-agent") ?? "",
        "x-forwarded-for": request.headers.get("x-forwarded-for") ?? "",
      },
      cache: "no-store",
    });
    return response.ok ? parseSetCookies(response.headers) : null;
  } catch {
    return null;
  }
}

function refreshOnce(token: string, request: NextRequest): Promise<SessionCookie[] | null> {
  let pending = refreshes.get(token);
  if (!pending) {
    pending = requestTokens(token, request);
    refreshes.set(token, pending);
    setTimeout(() => refreshes.delete(token), REUSE_MS);
  }
  return pending;
}

function toLogin(request: NextRequest): NextResponse {
  const url = new URL("/login", request.url);
  const target = request.nextUrl.pathname + request.nextUrl.search;
  if (target !== "/") url.searchParams.set("next", target);
  return NextResponse.redirect(url, 303);
}

/** Only checks that a session cookie exists. Every request is authorized again by the API. */
export async function middleware(request: NextRequest) {
  if (request.cookies.has(ACCESS_COOKIE)) return NextResponse.next();

  const refreshToken = request.cookies.get(REFRESH_COOKIE)?.value;
  const renewed = refreshToken ? await refreshOnce(refreshToken, request) : null;
  if (!renewed) {
    // A Server Action cannot follow a redirect to a page; it returns UNAUTHORIZED instead.
    return request.method === "GET" ? toLogin(request) : NextResponse.next();
  }
  for (const { name, value } of renewed) request.cookies.set(name, value);
  const response = NextResponse.next({ request: { headers: request.headers } });
  for (const { name, value, options } of renewed) response.cookies.set(name, value, options);
  return response;
}

export const config = {
  matcher: ["/((?!login|_next/static|_next/image|favicon.ico|textures/).*)"],
};
