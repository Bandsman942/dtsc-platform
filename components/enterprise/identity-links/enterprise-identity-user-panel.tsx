"use client";

import { NgoAssociationSelfPanel } from "@/components/enterprise/identity-links/ngo-association-self-panel";
import { NgoAdmissionUserPanel } from "@/components/enterprise/identity-links/ngo-admission-user-panel";
import { FormEvent, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useAppLocale } from "@/components/i18n/locale-provider";
import { notifyToast } from "@/lib/client-toast";
import { Building2, Check, CheckCircle2, Clock3, History, RotateCcw, Send, ShieldCheck, X } from "lucide-react";
import { BusinessList, BusinessListItem } from "@/components/workspace/business-list";
import { type BusinessContextAction } from "@/components/workspace/context-actions";
import { FullscreenEntityDetail } from "@/components/workspace/fullscreen-entity-detail";
import { ModuleContent, ModuleHeader, ModuleSection, ModuleToolbar, ModuleWorkspace } from "@/components/workspace/module-workspace";
import { ModuleMetric, ModuleMetrics } from "@/components/workspace/module-metrics";
import { ProfessionalTabs } from "@/components/enterprise/professional/professional-erp-ui";
import { RelationshipBenefitsUserPanel } from "@/components/enterprise/relationship-benefits/relationship-benefits-user-panel";
import { subscribeEnterpriseCrmUpdates } from "@/lib/enterprise/crm-sales/client-sync";
import { StatusBadge, type StatusBadgeTone } from "@/components/workspace/status-badge";
import {
  ENTERPRISE_IDENTITY_RELATION_TYPES,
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

function readableDate(value: string | null) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium" }).format(new Date(value));
}

function initialRelationshipView(value?: string) {
  return normalizeRelationshipAccountView(value);
}

