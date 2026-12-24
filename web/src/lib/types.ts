/** Mirrors the response models in backend/schemas. */

export const ROLES = ["VIEWER", "ANALYST", "DATA_SCIENTIST", "ADMIN"] as const;
export type Role = (typeof ROLES)[number];

export function hasRole(role: Role, minimum: Role): boolean {
  return ROLES.indexOf(role) >= ROLES.indexOf(minimum);
}

// Auth and administration

export interface User {
  id: number;
  email: string;
  fullName: string;
  role: Role;
  mfaEnabled: boolean;
}

export interface LoginResult {
  mfaRequired: boolean;
  user: User | null;
}

export interface AdminUser extends User {
  isActive: boolean;
  lockedUntil: string | null;
  createdAt: string;
}

export interface TotpSetup {
  user: AdminUser;
  secret: string;
  otpauthUri: string;
  qrSvgDataUri: string;
}

export interface AuditLog {
  id: number;
  userEmail: string | null;
  userRole: string | null;
  ipAddress: string | null;
  method: string;
  path: string;
  actionName: string;
  querySummary: Record<string, unknown>;
  statusCode: number;
  latencyMs: number;
  userAgent: string | null;
  createdAt: string;
}

/** `email` is null for visitors who were not signed in. */
export interface AuditPerson {
  email: string | null;
  fullName: string | null;
  role: Role | null;
  visits: number;
  requests: number;
  failures: number;
  topPage: string | null;
  ipAddresses: string[];
  firstSeen: string;
  lastSeen: string;
}

export interface AuditReport {
  visits: number;
  people: number;
  addresses: number;
  peopleRows: AuditPerson[];
  pageRows: { path: string; visits: number; people: number; lastVisit: string }[];
}

export interface Page<T> {
  rows: T[];
  total: number;
  totalPages: number;
}

// Permits

export type CurrencyMode = "USD" | "ORIGINAL";
export type StorageClass = "COLD_CHAIN" | "FROZEN" | "AMBIENT" | "UNKNOWN";

