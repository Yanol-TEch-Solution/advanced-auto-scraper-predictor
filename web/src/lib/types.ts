export interface PermitListRow {
  id: number;
  importPermitNumber: string | null;
  applicationId: string | null;
  performaInvoiceNumber: string | null;
  agentName: string | null;
  supplierName: string | null;
  portOfEntry: string | null;
  shippingMethod: string | null;
  paymentMode: string | null;
  amount: number | null;
  currency: string | null;
  currencySymbol: string | null;
  status: string | null;
  statusCode: string | null;
  submodule: string | null;
  requestedDate: string | null;
  decisionDate: string | null;
  expiryDate: string | null;
  assignedUser: string | null;
}

export interface PermitQueryParams {
  page: number;
  pageSize: number;
  q: string;
  status: string;
  submodule: string;
  port: string;
  shipping: string;
  payment: string;
  from: string;
  to: string;
  minAmount: string;
  maxAmount: string;
  sortBy: string;
  sortDir: "asc" | "desc";
}

export interface FilterOptions {
  statuses: { code: string; label: string }[];
  submodules: string[];
  ports: string[];
  shippingMethods: string[];
  paymentModes: string[];
}

export interface DashboardKpis {
  total_permits: number;
  unique_agents: number;
  unique_suppliers: number;
  total_usd: number;
}
