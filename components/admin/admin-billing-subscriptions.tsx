"use client";

import { formatEnumLabelForLocale } from "@/lib/labels-i18n";
import { useConsoleCopy } from "@/components/admin/use-console-copy";
import { useAppLocale } from "@/components/i18n/locale-provider";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock3,
  CreditCard,
  Edit3,
  History,
  PauseCircle,
  Plus,
  RefreshCw,
  ShieldX,
  Sparkles,
  XCircle,
} from "lucide-react";
import { AdminAuditTables } from "@/components/admin/admin-audit-tables";
import { ActionMenu } from "@/components/ui/action-menu";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { useToastMessage } from "@/components/ui/use-toast-message";
import { useConsoleResults } from "./use-console-results";

type PlanLimits = {
  maxUsers: number;
  maxStorageMb: number;
  maxMonthlyCallMinutes: number;
  maxActiveModules: number;
  maxDocuments: number;
  supportLevel: string;
};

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

type OrganizationBillingItem = {
  organizationId: string;
  organizationName: string;
  organizationSlug: string;
  organizationStatus: string;
  activeUsers: number;
  enabledModules: number;
  totalModules: number;
  subscription: (SubscriptionHistoryItem & { planId: string; limits: PlanLimits }) | null;
  latestBillingRecord: {
    id: string;
    amount: number;
    currency: string;
    status: string;
    reference: string | null;
    createdAt: string;
  } | null;
};

type PlanOption = {
  id: string;
  name: string;
  slug: string;
  priceUsd: number;
  planCode: string;
  capabilityLabel?: string;
  limits: PlanLimits;
};

type BillingSummary = {
  organizations: number;
  active: number;
  trial: number;
  attention: number;
  withoutSubscription: number;
  monthlyRecurringRevenueUsd: number;
};

type PaymentAuditItem = Parameters<typeof AdminAuditTables>[0]["payments"][number];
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

function statusClassName(status: string) {
  if (status === "ACTIVE" || status === "PAID" || status === "ACCEPTED") {
    return "bg-emerald-400/14 text-emerald-700 dark:text-emerald-300";
  }
  if (status === "TRIAL" || status === "PENDING_PAYMENT" || status === "PENDING") {
    return "bg-amber-400/18 text-amber-700 dark:text-amber-300";
  }
  if (status === "CANCELED" || status === "EXPIRED") {
    return "bg-slate-400/16 text-slate-700 dark:text-slate-300";
  }
  return "bg-red-500/12 text-red-700 dark:text-red-300";
}

