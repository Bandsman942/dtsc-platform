"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export type AccountingCompactColumn<T> = {
  key: string;
  label: string;
  /** The label stays for assistive technology: the column is only a menu. */
  labelHidden?: boolean;
  headerClassName?: string;
  cellClassName?: string;
  numeric?: boolean;
  render: (row: T) => ReactNode;
};

export function AccountingCompactTable<T>({
  rows,
  columns,
  rowKey,
  emptyLabel,
  minWidth = "min-w-[900px]",
  onRowClick,
}: {
  rows: T[];
  columns: AccountingCompactColumn<T>[];
  rowKey: (row: T) => string;
  emptyLabel: string;
  minWidth?: string;
  onRowClick?: (row: T) => void;
}) {
  return (
    <div data-accounting-compact-table className="relative w-full min-w-0 overflow-x-auto overscroll-x-contain border-y border-dtsc-border">
      <table className={cn("w-full border-collapse text-caption leading-4 text-dtsc-ink sm:text-meta", minWidth)}>
        <thead className="sticky top-0 z-[2] bg-dtsc-page/95 backdrop-blur">
          <tr className="border-b border-dtsc-border">
            {columns.map((column) => (
              <th
                key={column.key}
                scope="col"
                className={cn(
                  "whitespace-nowrap px-2.5 py-2 text-left text-caption font-semibold text-dtsc-muted sm:px-3",
                  column.numeric && "text-right tabular-nums",
                  column.headerClassName,
                )}
              >
                {column.labelHidden ? <span className="sr-only">{column.label}</span> : column.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length ? rows.map((row) => {
            const clickable = Boolean(onRowClick);
            return (
              <tr
                key={rowKey(row)}
                tabIndex={clickable ? 0 : undefined}
                onClick={clickable ? () => onRowClick?.(row) : undefined}
                onKeyDown={clickable ? (event) => {
                  if (event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) {
                    event.preventDefault();
                    onRowClick?.(row);
                  }
                } : undefined}
                className={cn(
                  "border-b border-dtsc-border/70 last:border-0 odd:bg-transparent even:bg-dtsc-soft/20",
                  clickable && "cursor-pointer outline-none transition hover:bg-dtsc-soft focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-dtsc-focus",
                )}
              >
                {columns.map((column) => (
                  <td
                    key={column.key}
                    className={cn(
                      "max-w-[26rem] px-2.5 py-1.5 align-middle sm:px-3",
                      column.numeric && "text-right font-semibold tabular-nums",
                      column.cellClassName,
                    )}
                  >
                    {column.render(row)}
                  </td>
                ))}
              </tr>
            );
          }) : (
            <tr>
              <td colSpan={columns.length} className="px-4 py-8 text-center text-sm font-semibold text-dtsc-muted">
                {emptyLabel}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
