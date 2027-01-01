"use client";

import Link from "next/link";
import { useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { BadgeDollarSign } from "lucide-react";
import { assistanceText } from "@/components/enterprise/assistance-copy";
import { AssistanceBanner, AssistancePanel } from "@/components/enterprise/assistance-panel";
import { EnterpriseAdminSectionActivator } from "@/components/enterprise/enterprise-admin-section-activator";
import { EnterprisePartnerAccessPanel } from "@/components/enterprise/enterprise-partner-access-panel";
import { EnterpriseRolesPermissionsPanel } from "@/components/enterprise/enterprise-governance-panels";
import { EnterpriseAdministrationSummary } from "@/components/enterprise/enterprise-administration-summary";
import { EnterpriseRelationshipCodePanel } from "@/components/enterprise/identity-links/enterprise-relationship-code-panel";
import { EnterprisePositionsGuidedPanel } from "@/components/enterprise/enterprise-positions-guided-panel";
import { EnterpriseFinanceAccessPanel } from "@/components/enterprise/professional/enterprise-finance-access-panel";
import { EnterpriseRemindersPanel } from "@/components/enterprise/professional/enterprise-reminders-panel";
import { EnterpriseFiscalSettingsPanel } from "@/components/enterprise/professional/enterprise-fiscal-settings-panel";
import { NgoNavigationPreferencesPanel } from "@/components/enterprise/professional/ngo-navigation-preferences-panel";
import { RetailOperatingSettingsPanel } from "@/components/enterprise/professional/retail-operating-settings-panel";
import { RetailInvoiceReturnPolicyPanel } from "@/components/enterprise/professional/retail-invoice-return-policy-panel";
import {
  EnterpriseAdministrationAuditPanel,
  EnterpriseAdministrationBrandingPanel,
  EnterpriseAdministrationDepartmentsPanel,
  EnterpriseAdministrationModulesPanel,
  EnterpriseAdministrationSecurityPanel,
  EnterpriseConfigurationChecklistPanel,
  EnterprisePendingActionsPanel,
} from "@/components/enterprise/enterprise-administration-panels";
import { ContextualUserGuide } from "@/components/user-guides/contextual-user-guide";
import {
  EnterpriseCalendarPanel,
  EnterpriseMembersPanel,
} from "@/components/enterprise/enterprise-admin-panels";
import { Accordion, AccordionItem } from "@/components/ui/accordion";
import { useToastMessage } from "@/components/ui/use-toast-message";
import { ModuleContent, ModuleSection, ModuleWorkspace } from "@/components/workspace/module-workspace";
import type { CompanyAssistance } from "@/lib/assistance/lists";
import type { EnterpriseAdminDataset, EnterpriseModuleItem } from "@/lib/enterprise/enterprise-admin-types";
import { getIteration06UserGuide } from "@/lib/user-guides/iteration06-guides";

const ADMIN_SECTIONS = [
  { code: "overview", fr: "Vue d’ensemble", en: "Overview" },
  { code: "members", fr: "Collaborateurs", en: "Collaborators" },
  { code: "positions", fr: "Postes", en: "Positions" },
  { code: "departments", fr: "Départements", en: "Departments" },
  { code: "permissions", fr: "Rôles & permissions", en: "Roles & permissions" },
  { code: "modules", fr: "Modules", en: "Modules" },
  { code: "subscription", fr: "Abonnement & limites", en: "Subscription & limits" },
  { code: "settings", fr: "Paramètres entreprise & finances", en: "Company & finance settings" },
  { code: "security", fr: "Sécurité", en: "Security" },
  { code: "assistance", fr: "Accès d’assistance", en: "Assistance access" },
  { code: "partners", fr: "Accès partenaires", en: "Partner access" },
  { code: "audit", fr: "Audit & historique", en: "Audit & history" },
  { code: "pending", fr: "Actions en cours", en: "Pending actions" },
] as const;

function tx(locale: string | null | undefined, fr: string, en: string) {
  return locale === "en" ? en : fr;
}

function clientError(locale: string | null | undefined, serverMessage: string | undefined, fr: string, en: string) {
  return locale === "en" ? en : serverMessage || fr;
}

export function EnterpriseAdministrationModule(
  props: EnterpriseAdminDataset & {
    locale?: string | null;
    initialSection?: string | null;
    relationshipBenefitsEntry?: { href: string; label: string; description: string } | null;
    authorizedModuleRoutes?: Record<string, string>;
    assistance: CompanyAssistance;
    fromDtsc: boolean;
    timezone: string;
  },
) {
  const {
    organization,
    dashboard,
    modules,
    members,
    departments,
    positions,
    roles,
    securityPolicy,
    auditItems,
    configurationChecklist,
    pendingActions,
    calendarEvents,
    entitlements,
    configurationIssues,
    locale,
    initialSection,
    relationshipBenefitsEntry,
    authorizedModuleRoutes = {},
    assistance,
    fromDtsc,
    timezone,
  } = props;
  const router = useRouter();
  const [message, setMessage] = useState("");
  useToastMessage(message);
  const visibleModules = useMemo(
    () => modules.filter((enterpriseModule) =>
      enterpriseModule.registryKnown &&
      ["ACTIVE", "BETA"].includes(enterpriseModule.implementationStatus || "") &&
      enterpriseModule.routeKind !== "ADMIN_SECTION" &&
      enterpriseModule.routeKind !== "HIDDEN" &&
      enterpriseModule.sectorCompatible !== false,
    ),
    [modules],
  );

  async function toggleModule(enterpriseModule: EnterpriseModuleItem) {
    setMessage("");
    if (!enterpriseModule.registryKnown || !["ACTIVE", "BETA"].includes(enterpriseModule.implementationStatus || "")) {
      setMessage(tx(locale, "Ce module n’est pas disponible pour activation.", "This module is not available for activation."));
      return;
    }
    if (!enterpriseModule.accessAllowed && !enterpriseModule.isEnabled) {
      setMessage(locale === "en"
        ? tx(locale, "Ce module n’est pas inclus dans le plan actif.", "This module is not included in the active plan.")
        : enterpriseModule.accessMessage || "Ce module n’est pas inclus dans le plan actif.");
      return;
    }
    const response = await fetch(`/api/enterprise/${organization.id}/modules/${enterpriseModule.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isEnabled: !enterpriseModule.isEnabled }),
    });
    const body = (await response.json().catch(() => null)) as { message?: string } | null;
    setMessage(response.ok
      ? (enterpriseModule.isEnabled ? tx(locale, "Module désactivé. Les données restent conservées.", "Module disabled. Data remains preserved.") : tx(locale, "Module activé pour l’entreprise.", "Module enabled for the company."))
      : clientError(locale, body?.message, "Mise à jour du module impossible. Vérifiez votre abonnement et vos autorisations puis réessayez.", "Unable to update the module. Check your subscription and permissions, then try again."));
    if (response.ok) router.refresh();
  }

  async function inviteMember(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    const formElement = event.currentTarget;
    const payload = Object.fromEntries(new FormData(formElement).entries());
    try {
      const response = await fetch(`/api/enterprise/${organization.id}/members`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = (await response.json().catch(() => null)) as {
        ok?: boolean; message?: string; reasonCode?: string; fieldErrors?: Record<string, string>; emailSent?: boolean;
      } | null;
      if (!response.ok || !body?.ok) {
        const englishErrorByCode: Record<string, string> = {
          INVITATION_EMAIL_INVALID: "Enter a valid email address (maximum 180 characters).",
          INVITATION_ROLE_NOT_ALLOWED: "Choose Manager, Collaborator or Guest. DTSC grants company administrator roles separately.",
          INVITATION_POSITION_INVALID: "Choose an active position belonging to this company.",
          INVITATION_MESSAGE_TOO_LONG: "The invitation message must not exceed 800 characters.",
          INVITATION_FIELDS_INVALID: "Review the highlighted invitation fields.",
        };
        const errorMessage = locale === "en"
          ? englishErrorByCode[body?.reasonCode || ""] || "Unable to invite the collaborator. Check the account, role and company security policy."
          : body?.message || "Invitation impossible. Vérifiez l'adresse, le rôle et la politique de sécurité de l'entreprise.";
        setMessage(locale === "en" ? `Invitation failed. ${errorMessage}` : `Invitation impossible. ${errorMessage}`);
        return { ok: false, message: errorMessage, fieldErrors: body?.fieldErrors || {} };
      }
      const successMessage = body.emailSent
        ? tx(locale, "Invitation créée et email envoyé. Le collaborateur doit l'accepter.", "Invitation created and email sent. The collaborator must accept it.")
        : tx(locale, "Invitation interne créée. L'email n'a pas pu être envoyé ; le collaborateur peut la retrouver dans son compte DTSC.", "Internal invitation created. Email delivery failed; the collaborator can find it in their DTSC account.");
      setMessage(successMessage);
      formElement.reset();
      router.refresh();
      return { ok: true };
    } catch {
      const errorMessage = tx(locale, "Connexion interrompue pendant l'invitation. Vérifiez votre réseau et réessayez.", "Connection interrupted while inviting. Check your network and try again.");
      setMessage(locale === "en" ? `Invitation failed. ${errorMessage}` : `Invitation impossible. ${errorMessage}`);
      return { ok: false, message: errorMessage };
    }
  }

  async function updateMember(memberId: string, payload: Record<string, unknown>, successMessage: string) {
    setMessage("");
    try {
      const response = await fetch(`/api/enterprise/${organization.id}/members/${memberId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = (await response.json().catch(() => null)) as { message?: string } | null;
      setMessage(response.ok ? successMessage : clientError(locale, body?.message, "Mise à jour du collaborateur impossible. Vérifiez ses informations et vos autorisations.", "Unable to update the collaborator. Check their information and your permissions."));
      if (response.ok) router.refresh();
      return response.ok;
    } catch {
      setMessage(tx(locale, "Connexion interrompue. Vérifiez votre réseau avant de réessayer.", "Connection interrupted. Check your network before retrying."));
      return false;
    }
  }

  async function removeMember(memberId: string) {
    return updateMember(memberId, { action: "remove" }, tx(locale, "Collaborateur retiré de l’entreprise.", "Collaborator removed from company."));
  }

  return (
    <ModuleWorkspace density="compact">
      <EnterpriseAdminSectionActivator section={initialSection} />
      <div className="flex justify-end"><ContextualUserGuide guide={getIteration06UserGuide("ENTERPRISE_ADMINISTRATION", locale)} compact /></div>
      <div className="sticky top-[var(--dtsc-app-header-height,0px)] z-20 rounded-xl border border-dtsc-border bg-dtsc-page/95 p-2 shadow-sm backdrop-blur-lg">
      <label className="block text-xs font-bold text-dtsc-muted sm:hidden">
        {tx(locale, "Section administrative", "Administration section")}
        <select aria-label={tx(locale, "Choisir une section", "Choose a section")} value={initialSection && ADMIN_SECTIONS.some((item) => item.code === initialSection) ? initialSection : "overview"} onChange={(event) => router.push(`/enterprise-admin?section=${event.target.value}`)} className="mt-1 min-h-11 w-full rounded-xl border border-dtsc-border bg-dtsc-surface px-3 text-sm font-bold text-dtsc-ink">
          {ADMIN_SECTIONS.map((item) => <option key={item.code} value={item.code}>{locale === "en" ? item.en : item.fr}</option>)}
        </select>
      </label>
      <nav aria-label={tx(locale, "Sections administration entreprise", "Company administration sections")} className="hidden snap-x gap-2 overflow-x-auto pb-1 sm:flex">
        {ADMIN_SECTIONS.map((item) => (
          <Link key={item.code} href={`/enterprise-admin?section=${item.code}`} aria-current={(initialSection || "overview") === item.code ? "page" : undefined} className={`min-h-10 shrink-0 snap-start rounded-xl border px-3 py-2.5 text-xs font-black transition-colors motion-reduce:transition-none ${(initialSection || "overview") === item.code ? "border-dtsc-accent bg-dtsc-selected text-dtsc-ink" : "border-dtsc-border bg-dtsc-surface text-dtsc-muted hover:border-dtsc-accent hover:text-dtsc-ink"}`}>
            {locale === "en" ? item.en : item.fr}
          </Link>
        ))}
        {relationshipBenefitsEntry ? (
          <Link
            href={relationshipBenefitsEntry.href}
            title={relationshipBenefitsEntry.description}
            className="inline-flex min-h-11 shrink-0 snap-start items-center gap-2 rounded-xl border border-cyan-400/40 bg-cyan-400/10 px-3 py-2.5 text-xs font-black text-cyan-700 transition hover:bg-cyan-400/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus dark:text-cyan-300"
          >
            <BadgeDollarSign className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{relationshipBenefitsEntry.label}</span>
          </Link>
        ) : null}
      </nav>
      </div>

      <AssistanceBanner assistance={assistance} locale={locale === "en" ? "en" : "fr"} timezone={timezone} />

      <div id="enterprise-admin-overview" className="scroll-mt-24 outline-none">
        <EnterpriseAdministrationSummary organization={organization} dashboard={dashboard} entitlements={entitlements} visibleModules={visibleModules} />
      </div>
      <EnterpriseConfigurationChecklistPanel items={configurationChecklist} locale={locale} />

      <ModuleContent density="compact">
        <div id="enterprise-admin-subscription" className="scroll-mt-24 outline-none">
          <ModuleSection title={tx(locale, "Abonnement & limites", "Subscription & limits")} description={tx(locale, "Les limites affichées proviennent du plan et de l’abonnement actifs. Un module reste indisponible tant que le plan ne l’autorise pas.", "The displayed limits come from the active plan and subscription. A module remains unavailable until the plan allows it.")}>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <AdminMetric label={tx(locale, "Plan", "Plan")} value={entitlements.planLabel} />
              <AdminMetric label={tx(locale, "Statut", "Status")} value={entitlements.subscriptionStatus} />
              <AdminMetric label={tx(locale, "Utilisateurs", "Users")} value={`${dashboard.activeMembersCount}/${entitlements.limits.maxUsers}`} />
              <AdminMetric label={tx(locale, "Modules actifs", "Active modules")} value={`${dashboard.activeModulesCount}/${entitlements.limits.maxActiveModules}`} />
            </div>
          </ModuleSection>
        </div>

        <div id="enterprise-admin-modules" className="scroll-mt-24 outline-none">
          <ModuleSection title={tx(locale, "Modules", "Modules")} description={tx(locale, "Ouvrez un module, consultez ses utilisateurs et leurs actions autorisées, gérez une restriction temporaire ou consultez ses informations générales.", "Open a module, review its users and their allowed actions, manage a temporary restriction, or view general module information.")}>
            <EnterpriseAdministrationModulesPanel organizationId={organization.id} organizationName={organization.name} modules={visibleModules} authorizedModuleRoutes={authorizedModuleRoutes} toggleModule={toggleModule} locale={locale} />
            <div className="mt-4 rounded-2xl border border-dtsc-border bg-dtsc-surface p-4">
              <p className="font-black text-dtsc-ink">{tx(locale, "Automatisations de travail", "Work automations")}</p>
              <p className="mt-1 text-sm text-dtsc-muted">{tx(locale, "Créez et suivez les enchaînements d’actions utilisés par vos équipes. Les anciennes configurations restent consultables sans pouvoir être modifiées.", "Create and follow the action sequences used by your teams. Previous configurations remain viewable without being editable.")}</p>
              <Link href="/enterprise-modules/WORKFLOWS" className="mt-3 inline-flex min-h-11 items-center rounded-xl border border-dtsc-border px-3 text-sm font-black text-dtsc-ink">{tx(locale, "Ouvrir les automatisations", "Open automations")}</Link>
            </div>
          </ModuleSection>
        </div>

        <div id="enterprise-admin-members" className="scroll-mt-24 outline-none">
          <ModuleSection title={tx(locale, "Collaborateurs", "Collaborators")} description={tx(locale, "Invitations, membres actifs et retraits sans suppression de l’historique.", "Invitations, active members and removals that preserve history.")}>
            <Accordion>
              <AccordionItem title={tx(locale, "Collaborateurs", "Collaborators")} defaultOpen>
                <EnterpriseMembersPanel organizationId={organization.id} organizationName={organization.name} members={members} positions={positions} inviteMember={inviteMember} updateMember={updateMember} removeMember={removeMember} />
              </AccordionItem>
            </Accordion>
          </ModuleSection>
        </div>

        <div id="enterprise-admin-positions" className="scroll-mt-24 outline-none">
          <ModuleSection title={tx(locale, "Postes", "Positions")} description={tx(locale, "Les postes structurent les responsabilités et les autorisations héritées de chaque fonction.", "Positions structure responsibilities and the permissions inherited by each function.")}>
            <EnterprisePositionsGuidedPanel organizationId={organization.id} organizationName={organization.name} departments={departments} positions={positions} modules={visibleModules} locale={locale} onSaved={setMessage} />
          </ModuleSection>
        </div>

        <div id="enterprise-admin-permissions" className="scroll-mt-24 outline-none">
          <ModuleSection title={tx(locale, "Rôles & permissions", "Roles & permissions")} description={tx(locale, "Rôles propres à l’entreprise, affectations suivies dans l’historique et vérification des droits avant application.", "Company-specific roles, assignments recorded in history, and permission checks before changes are applied.")}>
            <EnterpriseRolesPermissionsPanel organizationId={organization.id} organizationName={organization.name} roles={roles} members={members} modules={visibleModules} />
          </ModuleSection>
        </div>

        <div id="enterprise-admin-departments" className="scroll-mt-24 outline-none">
          <ModuleSection title={tx(locale, "Départements", "Departments")} description={tx(locale, "Créez, consultez, modifiez ou désactivez les départements, leur hiérarchie et leurs responsables dans l’entreprise active.", "Create, view, edit or deactivate departments, their hierarchy and owners within the active company.")}>
            <EnterpriseAdministrationDepartmentsPanel organizationId={organization.id} organizationName={organization.name} departments={departments} members={members} locale={locale} />
          </ModuleSection>
        </div>

        <div id="enterprise-admin-settings" className="scroll-mt-24 outline-none">
          <ModuleSection title={tx(locale, "Paramètres entreprise", "Company settings")} description={tx(locale, "Identité, logo depuis l’appareil, couleur visuelle et paramètres généraux enregistrés pour l’entreprise.", "Identity, device logo upload, visual color choice and general settings saved for the company.")}>
            {(organization.sectorCode === "HEALTH_CARE" || organization.sectorCode === "PHARMACY") ? (
              <Link href="/enterprise-admin/health-insurance-connectors" className="mb-3 flex min-h-11 items-center justify-between gap-3 rounded-xl border border-cyan-500/40 bg-cyan-500/10 px-4 py-3 text-sm font-bold text-dtsc-ink hover:bg-cyan-500/15">
                <span>{tx(locale, "Connecteurs d’assurances santé · MSO / HIRMS", "Health insurance connectors · MSO / HIRMS")}</span>
                <span aria-hidden="true">›</span>
              </Link>
            ) : null}
            <EnterpriseAdministrationBrandingPanel organization={organization} locale={locale} />
            <EnterpriseFiscalSettingsPanel organizationId={organization.id} country={organization.country} locale={locale} />
            <EnterpriseFinanceAccessPanel key={`finance-access:${organization.id}`} organizationId={organization.id} locale={locale === "en" ? "en" : "fr"} />
            <EnterpriseRemindersPanel key={`reminders:${organization.id}`} organizationId={organization.id} locale={locale === "en" ? "en" : "fr"} />
            {organization.sectorCode === "NGO_ASBL" ? <NgoNavigationPreferencesPanel key={organization.id} organizationId={organization.id} locale={locale === "en" ? "en" : "fr"} /> : null}
            {organization.sectorCode === "COMMERCE_RETAIL" ? <RetailOperatingSettingsPanel organizationId={organization.id} locale={locale === "en" ? "en" : "fr"} /> : null}
            {organization.sectorCode === "COMMERCE_RETAIL" ? <RetailInvoiceReturnPolicyPanel organizationId={organization.id} locale={locale === "en" ? "en" : "fr"} /> : null}
            {(organization.sectorCode === "HEALTH_CARE" || organization.sectorCode === "PHARMACY") ? (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-cyan-500/30 bg-cyan-500/5 p-4">
                <div className="min-w-0">
                  <p className="font-bold text-dtsc-ink">{tx(locale, "Assurances santé — Connecteurs partenaires", "Health insurance — Partner connectors")}</p>
                  <p className="mt-1 text-xs text-dtsc-muted">{tx(locale, "Configurer le lien sécurisé avec MSO / HIRMS, les établissements et les droits HSL.", "Configure the secure MSO / HIRMS link, facilities and HSL permissions.")}</p>
                </div>
                <Link href="/enterprise-insurance/connectors" className="inline-flex min-h-11 items-center rounded-xl border border-dtsc-border bg-dtsc-surface px-4 text-sm font-bold text-dtsc-ink hover:bg-dtsc-page">
                  {tx(locale, "Configurer HIRMS", "Configure HIRMS")}
                </Link>
              </div>
            ) : null}
            <EnterpriseRelationshipCodePanel code={organization.slug} locale={locale} />
            <div className="mt-4"><Accordion><EnterpriseCalendarPanel organizationName={organization.name} calendarEvents={calendarEvents} locale={locale} /></Accordion></div>
          </ModuleSection>
        </div>

        <div id="enterprise-admin-security" className="scroll-mt-24 outline-none">
          <ModuleSection title={tx(locale, "Sécurité de l’organisation", "Organization security")} description={tx(locale, "Règles propres à l’entreprise, expliquées en langage clair et appliquées à ses utilisateurs.", "Company-specific rules explained clearly and applied to its users.")}>
            <EnterpriseAdministrationSecurityPanel organizationId={organization.id} policy={securityPolicy} locale={locale} />
          </ModuleSection>
        </div>

        <div id="enterprise-admin-assistance" className="scroll-mt-24 outline-none">
          <ModuleSection title={assistanceText(locale === "en" ? "en" : "fr")("title")} description={assistanceText(locale === "en" ? "en" : "fr")("description")}>
            <AssistancePanel assistance={assistance} organizationId={organization.id} locale={locale === "en" ? "en" : "fr"} timezone={timezone} fromDtsc={fromDtsc} />
          </ModuleSection>
        </div>

        <div id="enterprise-admin-partners" className="scroll-mt-24 outline-none">
          <ModuleSection title={tx(locale, "Accès partenaires", "Partner access")} description={tx(locale, "Les partenaires que votre établissement autorise à lire certaines de ses données, pour une finalité et une durée choisies, et le retrait de cet accès.", "The partners your establishment authorizes to read some of its data, for a chosen purpose and duration, and the withdrawal of that access.")}>
            <EnterprisePartnerAccessPanel organizationId={organization.id} locale={locale === "en" ? "en" : "fr"} />
          </ModuleSection>
        </div>

        <div id="enterprise-admin-audit" className="scroll-mt-24 outline-none">
          <ModuleSection title={tx(locale, "Audit & cohérence des modules", "Audit & module consistency")} count={`${configurationIssues.length}`} description={tx(locale, "Historique compréhensible avec les noms des utilisateurs et des informations directement utiles à l’administrateur.", "Understandable history with user names and information directly useful to the administrator.")}>
            <EnterpriseAdministrationAuditPanel organizationId={organization.id} organizationName={organization.name} items={auditItems} members={members} issues={configurationIssues} locale={locale} />
          </ModuleSection>
        </div>

        <div id="enterprise-admin-pending" className="scroll-mt-24 outline-none">
          <ModuleSection title={tx(locale, "Centre des actions en cours", "Pending action center")} count={`${pendingActions.length}`} description={tx(locale, "Uniquement les éléments réellement ouverts, en traitement, en attente de votre action ou d’une validation, selon vos droits réels.", "Only truly open items that are in progress, waiting for your action or approval, based on your actual rights.")}>
            <EnterprisePendingActionsPanel items={pendingActions} organizationName={organization.name} locale={locale} />
          </ModuleSection>
        </div>
      </ModuleContent>
    </ModuleWorkspace>
  );
}

function AdminMetric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-dtsc-border bg-dtsc-surface p-4">
      <p className="text-xs font-black uppercase tracking-[0.14em] text-dtsc-muted">{label}</p>
      <p className="mt-2 text-xl font-black text-dtsc-ink">{value}</p>
    </div>
  );
}
