import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import { getMeAction } from "@/actions/auth.actions";
import { getPermitAction } from "@/actions/permits.actions";
import { CompleteJsonExplorer } from "@/components/CompleteJsonExplorer";
import { EntityLink } from "@/components/EntityLink";
import { Failure } from "@/components/Failure";
import { NormalizedItemsTable } from "@/components/NormalizedItemsTable";
import { ProductItemsTable } from "@/components/ProductItemsTable";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { fmtHours, fmtPercent, fmtUsd } from "@/lib/format";
import { requireSession } from "@/lib/require-session";
import { hasRole } from "@/lib/types";

function fmtDate(val: unknown) {
  if (!val || typeof val !== "string") return "—";
  return new Date(val).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" });
}

function KeyVal({ label, value, children }: { label: string; value?: unknown; children?: ReactNode }) {
  const display = children ?? (value === null || value === undefined || value === "" ? "—" : String(value));
  return (
    <div className="flex justify-between gap-4 py-1.5 text-xs">
      <span className="text-muted-foreground">{label}</span>
      <span className="text-right font-medium">{display}</span>
    </div>
  );
}

export default async function PermitDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const numericId = Number(id);
  if (!Number.isSafeInteger(numericId) || numericId < 1) notFound();

  const [permit, me] = await Promise.all([getPermitAction(numericId), getMeAction()]);
  const result = requireSession(permit);
  if (!result.ok) return <Failure error={result.error} />;
  const row = result.data;
  const canOpenEntities = me.ok && hasRole(me.data.role, "ANALYST");

  const d = row.detailRaw;
  const s = row.summaryRaw;
  const agent = d.agent ?? {};
  const supplier = d.supplier ?? {};
  const supAddr = supplier.address ?? {};
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- raw EFDA JSON
  const items: Record<string, any>[] = Array.isArray(d.importPermitDetails)
    ? d.importPermitDetails
    : [];

  const isMasked = d.eswUserInfo === "***";
  let eswUser: Record<string, unknown> = {};
  if (typeof d.eswUserInfo === "string" && !isMasked) {
    try {
      eswUser = JSON.parse(d.eswUserInfo);
    } catch {
      eswUser = { raw: d.eswUserInfo };
    }
  }

  const currencySymbol = d.currency?.symbol ?? s.currencySymbol ?? "";
  const currencyCode = d.currency?.shortName ?? s.currencySH ?? "";

  return (
    <div className="space-y-6">
      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-4 pt-6">
          <div className="space-y-1.5">
            <Link
              href="/"
              className={buttonVariants({
                variant: "ghost",
                size: "sm",
                className: "-ml-2 h-7 px-2 text-xs text-muted-foreground",
              })}
            >
              <ArrowLeft className="mr-1.5 h-3.5 w-3.5" /> Back to Permits Table
            </Link>
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-xl font-bold">
                Permit {d.importPermitNumber ?? row.importPermitNumber ?? `#${row.id}`}
              </h1>
              <Badge
                variant="outline"
                className="border-emerald-600/20 bg-emerald-500/10 text-emerald-700"
              >
                {d.importPermitStatus?.displayName ?? s.importPermitStatusDisplayName ?? "Unknown"}
              </Badge>
              {row.isBrokerIntermediated && <Badge variant="outline">Broker supply</Badge>}
              <Badge variant="secondary">{d.submodule?.name ?? s.submoduleTypeCode ?? "—"}</Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              DB ID: <span className="font-mono">{row.id}</span> · Application ID:{" "}
              <span className="font-mono">{d.applicationId ?? row.applicationId ?? "—"}</span> ·
              UUID: <span className="font-mono">{row.rowGuid ?? d.rowGuid ?? "—"}</span>
            </p>
          </div>
          <div className="text-right">
            <div className="text-xs uppercase tracking-wider text-muted-foreground">
              Total Permit Amount
            </div>
            <div className="text-2xl font-bold">
              {d.amount != null
                ? `${currencySymbol}${Number(d.amount).toLocaleString("en-US", {
                    minimumFractionDigits: 2,
                  })} ${currencyCode}`
                : "—"}
            </div>
            {row.originalCurrency !== "USD" && (
              <div className="text-sm text-muted-foreground">≈ {fmtUsd(row.amountUsd, 2)}</div>
            )}
            <div className="text-xs text-muted-foreground">
              Pro-forma Invoice: {d.performaInvoiceNumber ?? s.performaInvoiceNumber ?? "—"}
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
        <Card className="gap-2 py-4">
          <CardHeader className="pb-1">
            <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Permit &amp; Timeline
            </CardTitle>
          </CardHeader>
          <CardContent className="divide-y">
            <KeyVal label="Permit Type" value={d.importPermitType?.name} />
            <KeyVal label="App Type Code" value={d.applicationTypeCode} />
            <KeyVal label="ESW Tracker ID" value={d.eswTrackerId} />
            <KeyVal label="Requested Date" value={fmtDate(d.requestedDate ?? s.requestedDate)} />
            <KeyVal label="Submission Date" value={fmtDate(s.submissionDate)} />
            <KeyVal label="Decision Date" value={fmtDate(s.decisionDate)} />
            <KeyVal label="Expiry Date" value={fmtDate(d.expiryDate ?? s.expiryDate)} />
            <KeyVal label="Clearance Time" value={fmtHours(row.clearanceHours)} />
            <KeyVal label="Remark" value={d.remark} />
          </CardContent>
        </Card>

        <Card className="gap-2 py-4">
          <CardHeader className="pb-1">
            <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Logistics &amp; Costs
            </CardTitle>
          </CardHeader>
          <CardContent className="divide-y">
            <KeyVal label="Port of Entry" value={d.portOfEntry?.name ?? s.portOfEntry} />
            <KeyVal label="Shipping Method" value={d.shippingMethod?.name ?? s.shippingMethod} />
            <KeyVal label="Payment Mode" value={d.paymentMode?.name ?? s.paymentMode} />
            <KeyVal label="Delivery" value={d.delivery} />
            <KeyVal label="Freight Cost" value={d.freightCost} />
            <KeyVal label="Freight Share" value={fmtPercent(row.freightPct)} />
            <KeyVal label="Insurance" value={d.insurance} />
            <KeyVal label="Discount" value={d.discount} />
            <KeyVal label="Maintenance / Install" value={d.maintenanceCost ?? d.installationCost} />
          </CardContent>
        </Card>

        <Card className="gap-2 py-4">
          <CardHeader className="pb-1">
            <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Agent / Importer
            </CardTitle>
          </CardHeader>
          <CardContent className="divide-y">
            <KeyVal label="Name">
              <EntityLink kind="agents" id={canOpenEntities ? row.agentId : null}>
                {agent.name ?? s.agentName ?? "—"}
              </EntityLink>
            </KeyVal>
            <KeyVal label="License Number" value={agent.licenseNumber} />
            <KeyVal label="TIN" value={agent.tin ?? (isMasked ? "***" : eswUser.tin)} />
            <KeyVal label="ESW User ID" value={isMasked ? "***" : (eswUser.userId ?? s.createdByUsername)} />
            <KeyVal label="Assigned User" value={s.assignedUser} />
            <KeyVal label="Phone" value={agent.phone} />
            <KeyVal label="Email" value={agent.email} />
            <KeyVal label="Approved" value={agent.isApproved} />
          </CardContent>
        </Card>

        <Card className="gap-2 py-4">
          <CardHeader className="pb-1">
            <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Supplier Details
            </CardTitle>
          </CardHeader>
          <CardContent className="divide-y">
            <KeyVal label="Supplier Name">
              <EntityLink kind="suppliers" id={canOpenEntities ? row.supplierId : null}>
                {supplier.name ?? s.supplierName ?? "—"}
              </EntityLink>
            </KeyVal>
            <KeyVal label="Country" value={supAddr.country?.name} />
            <KeyVal label="City" value={supAddr.city} />
            <KeyVal label="Address" value={supAddr.line1 ?? supAddr.placeName} />
            <KeyVal label="Email" value={supplier.email} />
            <KeyVal label="Phone" value={supplier.phone} />
            <KeyVal label="Website" value={supplier.website} />
          </CardContent>
        </Card>
      </div>

      <NormalizedItemsTable items={row.items} canOpenEntities={canOpenEntities} />

      <ProductItemsTable
        items={items}
        currencySymbol={currencySymbol}
        currencyCode={currencyCode}
      />

      <Separator />

      <CompleteJsonExplorer
        title="Complete Permit Detail Fields (detail_raw — All Nested Keys)"
        data={d}
      />
      <CompleteJsonExplorer title="Complete List Summary Fields (summary_raw)" data={s} />
    </div>
  );
}
