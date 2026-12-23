import { pool } from "@/lib/db";
import type { DashboardKpis, FilterOptions, PermitListRow, PermitQueryParams } from "@/lib/types";

const SORT_COLUMNS: Record<string, string> = {
  id: "id",
  importPermitNumber: "import_permit_number",
  amount: "(summary_raw->>'amount')::numeric",
  requestedDate: "summary_raw->>'requestedDate'",
  decisionDate: "summary_raw->>'decisionDate'",
  agentName: "summary_raw->>'agentName'",
  supplierName: "summary_raw->>'supplierName'",
  status: "summary_raw->>'importPermitStatusDisplayName'",
};

export function buildWhereClause(
  qParams: Omit<PermitQueryParams, "page" | "pageSize" | "sortBy" | "sortDir">
) {
  const conditions: string[] = [];
  const params: unknown[] = [];

  if (qParams.q) {
    params.push(`%${qParams.q}%`);
    conditions.push(`(
      COALESCE(import_permit_number, '') || ' ' ||
      COALESCE(application_id, '') || ' ' ||
      COALESCE(summary_raw->>'performaInvoiceNumber', '') || ' ' ||
      COALESCE(summary_raw->>'agentName', '') || ' ' ||
      COALESCE(summary_raw->>'supplierName', '')
    ) ILIKE $${params.length}`);
  }
  if (qParams.status) {
    params.push(qParams.status);
    conditions.push(`summary_raw->>'importPermitStatusCode' = $${params.length}`);
  }
  if (qParams.submodule) {
    params.push(qParams.submodule);
    conditions.push(`summary_raw->>'submoduleTypeCode' = $${params.length}`);
  }
  if (qParams.port) {
    params.push(qParams.port);
    conditions.push(`summary_raw->>'portOfEntrySH' = $${params.length}`);
  }
  if (qParams.shipping) {
    params.push(qParams.shipping);
    conditions.push(`summary_raw->>'shippingMethodSH' = $${params.length}`);
  }
  if (qParams.payment) {
    params.push(qParams.payment);
    conditions.push(`summary_raw->>'paymentModeSH' = $${params.length}`);
  }
  if (qParams.from) {
    params.push(qParams.from);
    conditions.push(`summary_raw->>'decisionDate' >= $${params.length}`);
  }
  if (qParams.to) {
    params.push(`${qParams.to}T23:59:59Z`);
    conditions.push(`summary_raw->>'decisionDate' <= $${params.length}`);
  }
  if (qParams.minAmount && !Number.isNaN(Number(qParams.minAmount))) {
    params.push(Number(qParams.minAmount));
    conditions.push(`(summary_raw->>'amount')::numeric >= $${params.length}`);
  }
  if (qParams.maxAmount && !Number.isNaN(Number(qParams.maxAmount))) {
    params.push(Number(qParams.maxAmount));
    conditions.push(`(summary_raw->>'amount')::numeric <= $${params.length}`);
  }

  return {
    whereSql: conditions.length ? `WHERE ${conditions.join(" AND ")}` : "",
    params,
  };
}

