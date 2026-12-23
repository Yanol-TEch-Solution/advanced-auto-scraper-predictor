import type { NextRequest } from "next/server";
import { backendFetch } from "@/lib/backend-fetch";
import { permitFiltersSchema } from "@/lib/validators/permits";

/** The only route handler: a browser download cannot be started from a Server Action. */
export async function GET(request: NextRequest): Promise<Response> {
  const query = permitFiltersSchema.parse(Object.fromEntries(request.nextUrl.searchParams));
  let upstream: Response;
  try {
    // Tied to the browser's request, so cancelling the download stops the database query.
    upstream = await backendFetch("/permits/export", { query, signal: request.signal });
  } catch {
    return new Response("The export is not available right now.", { status: 502 });
  }
  if (!upstream.ok) {
    const payload = await upstream.json().catch(() => null);
    return new Response(payload?.error?.message ?? "The export failed.", { status: upstream.status });
  }
  return new Response(upstream.body, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="efda_permits_filtered.csv"',
      "Cache-Control": "no-store",
    },
  });
}