export function AdminBillingSubscriptions({
  subscriptions, canManage,
  plans,
  summary,
  payments,
}: {
  subscriptions: OrganizationBillingItem[]; canManage: boolean;
  plans: PlanOption[];
  summary: BillingSummary;
  payments: PaymentAuditItem[];
}) {
  const { tr, trStatus, dateLocale } = useConsoleCopy();
  const formatDate = (value: string | null) => value ? new Date(value).toLocaleDateString(dateLocale) : tr("Non défini");
  const router = useRouter();
  const [formTarget, setFormTarget] = useState<{ organization: OrganizationBillingItem; mode: SubscriptionFormMode } | null>(null);
  const [lifecycleTarget, setLifecycleTarget] = useState<{ organization: OrganizationBillingItem; action: LifecycleAction } | null>(null);
  const [historyTarget, setHistoryTarget] = useState<OrganizationBillingItem | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  useToastMessage(message);

  const summaryCards = [
    { label: tr("Entreprises"), value: summary.organizations, icon: CreditCard },
    { label: tr("Abonnements actifs"), value: summary.active, icon: CheckCircle2 },
    { label: tr("Essais"), value: summary.trial, icon: Sparkles },
    { label: tr("À traiter"), value: summary.attention, icon: AlertTriangle },
    { label: tr("Sans abonnement"), value: summary.withoutSubscription, icon: ShieldX },
    { label: tr("MRR estimé"), value: `${summary.monthlyRecurringRevenueUsd.toFixed(2)} USD`, icon: RefreshCw },
  ];


  async function sendSubscriptionRequest(url: string, method: "POST" | "PATCH", payload: Record<string, string>) {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = (await response.json().catch(() => null)) as { message?: string } | null;
      setMessage(response.ok ? tr("Opération d'abonnement enregistrée et journalisée.") : body?.message || tr("Action impossible."));
      if (response.ok) {
        setFormTarget(null);
        setLifecycleTarget(null);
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
    if (!formTarget) return;
    const payload = Object.fromEntries(new FormData(event.currentTarget).entries()) as Record<string, string>;
    const subscriptionId = formTarget.organization.subscription?.id;
    if (formTarget.mode === "create") {
      await sendSubscriptionRequest("/api/admin/organization-subscriptions", "POST", {
        ...payload,
        organizationId: formTarget.organization.organizationId,
      });
      return;
    }
    if (!subscriptionId) {
      setMessage(tr("Aucun abonnement courant à modifier."));
      return;
    }
    await sendSubscriptionRequest(`/api/admin/organization-subscriptions/${subscriptionId}`, "PATCH", {
      ...payload,
      action: formTarget.mode === "renew" ? "renew" : "update",
    });
  }

  async function confirmLifecycleAction(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const subscriptionId = lifecycleTarget?.organization.subscription?.id;
    if (!lifecycleTarget || !subscriptionId) return;
    const payload = Object.fromEntries(new FormData(event.currentTarget).entries()) as Record<string, string>;
    await sendSubscriptionRequest(`/api/admin/organization-subscriptions/${subscriptionId}`, "PATCH", {
      ...payload,
      action: lifecycleTarget.action,
    });
  }

  return (
    <div className="space-y-6">
      <section className="dtsc-card min-w-0 overflow-hidden p-4 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-black uppercase tracking-[0.16em] text-cyan-600">{tr("Centre de contrôle SaaS")}</p>
            <h2 className="mt-1 text-xl font-black text-dtsc-ink">{tr("Abonnements des organisations")}</h2>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-dtsc-muted">
              {tr("Un abonnement relie une entreprise cliente à une offre commerciale. L’offre détermine ensuite un niveau de capacité distinct — Essentiel, Professionnel ou Entreprise — utilisé par les entitlements serveur.")}
            </p>
          </div>
          <CreditCard className="h-5 w-5 text-cyan-600" />
        </div>

        <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
          {summaryCards.map((card) => {
            const Icon = card.icon;
            return (
              <div key={card.label} className="min-w-0 rounded-lg border border-dtsc-border bg-dtsc-page p-3">
                <Icon className="h-4 w-4 text-cyan-600" />
                <p className="mt-3 break-words text-xl font-black text-dtsc-ink">{card.value}</p>
                <p className="mt-1 text-xs font-bold text-dtsc-muted">{card.label}</p>
              </div>
            );
          })}
        </div>


        <div className="mt-4 grid gap-3">
          {subscriptions.map((organization) => {
            const subscription = organization.subscription;
            return (
              <article key={organization.organizationId} className="min-w-0 rounded-lg border border-dtsc-border bg-dtsc-page p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-black uppercase tracking-[0.14em] text-cyan-600">{organization.organizationSlug}</p>
                    <h3 className="mt-1 break-words font-black text-dtsc-ink">{organization.organizationName}</h3>
                    {subscription ? (
                      <div className="mt-2 space-y-1 text-sm font-semibold text-dtsc-muted">
                        <p><span className="font-black text-dtsc-ink">{tr("Offre commerciale :")}</span> {subscription.planName} · {subscription.priceUsd?.toFixed(2) ?? "—"} USD</p>
                        <p><span className="font-black text-dtsc-ink">{tr("Niveau de capacité :")}</span> {subscription.capabilityLabel || subscription.planCode}</p>
                      </div>
                    ) : <p className="mt-1 text-sm font-semibold text-dtsc-muted">{tr("Aucun abonnement d’organisation configuré")}</p>}
                  </div>
                  <div className="flex shrink-0 items-start gap-2">
                    <span className={`rounded-full px-3 py-1 text-xs font-black ${statusClassName(subscription?.status || "NONE")}`}>
                      {subscription ? trStatus(subscription.status) : tr("Sans abonnement")}
                    </span>
                    <ActionMenu
                      label={tr("Actions abonnement {0}", [organization.organizationName])}
                      items={[
                        { key: "create", label: tr("Créer un abonnement"), icon: Plus, disabled: !canManage || Boolean(subscription), onSelect: () => setFormTarget({ organization, mode: "create" }) },
                        { key: "edit", label: tr("Modifier l'abonnement"), icon: Edit3, disabled: !canManage || !subscription, onSelect: () => setFormTarget({ organization, mode: "edit" }) },
                        { key: "renew", label: tr("Renouveler avec historique"), icon: RefreshCw, disabled: !canManage || !subscription, onSelect: () => setFormTarget({ organization, mode: "renew" }) },
                        { key: "activate", label: tr("Activer"), icon: CheckCircle2, disabled: !canManage || !subscription || subscription.status === "ACTIVE", onSelect: () => setLifecycleTarget({ organization, action: "activate" }) },
                        { key: "trial", label: tr("Démarrer un essai"), icon: Sparkles, disabled: !canManage || !subscription, onSelect: () => setLifecycleTarget({ organization, action: "start_trial" }) },
                        { key: "past-due", label: tr("Signaler un retard"), icon: AlertTriangle, disabled: !canManage || !subscription, onSelect: () => setLifecycleTarget({ organization, action: "mark_past_due" }) },
                        { key: "suspend", label: tr("Suspendre"), icon: PauseCircle, disabled: !canManage || !subscription, onSelect: () => setLifecycleTarget({ organization, action: "suspend" }) },
                        { key: "history", label: tr("Voir l'historique"), icon: History, disabled: !organization.subscription, onSelect: () => setHistoryTarget(organization) },
                        { key: "expire", label: tr("Clôturer comme expiré"), icon: Clock3, destructive: true, disabled: !canManage || !subscription, onSelect: () => setLifecycleTarget({ organization, action: "expire" }) },
                        { key: "cancel", label: tr("Annuler l'abonnement"), icon: XCircle, destructive: true, disabled: !canManage || !subscription, onSelect: () => setLifecycleTarget({ organization, action: "cancel" }) },
                      ]}
                    />
                  </div>
                </div>

                <div className="mt-4 grid gap-2 text-xs font-bold text-dtsc-muted sm:grid-cols-2 xl:grid-cols-4">
                  <span>{tr("Organisation:")} {trStatus(organization.organizationStatus)}</span>
                  <span>{tr("Début:")} {formatDate(subscription?.startedAt || null)}</span>
                  <span>{tr("Essai:")} {formatDate(subscription?.trialEndsAt || null)}</span>
                  <span>{tr("Fin / renouvellement:")} {formatDate(subscription?.expiresAt || null)}</span>
                  <span>{tr("Utilisateurs:")} {organization.activeUsers}/{subscription?.limits.maxUsers ?? 0}</span>
                  <span>{tr("Modules:")} {organization.enabledModules}/{organization.totalModules}{tr(", limite")} {subscription?.limits.maxActiveModules ?? 0}</span>
                  <span>{tr("Documents métier: limite")} {subscription?.limits.maxDocuments ?? 0}</span>
                  <span>{tr("Support:")} {subscription ? trStatus(subscription.limits.supportLevel) : tr("Non défini")}</span>
                </div>
                {organization.latestBillingRecord && (
                  <p className="mt-3 rounded-lg bg-dtsc-surface px-3 py-2 text-xs font-bold text-dtsc-muted">
                    {tr("Dernière écriture de facturation SaaS:")} {organization.latestBillingRecord.amount.toFixed(2)} {organization.latestBillingRecord.currency} · {trStatus(organization.latestBillingRecord.status)} · {formatDate(organization.latestBillingRecord.createdAt)}
                  </p>
                )}
              </article>
            );
          })}
          {!subscriptions.length && <p className="rounded-lg border border-dtsc-border bg-dtsc-page p-4 text-sm font-semibold text-dtsc-muted">{tr("Aucune entreprise cliente à afficher.")}</p>}
        </div>
      </section>

      <SubscriptionFormDialog target={formTarget} plans={plans} busy={busy} onClose={() => setFormTarget(null)} onSubmit={submitSubscriptionForm} />
      <LifecycleDialog target={lifecycleTarget} busy={busy} onClose={() => setLifecycleTarget(null)} onSubmit={confirmLifecycleAction} />
      {historyTarget && <HistoryDialog key={historyTarget.organizationId} organization={historyTarget} onClose={() => setHistoryTarget(null)} />}
      <AdminAuditTables mode="payments" payments={payments} logs={[]} />
    </div>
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
  plans: PlanOption[];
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

function HistoryDialog({ organization, onClose }: { organization: OrganizationBillingItem; onClose: () => void }) {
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
          {history.state === "error" && <button type="button" onClick={history.retry}>{en ? "History unavailable · Retry" : "Historique indisponible · Réessayer"}</button>}
          {history.state === "loading" && <p role="status">{en ? "Loading…" : "Chargement…"}</p>}
          {history.state === "ready" && history.result?.items.map((item) => (
            <article key={item.id} className="rounded-lg border border-dtsc-border bg-dtsc-page p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-black text-dtsc-ink">{item.planName}</p>
                  <p className="mt-1 text-xs font-bold text-dtsc-muted">{en ? "Capacity tier" : "Niveau de capacité"} · {item.capabilityLabel || item.planCode} · {item.priceUsd === null ? (en ? "Historical price unavailable" : "Tarif historique indisponible") : item.priceUsd.toFixed(2) + " USD"}</p>
                </div>
                <span className={`rounded-full px-3 py-1 text-xs font-black ${statusClassName(item.status)}`}>{formatEnumLabelForLocale(item.status, en ? "en" : "fr")}</span>
              </div>
              <div className="mt-3 grid gap-2 text-xs font-semibold text-dtsc-muted sm:grid-cols-2 xl:grid-cols-4">
                <span>{en ? "Start" : "Début"} · {date(item.startedAt)}</span>
                <span>{en ? "End of trial" : "Fin d’essai"} · {date(item.trialEndsAt)}</span>
                <span>{en ? "Expiry" : "Expiration"} · {date(item.expiresAt)}</span>
                <span>{en ? "Updated" : "Mis à jour"} · {date(item.updatedAt)}</span>
              </div>
            </article>
          ))}
          {history.state === "ready" && !history.filteredCount && <p>{en ? "No subscription history." : "Aucun historique disponible."}</p>}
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
