"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useProfessionalErpLocale } from "@/components/enterprise/professional/professional-erp-i18n";
import { ProfessionalError, ProfessionalLoading, useProfessionalCollection } from "@/components/enterprise/professional/professional-erp-ui";
import { knownTotal } from "@/components/enterprise/professional/register-parts";
import { WorkStanding, dueWords, workStatus, workText, type TaskRow } from "@/components/enterprise/professional/work-parts";
import { Button } from "@/components/ui/button";
import type { TaskAction } from "@/lib/enterprise/core-v2/work-rules";

export const BOARD_COLUMNS = ["TODO", "IN_PROGRESS", "BLOCKED", "DONE"] as const;
type Column = (typeof BOARD_COLUMNS)[number];
/** The step that brings a task into a column. The server says which ones are open to this person. */
export function stepInto(task: Pick<TaskRow, "status" | "actions">, column: Column): TaskAction | null {
  const step: TaskAction | null = task.status === column ? null : column === "TODO" ? "REOPEN" : column === "BLOCKED" ? "BLOCK" : column === "DONE" ? "COMPLETE" : task.status === "BLOCKED" ? "RESUME" : task.status === "TODO" ? "START" : null;
  return step && task.actions.includes(step) ? step : null;
}

/** The work side by side, by where it stands. A card moves with the mouse; its menu does the same for the keyboard. */
export function TaskBoard({ endpoint, filters, refreshKey, today, menu, onOpen, onMove, onRefused }: {
  endpoint: string; filters: URLSearchParams; refreshKey: number; today: string; menu: (task: TaskRow) => ReactNode; onOpen: (task: TaskRow) => void; onMove: (task: TaskRow, step: TaskAction) => void; onRefused: () => void;
}) {
  const locale = useProfessionalErpLocale();
  const t = workText(locale);
  const [moving, setMoving] = useState<TaskRow | null>(null);
  const status = filters.get("status");
  const columns = status ? BOARD_COLUMNS.filter((column) => column === status) : BOARD_COLUMNS;
  const drop = (column: Column) => {
    const task = moving;
    setMoving(null);
    if (!task || task.status === column) return;
    const step = stepInto(task, column);
    if (step) onMove(task, step); else onRefused();
  };
  return <div className="grid min-w-0 gap-3" data-task-board>
    <p className="text-meta text-dtsc-muted">{t("t.moved")}</p>
    <div className={`grid min-w-0 gap-4 ${columns.length > 1 ? "grid-cols-4" : "max-w-md"}`}>
      {columns.map((column) => <BoardColumn key={column} column={column} endpoint={endpoint} filters={filters} refreshKey={refreshKey} today={today} moving={moving} menu={menu} onOpen={onOpen} onTake={setMoving} onDrop={() => drop(column)} />)}
    </div>
  </div>;
}

function BoardColumn({ column, endpoint, filters, refreshKey, today, moving, menu, onOpen, onTake, onDrop }: {
  column: Column; endpoint: string; filters: URLSearchParams; refreshKey: number; today: string; moving: TaskRow | null; menu: (task: TaskRow) => ReactNode; onOpen: (task: TaskRow) => void; onTake: (task: TaskRow | null) => void; onDrop: () => void;
}) {
  const locale = useProfessionalErpLocale();
  const t = workText(locale);
  const [size, setSize] = useState(20);
  const [over, setOver] = useState(false);
  const kept = filters.toString();
  const params = useMemo(() => { const query = new URLSearchParams(kept); query.set("status", column); query.set("page", "1"); query.set("pageSize", String(size)); query.delete("counts"); return query; }, [column, kept, size]);
  const collection = useProfessionalCollection<TaskRow>({ endpoint, params, refreshKey });
  useEffect(() => { if (!moving) setOver(false); }, [moving]);
  const total = knownTotal(collection, collection.pagination.total);
  const welcome = moving && stepInto(moving, column);
  const name = workStatus(locale, column, true);
  return <section aria-label={name} data-board-column={column} className={`min-w-0 rounded-group p-1 transition-colors ${over && welcome ? "bg-dtsc-selected" : ""}`}
    onDragOver={(event) => { if (!moving) return; event.preventDefault(); event.dataTransfer.dropEffect = "move"; setOver(true); }} onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(false); }} onDrop={(event) => { event.preventDefault(); setOver(false); onDrop(); }}>
    <h2 className="mb-2 px-1 text-heading text-dtsc-ink">{name}{total === undefined ? null : <span className="font-normal tabular-nums text-dtsc-muted"> · {total}</span>}</h2>
    {collection.error ? <ProfessionalError message={collection.error} notify={false} /> : collection.loading && !collection.items.length ? <ProfessionalLoading rows={2} />
      : !collection.items.length ? <p className="px-1 text-meta text-dtsc-muted">{t("empty")}</p>
        : <ul className="grid min-w-0 gap-2">{collection.items.map((task) => <li key={task.id} draggable={task.actions.length > 0} data-board-card={task.id} onDragStart={(event) => { event.dataTransfer.effectAllowed = "move"; event.dataTransfer.setData("text/plain", task.title); onTake(task); }} onDragEnd={() => onTake(null)}
            className={`flex min-w-0 items-start gap-1 rounded-group border border-dtsc-border bg-dtsc-surface p-3 ${task.actions.length ? "cursor-grab active:cursor-grabbing" : ""} ${moving?.id === task.id ? "opacity-60" : ""}`}>
            <div className="grid min-w-0 flex-1 gap-1.5">
              <button type="button" onClick={() => onOpen(task)} aria-label={t("open", { name: task.title })} className="grid min-h-6 min-w-0 gap-0.5 rounded-control text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus">
                <span className="min-w-0 text-body font-semibold text-dtsc-ink [overflow-wrap:anywhere]">{task.title}</span>
                <span className="min-w-0 text-meta text-dtsc-muted [overflow-wrap:anywhere]">{[column === "BLOCKED" && task.blockedBy ? task.blockedBy : task.today ? "" : dueWords(locale, task), task.assigneeName || t("nobody")].filter(Boolean).join(" · ")}</span>
              </button>
              {task.late || task.today ? <WorkStanding work={{ ...task, status: "" }} locale={locale} today={today} card /> : null}
            </div>
            {menu(task)}
          </li>)}</ul>}
    {total !== undefined && total > collection.items.length && size < 100 && !collection.loading ? <Button type="button" variant="ghost" className="mt-2 w-full" onClick={() => setSize((value) => Math.min(100, value + 40))}>{t("more", { count: total - collection.items.length })}</Button> : null}
  </section>;
}
