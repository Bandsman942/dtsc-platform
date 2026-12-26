"use client";

import { consoleStatusTone } from "@/components/admin/console-status-tone";
import { BusinessList, BusinessListItem } from "@/components/workspace/business-list";
import { ModuleMetric, ModuleMetrics } from "@/components/workspace/module-metrics";
import { EmptyState } from "@/components/workspace/empty-state";
import { StatusBadge } from "@/components/workspace/status-badge";
import { awaitsApproval, consoleFetch } from "@/lib/client-console-fetch";
import { formatEnumLabelForLocale } from "@/lib/labels-i18n";
import { useConsoleCopy } from "@/components/admin/use-console-copy";
import { useAppLocale } from "@/components/i18n/locale-provider";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import {
  AlertTriangle,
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
import { ConsoleRecord } from "@/components/admin/console-record";
import { ActionMenu, type ActionMenuItem } from "@/components/ui/action-menu";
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

export function AdminBillingSubscriptions({
  subscriptions, canManage,
  plans,
  summary,
}: {
  subscriptions: OrganizationBillingItem[]; canManage: boolean;
  plans: PlanOption[];
  summary: BillingSummary;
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

  const [openedId, setOpenedId] = useState<string | null>(null);
  const [closeRecord] = useState(() => () => setOpenedId(null));
  const totals = [
    { label: tr("Entreprises"), value: summary.organizations },
    { label: tr("Abonnements actifs"), value: summary.active },
    { label: tr("Essais"), value: summary.trial },
    { label: tr("À traiter"), value: summary.attention },
    { label: tr("Sans abonnement"), value: summary.withoutSubscription },
    { label: tr("Revenu mensuel estimé"), value: `${summary.monthlyRecurringRevenueUsd.toFixed(2)} USD` },
  ];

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

  const dueOf = (organization: OrganizationBillingItem) => {
    const subscription = organization.subscription;
    if (!subscription) return null;
    if (subscription.status === "TRIAL" && subscription.trialEndsAt) return tr("essai jusqu’au {0}", [formatDate(subscription.trialEndsAt)]);
    return subscription.expiresAt ? tr("échéance {0}", [formatDate(subscription.expiresAt)]) : null;
  };
  const statusOf = (organization: OrganizationBillingItem) => (
    <StatusBadge tone={consoleStatusTone(organization.subscription?.status || "NONE")}>{organization.subscription ? trStatus(organization.subscription.status) : tr("Sans abonnement")}</StatusBadge>
  );
  const actionsOf = (organization: OrganizationBillingItem): ActionMenuItem[] => {
    const subscription = organization.subscription;
    return [
      { key: "create", label: tr("Créer un abonnement"), icon: Plus, disabled: !canManage || Boolean(subscription), onSelect: () => setFormTarget({ organization, mode: "create" }) },
      { key: "edit", label: tr("Modifier l'abonnement"), icon: Edit3, disabled: !canManage || !subscription, onSelect: () => setFormTarget({ organization, mode: "edit" }) },
      { key: "renew", label: tr("Renouveler avec historique"), icon: RefreshCw, disabled: !canManage || !subscription, onSelect: () => setFormTarget({ organization, mode: "renew" }) },
      { key: "activate", label: tr("Activer"), icon: CheckCircle2, disabled: !canManage || !subscription || subscription.status === "ACTIVE", onSelect: () => setLifecycleTarget({ organization, action: "activate" }) },
      { key: "trial", label: tr("Démarrer un essai"), icon: Sparkles, disabled: !canManage || !subscription, onSelect: () => setLifecycleTarget({ organization, action: "start_trial" }) },
      { key: "past-due", label: tr("Signaler un retard"), icon: AlertTriangle, disabled: !canManage || !subscription, onSelect: () => setLifecycleTarget({ organization, action: "mark_past_due" }) },
      { key: "suspend", label: tr("Suspendre"), icon: PauseCircle, disabled: !canManage || !subscription, onSelect: () => setLifecycleTarget({ organization, action: "suspend" }) },
      { key: "history", label: tr("Voir l'historique"), icon: History, disabled: !subscription, onSelect: () => setHistoryTarget(organization) },
      { key: "expire", label: tr("Clôturer comme expiré"), icon: Clock3, destructive: true, separatorBefore: true, disabled: !canManage || !subscription, onSelect: () => setLifecycleTarget({ organization, action: "expire" }) },
      { key: "cancel", label: tr("Annuler l'abonnement"), icon: XCircle, destructive: true, disabled: !canManage || !subscription, onSelect: () => setLifecycleTarget({ organization, action: "cancel" }) },
    ];
  };
  const opened = subscriptions.find((organization) => organization.organizationId === openedId);
  const openedSubscription = opened?.subscription;

  return (
    <div className="min-w-0 space-y-4">
      {subscriptions.length ? (
        <BusinessList ariaLabel={tr("Abonnements des organisations")}>
          {subscriptions.map((organization) => {
            const subscription = organization.subscription;
            const actions = actionsOf(organization);
            return (
              <BusinessListItem
                key={organization.organizationId}
                title={organization.organizationName}
                status={statusOf(organization)}
                meta={subscription ? [subscription.planName, subscription.priceUsd === null ? null : `${subscription.priceUsd.toFixed(2)} USD`, dueOf(organization)].filter(Boolean).join(" · ") : tr("Aucun abonnement d’organisation configuré")}
                onOpen={() => setOpenedId(organization.organizationId)}
                openLabel={tr("Ouvrir l’abonnement de {0}", [organization.organizationName])}
                actions={actions.some((action) => !action.disabled) ? <ActionMenu label={tr("Actions abonnement {0}", [organization.organizationName])} items={actions} /> : undefined}
              />
            );
          })}
        </BusinessList>
      ) : <EmptyState compact title={tr("Aucune entreprise cliente à afficher.")} />}
      <ModuleMetrics label={tr("Totaux de tous les abonnements")}>
        {totals.map((total) => <ModuleMetric key={total.label} label={total.label} value={total.value} />)}
      </ModuleMetrics>
      <ConsoleRecord
        open={Boolean(opened)}
        title={opened?.organizationName || ""}
        subtitle={tr("Abonnement")}
        onClose={closeRecord}
        status={opened ? statusOf(opened) : null}
        actions={opened && actionsOf(opened).some((action) => !action.disabled) ? <ActionMenu label={tr("Actions abonnement {0}", [opened.organizationName])} items={actionsOf(opened)} orientation="horizontal" /> : undefined}
        facts={opened ? [
          { label: tr("Offre commerciale"), value: openedSubscription ? openedSubscription.planName : tr("Aucun abonnement d’organisation configuré") },
          { label: tr("Prix par mois"), value: openedSubscription?.priceUsd != null ? `${openedSubscription.priceUsd.toFixed(2)} USD` : "—" },
          { label: tr("Niveau de capacité"), value: openedSubscription ? openedSubscription.capabilityLabel || openedSubscription.planCode : "—" },
          { label: tr("Entreprise"), value: trStatus(opened.organizationStatus) },
          { label: tr("Début"), value: formatDate(openedSubscription?.startedAt || null) },
          { label: tr("Fin d'essai"), value: formatDate(openedSubscription?.trialEndsAt || null) },
          { label: tr("Fin ou renouvellement"), value: formatDate(openedSubscription?.expiresAt || null) },
          { label: tr("Utilisateurs"), value: tr("{0} sur {1}", [opened.activeUsers, openedSubscription?.limits.maxUsers ?? 0]) },
          { label: tr("Modules actifs"), value: tr("{0} sur {1}, limite {2}", [opened.enabledModules, opened.totalModules, openedSubscription?.limits.maxActiveModules ?? 0]) },
          { label: tr("Limite de documents"), value: String(openedSubscription?.limits.maxDocuments ?? 0) },
          { label: tr("Support"), value: openedSubscription ? trStatus(openedSubscription.limits.supportLevel) : tr("Non défini") },
          { label: tr("Dernière facturation"), value: opened.latestBillingRecord ? `${opened.latestBillingRecord.amount.toFixed(2)} ${opened.latestBillingRecord.currency} · ${trStatus(opened.latestBillingRecord.status)} · ${formatDate(opened.latestBillingRecord.createdAt)}` : "—" },
        ] : []}
      />

      <SubscriptionFormDialog target={formTarget} plans={plans} busy={busy} onClose={() => setFormTarget(null)} onSubmit={submitSubscriptionForm} />
      <LifecycleDialog target={lifecycleTarget} busy={busy} onClose={() => setLifecycleTarget(null)} onSubmit={confirmLifecycleAction} />
      {historyTarget && <HistoryDialog key={historyTarget.organizationId} organization={historyTarget} onClose={() => setHistoryTarget(null)} />}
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
