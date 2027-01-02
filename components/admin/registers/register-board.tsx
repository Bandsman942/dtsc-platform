"use client";

import { Inbox, Plus } from "lucide-react";
import { useState, type ReactNode } from "react";
import { ConsoleBoard } from "@/components/admin/console-board";
import { ConsolePrimaryAction } from "@/components/admin/console-primary-action";
import { consoleStatusTone } from "@/components/admin/console-status-tone";
import { RegisterForm } from "@/components/admin/registers/register-form";
import { RegisterRecord } from "@/components/admin/registers/register-record";
import { useConsoleCopy } from "@/components/admin/use-console-copy";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/workspace/empty-state";
import { HeaderActionLabel } from "@/components/workspace/header-action-label";
import { LinkRow } from "@/components/workspace/link-row";
import { StatusBadge } from "@/components/workspace/status-badge";
import type { RegisterDataset, RegisterRow } from "@/lib/console/console-department";

export function RegisterBadges({ row }: { row: RegisterRow }) {
  const { tr, trStatus } = useConsoleCopy();
  return <>
    <StatusBadge tone={row.away ? "neutral" : consoleStatusTone(row.status)}>{trStatus(row.status)}</StatusBadge>
    {row.priority && !row.away ? <StatusBadge tone={row.priority === "HIGH" ? "warning" : "danger"}>{tr("Priorité {0}", [trStatus(row.priority).toLowerCase()])}</StatusBadge> : null}
    {row.late ? <StatusBadge tone="danger">{tr("Échéance passée")}</StatusBadge> : null}
  </>;
}

/** One internal register: its list, and the open record beside it on a wide screen or in its place on a phone. */
export function RegisterBoard({ dataset, canEdit, timezone, backHref, tools, pagination, filtered }: {
  dataset: RegisterDataset;
  canEdit: boolean;
  timezone: string;
  /** Address of the list, without the open record. */
  backHref: string;
  tools: ReactNode;
  pagination: ReactNode;
  filtered: boolean;
}) {
  const { tr } = useConsoleCopy();
  const { register, rows, detail } = dataset;
  const [creating, setCreating] = useState(false);
  const href = (id: string) => `${backHref}${backHref.includes("?") ? "&" : "?"}open=${encodeURIComponent(id)}#register-record`;

  return (
    <div data-register-board={register.id} className="min-w-0 scroll-mt-24 space-y-3 text-dtsc-ink">
      {canEdit ? (
        <ConsolePrimaryAction>
          <Button type="button" aria-label={tr("Ajouter")} onClick={() => setCreating(true)}><Plus aria-hidden="true" /><HeaderActionLabel label={tr("Ajouter")} /></Button>
        </ConsolePrimaryAction>
      ) : null}
      {dataset.missing ? <p role="alert" className="text-sm text-dtsc-danger">{tr("Ce dossier est introuvable.")}</p> : null}
      <ConsoleBoard
        opened={detail?.id ?? null} backHref={backHref} anchor="register-record"
        tools={<>{register.note ? <p className="max-w-3xl text-sm text-dtsc-muted">{register.note}</p> : null}{tools}</>}
        list={<>
          {rows.length ? (
            <div data-register-list className="min-w-0 divide-y divide-dtsc-border border-y border-dtsc-border">
              {rows.map((row) => (
                <div key={row.id} data-register-row={row.id} className={detail?.id === row.id ? "bg-dtsc-selected" : undefined}>
                  <LinkRow href={href(row.id)} title={row.title} meta={<>{row.line}{row.amount ? <span className="block font-medium tabular-nums text-dtsc-ink">{row.amount}</span> : null}</>} badges={<RegisterBadges row={row} />} />
                </div>
              ))}
            </div>
          ) : (
            <EmptyState
              icon={Inbox} title={filtered ? tr("Aucun dossier ne correspond à ces filtres.") : tr("Rien ici pour le moment.")}
              action={canEdit && !filtered ? <Button type="button" variant="outline" onClick={() => setCreating(true)}><Plus aria-hidden="true" />{tr("Ajouter")}</Button> : undefined}
            />
          )}
          {pagination}
        </>}
      >
        {detail ? <div data-register-record={detail.id} className="min-w-0"><RegisterRecord key={detail.id} dataset={dataset} detail={detail} canEdit={canEdit} timezone={timezone} /></div> : null}
      </ConsoleBoard>
      {creating ? <RegisterForm dataset={dataset} detail={null} onClose={() => setCreating(false)} /> : null}
    </div>
  );
}
