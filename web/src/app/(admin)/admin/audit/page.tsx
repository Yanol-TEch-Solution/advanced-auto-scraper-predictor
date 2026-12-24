import type { Metadata } from "next";
import Link from "next/link";
import { getAuditReportAction, listAuditLogsAction } from "@/actions/admin.actions";
import { Failure } from "@/components/Failure";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { actionLabel, addressKind, browserName, pageName } from "@/lib/audit-labels";
import { fmtCount, fmtDateTime } from "@/lib/format";
import { requireSession } from "@/lib/require-session";
import type { AuditLog, AuditReport } from "@/lib/types";
import { auditQuerySchema, type AuditQuery } from "@/lib/validators/admin";
import { firstValues, type SearchParams } from "@/lib/validators/search-params";

export const metadata: Metadata = { title: "Audit Log · EFDA Import Permits Explorer" };

const NOT_SIGNED_IN = "Not signed in";
const PERIODS = [
  [1, "Last 24 hours"],
  [7, "Last 7 days"],
  [30, "Last 30 days"],
  [0, "All time"],
] as const;
const KINDS = [
  ["visits", "Page visits"],
  ["requests", "Data requests"],
  ["", "Everything"],
] as const;
const SELECT = "h-9.5 rounded-lg border border-input bg-background px-3 text-sm";

function auditHref(query: AuditQuery, patch: Partial<AuditQuery>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries({ ...query, ...patch })) params.set(key, String(value));
  return `/admin/audit?${params}`;
}

function Address({ ip }: { ip: string | null }) {
  if (!ip) return "—";
  return (
    <>
      <div className="font-mono font-bold">{ip}</div>
      <div className="text-xs text-muted-foreground">{addressKind(ip)}</div>
    </>
  );
}

function Columns({ names }: { names: string[] }) {
  return (
    <TableHeader className="bg-muted">
      <TableRow>
        {names.map((name) => (
          <TableHead key={name} className="px-4">
            {name}
          </TableHead>
        ))}
      </TableRow>
    </TableHeader>
  );
}