export interface PermitListRow {
  id: number;
  importPermitNumber: string | null;
  applicationId: string | null;
  performaInvoiceNumber: string | null;
  agentId: number | null;
  agentName: string | null;
  supplierId: number | null;
  supplierName: string | null;
  portOfEntry: string | null;
  shippingMethod: string | null;
  paymentMode: string | null;
  amount: number | null;
  amountUsd: number | null;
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

export interface FilterOptions {
  statuses: { code: string; label: string }[];
  submodules: string[];
  ports: string[];
  shippingMethods: string[];
  paymentModes: string[];
  dosageForms: string[];
}

export interface DashboardKpis {
  totalPermits: number;
  uniqueAgents: number;
  uniqueSuppliers: number;
  totalUsd: number;
}

export interface PermitOverview {
  kpis: DashboardKpis;
  filters: FilterOptions;
}

export interface PermitItem {
  lineItemId: number;
  productId: number;
  brandName: string | null;
  genericName: string | null;
  dosageForm: string | null;
  storageClass: StorageClass;
  manufacturerId: number | null;
  manufacturerName: string | null;
  manufacturerCountry: string | null;
  isAccessory: boolean;
  packSize: number;
  packUnit: string;
  packParseConfidence: string;
  quantity: number | null;
  originalUnitPrice: number | null;
  unitPriceUsd: number | null;
  baseUnitPriceUsd: number | null;
  lineAmountUsd: number | null;
}

export interface PermitDetail {
  id: number;
  rowGuid: string | null;
  importPermitNumber: string | null;
  applicationId: string | null;
  agentId: number | null;
  supplierId: number | null;
  originalCurrency: string | null;
  amountUsd: number | null;
  freightUsd: number | null;
  freightPct: number | null;
  isBrokerIntermediated: boolean;
  clearanceHours: number | null;
  items: PermitItem[];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- raw EFDA JSON, shown as it is
  summaryRaw: Record<string, any>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- raw EFDA JSON, shown as it is
  detailRaw: Record<string, any>;
}

// Analytics

/** Permits in one currency, with the amount in that currency. */
export interface CurrencyTotal {
  currency: string;
  permits: number;
  amount: number;
}

export interface Coverage {
  allPermits: number;
  currencies: CurrencyTotal[];
}

export interface Kpis {
  permits: number;
  lineItems: number;
  amountUsd: number;
  freightUsd: number;
  agents: number;
  suppliers: number;
  manufacturers: number;
  brokerPermits: number;
  medianClearanceHours: number | null;
  originalTotals: CurrencyTotal[];
}

export interface RankedEntity {
  id: number;
  name: string;
  country: string | null;
  amountUsd: number;
  permits: number;
}

export interface StackCell {
  category: string;
  series: string;
  amountUsd: number;
  permits: number;
}

export interface Slice {
  label: string;
  amountUsd: number;
  permits: number;
}

export interface BulletMonth {
  month: string;
  amountUsd: number;
  benchmarkUsd: number | null;
}

export interface Funnel {
  requested: number;
  assigned: number;
  approved: number;
  rejected: number;
}

export interface CountryFlow {
  countryCode: string;
  countryName: string;
  amountUsd: number;
  brokerAmountUsd: number;
  lineItems: number;
}

export interface Sankey {
  nodes: { id: string; label: string; layer: number }[];
  links: { source: string; target: string; amountUsd: number }[];
}

export interface BrokerMatrix {
  directUsd: number;
  brokerUsd: number;
  unknownUsd: number;
  cells: { manufacturerCountry: string; supplierCountry: string; amountUsd: number; lineItems: number }[];
}

export interface TreeNode {
  name: string;
  value: number;
  children: TreeNode[];
}

export interface TrendPoint {
  month: string;
  series: string;
  amountUsd: number;
  permits: number;
}

export interface MonthNameCell {
  month: string;
  submodule: string;
  key: string;
  name: string;
  amountUsd: number;
}

export interface Hierarchy {
  tree: TreeNode[];
  /** How much of each submodule the names in the tree stand for. */
  coverage: { submodule: string; names: number; namesShown: number; amountUsd: number; shownUsd: number }[];
}

export interface DayHourCell {
  weekday: number;
  hour: number;
  permits: number;
}

export interface LifecycleBar {
  permitId: number;
  label: string;
  requestedAt: string;
  decisionAt: string;
  expiryAt: string;
}

export interface RegistrationBar {
  productId: number;
  label: string;
  registrationDate: string;
  expiryDate: string;
  amountUsd: number;
}

export interface Timeline {
  permits: LifecycleBar[];
  registrations: RegistrationBar[];
}

export interface PriceGroup {
  productId: number;
  presentationId: number | null;
  packSize: number;
  packUnit: string;
  packParseConfidence: string;
  brandName: string | null;
  genericName: string | null;
  lineItems: number;
  months: number;
  suppliers: number;
}

export interface Candle {
  month: string;
  open: number;
  high: number;
  low: number;
  close: number;
  lineItems: number;
}

export interface SupplierBox {
  supplierId: number;
  supplier: string;
  low: number;
  q1: number;
  median: number;
  q3: number;
  high: number;
  outliers: number[];
  lineItems: number;
}

export interface ScatterPoint {
  permitId: number;
  quantity: number;
  baseUnitPriceUsd: number;
  amountUsd: number;
  supplier: string | null;
}

export interface PriceAnalysis {
  packUnit: string;
  candles: Candle[];
  boxes: SupplierBox[];
  points: ScatterPoint[];
}

export interface ClearanceDensity {
  port: string;
  permits: number;
  q1: number;
  median: number;
  q3: number;
  points: { hours: number; density: number }[];
}

export interface Histogram {
  bins: { low: number; high: number; permits: number }[];
  excluded: number;
}

export interface Distributions {
  clearance: ClearanceDensity[];
  freightPct: Histogram;
  orderSizeUsd: Histogram;
}

// Entity profiles

export const ENTITY_KINDS = ["agents", "suppliers", "manufacturers", "products"] as const;
export type EntityKind = (typeof ENTITY_KINDS)[number];

export interface MonthValue {
  month: string;
  amountUsd: number;
  permits: number;
}

export interface PriceComparison {
  productId: number;
  productName: string;
  presentationId: number | null;
  packSize: number;
  packUnit: string;
  supplierId: number | null;
  supplierName: string | null;
  lineItems: number;
  medianPriceUsd: number;
  marketMedianUsd: number;
  marketLineItems: number;
  ratio: number;
  outlierLines: number;
  isPriceOutlier: boolean;
  isBroker: boolean;
  brokerMarkupPct: number | null;
}

export interface PartnerRow {
  id: number;
  name: string;
  country: string | null;
  amountUsd: number;
  permits: number;
  lastMonth: string | null;
}

export interface ScoreAxis {
  axis: string;
  score: number;
  value: number;
}

export interface EntityProfile {
  id: number;
  kind: EntityKind;
  name: string;
  subtitle: string | null;
  country: string | null;
  variants: string[];
  facts: Record<string, string>;
  totals: {
    amountUsd: number;
    permits: number;
    lineItems: number;
    firstMonth: string | null;
    lastMonth: string | null;
  };
  scorecard: ScoreAxis[];
  trend: MonthValue[];
  partners: { kind: EntityKind; rows: PartnerRow[] }[];
  prices: PriceComparison[];
}

// Medicines and medical devices by name

export type NameKind = "generic" | "brand";

export interface NamePage {
  rows: {
    key: string;
    name: string;
    amountUsd: number;
    permits: number;
    lineItems: number;
    related: number;
    lastMonth: string | null;
  }[];
  total: number;
  totalPages: number;
}

export interface SelectedName {
  kind: NameKind;
  key: string;
  name: string;
}

export interface CatalogRank {
  key: string;
  name: string;
  amountUsd: number;
  permits: number;
}

export interface CatalogReport {
  selected: SelectedName[];
  totals: {
    amountUsd: number;
    permits: number;
    lineItems: number;
    otherCurrencyLines: number;
    names: number;
    brands: number;
    agents: number;
    suppliers: number;
    manufacturers: number;
    countries: number;
    firstMonth: string | null;
    lastMonth: string | null;
  };
  trend: { month: string; series: string; amountUsd: number; permits: number }[];
  names: CatalogRank[];
  brands: CatalogRank[];
  forms: CatalogRank[];
  agents: CatalogRank[];
  suppliers: CatalogRank[];
  manufacturers: CatalogRank[];
  countries: CatalogRank[];
  ports: CatalogRank[];
  prices: {
    productId: number;
    brand: string | null;
    name: string | null;
    dosageForm: string | null;
    strength: string | null;
    dosageUnit: string | null;
    packSize: number;
    packUnit: string;
    prices: number;
    low: number;
    median: number;
    high: number;
    last: number;
    lastMonth: string | null;
  }[];
  permits: {
    permitId: number;
    importPermitNumber: string | null;
    decidedAt: string | null;
    agent: string | null;
    supplier: string | null;
    manufacturer: string | null;
    brand: string | null;
    name: string | null;
    quantity: number | null;
    unitPrice: number | null;
    currency: string | null;
  }[];
}
