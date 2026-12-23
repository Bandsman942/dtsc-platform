"use client";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { UserPlus } from "lucide-react";
import { useRouter } from "next/navigation";
import { IdentityAdminDetail } from "@/components/enterprise/identity-links/identity-admin-detail";
import { IdentityTargetSearch } from "@/components/enterprise/identity-links/identity-target-search";
import { useAppLocale } from "@/components/i18n/locale-provider";
import { notifyToast } from "@/lib/client-toast";
import { BusinessList, BusinessListItem } from "@/components/workspace/business-list";
import { ModuleContent, ModuleHeader, ModuleSection, ModuleWorkspace } from "@/components/workspace/module-workspace";
import { StatusBadge, type StatusBadgeTone } from "@/components/workspace/status-badge";
import {
  ENTERPRISE_IDENTITY_RELATION_TYPES,
  ENTERPRISE_IDENTITY_LINK_STATUSES,
  getEnterpriseIdentityRelationLabel,
  getEnterpriseIdentityStatusLabel,
  type EnterpriseIdentityLinkStatus,
  type EnterpriseIdentityRelationType,
} from "@/lib/enterprise/identity-links/contracts";

type IdentityTarget = {
  value: string;
  kind: "businessPartyId" | "businessPartyContactId" | "employeeId" | "supplierId" | "supplierContactId";
  label: string;
  suggestedName: string;
  suggestedEmail: string;
  partyType?: "PERSON" | "ORGANIZATION";
  roleCodes?: string[];
};

type OrganizationIdentityLink = {
  id: string;
  requestedRelationType: string;
  requestedRoleCode: string | null;
  status: string;
  purpose: string;
  revision: number;
  createdAt: string;
  person: { id: string; displayName: string; status: string } | null;
  references: Array<{
    id: string;
    relationType: string;
    roleCode: string | null;
    businessPartyId: string | null;
    businessPartyContactId: string | null;
    employeeId: string | null;
    supplierId?: string | null;
    supplierContactId?: string | null;
  }>;
};

function statusTone(status: string): StatusBadgeTone {
  if (status === "ACTIVE") return "success";
  if (["INVITATION_PENDING", "ORGANIZATION_APPROVAL_REQUIRED", "USER_CONSENT_REQUIRED", "REQUEST_PENDING"].includes(status)) return "warning";
  if (["REFUSED", "REVOKED", "EXPIRED", "CANCELLED"].includes(status)) return "danger";
  return "neutral";
}

function targetPayload(target: IdentityTarget | undefined) {
  if (!target) return {};
  return { [target.kind]: target.value };
}

