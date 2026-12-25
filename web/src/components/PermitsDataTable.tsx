"use client";

import { useEffect, useMemo, useState, useTransition, type KeyboardEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  flexRender,
  getCoreRowModel,
  useReactTable,
  type ColumnDef,
  type VisibilityState,
} from "@tanstack/react-table";
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Columns3,
  Download,
  RotateCcw,
  Search,
  SlidersHorizontal,
} from "lucide-react";
import { EntityLink } from "@/components/EntityLink";
import { Segmented } from "@/components/Segmented";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { fmtDate, STORAGE_LABELS } from "@/lib/format";
import type { FilterOptions, PermitListRow } from "@/lib/types";
import { PAGE_SIZES, type PermitQuery } from "@/lib/validators/permits";

const ALL_VALUE = "__ALL__";
const COLUMN_NAMES: Record<string, string> = {
  id: "ID",
  importPermitNumber: "Permit / App #",
  performaInvoiceNumber: "Pro-forma #",
  status: "Status",
  agentName: "Importer / Agent",
  supplierName: "Supplier",
  logistics: "Port & Mode",
  paymentMode: "Payment",
  amount: "Amount",
  requestedDate: "Requested",
  decisionDate: "Decision Date",
  assignedUser: "Assigned User",
};
/** Stays at the right edge when the table is wider than the window. */
const pinned = (columnId: string) => (columnId === "actions" ? "sticky right-0" : "");
const ACCESSORY_LABELS = { "": "Products & Accessories", true: "Accessories only", false: "Without accessories" };

