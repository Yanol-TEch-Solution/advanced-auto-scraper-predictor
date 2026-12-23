import type { StorageClass } from "@/lib/types";

const EMPTY = "—";

export const STORAGE_LABELS: Record<StorageClass, string> = {
  COLD_CHAIN: "Cold chain (2–8 °C)",
  FROZEN: "Frozen",
  AMBIENT: "Ambient",
  UNKNOWN: "Not stated",
};

// The time zone is fixed so the server and the browser print the same text.
const TIME_ZONE = "Africa/Addis_Ababa";
const DATE = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: TIME_ZONE });
const DATE_TIME = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "medium", timeZone: TIME_ZONE });
const MONTH = new Intl.DateTimeFormat("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
const COMPACT = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });
const COUNT = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });

export function fmtDate(iso: string | null | undefined): string {
  return iso ? DATE.format(new Date(iso)) : EMPTY;
}

export function fmtDateTime(iso: string | null | undefined): string {
  return iso ? DATE_TIME.format(new Date(iso)) : EMPTY;
}

export function fmtMonth(isoDate: string | null | undefined): string {
  return isoDate ? MONTH.format(new Date(isoDate)) : EMPTY;
}

export function fmtCount(value: number | null | undefined): string {
  return value == null ? EMPTY : COUNT.format(value);
}

export function fmtCompactUsd(value: number | null | undefined): string {
  return value == null ? EMPTY : `$${COMPACT.format(value)}`;
}

export function fmtUsd(value: number | null | undefined, digits = 0): string {
  if (value == null) return EMPTY;
  return `$${value.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
}

/** Unit prices run from fractions of a cent to millions, so small ones keep significant digits. */
export function fmtPrice(value: number | null | undefined): string {
  if (value == null) return EMPTY;
  if (value >= 1 || value === 0) return fmtUsd(value, 2);
  return `$${value.toLocaleString("en-US", { maximumSignificantDigits: 3 })}`;
}

export function fmtPercent(value: number | null | undefined, digits = 1): string {
  return value == null ? EMPTY : `${value.toLocaleString("en-US", { maximumFractionDigits: digits })}%`;
}

export function fmtHours(hours: number | null | undefined): string {
  if (hours == null) return EMPTY;
  const seconds = hours * 3600;
  const short = (value: number) => value.toLocaleString("en-US", { maximumSignificantDigits: 3 });
  if (seconds < 60) return `${short(seconds)} s`;
  if (seconds < 3600) return `${short(seconds / 60)} min`;
  if (hours < 48) return `${short(hours)} h`;
  return `${short(hours / 24)} days`;
}

export function fmtPack(size: number, unit: string): string {
  const name = unit === "UNIT" ? (size === 1 ? "unit" : "units") : unit === "TESTS" ? "tests" : unit.toLowerCase();
  return `${size.toLocaleString("en-US", { maximumFractionDigits: 4 })} ${name}`;
}