export function EnterpriseIdentityUserPanel({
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
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const english = appLocale === "en";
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
    const organizations = [...new Set(initialLinks.map((link) => link.organizationId))];
    const unsubscribers = organizations.map((organizationId) =>
      subscribeEnterpriseCrmUpdates(organizationId, () => router.refresh()));
    return () => { unsubscribers.forEach((unsubscribe) => unsubscribe()); };
  }, [initialLinks, router]);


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
    setBusyId(busyKey);
    setError(null);
    setSuccess(null);
    try {
      const response = await fetch("/api/account/identity-links/decision", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.message || "L’action n’a pas pu être terminée.");
      notifyToast(english ? "Your decision was saved." : "Votre décision a été enregistrée.", "success");
      setDetailTarget(null);
      router.replace(`/enterprise-links?view=${destination}`);
      router.refresh();
    } catch (requestError) {
      reportIdentityError(requestError instanceof Error ? requestError.message : "L’action n’a pas pu être terminée.");
    } finally {
      setBusyId(null);
    }
  }

  async function cancelRequest(link: UserIdentityLink) {
    setBusyId(`cancel:${link.id}`);
    setError(null);
    setSuccess(null);
    try {
      const response = await fetch("/api/account/identity-links/cancel", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ linkId: link.id, revision: link.revision }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.message || "La demande n’a pas pu être annulée.");
      setDetailTarget(null);
      reportIdentitySuccess(english ? "The request was cancelled; its history is preserved." : "La demande a été annulée sans supprimer son historique.");
      router.replace("/enterprise-links?view=history");
      router.refresh();
    } catch (requestError) {
      reportIdentityError(requestError instanceof Error ? requestError.message : "La demande n’a pas pu être annulée.");
    } finally {
      setBusyId(null);
    }
  }

  async function submitUserRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // Capture the form before awaiting fetch: React clears event.currentTarget after dispatch.
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    setBusyId("request");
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
      router.replace("/enterprise-links?view=requests");
      router.refresh();
    } catch (requestError) {
      reportIdentityError(requestError instanceof Error ? requestError.message : "La demande n’a pas pu être envoyée.");
    } finally {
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
  const detailStatus = selectedInvitation?.expired ? "EXPIRED" : selectedInvitation?.status || selectedLink?.status || "";
  const detailOrganization = selectedInvitation?.organization.name || selectedLink?.organization?.name || "Entreprise indisponible";
  const detailPerson = selectedInvitation?.person.displayName || selectedLink?.person?.displayName || "Fiche métier";
  const detailRelationType = selectedInvitation?.requestedRelationType || selectedLink?.requestedRelationType || "CUSTOMER";
  const detailBusinessRoleLabel = selectedLink?.businessRoleSupplier ? (appLocale === "en" ? "Supplier" : "Fournisseur") : null;
  const detailPurpose = selectedInvitation?.purpose || selectedLink?.purpose || "—";
  const detailExpiresAt = selectedInvitation?.expiresAt || selectedLink?.expiresAt || null;

  const detailActions: BusinessContextAction[] = [];
  if (selectedInvitation && token && !selectedInvitation.expired && selectedInvitation.status === "INVITATION_PENDING") {
    detailActions.push(
      { id: "accept", label: "Accepter la relation", icon: Check, disabled: busyId !== null, onSelect: () => void submitDecision({ action: "ACCEPT", token }, `accept:${selectedInvitation.id}`, "active") },
      { id: "refuse", label: "Refuser", icon: X, destructive: true, disabled: busyId !== null, onSelect: () => void submitDecision({ action: "REFUSE", token }, `refuse:${selectedInvitation.id}`, "history") },
    );
  } else if (selectedLink?.status === "INVITATION_PENDING") {
    detailActions.push(
      { id: "accept", label: "Accepter la relation", icon: Check, disabled: busyId !== null, onSelect: () => void submitDecision({ action: "ACCEPT", linkId: selectedLink.id, revision: selectedLink.revision }, `accept:${selectedLink.id}`, "active") },
      { id: "refuse", label: "Refuser", icon: X, destructive: true, disabled: busyId !== null, onSelect: () => void submitDecision({ action: "REFUSE", linkId: selectedLink.id, revision: selectedLink.revision }, `refuse:${selectedLink.id}`, "history") },
    );
  } else if (selectedLink?.status === "ACTIVE") {
    detailActions.push({ id: "revoke", label: "Retirer l’autorisation", icon: ShieldCheck, destructive: true, disabled: busyId !== null, onSelect: () => void submitDecision({ action: "REVOKE", linkId: selectedLink.id, revision: selectedLink.revision }, `revoke:${selectedLink.id}`, "history") });
  } else if (selectedLink && selectedLink.origin === "USER" && USER_REQUEST_STATUSES.has(selectedLink.status)) {
    detailActions.push({ id: "cancel", label: "Annuler la demande", icon: X, destructive: true, disabled: busyId !== null, onSelect: () => void cancelRequest(selectedLink) });
  }
  if (detailAvailable) {
    detailActions.push({ id: "refresh", label: "Actualiser", icon: RotateCcw, disabled: busyId !== null, separatorBefore: detailActions.length > 0, onSelect: () => router.refresh() });
  }

  return (
    <ModuleWorkspace density="compact">
      <ModuleHeader
        eyebrow={english ? "Global account" : "Compte global"}
        title={english ? "Company relationships" : "Relations avec les entreprises"}
        description={english
          ? "Manage invitations, requests and active company relationships, even without an active company. You stay in control of your consent."
          : "Traitez les invitations, suivez vos demandes et contrôlez vos relations actives, même sans entreprise active. Vous gardez le contrôle de votre consentement."}
        count={`${Object.values(pagination.counts).reduce((total, count) => total + count, 0)} ${pagination.query ? (english ? "results" : "résultats") : (english ? "relationships" : "relations")}`}
        primaryAction={(
          <Link href="/help/standard?guide=company-relationships" className="inline-flex min-h-11 items-center justify-center rounded-xl border border-dtsc-border bg-dtsc-surface px-3 text-sm font-bold text-dtsc-blue hover:bg-dtsc-soft focus-visible:outline focus-visible:outline-2 focus-visible:outline-dtsc-blue">
            {english ? "Relationship guide" : "Guide des Relations"}
          </Link>
        )}
      />

      <NgoAssociationSelfPanel locale={english?"en":"fr"}/>
      <NgoAdmissionUserPanel locale={english?"en":"fr"} initialCode={initialOrganizationCode}/>
      <ModuleMetrics label={english ? "Relationship indicators" : "Indicateurs des relations avec les entreprises"}>
        <ModuleMetric label={english ? "Decisions due" : "Décisions attendues"} value={pagination.counts.ACTION + Number(privateInvitationExtra)} />
        <ModuleMetric label={english ? "Active relationships" : "Relations actives"} value={pagination.counts.ACTIVE} />
        <ModuleMetric label={english ? "Pending requests" : "Demandes en cours"} value={pagination.counts.REQUESTS} />
        <ModuleMetric label={english ? "History items" : "Éléments historiques"} value={pagination.counts.HISTORY} />
      </ModuleMetrics>
      <ModuleToolbar density="compact"
        search={<form action="/enterprise-links" className="flex min-w-0 flex-wrap items-end gap-2">
          <input type="hidden" name="view" value={view.toLowerCase()} />
          <label className="min-w-0 flex-1 text-sm font-medium">{english ? "Search your relationships" : "Rechercher dans vos relations"}<input key={pagination.query} name="q" defaultValue={pagination.query} maxLength={120} className="mt-1 min-h-11 w-full min-w-0 rounded-lg border border-dtsc-border bg-dtsc-surface px-3" /></label>
          <button type="submit" className="min-h-11 rounded-lg border border-dtsc-border px-3 text-sm font-semibold">{english ? "Search" : "Rechercher"}</button>
          {pagination.query && <Link href={viewHref(view, 1, "")} className="inline-flex min-h-11 items-center px-2 text-sm text-dtsc-blue">{english ? "Clear" : "Effacer"}</Link>}
        </form>}
        controls={<ProfessionalTabs value={view} onChange={(value) => changeView(value as RelationshipView)} items={tabs} label={english ? "Relationship views" : "Vues des relations avec les entreprises"} />}
        summary={pagination.query ? (english ? "Counts match your search" : "Compteurs correspondant à votre recherche") : (english ? "All your linked records" : "Toutes vos relations enregistrées")}
      />


      <ModuleContent>
        {view === "ACTION" ? (
          <ModuleSection title="À traiter" description="Ouvrez une relation pour lire son détail et utiliser les actions réellement autorisées.">
            {invitation && token && !actionable.some((item) => item.id === invitation.id) ? (
              <BusinessList ariaLabel="Invitation privée reçue">
                <BusinessListItem
                  title={invitation.organization.name}
                  leading={<Building2 className="h-5 w-5 text-dtsc-blue" />}
                  status={<StatusBadge tone={invitation.expired ? "danger" : "warning"}>{invitation.expired ? "Invitation expirée" : "Votre décision est requise"}</StatusBadge>}
                  meta={`${getEnterpriseIdentityRelationLabel(invitation.requestedRelationType as EnterpriseIdentityRelationType, "fr")} · ${invitation.person.displayName}`}
                  description={invitation.purpose}
                  onOpen={() => setDetailTarget({ kind: "invitation", id: invitation.id })}
                />
              </BusinessList>
            ) : null}
            {actionable.length ? (
              <BusinessList ariaLabel="Relations nécessitant une action">
                {actionable.map((link) => <RelationshipListItem key={link.id} link={link} focused={focusedLinkId === link.id} descriptionSuffix="Ouvrez la fiche pour prendre votre décision." onOpen={() => setDetailTarget({ kind: "link", id: link.id })} />)}
              </BusinessList>
            ) : invitation && token ? null : (
              <EmptyRelationship icon={CheckCircle2} title="Aucune décision en attente" description="Vos invitations et consentements nécessitant une action apparaîtront ici." />
            )}
          </ModuleSection>
        ) : null}

        {view === "ACTIVE" ? (
          <ModuleSection title="Relations actives" description="Ouvrez une relation pour consulter son périmètre ou retirer votre autorisation depuis le menu d’actions.">
            {active.length ? (
              <BusinessList ariaLabel="Relations actives avec des entreprises">
                {active.map((link) => <RelationshipListItem key={link.id} link={link} focused={focusedLinkId === link.id} descriptionSuffix={`Activée le ${readableDate(link.activatedAt)} · Avantages disponibles uniquement selon les services autorisés.`} onOpen={() => setDetailTarget({ kind: "link", id: link.id })} />)}
              </BusinessList>
            ) : <EmptyRelationship icon={ShieldCheck} title="Aucune relation active" description="Une relation acceptée et approuvée apparaîtra ici avec les accès qui lui sont réellement associés." />}
          </ModuleSection>
        ) : null}

        {view === "REQUESTS" ? (
          <>
            <ModuleSection title="Mes demandes" description="Ouvrez une demande pour consulter son état ou l’annuler tant qu’elle n’a pas été décidée.">
              {requests.length ? (
                <BusinessList ariaLabel="Demandes de relation initiées par l’utilisateur">
                  {requests.map((link) => <RelationshipListItem key={link.id} link={link} focused={focusedLinkId === link.id} descriptionSuffix={`Envoyée le ${readableDate(link.createdAt)} · L’entreprise doit encore examiner la demande.`} onOpen={() => setDetailTarget({ kind: "link", id: link.id })} />)}
                </BusinessList>
              ) : <EmptyRelationship icon={Clock3} title="Aucune demande en cours" description="Vos demandes en attente d’examen apparaîtront ici." />}
            </ModuleSection>
            <ModuleSection title="Demander une relation" description="Saisissez le code exact communiqué par l’entreprise. DTSC ne propose pas d’annuaire public des entreprises ou utilisateurs.">
              <form onSubmit={submitUserRequest} className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-2">
                <label className="min-w-0 text-sm font-black text-dtsc-ink">Code de l’entreprise<input name="organizationCode" key={initialOrganizationCode || "manual"} defaultValue={initialOrganizationCode || ""} autoComplete="off" pattern="[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*" placeholder="exemple-entreprise" className="mt-1.5 min-h-11 w-full min-w-0 rounded-xl border border-dtsc-border bg-dtsc-surface px-3 text-base font-normal" required /><span className="mt-1 block text-xs font-normal leading-5 text-dtsc-muted">Demandez ce code directement à l’entreprise concernée.</span></label>
                <label className="min-w-0 text-sm font-black text-dtsc-ink">Relation demandée<select name="relationType" defaultValue="CUSTOMER" className="mt-1.5 min-h-11 w-full min-w-0 rounded-xl border border-dtsc-border bg-dtsc-surface px-3 text-base font-normal">{ENTERPRISE_IDENTITY_RELATION_TYPES.map((relationType) => <option key={relationType} value={relationType}>{getEnterpriseIdentityRelationLabel(relationType, "fr")}</option>)}</select></label>
                <label className="min-w-0 text-sm font-black text-dtsc-ink">Rôle souhaité (facultatif)<span className="mt-1 block text-xs font-normal leading-5 text-dtsc-muted">La désignation proposée reste soumise à vérification par l’entreprise. Elle ne donne aucun avantage automatique.</span><input name="roleCode" placeholder="Ex. interlocuteur autorisé" className="mt-1.5 min-h-11 w-full min-w-0 rounded-xl border border-dtsc-border bg-dtsc-surface px-3 text-base font-normal" /></label>
                <label className="min-w-0 text-sm font-black text-dtsc-ink lg:col-span-2">Finalité de la relation<textarea name="purpose" rows={4} placeholder="Expliquez pourquoi vous souhaitez être reconnu et quels services sont concernés." className="mt-1.5 w-full min-w-0 rounded-xl border border-dtsc-border bg-dtsc-surface px-3 py-2 text-base font-normal" required /></label>
                <p className="break-words text-sm leading-6 text-dtsc-muted lg:col-span-2">La relation ne devient active qu’après confirmation de l’entreprise. Seules les informations minimales nécessaires à l’examen sont transmises.</p>
                <div data-responsive-actions className="lg:col-span-2"><button type="submit" disabled={busyId !== null} aria-busy={busyId === "request"} className="min-h-11 rounded-xl bg-dtsc-blue px-4 py-2 text-sm font-black text-white disabled:cursor-not-allowed disabled:opacity-50"><Send className="mr-2 inline h-4 w-4" />{busyId === "request" ? "Envoi…" : "Envoyer la demande"}</button></div>
                {error ? <p role="alert" className="lg:col-span-2 break-words text-sm text-red-700 dark:text-red-300">{error}</p> : null}
                {success ? <p role="status" className="lg:col-span-2 break-words text-sm text-emerald-700 dark:text-emerald-300">{success}</p> : null}
              </form>
            </ModuleSection>
          </>
        ) : null}

        {view === "HISTORY" ? (
          <ModuleSection title="Historique" description="Les refus, expirations, révocations et annulations restent traçables sans réactiver d’accès.">
            {history.length ? <BusinessList ariaLabel="Historique des relations avec les entreprises">{history.map((link) => <RelationshipListItem key={link.id} link={link} focused={focusedLinkId === link.id} descriptionSuffix={`Dernier état enregistré le ${readableDate(link.cancelledAt || link.revokedAt || link.expiresAt || link.createdAt)}.`} onOpen={() => setDetailTarget({ kind: "link", id: link.id })} />)}</BusinessList> : <EmptyRelationship icon={History} title="Aucun historique" description="Les relations terminées ou refusées apparaîtront ici." />}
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

      <FullscreenEntityDetail
        open={detailAvailable}
        onClose={() => setDetailTarget(null)}
        title={detailOrganization}
        description={`${detailBusinessRoleLabel && detailRelationType === "OTHER" ? `${detailBusinessRoleLabel} (${appLocale === "en" ? "business role" : "rôle métier"}) · ${appLocale === "en" ? "Other relationship (consent)" : "Autre relation (consentement)"}` : getEnterpriseIdentityRelationLabel(detailRelationType as EnterpriseIdentityRelationType, appLocale)} · ${detailPerson}`}
        actions={detailActions}
        actionLabel="Actions de la relation"
      >
        {detailAvailable ? (
          <div className="grid min-w-0 gap-5">
            <div className="flex min-w-0 flex-wrap items-start justify-between gap-3 rounded-2xl border border-dtsc-border bg-dtsc-page/60 p-4">
              <div className="min-w-0">
                <p className="text-xs font-black uppercase tracking-[0.08em] text-dtsc-muted">Fiche reliée</p>
                <p className="mt-1 break-words text-lg font-black text-dtsc-ink">{detailPerson}</p>
                {selectedLink?.requestedRoleCode || selectedInvitation?.requestedRoleCode ? <p className="mt-1 break-words text-sm text-dtsc-muted">Rôle : {selectedLink?.requestedRoleCode || selectedInvitation?.requestedRoleCode}</p> : null}
              </div>
              <StatusBadge tone={statusTone(detailStatus)}>{detailStatus ? getEnterpriseIdentityStatusLabel(detailStatus as EnterpriseIdentityLinkStatus, "fr") : "—"}</StatusBadge>
            </div>
            <section className="rounded-2xl border border-dtsc-border bg-dtsc-surface p-4 sm:p-5">
              <h3 className="font-black text-dtsc-ink">Finalité déclarée</h3>
              <p className="mt-2 break-words text-sm leading-6 text-dtsc-muted">{detailPurpose}</p>
            </section>
            <div className="grid min-w-0 gap-3 sm:grid-cols-2">
              <DetailFact label="Créée le" value={selectedLink ? readableDate(selectedLink.createdAt) : "—"} />
              <DetailFact label="Expire le" value={readableDate(detailExpiresAt)} />
              <DetailFact label="Activée le" value={selectedLink ? readableDate(selectedLink.activatedAt) : "—"} />
              <DetailFact label="Dernière révision" value={selectedLink ? String(selectedLink.revision) : "Invitation privée"} />
            </div>
            {selectedLink?.status === "ACTIVE" && selectedLink.organizationId ? <RelationshipBenefitsUserPanel organizationId={selectedLink.organizationId} identityLinkId={selectedLink.id} /> : null}
            {detailStatus === "INVITATION_PENDING" ? <p className="rounded-xl border border-cyan-400/30 bg-cyan-400/5 p-4 text-sm leading-6 text-dtsc-muted">Votre consentement est requis. Utilisez le menu <strong className="text-dtsc-ink">…</strong> en haut de cette fiche pour accepter ou refuser. Le serveur vérifie votre compte, l’adresse invitée, l’expiration et la version de la relation avant toute décision.</p> : null}
          </div>
        ) : null}
      </FullscreenEntityDetail>
    </ModuleWorkspace>
  );
}

function RelationshipListItem({ link, focused, descriptionSuffix, onOpen }: { link: UserIdentityLink; focused?: boolean; descriptionSuffix?: string; onOpen: () => void }) {
  const status = link.status as EnterpriseIdentityLinkStatus;
  const locale = useAppLocale();
  return (
    <div id={`company-relationship-${link.id}`} className={focused ? "rounded-xl bg-cyan-400/10 px-2" : undefined}>
      <BusinessListItem
        title={link.organization?.name || "Entreprise indisponible"}
        leading={<Building2 className="h-5 w-5 text-dtsc-blue" />}
        status={<StatusBadge tone={statusTone(link.status)}>{getEnterpriseIdentityStatusLabel(status, "fr")}</StatusBadge>}
        meta={`${link.businessRoleSupplier && link.requestedRelationType === "OTHER" ? (locale === "en" ? "Supplier (business role) · Other relationship (consent)" : "Fournisseur (rôle métier) · Autre relation (consentement)") : getEnterpriseIdentityRelationLabel(link.requestedRelationType as EnterpriseIdentityRelationType, locale)} · ${link.person?.displayName || (locale === "en" ? "Business record" : "Fiche métier")}`}
        description={`${link.purpose}${descriptionSuffix ? ` · ${descriptionSuffix}` : ""}`}
        onOpen={onOpen}
      />
    </div>
  );
}

function DetailFact({ label, value }: { label: string; value: string }) {
  return <div className="min-w-0 rounded-xl border border-dtsc-border bg-dtsc-page/60 p-4"><span className="text-xs font-black uppercase tracking-[0.05em] text-dtsc-muted">{label}</span><strong className="mt-1 block break-words text-sm text-dtsc-ink">{value}</strong></div>;
}

function EmptyRelationship({ icon: Icon, title, description }: { icon: typeof CheckCircle2; title: string; description: string }) {
  return <div className="flex min-h-48 flex-col items-center justify-center border-y border-dashed border-dtsc-border px-4 py-10 text-center"><Icon className="h-8 w-8 text-dtsc-muted" /><h3 className="mt-3 font-black text-dtsc-ink">{title}</h3><p className="mt-1 max-w-xl text-sm leading-6 text-dtsc-muted">{description}</p></div>;
}
