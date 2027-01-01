"use client";

import { Archive, Ban, Download, FileText, Pencil, RotateCcw, UserMinus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { RegisterBadges } from "@/components/admin/registers/register-board";
import { RegisterForm } from "@/components/admin/registers/register-form";
import { useConsoleCopy } from "@/components/admin/use-console-copy";
import { OperationalChecklistPanel } from "@/components/operations/operational-checklist-panel";
import { Button } from "@/components/ui/button";
import { BusinessDetail, BusinessDetailField, BusinessDetailGrid, BusinessDetailSection } from "@/components/workspace/business-detail";
import { confirmSensitiveAction } from "@/lib/client-confirmation";
import { awaitsApproval, consoleFetch } from "@/lib/client-console-fetch";
import { toastError, toastSuccess } from "@/lib/client-toast";
import type { RegisterDataset, RegisterDetail } from "@/lib/console/console-department";
import { formatUserDateTime } from "@/lib/user-format";

/** The open record: what it says, what can be done with it, and who changed it. */
export function RegisterRecord({ dataset, detail, canEdit, timezone }: { dataset: RegisterDataset; detail: RegisterDetail; canEdit: boolean; timezone: string }) {
  const { locale, tr, trStatus } = useConsoleCopy();
  const router = useRouter();
  const running = useRef(false);
  const [editing, setEditing] = useState(false);
  const [pending, setPending] = useState(false);
  const { register, section } = dataset;
  const person = section === "hr-cfo" && register.id === "employees";
  const money = section === "hr-cfo" && register.id === "transactions";

  async function move(action: "ARCHIVE" | "RESTORE") {
    if (running.current) return;
    const words = action === "RESTORE"
      ? person
        ? { title: tr("Reprendre la collaboration ?"), description: tr("{0} retrouve son accès à l’espace interne.", [detail.title]), confirm: tr("Reprendre"), done: tr("Collaboration reprise.") }
        : { title: tr("Remettre en service ?"), description: tr("« {0} » revient dans la liste, dans l’état qu’il avait avant.", [detail.title]), confirm: tr("Remettre en service"), done: tr("Dossier remis en service.") }
      : person
        ? { title: tr("Mettre fin à la collaboration ?"), description: tr("{0} perd aussitôt l’accès à l’espace interne. Son dossier, ses paies et ses prestations restent.", [detail.title]), confirm: tr("Mettre fin"), done: tr("Collaboration terminée. Le dossier est conservé.") }
        : money
          ? { title: tr("Annuler cette transaction ?"), description: tr("Les soldes du compte et du budget sont recalculés. La transaction reste visible, avec son motif. Elle ne peut pas revenir : il faudra en saisir une autre."), confirm: tr("Annuler la transaction"), done: tr("Transaction annulée. Les soldes sont à jour.") }
          : { title: tr("Archiver ce dossier ?"), description: tr("« {0} » quitte la liste. Rien n’est effacé : vous le retrouvez avec le filtre « Archivés ».", [detail.title]), confirm: tr("Archiver"), done: tr("Dossier archivé.") };
    const answer = await confirmSensitiveAction({
      title: words.title, description: words.description, confirmLabel: words.confirm, cancelLabel: tr("Fermer"), tone: action === "RESTORE" ? "default" : "warning",
      ...(action === "ARCHIVE" && (person || money) ? { reason: { label: tr("Motif"), minLength: 3 } } : {}),
    });
    if (!answer.confirmed || running.current) return;
    running.current = true;
    setPending(true);
    const response = await consoleFetch(`${register.endpoint}/${detail.id}`, {
      method: "PATCH", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, reason: answer.reason ?? "", expectedUpdatedAt: detail.updatedAt }),
    }).catch(() => null);
    const body = await response?.json().catch(() => null) as { message?: string } | null;
    running.current = false;
    setPending(false);
    if (response?.ok) {
      if (!awaitsApproval(response)) toastSuccess(words.done);
    } else toastError(body?.message ?? tr("Connexion interrompue. Rien n’a changé : réessayez."));
    // Refused because of someone else's change: the page shows that change.
    if (response) router.refresh();
  }

  const event = (item: RegisterDetail["history"][number]) => {
    const names = item.fields.map((name) => dataset.fields.find((field) => field.name === name)?.label).filter((label): label is string => Boolean(label));
    const step = item.from && item.to ? tr("{0} → {1}", [trStatus(item.from), trStatus(item.to)]) : item.to ? trStatus(item.to) : null;
    const what = { created: tr("Création"), updated: tr("Modification"), archived: tr("Archivage"), restored: tr("Remise en service"), canceled: tr("Annulation"), exited: tr("Fin de collaboration"), status: tr("Changement d’état"), deleted: tr("Suppression") }[item.kind];
    return { what, more: [names.length ? names.join(", ") : null, item.kind === "updated" || item.kind === "status" ? step : null, item.reason].filter(Boolean).join(" · ") };
  };

  return (
    <BusinessDetail>
      <header className="min-w-0 space-y-3 border-b border-dtsc-border pb-4">
        <h2 className="break-words text-title text-dtsc-ink [overflow-wrap:anywhere]">{detail.title}</h2>
        {detail.line ? <p className="break-words text-sm text-dtsc-muted">{detail.line}</p> : null}
        <div className="flex min-w-0 flex-wrap items-center gap-2"><RegisterBadges row={detail} />{detail.amount ? <span className="text-body font-semibold tabular-nums text-dtsc-ink">{detail.amount}</span> : null}</div>
        {detail.away ? <p className="text-sm text-dtsc-muted">{money ? tr("Annulée : elle ne compte plus dans les soldes.") : person ? tr("Cette personne ne fait plus partie de l’équipe. Son dossier est conservé.") : tr("Archivé : il se consulte, mais ne se modifie plus.")}</p>
          : detail.lock === "posted" ? <p className="text-sm text-dtsc-muted">{tr("Transaction validée : ses montants ne changent plus. Pour corriger, annulez-la, puis saisissez la bonne.")}</p>
          : detail.lock === "managed" ? <p className="text-sm text-dtsc-muted">{tr("Cette transaction vient de la paie ou d’un abonnement. Elle se corrige à sa source.")}</p> : null}
        <div data-register-actions className="flex min-w-0 flex-wrap gap-2 empty:hidden">
          {canEdit && !detail.away ? <Button type="button" disabled={pending} onClick={() => setEditing(true)}><Pencil aria-hidden="true" />{detail.lock ? tr("Compléter") : tr("Modifier")}</Button> : null}
          {canEdit && !detail.away && detail.lock !== "managed" ? <Button type="button" variant="outline" disabled={pending} onClick={() => void move("ARCHIVE")}>{person ? <UserMinus aria-hidden="true" /> : money ? <Ban aria-hidden="true" /> : <Archive aria-hidden="true" />}{person ? tr("Mettre fin à la collaboration") : money ? tr("Annuler la transaction") : tr("Archiver")}</Button> : null}
          {canEdit && detail.away && !money ? <Button type="button" variant="outline" disabled={pending} onClick={() => void move("RESTORE")}><RotateCcw aria-hidden="true" />{person ? tr("Reprendre la collaboration") : tr("Remettre en service")}</Button> : null}
        </div>
      </header>

      {detail.facts.length ? <BusinessDetailGrid>{detail.facts.map((fact) => <BusinessDetailField key={fact.name} label={fact.label} value={<span className="[overflow-wrap:anywhere]">{fact.value}</span>} />)}</BusinessDetailGrid> : null}
      {detail.texts.map((item) => <BusinessDetailSection key={item.name} title={item.label}><p className="max-w-prose whitespace-pre-wrap break-words text-body text-dtsc-ink [overflow-wrap:anywhere]">{item.value}</p></BusinessDetailSection>)}
      {detail.file ? (
        <BusinessDetailSection title={detail.file.label ?? tr("Document")}>
          <Button asChild variant="outline"><a href={detail.file.href} target="_blank" rel="noopener noreferrer" className="min-h-11">{detail.file.href.endsWith("/pdf") ? <Download aria-hidden="true" /> : <FileText aria-hidden="true" />}{tr("Ouvrir le document")}</a></Button>
        </BusinessDetailSection>
      ) : null}
      {register.checklist && !detail.away ? <OperationalChecklistPanel objectType={register.checklist} objectId={detail.id} title={tr("Avancement")} onSaved={() => router.refresh()} /> : null}
      <BusinessDetailSection title={tr("Historique")}>
        {detail.history.length ? (
          <ol data-register-history className="min-w-0 space-y-3">
            {detail.history.map((item) => {
              const { what, more } = event(item);
              return <li key={item.id} className="min-w-0 border-l-2 border-dtsc-border pl-3 text-sm"><p className="break-words text-dtsc-ink"><span className="font-medium">{what}</span>{more ? ` : ${more}` : ""}</p><p className="text-meta text-dtsc-muted">{[item.by ?? tr("Compte supprimé"), formatUserDateTime(item.at, { locale, timezone })].join(", ")}</p></li>;
            })}
          </ol>
        ) : <p className="text-sm text-dtsc-muted">{tr("Aucun changement enregistré.")}</p>}
      </BusinessDetailSection>
      {editing ? <RegisterForm dataset={dataset} detail={detail} onClose={() => setEditing(false)} /> : null}
    </BusinessDetail>
  );
}