function fmtMoney(amount: number | null, symbol: string | null, currency: string | null) {
  if (amount == null) return "—";
  const formatted = new Intl.NumberFormat("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
  return `${symbol ?? ""}${formatted} ${currency ?? ""}`.trim();
}

function statusBadgeClass(code: string | null) {
  switch (code) {
    case "APR":
      return "border-emerald-600/20 bg-emerald-500/10 text-emerald-700";
    case "REJ":
    case "CNL":
      return "border-rose-600/20 bg-rose-500/10 text-rose-700";
    default:
      return "border-amber-600/20 bg-amber-500/10 text-amber-700";
  }
}

export function PermitsDataTable({
  rows,
  total,
  totalPages,
  query,
  filters,
  canOpenEntities,
  canExport,
}: {
  rows: PermitListRow[];
  total: number;
  totalPages: number;
  query: PermitQuery;
  filters: FilterOptions;
  canOpenEntities: boolean;
  canExport: boolean;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [searchInput, setSearchInput] = useState(query.q);
  const [showAdvanced, setShowAdvanced] = useState(
    Boolean(
      query.shipping ||
        query.payment ||
        query.from ||
        query.to ||
        query.minAmount ||
        query.maxAmount ||
        query.dosageForm ||
        query.inn ||
        query.storage ||
        query.accessory
    )
  );
  const [columnVisibility, setColumnVisibility] = useState<VisibilityState>({
    performaInvoiceNumber: false,
    paymentMode: false,
    requestedDate: false,
    assignedUser: false,
  });

  useEffect(() => {
    setSearchInput(query.q);
  }, [query.q]);

  const navigateWith = (patch: Partial<PermitQuery>) => {
    const next: PermitQuery = { ...query, ...patch };
    const sp = new URLSearchParams();
    Object.entries(next).forEach(([k, v]) => {
      if (v !== "" && v !== undefined && v !== null) {
        if (k === "page" && v === 1) return;
        if (k === "pageSize" && v === 25) return;
        if (k === "sortBy" && v === "id") return;
        if (k === "sortDir" && v === "desc") return;
        if (k === "currency" && v === "USD") return;
        sp.set(k, String(v));
      }
    });
    startTransition(() => {
      router.push(sp.toString() ? `/?${sp.toString()}` : "/");
    });
  };

  /** Applies a typed filter when the field is left, but only if it changed. */
  const commit = (patch: Partial<PermitQuery>) => {
    if (Object.entries(patch).some(([key, value]) => query[key as keyof PermitQuery] !== value)) {
      navigateWith({ ...patch, page: 1 });
    }
  };
  const blurOnEnter = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") e.currentTarget.blur();
  };

  useEffect(() => {
    if (searchInput === query.q) return;
    const t = setTimeout(() => {
      navigateWith({ q: searchInput, page: 1 });
    }, 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchInput]);

  const toggleSort = (colId: PermitQuery["sortBy"]) => {
    const isSame = query.sortBy === colId;
    const nextDir = isSame && query.sortDir === "desc" ? "asc" : "desc";
    navigateWith({ sortBy: colId, sortDir: nextDir, page: 1 });
  };

  const SortHeader = ({ id, label }: { id: PermitQuery["sortBy"]; label: string }) => {
    const active = query.sortBy === id;
    return (
      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={() => toggleSort(id)}
        className="-ml-2 h-8 px-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground hover:text-foreground"
      >
        {label}
        {active ? (
          query.sortDir === "asc" ? (
            <ArrowUp className="ml-1 h-3.5 w-3.5" />
          ) : (
            <ArrowDown className="ml-1 h-3.5 w-3.5" />
          )
        ) : (
          <ArrowUpDown className="ml-1 h-3.5 w-3.5 opacity-50" />
        )}
      </Button>
    );
  };

  const columns = useMemo<ColumnDef<PermitListRow>[]>(
    () => [
      {
        accessorKey: "id",
        header: () => <SortHeader id="id" label="ID" />,
        cell: ({ row }) => (
          <span className="font-mono text-xs text-muted-foreground">#{row.original.id}</span>
        ),
      },
      {
        accessorKey: "importPermitNumber",
        header: () => <SortHeader id="importPermitNumber" label="Permit / App #" />,
        cell: ({ row }) => (
          <div>
            <div className="font-medium">{row.original.importPermitNumber ?? "—"}</div>
            <div className="text-xs text-muted-foreground">
              App: {row.original.applicationId ?? "—"}
            </div>
          </div>
        ),
      },
      {
        accessorKey: "performaInvoiceNumber",
        header: "Pro-forma #",
        cell: ({ row }) => (
          <span className="text-xs">{row.original.performaInvoiceNumber ?? "—"}</span>
        ),
      },
      {
        accessorKey: "status",
        header: () => <SortHeader id="status" label="Status" />,
        cell: ({ row }) => (
          <div className="flex flex-col items-start gap-1">
            <Badge variant="outline" className={statusBadgeClass(row.original.statusCode)}>
              {row.original.status ?? row.original.statusCode ?? "Unknown"}
            </Badge>
            {row.original.submodule && (
              <span className="text-xs font-medium text-muted-foreground">
                {row.original.submodule}
              </span>
            )}
          </div>
        ),
      },
      {
        accessorKey: "agentName",
        header: () => <SortHeader id="agentName" label="Importer / Agent" />,
        cell: ({ row }) => (
          <div className="max-w-[230px] truncate font-medium" title={row.original.agentName ?? ""}>
            <EntityLink kind="agents" id={canOpenEntities ? row.original.agentId : null}>
              {row.original.agentName ?? "—"}
            </EntityLink>
          </div>
        ),
      },
      {
        accessorKey: "supplierName",
        header: () => <SortHeader id="supplierName" label="Supplier" />,
        cell: ({ row }) => (
          <div
            className="max-w-[230px] truncate text-muted-foreground"
            title={row.original.supplierName ?? ""}
          >
            <EntityLink kind="suppliers" id={canOpenEntities ? row.original.supplierId : null}>
              {row.original.supplierName ?? "—"}
            </EntityLink>
          </div>
        ),
      },
      {
        id: "logistics",
        header: "Port & Mode",
        cell: ({ row }) => (
          <div className="text-xs">
            <div>{row.original.portOfEntry ?? "—"}</div>
            <div className="text-muted-foreground">{row.original.shippingMethod ?? "—"}</div>
          </div>
        ),
      },
      {
        accessorKey: "paymentMode",
        header: "Payment",
        cell: ({ row }) => (
          <span className="text-xs text-muted-foreground">{row.original.paymentMode ?? "—"}</span>
        ),
      },
      {
        accessorKey: "amount",
        header: () => <SortHeader id="amount" label={query.currency === "USD" ? "Amount (USD)" : "Amount"} />,
        cell: ({ row }) => (
          <span className="whitespace-nowrap font-semibold">
            {/* Nothing is converted, so a permit in another currency shows its own amount. */}
            {query.currency === "USD" && row.original.amountUsd !== null
              ? fmtMoney(row.original.amountUsd, "$", "USD")
              : fmtMoney(row.original.amount, row.original.currencySymbol, row.original.currency)}
          </span>
        ),
      },
      {
        accessorKey: "requestedDate",
        header: () => <SortHeader id="requestedDate" label="Requested" />,
        cell: ({ row }) => (
          <span className="whitespace-nowrap text-xs text-muted-foreground">
            {fmtDate(row.original.requestedDate)}
          </span>
        ),
      },
      {
        accessorKey: "decisionDate",
        header: () => <SortHeader id="decisionDate" label="Decision Date" />,
        cell: ({ row }) => (
          <span className="whitespace-nowrap text-xs text-muted-foreground">
            {fmtDate(row.original.decisionDate)}
          </span>
        ),
      },
      {
        accessorKey: "assignedUser",
        header: "Assigned User",
        cell: ({ row }) => (
          <span className="text-xs text-muted-foreground">{row.original.assignedUser ?? "—"}</span>
        ),
      },
      {
        id: "actions",
        header: "Action",
        cell: ({ row }) => (
          <Link
            href={`/permits/${row.original.id}`}
            className={buttonVariants({ size: "sm" })}
          >
            View Details <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
          </Link>
        ),
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [query.sortBy, query.sortDir, query.currency, canOpenEntities]
  );

  const table = useReactTable({
    data: rows,
    columns,
    state: { columnVisibility },
    onColumnVisibilityChange: setColumnVisibility,
    manualPagination: true,
    manualSorting: true,
    pageCount: totalPages,
    getCoreRowModel: getCoreRowModel(),
  });

  const exportUrl = useMemo(() => {
    const sp = new URLSearchParams();
    (
      [
        "q",
        "status",
        "submodule",
        "port",
        "shipping",
        "payment",
        "from",
        "to",
        "minAmount",
        "maxAmount",
        "currency",
        "dosageForm",
        "inn",
        "storage",
        "accessory",
      ] as const
    ).forEach((k) => {
      if (query[k]) sp.set(k, query[k]);
    });
    return `/api/exports/csv?${sp.toString()}`;
  }, [query]);

  return (
    <Card className="gap-0 overflow-hidden py-0">
      <CardHeader className="space-y-3 border-b p-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative min-w-[260px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search Permit #, Application #, Pro-forma #, Agent, or Supplier..."
              className="pl-9"
            />
          </div>

          <Select
            value={query.status || ALL_VALUE}
            onValueChange={(v) => navigateWith({ status: !v || v === ALL_VALUE ? "" : v, page: 1 })}
          >
            <SelectTrigger className="w-[175px]">
              <SelectValue>
                {filters.statuses.find((s) => s.code === query.status)?.label ?? "All Statuses"}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL_VALUE}>All Statuses</SelectItem>
              {filters.statuses.map((s) => (
                <SelectItem key={s.code} value={s.code}>
                  {s.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select
            value={query.submodule || ALL_VALUE}
            onValueChange={(v) => navigateWith({ submodule: !v || v === ALL_VALUE ? "" : v, page: 1 })}
          >
            <SelectTrigger className="w-[140px]">
              <SelectValue>{query.submodule || "All Types"}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL_VALUE}>All Types</SelectItem>
              {filters.submodules.map((m) => (
                <SelectItem key={m} value={m}>
                  {m}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select
            value={query.port || ALL_VALUE}
            onValueChange={(v) => navigateWith({ port: !v || v === ALL_VALUE ? "" : v, page: 1 })}
          >
            <SelectTrigger className="w-[175px]">
              <SelectValue>{query.port || "All Ports"}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL_VALUE}>All Ports</SelectItem>
              {filters.ports.map((p) => (
                <SelectItem key={p} value={p}>
                  {p}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Button
            type="button"
            variant={showAdvanced ? "default" : "outline"}
            onClick={() => setShowAdvanced((v) => !v)}
          >
            <SlidersHorizontal className="mr-1.5 h-4 w-4" /> More Filters
          </Button>

          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button type="button" variant="outline">
                  <Columns3 className="mr-1.5 h-4 w-4" /> Columns
                </Button>
              }
            />
            <DropdownMenuContent align="end" className="w-52">
              <DropdownMenuGroup>
                <DropdownMenuLabel>Toggle Columns</DropdownMenuLabel>
                <DropdownMenuSeparator />
                {table
                  .getAllLeafColumns()
                  .filter((c) => c.id !== "actions")
                  .map((col) => (
                    <DropdownMenuCheckboxItem
                      key={col.id}
                      checked={col.getIsVisible()}
                      onCheckedChange={(val) => col.toggleVisibility(Boolean(val))}
                    >
                      {COLUMN_NAMES[col.id] ?? col.id}
                    </DropdownMenuCheckboxItem>
                  ))}
              </DropdownMenuGroup>
            </DropdownMenuContent>
          </DropdownMenu>

          <Segmented
            label="Currency of amounts"
            value={query.currency}
            options={{ USD: "USD", ORIGINAL: "Original" }}
            onChange={(currency) => navigateWith({ currency, page: 1 })}
          />

          {canExport && (
            <a href={exportUrl} className={buttonVariants({ variant: "outline" })}>
              <Download className="mr-1.5 h-4 w-4" /> Export CSV
            </a>
          )}

          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              setSearchInput("");
              startTransition(() => router.push("/"));
            }}
          >
            <RotateCcw className="mr-1.5 h-4 w-4" /> Reset
          </Button>
        </div>

        {showAdvanced && (
          <>
            <Separator />
            <div className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-2 lg:grid-cols-5">
              <Select
                value={query.shipping || ALL_VALUE}
                onValueChange={(v) => navigateWith({ shipping: !v || v === ALL_VALUE ? "" : v, page: 1 })}
              >
                <SelectTrigger className="w-full text-xs">
                  <SelectValue>{query.shipping || "All Shipping Modes"}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL_VALUE}>All Shipping Modes</SelectItem>
                  {filters.shippingMethods.map((m) => (
                    <SelectItem key={m} value={m}>
                      {m}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select
                value={query.payment || ALL_VALUE}
                onValueChange={(v) => navigateWith({ payment: !v || v === ALL_VALUE ? "" : v, page: 1 })}
              >
                <SelectTrigger className="w-full text-xs">
                  <SelectValue>{query.payment || "All Payment Modes"}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL_VALUE}>All Payment Modes</SelectItem>
                  {filters.paymentModes.map((p) => (
                    <SelectItem key={p} value={p}>
                      {p}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Input
                type="date"
                value={query.from}
                onChange={(e) => navigateWith({ from: e.target.value, page: 1 })}
                className="text-xs"
                title="Decision Date From"
              />
              <Input
                type="date"
                value={query.to}
                onChange={(e) => navigateWith({ to: e.target.value, page: 1 })}
                className="text-xs"
                title="Decision Date To"
              />
              <Input
                type="number"
                key={`min-${query.minAmount}`}
                min={0}
                defaultValue={query.minAmount}
                onBlur={(e) => commit({ minAmount: e.target.value })}
                onKeyDown={blurOnEnter}
                placeholder={query.currency === "USD" ? "Min Amount (USD)" : "Min Amount (original)"}
                className="text-xs"
              />
              <Input
                type="number"
                key={`max-${query.maxAmount}`}
                min={0}
                defaultValue={query.maxAmount}
                onBlur={(e) => commit({ maxAmount: e.target.value })}
                onKeyDown={blurOnEnter}
                placeholder={query.currency === "USD" ? "Max Amount (USD)" : "Max Amount (original)"}
                className="text-xs"
              />

              <Select
                value={query.dosageForm || ALL_VALUE}
                onValueChange={(v) =>
                  navigateWith({ dosageForm: !v || v === ALL_VALUE ? "" : v, page: 1 })
                }
              >
                <SelectTrigger className="w-full text-xs" aria-label="Dosage form">
                  <SelectValue>{query.dosageForm || "All Dosage Forms"}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL_VALUE}>All Dosage Forms</SelectItem>
                  {filters.dosageForms.map((form) => (
                    <SelectItem key={form} value={form}>
                      {form}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Input
                type="text"
                key={`inn-${query.inn}`}
                defaultValue={query.inn}
                onBlur={(e) => commit({ inn: e.target.value.trim() })}
                onKeyDown={blurOnEnter}
                placeholder="INN / generic, e.g. amoxicillin"
                aria-label="INN or generic name"
                className="text-xs"
              />

              <Select
                value={query.storage || ALL_VALUE}
                onValueChange={(v) =>
                  navigateWith({ storage: !v || v === ALL_VALUE ? "" : (v as PermitQuery["storage"]), page: 1 })
                }
              >
                <SelectTrigger className="w-full text-xs" aria-label="Storage">
                  <SelectValue>{query.storage ? STORAGE_LABELS[query.storage] : "All Storage"}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL_VALUE}>All Storage</SelectItem>
                  {Object.entries(STORAGE_LABELS).map(([value, label]) => (
                    <SelectItem key={value} value={value}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select
                value={query.accessory || ALL_VALUE}
                onValueChange={(v) =>
                  navigateWith({ accessory: !v || v === ALL_VALUE ? "" : (v as PermitQuery["accessory"]), page: 1 })
                }
              >
                <SelectTrigger className="w-full text-xs" aria-label="Accessories">
                  <SelectValue>{ACCESSORY_LABELS[query.accessory]}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL_VALUE}>{ACCESSORY_LABELS[""]}</SelectItem>
                  <SelectItem value="true">{ACCESSORY_LABELS.true}</SelectItem>
                  <SelectItem value="false">{ACCESSORY_LABELS.false}</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </>
        )}
      </CardHeader>

      <CardContent className={`p-0 transition-opacity ${isPending ? "opacity-60" : "opacity-100"}`}>
        <Table>
          <TableHeader className="bg-muted/50">
            {table.getHeaderGroups().map((hg) => (
              <TableRow key={hg.id}>
                {hg.headers.map((header) => (
                  <TableHead
                    key={header.id}
                    className={`bg-muted px-4 py-3 text-xs font-bold uppercase tracking-wide ${pinned(header.column.id)}`}
                  >
                    {header.isPlaceholder
                      ? null
                      : flexRender(header.column.columnDef.header, header.getContext())}
                  </TableHead>
                ))}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {table.getRowModel().rows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={columns.length} className="h-24 text-center text-muted-foreground">
                  No import permits match your active filters.
                </TableCell>
              </TableRow>
            ) : (
              table.getRowModel().rows.map((row) => (
                <TableRow key={row.id}>
                  {row.getVisibleCells().map((cell) => (
                    <TableCell key={cell.id} className={`px-4 py-3 ${pinned(cell.column.id)} ${cell.column.id === "actions" ? "bg-card" : ""}`}>
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </TableCell>
                  ))}
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </CardContent>

      <CardFooter className="flex flex-wrap items-center justify-between gap-4 border-t px-4 py-3 text-xs text-muted-foreground">
        <div>
          Showing page <span className="font-semibold text-foreground">{query.page}</span> of{" "}
          <span className="font-semibold text-foreground">{totalPages.toLocaleString()}</span> (
          <span className="font-semibold text-foreground">{total.toLocaleString()}</span> records)
        </div>
        <div className="flex items-center gap-3">
          <Select
            value={String(query.pageSize)}
            onValueChange={(v) => navigateWith({ pageSize: Number(v), page: 1 })}
          >
            <SelectTrigger size="sm" className="w-[115px] text-xs">
              <SelectValue>{query.pageSize} / page</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {PAGE_SIZES.map((sz) => (
                <SelectItem key={sz} value={String(sz)}>
                  {sz} / page
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={query.page <= 1 || isPending}
              onClick={() => navigateWith({ page: query.page - 1 })}
            >
              <ChevronLeft className="mr-1 h-3.5 w-3.5" /> Prev
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={query.page >= totalPages || isPending}
              onClick={() => navigateWith({ page: query.page + 1 })}
            >
              Next <ChevronRight className="ml-1 h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      </CardFooter>
    </Card>
  );
}
