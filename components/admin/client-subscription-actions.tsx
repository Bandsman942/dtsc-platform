"use client";

import { consoleStatusTone } from "@/components/admin/console-status-tone";
import { EmptyState } from "@/components/workspace/empty-state";
import { StatusBadge } from "@/components/workspace/status-badge";
import { awaitsApproval, consoleFetch } from "@/lib/client-console-fetch";
import type { OrganizationBillingItem } from "@/lib/console/console-billing";
import { formatEnumLabelForLocale } from "@/lib/labels-i18n";
import { useConsoleCopy } from "@/components/admin/use-console-copy";
import { useAppLocale } from "@/components/i18n/locale-provider";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Clock3,
  Edit3,
  History,
  PauseCircle,
  Plus,
  RefreshCw,
  Sparkles,
  XCircle,
} from "lucide-react";
import { ActionMenu, type ActionMenuItem } from "@/components/ui/action-menu";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { useToastMessage } from "@/components/ui/use-toast-message";
import { useConsoleResults } from "./use-console-results";

type SubscriptionHistoryItem = {
  id: string;
  planName: string;
  planCode: string;
  capabilityLabel?: string;
  priceUsd: number | null;
  status: string;
  startedAt: string | null;
  trialEndsAt: string | null;
  expiresAt: string | null;
  createdAt: string;
  updatedAt: string;
};

/** An offer a company can take. */
export type SubscriptionPlanOption = { id: string; name: string; priceUsd: number; planCode: string; capabilityLabel?: string };

type SubscriptionFormMode = "create" | "edit" | "renew";
type LifecycleAction = "activate" | "start_trial" | "suspend" | "mark_past_due" | "cancel" | "expire";

const LIFECYCLE_LABELS: Record<LifecycleAction, string> = {
  activate: "Activer l'abonnement",
  start_trial: "Démarrer un essai",
  suspend: "Suspendre l'abonnement",
  mark_past_due: "Signaler un retard de paiement",
  cancel: "Annuler l'abonnement",
  expire: "Clôturer comme expiré",
};

function formatDateInput(value: string | null | undefined) {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString().slice(0, 10);
}

/**
 * What can be done to the contract of one company, with its forms. The list of contracts and the page of the company use this one:
 * every change asks for a reason and goes through the same route.
 */
