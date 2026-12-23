import { NextRequest, NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { buildWhereClause } from "@/lib/permits-queries";

function csvCell(val: unknown): string {
  const str = val == null ? "" : String(val);
  return `"${str.replace(/"/g, '""')}"`;
}

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const { whereSql, params } = buildWhereClause({
    q: (sp.get("q") ?? "").trim(),
    status: (sp.get("status") ?? "").trim(),
    submodule: (sp.get("submodule") ?? "").trim(),
    port: (sp.get("port") ?? "").trim(),
    shipping: (sp.get("shipping") ?? "").trim(),
    payment: (sp.get("payment") ?? "").trim(),
    from: (sp.get("from") ?? "").trim(),
    to: (sp.get("to") ?? "").trim(),
    minAmount: (sp.get("minAmount") ?? "").trim(),
    maxAmount: (sp.get("maxAmount") ?? "").trim(),
  });

  const sql = `
    SELECT
      id,
      import_permit_number,
      application_id,
      summary_raw->>'performaInvoiceNumber' AS proforma,
      summary_raw->>'importPermitStatusDisplayName' AS status,
      summary_raw->>'submoduleTypeCode' AS submodule,
      summary_raw->>'agentName' AS agent_name,
      summary_raw->>'supplierName' AS supplier_name,
      summary_raw->>'portOfEntrySH' AS port,
      summary_raw->>'shippingMethodSH' AS shipping,
      summary_raw->>'paymentModeSH' AS payment,
      summary_raw->>'amount' AS amount,
      summary_raw->>'currencySH' AS currency,
      summary_raw->>'requestedDate' AS requested_date,
      summary_raw->>'decisionDate' AS decision_date
    FROM permits
    ${whereSql}
    ORDER BY id DESC;
  `;

  const result = await pool.query(sql, params);
  const headers = [
    "ID",
    "Permit Number",
    "Application ID",
    "Proforma Invoice",
    "Status",
    "Submodule",
    "Agent",
    "Supplier",
    "Port",
    "Shipping",
    "Payment",
    "Amount",
    "Currency",
    "Requested Date",
    "Decision Date",
  ];
  const lines = [headers.join(",")];
  for (const r of result.rows) {
    lines.push(
      [
        r.id,
        r.import_permit_number,
        r.application_id,
        r.proforma,
        r.status,
        r.submodule,
        r.agent_name,
        r.supplier_name,
        r.port,
        r.shipping,
        r.payment,
        r.amount,
        r.currency,
        r.requested_date,
        r.decision_date,
      ]
        .map(csvCell)
        .join(",")
    );
  }

  return new NextResponse(lines.join("\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="efda_permits_filtered.csv"`,
    },
  });
}
