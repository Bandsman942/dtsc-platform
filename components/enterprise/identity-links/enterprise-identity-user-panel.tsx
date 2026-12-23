"use client";

import { IdentityLinkHistory } from "@/components/enterprise/identity-links/identity-link-history";
import { NgoAssociationSelfPanel } from "@/components/enterprise/identity-links/ngo-association-self-panel";
import { NgoAdmissionUserPanel } from "@/components/enterprise/identity-links/ngo-admission-user-panel";
import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { useAppLocale } from "@/components/i18n/locale-provider";
import { notifyToast } from "@/lib/client-toast";
import { BookOpen, Building2, Check, CheckCircle2, Clock3, History, Plus, RotateCcw, Search, Send, ShieldCheck, X } from "lucide-react";
import { BusinessList, BusinessListItem } from "@/components/workspace/business-list";
import { type BusinessContextAction } from "@/components/workspace/context-actions";
import { FullscreenEntityDetail } from "@/components/workspace/fullscreen-entity-detail";
import { ModuleContent, ModuleHeader, ModuleSection, ModuleToolbar, ModuleWorkspace } from "@/components/workspace/module-workspace";
import { ModuleMetric, ModuleMetrics } from "@/components/workspace/module-metrics";
import { ProfessionalTabs } from "@/components/enterprise/professional/professional-erp-ui";
import { RelationshipBenefitsUserPanel } from "@/components/enterprise/relationship-benefits/relationship-benefits-user-panel";
import { publishEnterpriseCrmUpdate, subscribeEnterpriseCrmUpdates } from "@/lib/enterprise/crm-sales/client-sync";
import { StatusBadge, type StatusBadgeTone } from "@/components/workspace/status-badge";
import {
  ENTERPRISE_IDENTITY_RELATION_TYPES,
  buildEnterpriseIdentityConsentStatement,
  buildEnterpriseIdentityRevocationStatement,
  RELATIONSHIP_ACCOUNT_STATUSES,
  normalizeRelationshipAccountView,
  type RelationshipAccountView,
  getEnterpriseIdentityRelationLabel,
  getEnterpriseIdentityStatusLabel,
  type EnterpriseIdentityLinkStatus,
  type EnterpriseIdentityRelationType,
} from "@/lib/enterprise/identity-links/contracts";

type UserIdentityLink = {
  id: string;
  organizationId: string;
  origin: string;
  requestedRelationType: string;
  requestedRoleCode: string | null;
  status: string;
  purpose: string;
  consentTextVersion: string;
  invitationExpired: boolean;
  revision: number;
  createdAt: string;
  expiresAt: string | null;
  activatedAt: string | null;
  revokedAt: string | null;
  cancelledAt: string | null;
  organization: { id: string; name: string; logoUrl: string | null } | null;
  person: { id: string; displayName: string } | null;
  businessRoleSupplier: boolean;
};

type InvitationPreview = {
  id: string;
  requestedRelationType: string;
  requestedRoleCode: string | null;
  status: string;
  purpose: string;
  consentTextVersion: string;
  expiresAt: string | null;
  expired: boolean;
  organization: { id: string; name: string; logoUrl: string | null };
  person: { id: string; displayName: string };
};

type RelationshipView = RelationshipAccountView;
type DetailTarget = { kind: "link" | "invitation"; id: string };

const USER_ACTION_STATUSES = new Set<string>(RELATIONSHIP_ACCOUNT_STATUSES.ACTION);
const USER_REQUEST_STATUSES = new Set<string>(RELATIONSHIP_ACCOUNT_STATUSES.REQUESTS);
const HISTORY_STATUSES = new Set<string>(RELATIONSHIP_ACCOUNT_STATUSES.HISTORY);

function statusTone(status: string): StatusBadgeTone {
  if (status === "ACTIVE") return "success";
  if (["INVITATION_PENDING", "USER_CONSENT_REQUIRED", "ORGANIZATION_APPROVAL_REQUIRED", "REQUEST_PENDING"].includes(status)) return "warning";
  if (["REFUSED", "REVOKED", "EXPIRED", "CANCELLED"].includes(status)) return "danger";
  return "neutral";
}

function readableDate(value: string | null, locale?: string | null, timeZone?: string) {
  if (!value) return "—";
  return new Intl.DateTimeFormat(locale === "en" ? "en-US" : "fr-FR", { dateStyle: "medium", timeZone }).format(new Date(value));
}

function initialRelationshipView(value?: string) {
  return normalizeRelationshipAccountView(value);
}