export function EnterpriseIdentityAdminPanel({
  organizationId,
  organizationName,
  links,
  focusedLink,
  pagination,
  targets,
  focusedLinkId,
  focusedTargetKey,
}: {
  organizationId: string;
  organizationName: string;
  links: OrganizationIdentityLink[];
  focusedLink: OrganizationIdentityLink | null;
  pagination: { total: number; page: number; pageCount: number; query: string; status: string };
  targets: IdentityTarget[];
  focusedLinkId?: string;
  focusedTargetKey?: string;
}) {
  const router = useRouter();
  const locale = useAppLocale() === "en" ? "en" : "fr";
  const availableLinks = useMemo(() => focusedLink && !links.some(link => link.id === focusedLink.id) ? [...links, focusedLink] : links, [links, focusedLink]);
  const [openedId, setOpenedId] = useState<string | null>(focusedLinkId && availableLinks.some((link) => link.id === focusedLinkId) ? focusedLinkId : null);
  const mutationLock = useRef(false);
  const tr = (fr: string, en: string) => locale === "en" ? en : fr;
  function pageHref(page: number) {
    const params = new URLSearchParams();
    if (pagination.query) params.set("q", pagination.query);
    if (pagination.status) params.set("status", pagination.status);
    if (page > 1) params.set("page", String(page));
    return "/enterprise-identity-admin" + (params.size ? "?" + params.toString() : "") + "#identity-relations";
  }
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [selectedTarget, setSelectedTarget] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [searchedTargets, setSearchedTargets] = useState<IdentityTarget[] | null>(null);
  const [relationType, setRelationType] = useState<EnterpriseIdentityRelationType>("CUSTOMER");
  const filteredTargets = searchedTargets ?? targets;
  const targetByComposite = useMemo(
    () => new Map(filteredTargets.map((target) => [`${target.kind}:${target.value}`, target])),
    [filteredTargets],
  );
  const orderedLinks = useMemo(() => {
    if (!focusedLinkId) return links;
    return [...links].sort((left, right) => Number(right.id === focusedLinkId) - Number(left.id === focusedLinkId));
  }, [focusedLinkId, links]);

  function applyTarget(composite: string) {
    setSelectedTarget(composite);
    const target = targetByComposite.get(composite);
    if (target) {
      setDisplayName(target.suggestedName);
      setEmail(target.suggestedEmail || "");
    } else {
      setDisplayName("");
      setEmail("");
    }
  }

  async function request(url: string, payload: Record<string, unknown>, busyKey: string) {
    if (mutationLock.current) return;
    mutationLock.current = true;
    setBusy(busyKey);
    setError(null);
    setSuccess(null);
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.message || "L’action n’a pas pu être terminée.");
      const message = data?.message || (locale === "en" ? "Action saved." : "L’action a été enregistrée.");
      setSuccess(message);
      notifyToast(message, "success");
      router.refresh();
    } catch (requestError) {
      const message = requestError instanceof Error ? requestError.message : "L’action n’a pas pu être terminée.";
      setError(message);
      notifyToast(message, "error");
    } finally {
      mutationLock.current = false;
      setBusy(null);
    }
  }

  async function submitInvitation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const target = targetByComposite.get(selectedTarget);
    if (!target) {
      setError("Sélectionnez une fiche métier précise.");
      return;
    }
    await request(
      `/api/enterprise/${organizationId}/identity-link-invitations`,
      {
        email,
        displayName,
        relationType,
        roleCode: String(form.get("roleCode") || "") || undefined,
        purpose: String(form.get("purpose") || ""),
        ...targetPayload(target),
      },
      "invite",
    );
  }

  useEffect(() => {
    // Browser / Android / PWA Back closes only the uppermost relation detail.
    const synchronizeHistory = () => {
      const linkId = new URLSearchParams(window.location.search).get("link");
      setOpenedId(linkId && availableLinks.some((item) => item.id === linkId) ? linkId : null);
    };
    window.addEventListener("popstate", synchronizeHistory);
    return () => window.removeEventListener("popstate", synchronizeHistory);
  }, [availableLinks]);

  function openLink(id: string) {
    const url = new URL(window.location.href);
    if (url.searchParams.get("link") !== id) {
      url.searchParams.set("link", id);
      window.history.pushState(
        { ...window.history.state, dtscIdentityDetailLink: id },
        "",
        url.pathname + url.search + url.hash,
      );
    }
    setOpenedId(id);
  }

  function closeLink() {
    if (window.history.state?.dtscIdentityDetailLink === openedId) {
      window.history.back();
      return;
    }
    // Direct deep links have no in-app parent entry; close without crossing origins.
    setOpenedId(null);
    const url = new URL(window.location.href);
    url.searchParams.delete("link");
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
  }

  return (
    <ModuleWorkspace density="compact" className="relationship-admin-workspace">
      <ModuleHeader compact className="max-[420px]:[&>div:first-child]:flex-wrap max-[420px]:[&>div:first-child>div:first-child]:basis-full"
        eyebrow={`Administration · ${organizationName}`}
        title={locale === "en" ? "Identities and consents" : "Identités et consentements"}
        description={tr("La base globale des utilisateurs DTSC n’est jamais exposée.", "The global DTSC user database is never exposed.")}
        count={`${pagination.total} ${tr("résultats", "results")}`}
        primaryAction={<a href="#identity-invite" aria-label={tr("Inviter une personne", "Invite a person")} title={tr("Inviter une personne", "Invite a person")} className="inline-flex h-11 w-11 items-center justify-center rounded-lg bg-dtsc-action hover:bg-dtsc-action-hover text-dtsc-action-text focus-visible:ring-2 focus-visible:ring-dtsc-focus"><UserPlus className="h-5 w-5" aria-hidden="true"/></a>}
      />

      {error ? (
        <div role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm font-semibold text-red-700 dark:text-red-300">
          {error}
        </div>
      ) : null}
      {success ? (
        <div role="status" className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm font-semibold text-emerald-700 dark:text-emerald-300">
          {success}
        </div>
      ) : null}

      <ModuleContent density="compact">
        <ModuleSection id="identity-relations" presentation="inline" density="compact" className="rounded-none border-x-0 border-t-0 bg-transparent px-0 [&>[data-workspace-section-header]]:border-l-0 [&>[data-workspace-section-header]]:pl-0 [&>[data-workspace-section-header]_h2]:text-base"
          title={tr("Invitations, demandes et relations", "Invitations, requests and relationships")}
          description={tr("Les actions impossibles dans l’état courant ne sont pas proposées. Les fiches métier restent conservées en cas de refus, expiration ou révocation.", "Only actions available for the current state are shown. Business records are retained after refusal, expiry or withdrawal.")}
          count={pagination.total}
        >
          <form action="/enterprise-identity-admin#identity-relations" role="search" data-navigation-filter-form className="mb-3 flex min-w-0 flex-wrap items-end gap-2">
            <label className="min-w-0 flex-1 text-sm font-bold">{tr("Rechercher une relation", "Search relationships")}<input type="search" key={pagination.query} name="q" defaultValue={pagination.query} maxLength={120} className="mt-1 min-h-11 w-full min-w-0 rounded-lg border border-dtsc-border bg-dtsc-surface px-3" /></label>
            <div className="min-w-0 text-sm font-bold"><label htmlFor="identity-relations-status">{tr("Statut", "Status")}</label><select id="identity-relations-status" key={pagination.status} name="status" defaultValue={pagination.status} className="mt-1 block min-h-11 max-w-full rounded-xl border border-dtsc-border bg-dtsc-surface px-3"><option value="">{tr("Tous", "All")}</option>{ENTERPRISE_IDENTITY_LINK_STATUSES.map(status => <option key={status} value={status}>{getEnterpriseIdentityStatusLabel(status, locale)}</option>)}</select></div>
            <button type="submit" className="min-h-11 rounded-xl border border-dtsc-border px-3 font-bold text-sm">{tr("Rechercher", "Search")}</button>
            {(pagination.query || pagination.status) && <Link href="/enterprise-identity-admin#identity-relations" className="inline-flex min-h-11 items-center px-2 text-sm text-dtsc-blue">{tr("Effacer", "Clear")}</Link>}
          </form>
          <nav data-admin-relationship-pagination aria-label={tr("Pages des relations", "Relationship pages")} className="mb-2 flex min-w-0 flex-wrap items-center justify-between gap-2 text-sm"><span>{pagination.total} {tr("résultats", "results")} · Page {pagination.page}/{pagination.pageCount}</span><div className="flex gap-2">{pagination.page > 1 && <Link href={pageHref(pagination.page - 1)} className="inline-flex min-h-11 items-center rounded-xl border border-dtsc-border px-3">{tr("Précédent", "Previous")}</Link>}{pagination.page < pagination.pageCount && <Link href={pageHref(pagination.page + 1)} className="inline-flex min-h-11 items-center rounded-xl border border-dtsc-border px-3">{tr("Suivant", "Next")}</Link>}</div></nav>
          {links.length ? (
            <BusinessList ariaLabel={tr("Gestion des consentements entreprise", "Company consent management")}>
              {orderedLinks.map((link) => {
                const status = link.status as EnterpriseIdentityLinkStatus;
                return (
                  <BusinessListItem
                    key={link.id}
                    title={link.person?.displayName || (locale === "en" ? "Business record unavailable" : "Fiche métier indisponible")}
                    status={<StatusBadge tone={statusTone(link.status)}>{getEnterpriseIdentityStatusLabel(status, locale)}</StatusBadge>}
                    meta={`${getEnterpriseIdentityRelationLabel(link.requestedRelationType as EnterpriseIdentityRelationType, locale)} · ${new Date(link.createdAt).toLocaleDateString(locale === "en" ? "en-GB" : "fr-FR")}`}
                    description={link.purpose}
                    onOpen={() => openLink(link.id)}
                    openLabel={locale === "en" ? "Open relationship details" : "Ouvrir les détails de cette relation"}
                  />
                );
              })}
            </BusinessList>
          ) : (
            <div className="border-y border-dtsc-border py-10 text-center text-sm text-dtsc-muted">
              {pagination.query || pagination.status
                ? tr("Aucune relation ne correspond aux filtres.", "No relationships match the filters.")
                : tr("Aucune invitation ou demande n’a encore été créée.", "No invitation or request has been created yet.")}
            </div>
          )}
        </ModuleSection>

        <ModuleSection id="identity-invite" density="compact"
          title={tr("Inviter une personne", "Invite a person")}
          description={tr("La recherche est limitée à vos propres fiches métier. L’adresse exacte reçoit une réponse privée et neutre, qu’un compte DTSC existe déjà ou non.", "Search is limited to your own business records. The exact email address receives a private, neutral response whether or not a DTSC account already exists.")}
        >
          <form onSubmit={submitInvitation} className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-2">
            <div className="lg:col-span-2"><IdentityTargetSearch key={organizationId} organizationId={organizationId} onResults={items => { setSearchedTargets(items); applyTarget(""); }} /></div>
            <label className="min-w-0 text-sm font-black text-dtsc-ink lg:col-span-2">
              {tr("Fiche métier", "Business record")}
              <select
                value={selectedTarget}
                onChange={(event) => applyTarget(event.target.value)}
                className="mt-1.5 min-h-11 w-full min-w-0 rounded-xl border border-dtsc-border bg-dtsc-surface px-3 text-base font-normal"
                required
              >
                <option value="">{tr("Sélectionner une fiche", "Select a record")}</option>
                {filteredTargets.map((target) => (
                  <option key={`${target.kind}:${target.value}`} value={`${target.kind}:${target.value}`}>
                    {target.label}
                  </option>
                ))}
              </select>
              <p className="mt-2 text-xs font-normal text-dtsc-muted">{tr("Utilisez la recherche serveur pour retrouver une fiche au-delà de la sélection initiale.", "Use server search to find records beyond the initial selection.")}</p>
              {!filteredTargets.length ? <span className="mt-2 flex flex-wrap items-center gap-2 text-xs font-normal text-dtsc-muted">{tr("Aucune fiche correspondante.", "No matching record.")} <Link className="font-black text-dtsc-blue underline" href={`/enterprise-modules/CRM_CUSTOMERS?action=create&returnTo=${encodeURIComponent("/enterprise-identity-admin")}`}>{tr("Créer une nouvelle fiche", "Create a new record")}</Link></span> : null}
            </label>
            <label className="min-w-0 text-sm font-black text-dtsc-ink">
              {tr("Nom affiché", "Display name")}
              <input
                value={displayName}
                minLength={2} maxLength={160}
                onChange={(event) => setDisplayName(event.target.value)}
                className="mt-1.5 min-h-11 w-full min-w-0 rounded-xl border border-dtsc-border bg-dtsc-surface px-3 text-base font-normal"
                required
              />
            </label>
            <label className="min-w-0 text-sm font-black text-dtsc-ink">
              {tr("Adresse exacte de la personne", "Exact email address")}
              <input
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                className="mt-1.5 min-h-11 w-full min-w-0 rounded-xl border border-dtsc-border bg-dtsc-surface px-3 text-base font-normal"
                required
              />
            </label>
            <label className="min-w-0 text-sm font-black text-dtsc-ink">
              {tr("Type de relation", "Relationship type")}
              <select
                value={relationType}
                onChange={(event) => setRelationType(event.target.value as EnterpriseIdentityRelationType)}
                className="mt-1.5 min-h-11 w-full min-w-0 rounded-xl border border-dtsc-border bg-dtsc-surface px-3 text-base font-normal"
              >
                {ENTERPRISE_IDENTITY_RELATION_TYPES.map((type) => (
                  <option key={type} value={type}>{getEnterpriseIdentityRelationLabel(type, locale)}</option>
                ))}
              </select>
            </label>
            <label className="min-w-0 text-sm font-black text-dtsc-ink">
              {tr("Rôle dans la relation (facultatif)", "Relationship role (optional)")}
              <input
                name="roleCode" maxLength={80}
                className="mt-1.5 min-h-11 w-full min-w-0 rounded-xl border border-dtsc-border bg-dtsc-surface px-3 text-base font-normal"
                placeholder={tr("Ex. interlocuteur autorisé", "E.g. authorized contact")}
              />
            </label>
            <label className="min-w-0 text-sm font-black text-dtsc-ink lg:col-span-2">
              {tr("Finalité précise", "Specific purpose")}
              <textarea
                name="purpose" minLength={10} maxLength={500}
                rows={3}
                className="mt-1.5 w-full min-w-0 rounded-xl border border-dtsc-border bg-dtsc-surface px-3 py-2 text-base font-normal"
                placeholder={tr("Expliquez les services et accès rendus possibles par cette relation.", "Explain the services and access enabled by this relationship.")}
                required
              />
            </label>
            <div data-responsive-actions className="lg:col-span-2">
              <button
                type="submit"
                disabled={busy !== null || !targetByComposite.has(selectedTarget)}
                className="min-h-11 rounded-xl bg-dtsc-action hover:bg-dtsc-action-hover px-4 py-2 text-sm font-black text-dtsc-action-text disabled:cursor-not-allowed disabled:opacity-50"
              >
                {busy === "invite" ? tr("Envoi…", "Sending…") : tr("Envoyer l’invitation privée", "Send private invitation")}
              </button>
            </div>
          </form>
        </ModuleSection>

      </ModuleContent>
      <IdentityAdminDetail
        key={openedId || "empty"}
        organizationId={organizationId}
        link={availableLinks.find((link) => link.id === openedId) || null}
        targets={targets}
        focusedTargetKey={focusedTargetKey}
        onClose={closeLink}
        onSaved={() => router.refresh()}
      />
    </ModuleWorkspace>
  );
}