export async function queryPermits(qParams: PermitQueryParams) {
  const { whereSql, params } = buildWhereClause(qParams);
  const sortCol = SORT_COLUMNS[qParams.sortBy] ?? "id";
  const sortDir = qParams.sortDir === "asc" ? "ASC" : "DESC";
  const offset = (qParams.page - 1) * qParams.pageSize;

  const countSql = `SELECT COUNT(*)::int AS total FROM permits ${whereSql};`;
  const dataSql = `
    SELECT
      id::int AS id,
      import_permit_number AS "importPermitNumber",
      application_id AS "applicationId",
      summary_raw->>'performaInvoiceNumber' AS "performaInvoiceNumber",
      summary_raw->>'agentName' AS "agentName",
      summary_raw->>'supplierName' AS "supplierName",
      summary_raw->>'portOfEntrySH' AS "portOfEntry",
      summary_raw->>'shippingMethodSH' AS "shippingMethod",
      summary_raw->>'paymentModeSH' AS "paymentMode",
      (summary_raw->>'amount')::float8 AS "amount",
      summary_raw->>'currencySH' AS "currency",
      summary_raw->>'currencySymbol' AS "currencySymbol",
      summary_raw->>'importPermitStatusDisplayName' AS "status",
      summary_raw->>'importPermitStatusCode' AS "statusCode",
      summary_raw->>'submoduleTypeCode' AS "submodule",
      summary_raw->>'requestedDate' AS "requestedDate",
      summary_raw->>'decisionDate' AS "decisionDate",
      summary_raw->>'expiryDate' AS "expiryDate",
      summary_raw->>'assignedUser' AS "assignedUser"
    FROM permits
    ${whereSql}
    ORDER BY ${sortCol} ${sortDir} NULLS LAST
    LIMIT $${params.length + 1} OFFSET $${params.length + 2};
  `;

  const [countRes, dataRes] = await Promise.all([
    pool.query<{ total: number }>(countSql, params),
    pool.query<PermitListRow>(dataSql, [...params, qParams.pageSize, offset]),
  ]);

  const total = countRes.rows[0]?.total ?? 0;
  return {
    rows: dataRes.rows,
    total,
    totalPages: Math.max(1, Math.ceil(total / qParams.pageSize)),
  };
}

export async function getDashboardStatsAndFilters(): Promise<{
  kpis: DashboardKpis;
  filters: FilterOptions;
}> {
  const [kpiRes, statusesRes, submodulesRes, portsRes, shipRes, payRes] = await Promise.all([
    pool.query<DashboardKpis>(`
      SELECT
        COUNT(*)::int AS total_permits,
        COUNT(DISTINCT summary_raw->>'agentID')::int AS unique_agents,
        COUNT(DISTINCT summary_raw->>'supplierName')::int AS unique_suppliers,
        COALESCE(SUM((summary_raw->>'amount')::numeric) FILTER (WHERE summary_raw->>'currencySH' = 'USD'), 0)::float8 AS total_usd
      FROM permits;
    `),
    pool.query<{ code: string; label: string }>(`
      SELECT DISTINCT
        summary_raw->>'importPermitStatusCode' AS code,
        summary_raw->>'importPermitStatusDisplayName' AS label
      FROM permits
      WHERE summary_raw->>'importPermitStatusCode' IS NOT NULL
      ORDER BY label;
    `),
    pool.query<{ v: string }>(
      `SELECT DISTINCT summary_raw->>'submoduleTypeCode' AS v FROM permits WHERE summary_raw->>'submoduleTypeCode' IS NOT NULL ORDER BY v;`
    ),
    pool.query<{ v: string }>(
      `SELECT DISTINCT summary_raw->>'portOfEntrySH' AS v FROM permits WHERE summary_raw->>'portOfEntrySH' IS NOT NULL ORDER BY v;`
    ),
    pool.query<{ v: string }>(
      `SELECT DISTINCT summary_raw->>'shippingMethodSH' AS v FROM permits WHERE summary_raw->>'shippingMethodSH' IS NOT NULL ORDER BY v;`
    ),
    pool.query<{ v: string }>(
      `SELECT DISTINCT summary_raw->>'paymentModeSH' AS v FROM permits WHERE summary_raw->>'paymentModeSH' IS NOT NULL ORDER BY v;`
    ),
  ]);

  return {
    kpis: kpiRes.rows[0],
    filters: {
      statuses: statusesRes.rows,
      submodules: submodulesRes.rows.map((r) => r.v),
      ports: portsRes.rows.map((r) => r.v),
      shippingMethods: shipRes.rows.map((r) => r.v),
      paymentModes: payRes.rows.map((r) => r.v),
    },
  };
}

export async function getPermitById(id: number) {
  const res = await pool.query<{
    id: number;
    row_guid: string | null;
    import_permit_number: string | null;
    application_id: string | null;
    summary_raw: Record<string, unknown>;
    detail_raw: Record<string, unknown> | null;
    detail_status: string;
    updated_at: string;
  }>(
    `SELECT id::int, row_guid, import_permit_number, application_id, summary_raw, detail_raw, detail_status, updated_at FROM permits WHERE id = $1;`,
    [id]
  );
  return res.rows[0] ?? null;
}
