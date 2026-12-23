import Link from "next/link";
import { listAuditLogsAction } from "@/actions/admin.actions";
import { Failure } from "@/components/Failure";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { fmtCount, fmtDateTime } from "@/lib/format";
import { requireSession } from "@/lib/require-session";
import { auditQuerySchema, type AuditQuery } from "@/lib/validators/admin";
import { firstValues, type SearchParams } from "@/lib/validators/search-params";

const COLUMNS = ["Time", "User", "Action", "Request", "Parameters", "Status", "Latency", "IP address"];

function pageHref(query: AuditQuery, page: number): string {
  const params = new URLSearchParams({ q: query.q, outcome: query.outcome, page: String(page) });
  return `/admin/audit?${params}`;
}

export default async function AuditPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const query = auditQuerySchema.parse(firstValues(await searchParams));
  const result = requireSession(await listAuditLogsAction(query));
  if (!result.ok) return <Failure error={result.error} />;
  const { rows, total, totalPages } = result.data;

  return (
    <Card className="gap-0 py-0">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 border-b px-5 py-4">
        <CardTitle>
          <h1>Audit Log ({fmtCount(total)})</h1>
        </CardTitle>
        <form action="/admin/audit" className="flex flex-wrap items-center gap-2">
          <Input
            name="q"
            defaultValue={query.q}
            placeholder="Search user, action, path or IP"
            aria-label="Search the audit log"
            className="w-72"
          />
          <select
            name="outcome"
            defaultValue={query.outcome}
            aria-label="Outcome"
            className="h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm"
          >
            <option value="">All outcomes</option>
            <option value="success">Succeeded</option>
            <option value="failure">Failed</option>
          </select>
          <Button type="submit" variant="outline">
            Search
          </Button>
        </form>
      </CardHeader>
      <CardContent className="p-0">
        <Table>
          <TableHeader className="bg-muted/50">
            <TableRow>
              {COLUMNS.map((label) => (
                <TableHead key={label} className="px-4 py-3 text-xs uppercase">
                  {label}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={COLUMNS.length} className="h-24 text-center text-muted-foreground">
                  No entries match.
                </TableCell>
              </TableRow>
            )}
            {rows.map((row) => (
              <TableRow key={row.id} className="text-xs">
                <TableCell className="px-4 py-2 text-muted-foreground">{fmtDateTime(row.createdAt)}</TableCell>
                <TableCell className="px-4 py-2">
                  <div className="font-medium">{row.userEmail ?? "—"}</div>
                  <div className="text-muted-foreground">{row.userRole?.replace("_", " ")}</div>
                </TableCell>
                <TableCell className="px-4 py-2 font-medium">{row.actionName}</TableCell>
                <TableCell className="px-4 py-2 font-mono">
                  {row.method} {row.path}
                </TableCell>
                <TableCell className="max-w-sm truncate px-4 py-2 font-mono text-muted-foreground">
                  {Object.entries(row.querySummary)
                    .map(([key, value]) => `${key}=${value}`)
                    .join(" ")}
                </TableCell>
                <TableCell className="px-4 py-2">
                  <Badge variant={row.statusCode >= 400 ? "destructive" : "secondary"}>{row.statusCode}</Badge>
                </TableCell>
                <TableCell className="px-4 py-2 font-mono">{row.latencyMs} ms</TableCell>
                <TableCell className="px-4 py-2 font-mono">{row.ipAddress ?? "—"}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
      <CardFooter className="justify-between px-5 py-3 text-xs text-muted-foreground">
        <span>
          Page {query.page} of {fmtCount(totalPages)}
        </span>
        <div className="flex gap-2">
          {query.page > 1 && (
            <Link href={pageHref(query, query.page - 1)} className={buttonVariants({ variant: "outline", size: "sm" })}>
              Newer
            </Link>
          )}
          {query.page < totalPages && (
            <Link href={pageHref(query, query.page + 1)} className={buttonVariants({ variant: "outline", size: "sm" })}>
              Older
            </Link>
          )}
        </div>
      </CardFooter>
    </Card>
  );
}