export function ClientSubscriptionActions({ organization, plans, canManage, companyHref, orientation }: {
  organization: OrganizationBillingItem;
  plans: SubscriptionPlanOption[];
  canManage: boolean;
  /** The page of the company, when the person may open it. */
  companyHref?: string;
  orientation?: "vertical" | "horizontal";
}) {
  const { tr } = useConsoleCopy();
  const router = useRouter();
  const [formMode, setFormMode] = useState<SubscriptionFormMode | null>(null);
  const [step, setStep] = useState<LifecycleAction | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  useToastMessage(message);
  const subscription = organization.subscription;

  async function sendSubscriptionRequest(url: string, method: "POST" | "PATCH", payload: Record<string, string>) {
    setBusy(true);
    setMessage("");
    try {
      const response = await consoleFetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = (await response.json().catch(() => null)) as { message?: string } | null;
      if (!awaitsApproval(response)) setMessage(response.ok ? tr("Opération d'abonnement enregistrée et journalisée.") : body?.message || tr("Action impossible."));
      if (response.ok) {
        setFormMode(null);
        setStep(null);
        router.refresh();
      }
    } catch {
      setMessage(tr("Le serveur est momentanément inaccessible. Réessayez sans fermer la Console."));
    } finally {
      setBusy(false);
    }
  }

  async function submitSubscriptionForm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!formMode) return;
    const payload = Object.fromEntries(new FormData(event.currentTarget).entries()) as Record<string, string>;
    const subscriptionId = subscription?.id;
    if (formMode === "create") {
      await sendSubscriptionRequest("/api/admin/organization-subscriptions", "POST", {
        ...payload,
        organizationId: organization.organizationId,
      });
      return;
    }
    if (!subscriptionId) {
      setMessage(tr("Aucun abonnement courant à modifier."));
      return;
    }
    await sendSubscriptionRequest(`/api/admin/organization-subscriptions/${subscriptionId}`, "PATCH", {
      ...payload,
      action: formMode === "renew" ? "renew" : "update",
    });
  }

  async function confirmLifecycleAction(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const subscriptionId = subscription?.id;
    if (!step || !subscriptionId) return;
    const payload = Object.fromEntries(new FormData(event.currentTarget).entries()) as Record<string, string>;
    await sendSubscriptionRequest(`/api/admin/organization-subscriptions/${subscriptionId}`, "PATCH", {
      ...payload,
      action: step,
    });
  }

  const items: ActionMenuItem[] = [
    { key: "create", label: tr("Créer un abonnement"), icon: Plus, disabled: !canManage || Boolean(subscription), onSelect: () => setFormMode("create") },
    { key: "edit", label: tr("Modifier l'abonnement"), icon: Edit3, disabled: !canManage || !subscription, onSelect: () => setFormMode("edit") },
    { key: "renew", label: tr("Renouveler avec historique"), icon: RefreshCw, disabled: !canManage || !subscription, onSelect: () => setFormMode("renew") },
    { key: "activate", label: tr("Activer"), icon: CheckCircle2, disabled: !canManage || !subscription || subscription.status === "ACTIVE", onSelect: () => setStep("activate") },
    { key: "trial", label: tr("Démarrer un essai"), icon: Sparkles, disabled: !canManage || !subscription, onSelect: () => setStep("start_trial") },
    { key: "past-due", label: tr("Signaler un retard"), icon: AlertTriangle, disabled: !canManage || !subscription, onSelect: () => setStep("mark_past_due") },
    { key: "suspend", label: tr("Suspendre"), icon: PauseCircle, disabled: !canManage || !subscription, onSelect: () => setStep("suspend") },
    { key: "history", label: tr("Voir l'historique"), icon: History, disabled: !subscription, onSelect: () => setHistoryOpen(true) },
    { key: "expire", label: tr("Clôturer comme expiré"), icon: Clock3, destructive: true, separatorBefore: true, disabled: !canManage || !subscription, onSelect: () => setStep("expire") },
    { key: "cancel", label: tr("Annuler l'abonnement"), icon: XCircle, destructive: true, disabled: !canManage || !subscription, onSelect: () => setStep("cancel") },
  ];
  if (companyHref) items.unshift({ key: "company", label: tr("Page de l’entreprise"), icon: Building2, href: companyHref });
  if (items.every((item) => item.disabled)) return null;

  return (
    <>
      <ActionMenu label={tr("Actions abonnement {0}", [organization.organizationName])} items={items} orientation={orientation} />
      <SubscriptionFormDialog target={formMode ? { organization, mode: formMode } : null} plans={plans} busy={busy} onClose={() => setFormMode(null)} onSubmit={submitSubscriptionForm} />
      <LifecycleDialog target={step ? { organization, action: step } : null} busy={busy} onClose={() => setStep(null)} onSubmit={confirmLifecycleAction} />
      {historyOpen && <SubscriptionHistoryDialog organization={organization} onClose={() => setHistoryOpen(false)} />}
    </>
  );
}

