"use client";

import { ChartColumn, Table2 } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export interface ChartTable {
  columns: string[];
  rows: (string | number)[][];
}

/** Frame of every chart, with the same figures available as a table. */
export function ChartCard({
  title,
  description,
  controls,
  table,
  className,
  children,
}: {
  title: string;
  description?: ReactNode;
  controls?: ReactNode;
  table: ChartTable;
  className?: string;
  children: ReactNode;
}) {
  const [showTable, setShowTable] = useState(false);
  const isEmpty = table.rows.length === 0;
  return (
    <Card className={className}>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0 flex-1 basis-56">
          <CardTitle>
            <h2>{title}</h2>
          </CardTitle>
          {description && <CardDescription className="text-xs">{description}</CardDescription>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {controls}
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-pressed={showTable}
            disabled={isEmpty}
            onClick={() => setShowTable((shown) => !shown)}
          >
            {showTable ? <ChartColumn /> : <Table2 />} {showTable ? "Chart" : "Table"}
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        {isEmpty ? (
          <p className="py-16 text-center text-muted-foreground">No data for these filters.</p>
        ) : showTable ? (
          <div className="max-h-[480px] overflow-auto rounded-lg border">
            <Table>
              <TableHeader className="bg-muted/50">
                <TableRow>
                  {table.columns.map((column) => (
                    <TableHead key={column}>{column}</TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {table.rows.map((row, index) => (
                  <TableRow key={index}>
                    {row.map((cell, column) => (
                      <TableCell key={column} className="text-xs tabular-nums">
                        {cell}
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        ) : (
          children
        )}
      </CardContent>
    </Card>
  );
}