function People({ report, query }: { report: AuditReport; query: AuditQuery }) {
  return (
    <Card className="gap-0 py-0">
      <CardHeader className="border-b px-5 py-4">
        <CardTitle>
          <h2>Who used the site</h2>
        </CardTitle>
      </CardHeader>
      <CardContent className="p-0">
        <Table>
          <Columns
            names={["Person", "Role", "Page visits", "Data requests", "Failed", "Most visited page", "IP addresses", "Last seen"]}
          />
          <TableBody>
            {report.peopleRows.map((person) => (
              <TableRow key={person.email ?? ""}>
                <TableCell className="px-4 py-3">
                  {person.email ? (
                    <Link
                      href={auditHref(query, { q: person.email, kind: "", page: 1 })}
                      className="font-bold underline-offset-4 hover:underline"
                    >
                      {person.email}
                    </Link>
                  ) : (
                    <span className="font-bold">{NOT_SIGNED_IN}</span>
                  )}
                  <div className="text-xs text-muted-foreground">{person.fullName}</div>
                </TableCell>
                <TableCell className="px-4 py-3">
                  {person.role?.replace("_", " ") ?? (person.email ? "No such account" : "—")}
                </TableCell>
                <TableCell className="px-4 py-3 text-base font-bold tabular-nums">{fmtCount(person.visits)}</TableCell>
                <TableCell className="px-4 py-3 tabular-nums">{fmtCount(person.requests)}</TableCell>
                <TableCell className="px-4 py-3 tabular-nums">{fmtCount(person.failures)}</TableCell>
                <TableCell className="px-4 py-3">{person.topPage ? pageName(person.topPage) : "—"}</TableCell>
                <TableCell className="px-4 py-3">
                  {person.ipAddresses.map((ip) => (
                    <Address key={ip} ip={ip} />
                  ))}
                </TableCell>
                <TableCell className="px-4 py-3">{fmtDateTime(person.lastSeen)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}

function Pages({ report, query }: { report: AuditReport; query: AuditQuery }) {
  return (
    <Card className="gap-0 py-0">
      <CardHeader className="border-b px-5 py-4">
        <CardTitle>
          <h2>Most visited pages</h2>
        </CardTitle>
      </CardHeader>
      <CardContent className="max-h-[32rem] overflow-y-auto p-0">
        <Table>
          <Columns names={["Page", "Visits", "People", "Last visit"]} />
          <TableBody>
            {report.pageRows.length === 0 && (
              <TableRow>
                <TableCell colSpan={4} className="h-24 text-center text-muted-foreground">
                  No page visits in this period.
                </TableCell>
              </TableRow>
            )}
            {report.pageRows.map((page) => (
              <TableRow key={page.path}>
                <TableCell className="px-4 py-3">
                  <Link
                    href={auditHref(query, { q: page.path, kind: "visits", page: 1 })}
                    className="font-bold underline-offset-4 hover:underline"
                  >
                    {pageName(page.path)}
                  </Link>
                  <div className="font-mono text-xs text-muted-foreground">{page.path}</div>
                </TableCell>
                <TableCell className="px-4 py-3 text-base font-bold tabular-nums">{fmtCount(page.visits)}</TableCell>
                <TableCell className="px-4 py-3 tabular-nums">{fmtCount(page.people)}</TableCell>
                <TableCell className="px-4 py-3">{fmtDateTime(page.lastVisit)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}

function LogRow({ row }: { row: AuditLog }) {
  const isVisit = row.method === "VISIT";
  return (
    <TableRow>
      <TableCell className="px-4 py-3">{fmtDateTime(row.createdAt)}</TableCell>
      <TableCell className="px-4 py-3">
        <div className="font-bold">{row.userEmail ?? NOT_SIGNED_IN}</div>
        <div className="text-xs text-muted-foreground">{row.userRole?.replace("_", " ")}</div>
      </TableCell>
      <TableCell className="px-4 py-3">
        <div className="font-bold">{isVisit ? `Opened ${pageName(row.path)}` : actionLabel(row.actionName)}</div>
        <div className="font-mono text-xs text-muted-foreground">
          {isVisit ? row.path : `${row.method} ${row.path}`}
        </div>
      </TableCell>
      <TableCell className="max-w-xs px-4 py-3 font-mono text-xs break-words whitespace-normal">
        {Object.entries(row.querySummary)
          .map(([key, value]) => `${key}=${value}`)
          .join(" ") || "—"}
      </TableCell>
      <TableCell className="px-4 py-3">
        <Address ip={row.ipAddress} />
      </TableCell>
      <TableCell className="px-4 py-3" title={row.userAgent ?? undefined}>
        {browserName(row.userAgent)}
      </TableCell>
      <TableCell className="px-4 py-3">
        <Badge variant={row.statusCode >= 400 ? "destructive" : "secondary"}>
          {row.statusCode >= 400 ? `Failed (${row.statusCode})` : "OK"}
        </Badge>
      </TableCell>
    </TableRow>
  );
}

export default async function AuditPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const query = auditQuerySchema.parse(firstValues(await searchParams));
  const [log, report] = await Promise.all([listAuditLogsAction(query), getAuditReportAction(query.days)]);
  requireSession(log);
  if (!log.ok) return <Failure error={log.error} />;
  if (!report.ok) return <Failure error={report.error} />;
  const { rows, total, totalPages } = log.data;
  const totals = [
    ["Page visits", report.data.visits],
    ["People signed in", report.data.people],
    ["IP addresses", report.data.addresses],
  ] as const;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-2xl font-bold tracking-tight">Audit Log</h1>
        <nav aria-label="Period" className="flex flex-wrap gap-1">
          {PERIODS.map(([days, label]) => (
            <Link
              key={days}
              href={auditHref(query, { days, page: 1 })}
              aria-current={query.days === days ? "true" : undefined}
              className={buttonVariants({ variant: query.days === days ? "default" : "outline" })}
            >
              {label}
            </Link>
          ))}
        </nav>
      </div>
      <dl className="grid gap-4 sm:grid-cols-3">
        {totals.map(([label, value]) => (
          <div key={label} className="rounded-xl bg-card p-5 ring-1 ring-foreground/10">
            <dt className="text-sm text-muted-foreground">{label}</dt>
            <dd className="text-3xl font-bold tabular-nums">{fmtCount(value)}</dd>
          </div>
        ))}
      </dl>
      <People report={report.data} query={query} />
      <Pages report={report.data} query={query} />

      <Card className="gap-0 py-0">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 border-b px-5 py-4">
          <CardTitle>
            <h2>Every entry ({fmtCount(total)})</h2>
          </CardTitle>
          <form action="/admin/audit" className="flex flex-wrap items-center gap-2">
            <input type="hidden" name="days" value={query.days} />
            <Input
              key={query.q}
              name="q"
              defaultValue={query.q}
              placeholder="Search person, page or IP"
              aria-label="Search the audit log"
              className="w-72"
            />
            <select key={`kind-${query.kind}`} name="kind" defaultValue={query.kind} aria-label="Kind of entry" className={SELECT}>
              {KINDS.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
            <select name="outcome" defaultValue={query.outcome} aria-label="Outcome" className={SELECT}>
              <option value="">All outcomes</option>
              <option value="success">Succeeded</option>
              <option value="failure">Failed</option>
            </select>
            <Button type="submit">Search</Button>
          </form>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <Columns names={["Time", "Person", "What they did", "Filters used", "IP address", "Browser", "Result"]} />
            <TableBody>
              {rows.length === 0 && (
                <TableRow>
                  <TableCell colSpan={7} className="h-24 text-center text-muted-foreground">
                    No entries match.
                  </TableCell>
                </TableRow>
              )}
              {rows.map((row) => (
                <LogRow key={row.id} row={row} />
              ))}
            </TableBody>
          </Table>
        </CardContent>
        <CardFooter className="justify-between px-5 py-3 text-sm">
          <span>
            Page {query.page} of {fmtCount(totalPages)}
          </span>
          <div className="flex gap-2">
            {query.page > 1 && (
              <Link
                href={auditHref(query, { page: query.page - 1 })}
                className={buttonVariants({ variant: "outline", size: "sm" })}
              >
                Newer
              </Link>
            )}
            {query.page < totalPages && (
              <Link
                href={auditHref(query, { page: query.page + 1 })}
                className={buttonVariants({ variant: "outline", size: "sm" })}
              >
                Older
              </Link>
            )}
          </div>
        </CardFooter>
      </Card>
    </div>
  );
}