export function EnterpriseIdentityUserPanel({
  timezone,
  initialLinks,
  focusedLink,
  pagination,
  privateInvitationExtra,
  invitation,
  token,
  focusedLinkId,
  initialView,
  initialOrganizationCode,
}: {
  timezone?: string;
  initialLinks: UserIdentityLink[];
  focusedLink: UserIdentityLink | null;
  pagination: { counts: Record<RelationshipView, number>; page: number; pageCount: number; query: string };
  privateInvitationExtra: boolean;
  invitation: InvitationPreview | null;
  token?: string;
  focusedLinkId?: string;
  initialView?: string;
  initialOrganizationCode?: string;
}) {
  const router = useRouter();
  const currentQuery = useSearchParams().toString();
  const pendingQuery = useRef<string | null>(null);
  // Local CRM events can refresh the old token URL before Next commits replace().
  // Refresh only once the new account view has actually mounted.
  useEffect(() => {
    if (!pendingQuery.current) return;
    const destination = pendingQuery.current;
    pendingQuery.current = null;
    if (currentQuery === destination) router.refresh();
  }, [currentQuery, router]);
  function afterMutation(destination: "active" | "history" | "requests", organizationId?: string) {
    const query = "view=" + destination;
    pendingQuery.current = query;
    if (organizationId) publishEnterpriseCrmUpdate(organizationId);
    if (query === currentQuery) {
      pendingQuery.current = null;
      router.refresh();
    } else {
      router.replace("/enterprise-links?" + query);
    }
  }
  const appLocale = useAppLocale();
  const view = token ? "ACTION" : initialRelationshipView(initialView);
  function viewHref(next: RelationshipView, page = 1, query = pagination.query) {
    const params = new URLSearchParams({ view: next.toLowerCase() });
    if (query) params.set("q", query);
    if (page > 1) params.set("page", String(page));
    return "/enterprise-links?" + params.toString();
  }
  function changeView(next: RelationshipView) {
    setDetailTarget(null);
    router.push(viewHref(next));
  }
  const [detailTarget, setDetailTarget] = useState<DetailTarget | null>(null);
  const [detailNav, setDetailNav] = useState<{ scope: string; section: "SUMMARY" | "BENEFITS" | "HISTORY"; benefitsVisited: boolean } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const mutationLock = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const english = appLocale === "en";
  const tr = (fr: string, en: string) => english ? en : fr;
  function beginMutation(key: string) {
    if (mutationLock.current) return false;
    mutationLock.current = true;
    setBusyId(key);
    return true;
  }
  function reportIdentityError(message: string) {
    setError(message);
    notifyToast(message, "error");
  }
  function reportIdentitySuccess(message: string) {
    setSuccess(message);
    notifyToast(message, "success");
  }

  const actionable = useMemo(() => initialLinks.filter((link) => USER_ACTION_STATUSES.has(link.status)), [initialLinks]);
  const active = useMemo(() => initialLinks.filter((link) => link.status === "ACTIVE"), [initialLinks]);
  const requests = useMemo(() => initialLinks.filter((link) => link.origin === "USER" && USER_REQUEST_STATUSES.has(link.status)), [initialLinks]);
  const history = useMemo(() => initialLinks.filter((link) => HISTORY_STATUSES.has(link.status)), [initialLinks]);
  useEffect(() => {
    // Only organizations where the user already holds a link can refresh this view.
    // This is a notification to re-fetch through the account-scoped server route,
    // never a delivery of business data across tenants.
    const organizations = [...new Set([...initialLinks.map((link) => link.organizationId), ...(focusedLink ? [focusedLink.organizationId] : [])])];
    const unsubscribers = organizations.map((organizationId) =>
      subscribeEnterpriseCrmUpdates(organizationId, () => {
        if (!pendingQuery.current && !mutationLock.current) router.refresh();
      }));
    return () => { unsubscribers.forEach((unsubscribe) => unsubscribe()); };
  }, [initialLinks, focusedLink, router]);


  const privateInvitationId = invitation?.id;
  const resolvedFocusedId = focusedLink?.id;
  useEffect(() => {
    if (privateInvitationId && token) {
      setDetailTarget({ kind: "invitation", id: privateInvitationId });
      return;
    }
    if (focusedLinkId && resolvedFocusedId === focusedLinkId) setDetailTarget({ kind: "link", id: resolvedFocusedId });
  }, [focusedLinkId, resolvedFocusedId, privateInvitationId, token]);

  async function submitDecision(payload: Record<string, unknown>, busyKey: string, destination: "active" | "history") {
    if (!beginMutation(busyKey)) return;
    setError(null);
    setSuccess(null);
    try {
      const response = await fetch("/api/account/identity-links/decision", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        if (response.status === 409 || response.status === 410) router.refresh();
        throw new Error(english ? (response.status === 409 ? "This relationship has changed. Review its current status before retrying." : "The decision could not be saved. Check the current relationship status.") : data?.message || "L’action n’a pas pu être terminée.");
      }
      notifyToast(english ? "Your decision was saved." : "Votre décision a été enregistrée.", "success");
      setDetailTarget(null);
      const affected = selectedLink?.organizationId || selectedInvitation?.organization.id;
      afterMutation(destination, affected);
    } catch (requestError) {
      reportIdentityError(requestError instanceof Error ? requestError.message : "L’action n’a pas pu être terminée.");
    } finally {
      mutationLock.current = false;
      setBusyId(null);
    }
  }

  async function cancelRequest(link: UserIdentityLink) {
    if (!beginMutation(`cancel:${link.id}`)) return;
    setError(null);
    setSuccess(null);
    try {
      const response = await fetch("/api/account/identity-links/cancel", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ linkId: link.id, revision: link.revision }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        if (response.status === 409) router.refresh();
        throw new Error(english ? "The request could not be cancelled. Check its current status." : data?.message || "La demande n’a pas pu être annulée.");
      }
      setDetailTarget(null);
      reportIdentitySuccess(english ? "The request was cancelled; its history is preserved." : "La demande a été annulée sans supprimer son historique.");
      afterMutation("history", link.organizationId);
    } catch (requestError) {
      reportIdentityError(requestError instanceof Error ? requestError.message : "La demande n’a pas pu être annulée.");
    } finally {
      mutationLock.current = false;
      setBusyId(null);
    }
  }

  async function submitUserRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // Capture the form before awaiting fetch: React clears event.currentTarget after dispatch.
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    if (!beginMutation("request")) return;
    setError(null);
    setSuccess(null);
    try {
      const response = await fetch("/api/account/identity-link-requests", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          organizationCode: String(form.get("organizationCode") || "").trim().toLowerCase(),
          relationType: String(form.get("relationType") || ""),
          roleCode: String(form.get("roleCode") || "").trim() || undefined,
          purpose: String(form.get("purpose") || "").trim(),
        }),
      });
      const data = await response.json().catch(() => null) as { message?: string; error?: string; supportReference?: string } | null;
      if (!response.ok) {
        const known: Record<string, { fr: string; en: string }> = {
          IDENTITY_LINK_ORGANIZATION_NOT_FOUND: { fr: "Code entreprise introuvable. Vérifiez le code fourni par l’entreprise.", en: "Company code not found. Check the code supplied by the company." },
          IDENTITY_REQUEST_ALREADY_EXISTS: { fr: "Une demande ou relation de ce type existe déjà. Consultez vos demandes.", en: "A request or relationship of this type already exists. See your requests." },
          IDENTITY_LINK_RATE_LIMITED: { fr: "Trop de demandes récentes. Réessayez plus tard.", en: "Too many recent requests. Try again later." },
          IDENTITY_LINK_RELATION_CONFIGURATION_OUTDATED: { fr: "Ce type de relation n’est pas disponible actuellement. Contactez le support.", en: "This relationship type is not available yet. Contact support." },
          IDENTITY_LINK_INVALID_REQUEST: { fr: "Certains champs sont invalides. Vérifiez le code, la relation et la finalité (10 à 500 caractères).", en: "Some fields are invalid. Check the code, relationship and purpose (10–500 characters)." },
        };
        const message = known[data?.error || ""]?.[english ? "en" : "fr"] || (english ? "Request could not be sent. Please retry or contact support." : data?.message || "La demande n’a pas pu être envoyée.");
        throw new Error(data?.supportReference ? `${message} · ${english ? "Support reference" : "Référence support"} : ${data.supportReference}` : message);
      }
      formElement.reset();
      reportIdentitySuccess(english ? "Your request was sent. The company must approve it before any benefits become available." : data?.message || "Votre demande a été envoyée à l’entreprise.");
      afterMutation("requests");
    } catch (requestError) {
      reportIdentityError(requestError instanceof Error ? requestError.message : "La demande n’a pas pu être envoyée.");
    } finally {
      mutationLock.current = false;
      setBusyId(null);
    }
  }

  const tabs = [
    { id: "ACTION", label: english ? "To review" : "À traiter", count: pagination.counts.ACTION + Number(privateInvitationExtra) },
    { id: "ACTIVE", label: english ? "Active relationships" : "Relations actives", count: pagination.counts.ACTIVE },
    { id: "REQUESTS", label: english ? "My requests" : "Mes demandes", count: pagination.counts.REQUESTS },
    { id: "HISTORY", label: english ? "History" : "Historique", count: pagination.counts.HISTORY },
  ];

  // The current server projection is authoritative after refresh, not a copied row.
  const selectedLink = detailTarget?.kind === "link" ? initialLinks.find((link) => link.id === detailTarget.id) ?? (focusedLink?.id === detailTarget.id ? focusedLink : null) : null;
  const selectedInvitation = detailTarget?.kind === "invitation" && invitation?.id === detailTarget.id ? invitation : null;
  const detailAvailable = Boolean(selectedLink || selectedInvitation);
  const detailExpired = Boolean(selectedInvitation?.expired || selectedLink?.invitationExpired);
  const detailStatus = detailExpired ? "EXPIRED" : selectedInvitation?.status || selectedLink?.status || "";
  const detailOrganization = selectedInvitation?.organization.name || selectedLink?.organization?.name || tr("Entreprise indisponible", "Company unavailable");
  const detailPerson = selectedInvitation?.person.displayName || selectedLink?.person?.displayName || tr("Fiche métier", "Business record");
  const detailRelationType = selectedInvitation?.requestedRelationType || selectedLink?.requestedRelationType || "CUSTOMER";
  const detailBusinessRoleLabel = selectedLink?.businessRoleSupplier ? (appLocale === "en" ? "Supplier" : "Fournisseur") : null;
  const detailPurpose = selectedInvitation?.purpose || selectedLink?.purpose || "—";
  const detailExpiresAt = selectedInvitation?.expiresAt || selectedLink?.expiresAt || null;

  const detailScope = detailTarget ? `${detailTarget.kind}:${detailTarget.id}:${selectedLink?.revision ?? "private"}` : "";
  const hasBenefits = selectedLink?.status === "ACTIVE" && Boolean(selectedLink.organizationId);
  type DetailSection = "SUMMARY" | "BENEFITS" | "HISTORY";
  const detailTabs: Array<{id: DetailSection; label: string}> = [
    {id: "SUMMARY", label: tr("Résumé", "Overview")},
    ...(hasBenefits ? [{id: "BENEFITS" as const, label: tr("Avantages", "Benefits")}] : []),
    ...(selectedLink ? [{id: "HISTORY" as const, label: tr("Historique", "History")}] : []),
  ];
  const detailSection = detailNav && detailNav.scope === detailScope && detailTabs.some(tab => tab.id === detailNav.section) ? detailNav.section : "SUMMARY";
  const benefitsVisited = detailNav?.scope === detailScope && detailNav.benefitsVisited;

  const detailActions: BusinessContextAction[] = [];
  if (selectedInvitation && token && !selectedInvitation.expired && selectedInvitation.status === "INVITATION_PENDING") {
    detailActions.push(
      { id: "accept", label: tr("Accepter la relation", "Accept relationship"), icon: Check, disabled: busyId !== null, onSelect: () => void submitDecision({ action: "ACCEPT", token }, `accept:${selectedInvitation.id}`, "active") },
      { id: "refuse", label: tr("Refuser", "Decline"), icon: X, destructive: true, disabled: busyId !== null, onSelect: () => void submitDecision({ action: "REFUSE", token }, `refuse:${selectedInvitation.id}`, "history") },
    );
  } else if (selectedLink && USER_ACTION_STATUSES.has(selectedLink.status) && selectedLink.origin === "ENTERPRISE" && !selectedLink.invitationExpired) {
    detailActions.push(
      { id: "accept", label: tr("Accepter la relation", "Accept relationship"), icon: Check, disabled: busyId !== null, onSelect: () => void submitDecision({ action: "ACCEPT", linkId: selectedLink.id, revision: selectedLink.revision }, `accept:${selectedLink.id}`, "active") },
      { id: "refuse", label: tr("Refuser", "Decline"), icon: X, destructive: true, disabled: busyId !== null, onSelect: () => void submitDecision({ action: "REFUSE", linkId: selectedLink.id, revision: selectedLink.revision }, `refuse:${selectedLink.id}`, "history") },
    );
  } else if (selectedLink?.status === "ACTIVE") {
    detailActions.push({ id: "revoke", label: tr("Retirer l’autorisation", "Withdraw consent"), icon: ShieldCheck, destructive: true, disabled: busyId !== null, onSelect: () => void submitDecision({ action: "REVOKE", linkId: selectedLink.id, revision: selectedLink.revision }, `revoke:${selectedLink.id}`, "history") });
  } else if (selectedLink && selectedLink.origin === "USER" && USER_REQUEST_STATUSES.has(selectedLink.status)) {
    detailActions.push({ id: "cancel", label: tr("Annuler la demande", "Cancel request"), icon: X, destructive: true, disabled: busyId !== null, onSelect: () => void cancelRequest(selectedLink) });
  }
  if (detailAvailable) {
    detailActions.push({ id: "refresh", label: tr("Actualiser", "Refresh"), icon: RotateCcw, disabled: busyId !== null, separatorBefore: detailActions.length > 0, onSelect: () => router.refresh() });
  }

  return (
    <ModuleWorkspace density="compact" className="relationship-account-workspace">
      <ModuleHeader compact className="max-[420px]:[&>div:first-child]:flex-wrap max-[420px]:[&>div:first-child>div:first-child]:basis-full"
        eyebrow={english ? "Global account" : "Compte global"}
        title={english ? "Company relationships" : "Relations avec les entreprises"}
        description={english
          ? "You stay in control of your consent."
          : "Vous gardez le contrôle de votre consentement."}
        count={`${Object.values(pagination.counts).reduce((total, count) => total + count, 0)} ${pagination.query ? (english ? "results" : "résultats") : (english ? "relationships" : "relations")}`}
        primaryAction={(
          <Link href="/help/standard?guide=company-relationships" aria-label={tr("Guide des Relations", "Relationship guide")} title={tr("Guide des Relations", "Relationship guide")} className="inline-flex h-11 w-11 items-center justify-center rounded-full text-dtsc-blue hover:bg-dtsc-soft focus-visible:outline focus-visible:outline-2 focus-visible:outline-dtsc-focus">
            <BookOpen className="h-5 w-5" aria-hidden="true" />
          </Link>
        )}
      />

      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <Link href="/company" className="inline-flex min-h-11 items-center text-sm font-semibold text-dtsc-blue">{tr("Mon espace professionnel", "My professional workspace")}</Link>
        <p className="min-w-0 text-xs text-dtsc-muted">{tr("Relations privées, indépendantes de l’entreprise active.", "Private relationships, independent of the active company.")}</p>
        <Link href={view === "REQUESTS" ? "#relationship-request" : viewHref("REQUESTS", 1, "") + "#relationship-request"} className="inline-flex min-h-11 min-w-0 items-center gap-1.5 rounded-lg bg-dtsc-action hover:bg-dtsc-action-hover px-3 text-sm font-semibold text-dtsc-action-text focus-visible:ring-2 focus-visible:ring-dtsc-focus"><Plus className="h-4 w-4 shrink-0" aria-hidden="true" />{tr("Nouvelle demande", "New request")}</Link>
      </div>
      <ModuleMetrics label={english ? "Relationship indicators" : "Indicateurs des relations avec les entreprises"}>
        <Link prefetch={false} data-relationship-metric="ACTION" href={viewHref("ACTION")} aria-current={view === "ACTION" ? "page" : undefined} className={`shrink-0 snap-start rounded-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-dtsc-focus ${view === "ACTION" ? "bg-dtsc-soft/70" : "hover:bg-dtsc-soft/50"}`}><ModuleMetric icon={<Clock3 className="h-4 w-4 text-amber-600 dark:text-amber-300" />} label={english ? "Decisions due" : "Décisions attendues"} value={pagination.counts.ACTION + Number(privateInvitationExtra)} /></Link>
        <Link prefetch={false} data-relationship-metric="ACTIVE" href={viewHref("ACTIVE")} aria-current={view === "ACTIVE" ? "page" : undefined} className={`shrink-0 snap-start rounded-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-dtsc-focus ${view === "ACTIVE" ? "bg-dtsc-soft/70" : "hover:bg-dtsc-soft/50"}`}><ModuleMetric icon={<ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-300" />} label={english ? "Active relationships" : "Relations actives"} value={pagination.counts.ACTIVE} /></Link>
        <Link prefetch={false} data-relationship-metric="REQUESTS" href={viewHref("REQUESTS")} aria-current={view === "REQUESTS" ? "page" : undefined} className={`shrink-0 snap-start rounded-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-dtsc-focus ${view === "REQUESTS" ? "bg-dtsc-soft/70" : "hover:bg-dtsc-soft/50"}`}><ModuleMetric icon={<Send className="h-4 w-4 text-dtsc-blue" />} label={english ? "Pending requests" : "Demandes en cours"} value={pagination.counts.REQUESTS} /></Link>
        <Link prefetch={false} data-relationship-metric="HISTORY" href={viewHref("HISTORY")} aria-current={view === "HISTORY" ? "page" : undefined} className={`shrink-0 snap-start rounded-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-dtsc-focus ${view === "HISTORY" ? "bg-dtsc-soft/70" : "hover:bg-dtsc-soft/50"}`}><ModuleMetric icon={<History className="h-4 w-4 text-violet-600 dark:text-violet-300" />} label={english ? "History items" : "Éléments historiques"} value={pagination.counts.HISTORY} /></Link>
      </ModuleMetrics>
      <ModuleToolbar density="compact" className="rounded-none border-x-0 border-t-0 bg-transparent px-0 [&>[data-workspace-section-header]]:border-l-0 [&>[data-workspace-section-header]]:pl-0 [&>[data-workspace-section-header]_h2]:text-base"
        search={<form action="/enterprise-links" role="search" data-navigation-filter-form className="flex min-w-0 flex-wrap items-end gap-2">
          <input type="hidden" name="view" value={view.toLowerCase()} />
          <label className="min-w-0 flex-1 text-sm font-medium">{english ? "Search your relationships" : "Rechercher dans vos relations"}<input type="search" key={pagination.query} name="q" defaultValue={pagination.query} maxLength={120} className="mt-1 min-h-11 w-full min-w-0 rounded-lg border border-dtsc-border bg-dtsc-surface px-3" /></label>
          <button type="submit" className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-dtsc-border px-3 text-sm font-semibold" aria-label={tr("Rechercher", "Search")} title={tr("Rechercher", "Search")}><Search className="h-4 w-4" aria-hidden="true" /></button>
          {pagination.query && <Link href={viewHref(view, 1, "")} className="inline-flex min-h-11 items-center px-2 text-sm text-dtsc-blue">{english ? "Clear" : "Effacer"}</Link>}
        </form>}
        controls={<ProfessionalTabs value={view} onChange={(value) => changeView(value as RelationshipView)} items={tabs} label={english ? "Relationship views" : "Vues des relations avec les entreprises"} />}
        summary={pagination.query ? (english ? "Counts match your search" : "Compteurs correspondant à votre recherche") : (english ? "All your linked records" : "Toutes vos relations enregistrées")}
      />


      <ModuleContent density="compact">
        {view === "ACTION" ? (
          <ModuleSection presentation="inline" density="compact" className="rounded-none border-x-0 border-t-0 bg-transparent px-0 [&>[data-workspace-section-header]]:border-l-0 [&>[data-workspace-section-header]]:pl-0 [&>[data-workspace-section-header]_h2]:text-base" title={tr("À traiter", "To review")} description={tr("Ouvrez une relation pour lire son détail et utiliser les actions réellement autorisées.", "Open a relationship to review its details and available actions.")}>
            {invitation && token && !actionable.some((item) => item.id === invitation.id) ? (
              <BusinessList ariaLabel={tr("Invitation privée reçue", "Private invitation")}>
                <BusinessListItem
                  title={invitation.organization.name}
                  leading={<Building2 className="h-5 w-5 text-dtsc-blue" />}
                  status={<StatusBadge tone={invitation.expired ? "danger" : "warning"}>{invitation.expired ? tr("Invitation expirée", "Expired invitation") : tr("Votre décision est requise", "Your decision is required")}</StatusBadge>}
                  meta={`${getEnterpriseIdentityRelationLabel(invitation.requestedRelationType as EnterpriseIdentityRelationType, appLocale)} · ${invitation.person.displayName}`}
                  description={invitation.purpose}
                  onOpen={() => setDetailTarget({ kind: "invitation", id: invitation.id })}
                />
              </BusinessList>
            ) : null}
            {actionable.length ? (
              <BusinessList ariaLabel={tr("Relations nécessitant une action", "Relationships requiring action")}>
                {actionable.map((link) => <RelationshipListItem key={link.id} link={link} focused={focusedLinkId === link.id} descriptionSuffix={tr("Ouvrez la fiche pour prendre votre décision.", "Open the record to make your decision.")} onOpen={() => setDetailTarget({ kind: "link", id: link.id })} />)}
              </BusinessList>
            ) : invitation && token ? null : (
              <EmptyRelationship icon={CheckCircle2} title={tr("Aucune décision en attente", "No pending decisions")} description={tr("Vos invitations et consentements nécessitant une action apparaîtront ici.", "Invitations and consent decisions that need your attention appear here.")} />
            )}
          </ModuleSection>
        ) : null}

        {view === "ACTIVE" ? (
          <ModuleSection presentation="inline" density="compact" className="rounded-none border-x-0 border-t-0 bg-transparent px-0 [&>[data-workspace-section-header]]:border-l-0 [&>[data-workspace-section-header]]:pl-0 [&>[data-workspace-section-header]_h2]:text-base" title={tr("Relations actives", "Active relationships")} description={tr("Ouvrez une relation pour consulter son périmètre ou retirer votre autorisation depuis le menu d’actions.", "Open a relationship to review its scope or withdraw consent from the actions menu.")}>
            {active.length ? (
              <BusinessList ariaLabel={tr("Relations actives avec des entreprises", "Active company relationships")}>
                {active.map((link) => <RelationshipListItem key={link.id} link={link} focused={focusedLinkId === link.id} descriptionSuffix={`${tr("Activée le", "Activated")} ${readableDate(link.activatedAt, appLocale, timezone)} · ${tr("Avantages disponibles uniquement selon les services autorisés.", "Benefits depend on authorized services.")}`} onOpen={() => setDetailTarget({ kind: "link", id: link.id })} />)}
              </BusinessList>
            ) : <EmptyRelationship icon={ShieldCheck} title={tr("Aucune relation active", "No active relationships")} description={tr("Une relation acceptée et approuvée apparaîtra ici avec les accès qui lui sont réellement associés.", "Accepted and approved relationships appear here with their actual access.")} />}
          </ModuleSection>
        ) : null}

        {view === "REQUESTS" ? (
          <>
            <ModuleSection presentation="inline" density="compact" className="rounded-none border-x-0 border-t-0 bg-transparent px-0 [&>[data-workspace-section-header]]:border-l-0 [&>[data-workspace-section-header]]:pl-0 [&>[data-workspace-section-header]_h2]:text-base" title={tr("Mes demandes", "My requests")} description={tr("Ouvrez une demande pour consulter son état ou l’annuler tant qu’elle n’a pas été décidée.", "Open a request to review its status or cancel it before a decision.")}>
              {requests.length ? (
                <BusinessList ariaLabel={tr("Demandes de relation initiées par l’utilisateur", "User-initiated relationship requests")}>
                  {requests.map((link) => <RelationshipListItem key={link.id} link={link} focused={focusedLinkId === link.id} descriptionSuffix={`${tr("Envoyée le", "Sent")} ${readableDate(link.createdAt, appLocale, timezone)} · ${tr("L’entreprise doit encore examiner la demande.", "The company must still review your request.")}`} onOpen={() => setDetailTarget({ kind: "link", id: link.id })} />)}
                </BusinessList>
              ) : <EmptyRelationship icon={Clock3} title={tr("Aucune demande en cours", "No pending requests")} description={tr("Vos demandes en attente d’examen apparaîtront ici.", "Your requests awaiting review appear here.")} />}
            </ModuleSection>
            <ModuleSection id="relationship-request" presentation="inline" density="compact" className="rounded-none border-x-0 border-t-0 bg-transparent px-0 [&>[data-workspace-section-header]]:border-l-0 [&>[data-workspace-section-header]]:pl-0 [&>[data-workspace-section-header]_h2]:text-base" title={tr("Demander une relation", "Request a relationship")} description={tr("Saisissez le code exact communiqué par l’entreprise. DTSC ne propose pas d’annuaire public des entreprises ou utilisateurs.", "Enter the exact code supplied by the company. DTSC has no public directory of companies or users.")}>
              <form onSubmit={submitUserRequest} className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-2">
                <label className="min-w-0 text-sm font-black text-dtsc-ink">{tr("Code de l’entreprise", "Company code")}<input name="organizationCode" maxLength={120} key={initialOrganizationCode || "manual"} defaultValue={initialOrganizationCode || ""} autoComplete="off" pattern="[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*" placeholder={tr("exemple-entreprise", "example-company")} className="mt-1.5 min-h-11 w-full min-w-0 rounded-xl border border-dtsc-border bg-dtsc-surface px-3 text-base font-normal" required /><span className="mt-1 block text-xs font-normal leading-5 text-dtsc-muted">{tr("Demandez ce code directement à l’entreprise concernée.", "Ask the company directly for this code.")}</span></label>
                <label className="min-w-0 text-sm font-black text-dtsc-ink">{tr("Relation demandée", "Requested relationship")}<select name="relationType" defaultValue="CUSTOMER" className="mt-1.5 min-h-11 w-full min-w-0 rounded-xl border border-dtsc-border bg-dtsc-surface px-3 text-base font-normal">{ENTERPRISE_IDENTITY_RELATION_TYPES.map((relationType) => <option key={relationType} value={relationType}>{getEnterpriseIdentityRelationLabel(relationType, appLocale)}</option>)}</select></label>
                <label className="min-w-0 text-sm font-black text-dtsc-ink">{tr("Rôle souhaité (facultatif)", "Requested role (optional)")}<span className="mt-1 block text-xs font-normal leading-5 text-dtsc-muted">{tr("La désignation proposée reste soumise à vérification par l’entreprise. Elle ne donne aucun avantage automatique.", "The proposed role is subject to company review and does not grant automatic benefits.")}</span><input name="roleCode" maxLength={80} placeholder={tr("Ex. interlocuteur autorisé", "E.g. authorized contact")} className="mt-1.5 min-h-11 w-full min-w-0 rounded-xl border border-dtsc-border bg-dtsc-surface px-3 text-base font-normal" /></label>
                <label className="min-w-0 text-sm font-black text-dtsc-ink lg:col-span-2">{tr("Finalité de la relation", "Relationship purpose")}<textarea name="purpose" minLength={10} maxLength={500} rows={3} placeholder={tr("Expliquez pourquoi vous souhaitez être reconnu et quels services sont concernés.", "Explain why you are requesting the relationship and which services are involved.")} className="mt-1.5 w-full min-w-0 rounded-xl border border-dtsc-border bg-dtsc-surface px-3 py-2 text-base font-normal" required /></label>
                <p className="break-words text-sm leading-6 text-dtsc-muted lg:col-span-2">{tr("La relation ne devient active qu’après confirmation de l’entreprise. Seules les informations minimales nécessaires à l’examen sont transmises.", "The relationship becomes active only after company confirmation. Only the minimum information needed for review is shared.")}</p>
                <div data-responsive-actions className="lg:col-span-2"><button type="submit" disabled={busyId !== null} aria-busy={busyId === "request"} className="min-h-11 rounded-xl bg-dtsc-action hover:bg-dtsc-action-hover px-4 py-2 text-sm font-black text-dtsc-action-text disabled:cursor-not-allowed disabled:opacity-50"><Send className="mr-2 inline h-4 w-4" />{busyId === "request" ? tr("Envoi…", "Sending…") : tr("Envoyer la demande", "Send request")}</button></div>
                {error ? <p role="alert" className="lg:col-span-2 break-words text-sm text-red-700 dark:text-red-300">{error}</p> : null}
                {success ? <p role="status" className="lg:col-span-2 break-words text-sm text-emerald-700 dark:text-emerald-300">{success}</p> : null}
              </form>
            </ModuleSection>
          </>
        ) : null}

        {view === "HISTORY" ? (
          <ModuleSection presentation="inline" density="compact" className="rounded-none border-x-0 border-t-0 bg-transparent px-0 [&>[data-workspace-section-header]]:border-l-0 [&>[data-workspace-section-header]]:pl-0 [&>[data-workspace-section-header]_h2]:text-base" title={tr("Historique", "History")} description={tr("Les refus, expirations, révocations et annulations restent traçables sans réactiver d’accès.", "Declined, expired, revoked and cancelled relationships remain traceable without restoring access.")}>
            {history.length ? <BusinessList ariaLabel={tr("Historique des relations avec les entreprises", "Company relationship history")}>{history.map((link) => <RelationshipListItem key={link.id} link={link} focused={focusedLinkId === link.id} descriptionSuffix={`${tr("Dernier état enregistré le", "Last status recorded")} ${readableDate(link.cancelledAt || link.revokedAt || link.expiresAt || link.createdAt, appLocale, timezone)}.`} onOpen={() => setDetailTarget({ kind: "link", id: link.id })} />)}</BusinessList> : <EmptyRelationship icon={History} title={tr("Aucun historique", "No history")} description={tr("Les relations terminées ou refusées apparaîtront ici.", "Closed or declined relationships appear here.")} />}
          </ModuleSection>
        ) : null}
      </ModuleContent>

      <nav data-relationship-pagination aria-label={english ? "Relationship pages" : "Pages des relations"} className="flex min-w-0 flex-wrap items-center justify-between gap-2 border-t border-dtsc-border py-3 text-sm">
        <span data-relationship-total>{pagination.counts[view]} {english ? "results" : "résultats"} · Page {pagination.page}/{pagination.pageCount}</span>
        <div className="flex flex-wrap gap-2">
          {pagination.page > 1 && <Link href={viewHref(view, pagination.page - 1)} className="inline-flex min-h-11 items-center rounded-lg border border-dtsc-border px-3">{english ? "Previous" : "Précédent"}</Link>}
          {pagination.page < pagination.pageCount && <Link href={viewHref(view, pagination.page + 1)} className="inline-flex min-h-11 items-center rounded-lg border border-dtsc-border px-3">{english ? "Next" : "Suivant"}</Link>}
        </div>
      </nav>

      <section data-relationship-associations aria-label={tr("Vie associative", "Association life")} className="min-w-0 space-y-2 border-t border-dtsc-border pt-3">
        <h2 className="text-sm font-semibold text-dtsc-ink">{tr("Vie associative", "Association life")}</h2>
        <NgoAssociationSelfPanel locale={english?"en":"fr"}/>
        <NgoAdmissionUserPanel locale={english?"en":"fr"} initialCode={initialOrganizationCode}/>
      </section>

      <FullscreenEntityDetail
        open={detailAvailable}
        onClose={() => { setDetailTarget(null); setDetailNav(null); }}
        title={detailOrganization}
        description={`${detailBusinessRoleLabel && detailRelationType === "OTHER" ? `${detailBusinessRoleLabel} (${appLocale === "en" ? "business role" : "rôle métier"}) · ${appLocale === "en" ? "Other relationship (consent)" : "Autre relation (consentement)"}` : getEnterpriseIdentityRelationLabel(detailRelationType as EnterpriseIdentityRelationType, appLocale)} · ${detailPerson}`}
        actions={detailActions}
        actionLabel={tr("Actions de la relation", "Relationship actions")}
      >
        {detailAvailable ? (
          <div className="grid min-w-0 gap-3" data-relationship-detail>
            {selectedLink?.organization && <Link className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-dtsc-blue" href={`/company?org=${encodeURIComponent(selectedLink.organizationId)}&relation=${encodeURIComponent(selectedLink.id)}`}>
              <Building2 className="size-4" />{tr("Fiche entreprise", "Company overview")}
            </Link>}
            {detailTabs.length > 1 ? <div data-relationship-detail-nav><ProfessionalTabs<DetailSection> label={tr("Sections de la relation", "Relationship sections")} items={detailTabs} value={detailSection} onChange={section => setDetailNav({scope: detailScope, section, benefitsVisited: Boolean(benefitsVisited || section === "BENEFITS")})}/></div> : null}
            {detailSection === "SUMMARY" ? <div data-relationship-summary className="grid min-w-0 gap-3">
            <div className="flex min-w-0 flex-wrap items-start justify-between gap-3 border-b border-dtsc-border pb-3">
              <div className="min-w-0">
                <p className="text-xs font-black uppercase tracking-[0.08em] text-dtsc-muted">{tr("Fiche reliée", "Linked record")}</p>
                <p className="mt-1 break-words text-lg font-black text-dtsc-ink">{detailPerson}</p>
                {selectedLink?.requestedRoleCode || selectedInvitation?.requestedRoleCode ? <p className="mt-1 break-words text-sm text-dtsc-muted">{tr("Rôle :", "Role:")} {selectedLink?.requestedRoleCode || selectedInvitation?.requestedRoleCode}</p> : null}
              </div>
              <StatusBadge tone={statusTone(detailStatus)}>{detailStatus ? getEnterpriseIdentityStatusLabel(detailStatus as EnterpriseIdentityLinkStatus, appLocale) : "—"}</StatusBadge>
            </div>
            <section className="border-b border-dtsc-border pb-3">
              <h3 className="font-black text-dtsc-ink">{tr("Finalité déclarée", "Declared purpose")}</h3>
              <p className="mt-2 break-words text-sm leading-6 text-dtsc-muted">{detailPurpose}</p>
            </section>
            <div className="grid min-w-0 gap-3 sm:grid-cols-2">
              <DetailFact label={tr("Créée le", "Created")} value={selectedLink ? readableDate(selectedLink.createdAt, appLocale, timezone) : "—"} />
              <DetailFact label={tr("Expire le", "Expires")} value={readableDate(detailExpiresAt, appLocale, timezone)} />
              <DetailFact label={tr("Activée le", "Activated")} value={selectedLink ? readableDate(selectedLink.activatedAt, appLocale, timezone) : "—"} />
              <DetailFact label={tr("Dernière révision", "Latest revision")} value={selectedLink ? String(selectedLink.revision) : tr("Invitation privée", "Private invitation")} />
            </div>
            {detailExpired ? <p data-relationship-expired role="status" className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 text-sm leading-6 text-dtsc-ink">{tr("Cette invitation a expiré. Demandez à l’entreprise d’en émettre une nouvelle ; aucune autorisation ne peut être accordée depuis cette fiche.", "This invitation has expired. Ask the company for a new invitation; no permission can be granted from this record.")}</p> : null}
            {!detailExpired && USER_ACTION_STATUSES.has(detailStatus) && (selectedInvitation || selectedLink?.origin === "ENTERPRISE") ? (
              <section data-relationship-consent className="grid gap-2 border-y border-dtsc-border py-3">
                <h3 className="flex items-center gap-2 font-bold text-dtsc-ink"><ShieldCheck aria-hidden="true" className="h-4 w-4 text-dtsc-blue" />{tr("Consentement et confidentialité", "Consent and privacy")}</h3>
                <p className="break-words text-sm leading-6 text-dtsc-ink">{buildEnterpriseIdentityConsentStatement({ organizationName: detailOrganization, relationType: detailRelationType as EnterpriseIdentityRelationType, purpose: detailPurpose, locale: appLocale })}</p>
                <p className="break-words text-xs text-dtsc-muted">{tr("Version du consentement", "Consent version")} : {selectedInvitation?.consentTextVersion || selectedLink?.consentTextVersion || "—"}</p>
              </section>
            ) : null}
            {selectedLink?.status === "ACTIVE" ? <p data-relationship-revocation className="border-t border-dtsc-border pt-3 text-sm leading-6 text-dtsc-muted">{buildEnterpriseIdentityRevocationStatement(appLocale)}</p> : null}
            {USER_ACTION_STATUSES.has(detailStatus) ? <p className="rounded-xl border border-cyan-400/30 bg-cyan-400/5 p-4 text-sm leading-6 text-dtsc-muted">{tr("Votre consentement est requis. Utilisez le menu", "Your consent is required. Use the menu")} <strong className="text-dtsc-ink">…</strong> {tr("en haut de cette fiche pour accepter ou refuser. Le serveur vérifie votre compte, l’adresse invitée, l’expiration et la version de la relation avant toute décision.", "at the top of this record to accept or decline. The server verifies your account, invited address, expiry and relationship revision before any decision.")}</p> : null}
            </div> : null}
            {selectedLink && detailSection === "HISTORY" ? <IdentityLinkHistory timezone={timezone} key={detailScope} linkId={selectedLink.id} revision={selectedLink.revision} expandedByDefault standalone /> : null}
            {selectedLink?.status === "ACTIVE" && selectedLink.organizationId && (benefitsVisited || detailSection === "BENEFITS") ? <div className={detailSection === "BENEFITS" ? "min-w-0" : "hidden"}><RelationshipBenefitsUserPanel timezone={timezone} key={`${selectedLink.organizationId}:${selectedLink.id}:${selectedLink.revision}`} organizationId={selectedLink.organizationId} identityLinkId={selectedLink.id} /></div> : null}
          </div>
        ) : null}
      </FullscreenEntityDetail>
    </ModuleWorkspace>
  );
}

function RelationshipListItem({ link, focused, descriptionSuffix, onOpen }: { link: UserIdentityLink; focused?: boolean; descriptionSuffix?: string; onOpen: () => void }) {
  const status = (link.invitationExpired ? "EXPIRED" : link.status) as EnterpriseIdentityLinkStatus;
  const locale = useAppLocale();
  return (
    <div id={`company-relationship-${link.id}`} className={focused ? "rounded-xl bg-cyan-400/10 px-2" : undefined}>
      <BusinessListItem
        title={link.organization?.name || (locale === "en" ? "Company unavailable" : "Entreprise indisponible")}
        leading={<Building2 className="h-5 w-5 text-dtsc-blue" />}
        status={<StatusBadge tone={statusTone(status)}>{getEnterpriseIdentityStatusLabel(status, locale)}</StatusBadge>}
        meta={`${link.businessRoleSupplier && link.requestedRelationType === "OTHER" ? (locale === "en" ? "Supplier (business role) · Other relationship (consent)" : "Fournisseur (rôle métier) · Autre relation (consentement)") : getEnterpriseIdentityRelationLabel(link.requestedRelationType as EnterpriseIdentityRelationType, locale)} · ${link.person?.displayName || (locale === "en" ? "Business record" : "Fiche métier")}`}
        description={`${link.purpose}${descriptionSuffix ? ` · ${descriptionSuffix}` : ""}`}
        onOpen={onOpen}
      />
    </div>
  );
}

function DetailFact({ label, value }: { label: string; value: string }) {
  return <div className="min-w-0 border-b border-dtsc-border py-2"><span className="text-xs font-black uppercase tracking-[0.05em] text-dtsc-muted">{label}</span><strong className="mt-1 block break-words text-sm text-dtsc-ink">{value}</strong></div>;
}

function EmptyRelationship({ icon: Icon, title, description }: { icon: typeof CheckCircle2; title: string; description: string }) {
  return <div className="flex min-h-28 flex-col items-center justify-center border-y border-dashed border-dtsc-border px-3 py-5 text-center"><Icon className="h-8 w-8 text-dtsc-muted" /><h3 className="mt-3 font-black text-dtsc-ink">{title}</h3><p className="mt-1 max-w-xl text-sm leading-6 text-dtsc-muted">{description}</p></div>;
}
