import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { CompleteJsonExplorer } from "@/components/CompleteJsonExplorer";
import { ProductItemsTable } from "@/components/ProductItemsTable";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { getPermitById } from "@/lib/permits-queries";

export const dynamic = "force-dynamic";

function fmtDate(val: unknown) {
  if (!val || typeof val !== "string") return "—";
  return new Date(val).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" });
}

function KeyVal({ label, value }: { label: string; value: unknown }) {
  const display = value === null || value === undefined || value === "" ? "—" : String(value);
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
  if (!Number.isInteger(numericId)) notFound();

  const row = await getPermitById(numericId);
  if (!row) notFound();

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const d: Record<string, any> = row.detail_raw ?? {};
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const s: Record<string, any> = row.summary_raw ?? {};
  const agent = d.agent ?? {};
  const supplier = d.supplier ?? {};
  const supAddr = supplier.address ?? {};
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const items: Record<string, any>[] = Array.isArray(d.importPermitDetails)
    ? d.importPermitDetails
    : [];

  let eswUser: Record<string, unknown> = {};
  if (typeof d.eswUserInfo === "string") {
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
                Permit {d.importPermitNumber ?? row.import_permit_number ?? `#${row.id}`}
              </h1>
              <Badge
                variant="outline"
                className="border-emerald-600/20 bg-emerald-500/10 text-emerald-700"
              >
                {d.importPermitStatus?.displayName ?? s.importPermitStatusDisplayName ?? "Unknown"}
              </Badge>
              <Badge variant="secondary">{d.submodule?.name ?? s.submoduleTypeCode ?? "—"}</Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              DB ID: <span className="font-mono">{row.id}</span> · Application ID:{" "}
              <span className="font-mono">{d.applicationId ?? row.application_id ?? "—"}</span> ·
              UUID: <span className="font-mono">{row.row_guid ?? d.rowGuid ?? "—"}</span>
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
            <KeyVal label="Name" value={agent.name ?? s.agentName} />
            <KeyVal label="License Number" value={agent.licenseNumber} />
            <KeyVal label="TIN" value={agent.tin ?? eswUser.tin} />
            <KeyVal label="ESW User ID" value={eswUser.userId ?? s.createdByUsername} />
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
            <KeyVal label="Supplier Name" value={supplier.name ?? s.supplierName} />
            <KeyVal label="Country" value={supAddr.country?.name} />
            <KeyVal label="City" value={supAddr.city} />
            <KeyVal label="Address" value={supAddr.line1 ?? supAddr.placeName} />
            <KeyVal label="Email" value={supplier.email} />
            <KeyVal label="Phone" value={supplier.phone} />
            <KeyVal label="Website" value={supplier.website} />
          </CardContent>
        </Card>
      </div>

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