function SubscriptionFormDialog({
  target,
  plans,
  busy,
  onClose,
  onSubmit,
}: {
  target: { organization: OrganizationBillingItem; mode: SubscriptionFormMode } | null;
  plans: SubscriptionPlanOption[];
  busy: boolean;
  onClose: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const { tr, trStatus } = useConsoleCopy();
  const subscription = target?.organization.subscription;
  const title = target?.mode === "create" ? tr("Créer un abonnement") : target?.mode === "renew" ? tr("Renouveler l'abonnement") : tr("Modifier l'abonnement");
  return (
    <Dialog open={Boolean(target)} title={title} description={target?.organization.organizationName} onClose={onClose} className="max-w-4xl">
      {target && (
        <form onSubmit={onSubmit} className="grid gap-4 md:grid-cols-2">
          <p className="rounded-lg border border-cyan-300/40 bg-cyan-400/10 p-4 text-sm font-semibold leading-6 text-dtsc-ink md:col-span-2">
            {tr("Sélectionnez une")} <strong>{tr("offre commerciale d’organisation")}</strong>{tr(". Le niveau de capacité indiqué à côté est dérivé de cette offre et n’est pas un abonnement distinct.")}
          </p>
          <FormField label={tr("Offre commerciale")}>
            <select name="planId" defaultValue={subscription?.planId || ""} required className="h-11 rounded-xl border border-dtsc-border bg-dtsc-surface px-3 text-sm font-semibold text-dtsc-ink">
              <option value="">{tr("Choisir une offre d’organisation")}</option>
              {plans.map((plan) => <option key={plan.id} value={plan.id}>{plan.name} {tr("· niveau")} {plan.capabilityLabel || plan.planCode} · {plan.priceUsd.toFixed(2)} USD</option>)}
            </select>
          </FormField>
          <FormField label={tr("Statut de l'abonnement")}>
            <select name="status" defaultValue={target.mode === "renew" ? "ACTIVE" : subscription?.status || "PENDING_PAYMENT"} className="h-11 rounded-xl border border-dtsc-border bg-dtsc-surface px-3 text-sm font-semibold text-dtsc-ink">
              {["ACTIVE", "PENDING_PAYMENT", "PAST_DUE", "TRIAL", "SUSPENDED", "EXPIRED", "CANCELED"].map((status) => <option key={status} value={status}>{trStatus(status)}</option>)}
            </select>
          </FormField>
          <FormField label={tr("Date de début")}><Input name="startedAt" type="date" defaultValue={target.mode === "renew" ? "" : formatDateInput(subscription?.startedAt)} /></FormField>
          <FormField label={tr("Date d'expiration")}><Input name="expiresAt" type="date" defaultValue={target.mode === "renew" ? "" : formatDateInput(subscription?.expiresAt)} /></FormField>
          <FormField label={tr("Fin d'essai")}><Input name="trialEndsAt" type="date" defaultValue={target.mode === "renew" ? "" : formatDateInput(subscription?.trialEndsAt)} /></FormField>
          <FormField label={tr("Motif")} hint={tr("Obligatoire pour assurer une piste d'audit exploitable.")}><Input name="reason" minLength={3} maxLength={500} required placeholder={tr("Motif de l'opération")} /></FormField>
          <div className="flex justify-end gap-3 md:col-span-2">
            <Button type="button" variant="outline" onClick={onClose}>{tr("Annuler")}</Button>
            <Button disabled={busy} className="bg-dtsc-action text-dtsc-action-text hover:bg-dtsc-action-hover">{busy ? tr("Enregistrement...") : title}</Button>
          </div>
        </form>
      )}
    </Dialog>
  );
}

function LifecycleDialog({
  target,
  busy,
  onClose,
  onSubmit,
}: {
  target: { organization: OrganizationBillingItem; action: LifecycleAction } | null;
  busy: boolean;
  onClose: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const { tr } = useConsoleCopy();
  const isTrial = target?.action === "start_trial";
  const isDestructive = target?.action === "cancel" || target?.action === "expire";
  return (
    <Dialog open={Boolean(target)} title={target ? tr(LIFECYCLE_LABELS[target.action]) : tr("Action abonnement")} description={target?.organization.organizationName} onClose={onClose} className="max-w-lg">
      {target && (
        <form onSubmit={onSubmit} className="space-y-4">
          <p className={`rounded-lg border p-4 text-sm font-semibold leading-6 ${isDestructive ? "border-red-300 bg-red-50 text-red-800 dark:bg-red-950/30 dark:text-red-200" : "border-dtsc-border bg-dtsc-page text-dtsc-muted"}`}>
            {isDestructive ? tr("Cette opération termine l'accès courant sans supprimer l'historique, les paiements ni les journaux.") : tr("Cette transition sera appliquée immédiatement et enregistrée dans les journaux d'audit.")}
          </p>
          {isTrial && <FormField label={tr("Fin d'essai")}><Input name="trialEndsAt" type="date" required /></FormField>}
          <FormField label={tr("Motif")}><Input name="reason" minLength={3} maxLength={500} required placeholder={tr("Motif de la transition")} /></FormField>
          <div className="flex justify-end gap-3">
            <Button type="button" variant="outline" onClick={onClose}>{tr("Annuler")}</Button>
            <Button disabled={busy} variant={isDestructive ? "destructive" : "default"}>{busy ? tr("Enregistrement...") : tr("Confirmer")}</Button>
          </div>
        </form>
      )}
    </Dialog>
  );
}

export function SubscriptionHistoryDialog({ organization, onClose }: { organization: Pick<OrganizationBillingItem, "organizationId" | "organizationName">; onClose: () => void }) {
  const en = useAppLocale() === "en";
  const date = (iso: string | null) => iso ? new Intl.DateTimeFormat(en ? "en-GB" : "fr-CD", {
    dateStyle: "medium", timeZone: "Africa/Kinshasa",
  }).format(new Date(iso)) : "—";
  const history = useConsoleResults<{ items: SubscriptionHistoryItem[] }>("/api/admin/internal-registers/console/subscription-history", new URLSearchParams({ organizationId: organization.organizationId, locale: en ? "en" : "fr" }).toString());
  return (
    <Dialog open={Boolean(organization)} title={en ? "Subscription history" : "Historique des abonnements"} description={organization?.organizationName} onClose={onClose} className="max-w-4xl">
      {organization ? (
        <div className="space-y-3">
          <p className="text-sm text-dtsc-muted">{en ? "Prices use the plan version in effect at the start of each term. When it is missing, only the current plan name is available." : "Le tarif correspond à la version disponible au début de la période. Sans version, seul le nom du forfait actuel peut être indiqué."}</p>
          {history.state === "error" && <Button type="button" variant="outline" onClick={history.retry}>{en ? "History unavailable · Retry" : "Historique indisponible · Réessayer"}</Button>}
          {history.state === "loading" && <p role="status">{en ? "Loading…" : "Chargement…"}</p>}
          {history.state === "ready" && history.result?.items.map((item) => (
            <article key={item.id} className="rounded-lg border border-dtsc-border bg-dtsc-page p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-black text-dtsc-ink">{item.planName}</p>
                  <p className="mt-1 text-xs font-bold text-dtsc-muted">{en ? "Capacity tier" : "Niveau de capacité"} · {item.capabilityLabel || item.planCode} · {item.priceUsd === null ? (en ? "Historical price unavailable" : "Tarif historique indisponible") : item.priceUsd.toFixed(2) + " USD"}</p>
                </div>
                <StatusBadge tone={consoleStatusTone(item.status)}>{formatEnumLabelForLocale(item.status, en ? "en" : "fr")}</StatusBadge>
              </div>
              <div className="mt-3 grid gap-2 text-xs font-semibold text-dtsc-muted sm:grid-cols-2 xl:grid-cols-4">
                <span>{en ? "Start" : "Début"} · {date(item.startedAt)}</span>
                <span>{en ? "End of trial" : "Fin d’essai"} · {date(item.trialEndsAt)}</span>
                <span>{en ? "Expiry" : "Expiration"} · {date(item.expiresAt)}</span>
                <span>{en ? "Updated" : "Mis à jour"} · {date(item.updatedAt)}</span>
              </div>
            </article>
          ))}
          {history.state === "ready" && !history.filteredCount && <EmptyState compact title={en ? "No subscription history." : "Aucun historique disponible."} />}
          {history.pageCount > 1 && <nav aria-label={en ? "History" : "Historique"} className="flex items-center justify-between gap-2 text-sm">
            <button type="button" className="min-h-11 disabled:opacity-50" disabled={history.state !== "ready" || history.page <= 1} onClick={() => history.setPage(history.page - 1)}>{en ? "Previous" : "Précédent"}</button>
            <span>{history.page} / {history.pageCount}</span>
            <button type="button" className="min-h-11 disabled:opacity-50" disabled={history.state !== "ready" || history.page >= history.pageCount} onClick={() => history.setPage(history.page + 1)}>{en ? "Next" : "Suivant"}</button>
          </nav>}
        </div>
      ) : null}
    </Dialog>
  );
}
