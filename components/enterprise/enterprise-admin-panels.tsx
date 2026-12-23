"use client";

import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { useAppLocale } from "@/components/i18n/locale-provider";
import { EnterpriseAdminListToolbar, EnterpriseAdminPagination } from "@/components/enterprise/enterprise-admin-list-toolbar";
import { Ban, Building2, CalendarDays, Edit3, ExternalLink, MailPlus, Plus, RotateCcw, Route, Save, ShieldCheck, SlidersHorizontal, ToggleLeft, ToggleRight, Trash2, UserCog } from "lucide-react";
import { HealthcareAdminWorkspace } from "@/components/enterprise/healthcare-admin-workspace";
import { PharmacyAdminWorkspace } from "@/components/enterprise/pharmacy-admin-workspace";
import { AccordionItem } from "@/components/ui/accordion";
import { ActionMenu } from "@/components/ui/action-menu";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type {
  EnterpriseAdminDashboard,
  EnterpriseAdminOrganization,
  EnterpriseCalendarEventItem,
  EnterpriseDepartmentItem,
  EnterpriseMemberItem,
  EnterpriseModuleItem,
  EnterprisePositionItem,
  EnterpriseRequestItem,
  EnterpriseSaasEntitlements,
  EnterpriseSectorRecordItem,
  EnterpriseWorkflowItem,
} from "@/lib/enterprise/enterprise-admin-types";
import { RETAIL_PERMISSION_CATALOG } from "@/lib/enterprise/retail/constants";
import { isRetailOptionalExtensionModule } from "@/lib/enterprise/retail/extension-policy";
import { ENTERPRISE_INVITABLE_ROLE_OPTIONS, isEnterprisePrivilegedRole } from "@/lib/enterprise/member-invitation-roles";
import { translate } from "@/lib/i18n";
import { downloadProfessionalCsv, downloadProfessionalXlsx, type ProfessionalReportExportModel } from "@/lib/reporting/professional-export";
import { downloadProfessionalPdfV2 } from "@/lib/reporting/professional-pdf-v2";

export const healthcareModuleCodes = new Set([
  "PATIENTS",
  "APPOINTMENTS",
  "CONSULTATIONS",
  "MEDICAL_RECORDS",
  "CARE_TEAM",
  "LABORATORY",
  "INTERNAL_PHARMACY",
  "MEDICAL_BILLING",
  "INSURANCE_COVERAGE",
  "QUALITY_INCIDENTS",
  "MEDICAL_DOCUMENTS",
  "MEDICAL_CONFIDENTIALITY",
  "HEALTH_SETTINGS",
  "HEALTH_REPORTS",
]);

export const pharmacyModuleCodes = new Set([
  "MEDICINES_PRODUCTS", "BATCH_EXPIRY", "STOCK_INVENTORY", "STOCK_RECEIPTS", "SALES_DISPENSATION", "PRESCRIPTIONS", "SUPPLIERS_ORDERS",
  "CASH_INVOICES_PAYMENTS", "RETURNS_ADJUSTMENTS_LOSSES", "ALERTS_EXPIRY_LOW_STOCK", "QUALITY_PHARMACOVIGILANCE", "PHARMACY_DOCUMENTS", "PHARMACY_REPORTS", "PHARMACY_SETTINGS",
]);

const healthcarePermissions = [
  "health.patients.view",
  "health.patients.create",
  "health.patients.update",
  "health.patients.archive",
  "health.patients.view_sensitive",
  "health.appointments.view",
  "health.appointments.create",
  "health.appointments.update",
  "health.appointments.confirm",
  "health.appointments.cancel",
  "health.appointments.mark_absent",
  "health.appointments.mark_in_progress",
  "health.appointments.complete",
  "health.appointments.convert_to_consultation",
  "health.appointments.view_sensitive",
  "health.consultations.view",
  "health.consultations.create",
  "health.consultations.close",
  "health.medical_records.view",
  "health.lab.validate",
  "health.pharmacy.view", "health.pharmacy.view_sensitive", "health.pharmacy.create_product", "health.pharmacy.update_product", "health.pharmacy.archive_product", "health.pharmacy.manage_batches", "health.pharmacy.stock_entry", "health.pharmacy.stock_exit", "health.pharmacy.dispense", "health.pharmacy.adjust_stock", "health.pharmacy.manage_inventory", "health.pharmacy.authorize_sensitive_exit", "health.pharmacy.view_movements",
  "health.billing.view", "health.billing.view_sensitive", "health.billing.create_invoice", "health.billing.update_invoice", "health.billing.issue_invoice", "health.billing.cancel_invoice", "health.billing.record_payment", "health.billing.cancel_payment", "health.billing.apply_discount", "health.billing.apply_large_discount", "health.billing.manage_catalog", "health.billing.export_invoice", "health.billing.view_reports",
  "health.insurance.validate",
  "health.incidents.manage",
  "health.documents.download",
  "health.settings.manage",
  "enterprise.ai.chat",
  "enterprise.ai.sources.view",
  "enterprise.ai.sources.manage",
  "enterprise.ai.tools.read",
  "enterprise.ai.usage.view",
  "enterprise.ai.settings.manage",
];
const pharmacyPermissions = [
  "pharmacy.products.view", "pharmacy.products.create", "pharmacy.products.update", "pharmacy.products.archive",
  "pharmacy.batches.view", "pharmacy.batches.create", "pharmacy.batches.update", "pharmacy.batches.quarantine", "pharmacy.batches.recall",
  "pharmacy.stock.view", "pharmacy.stock.inventory", "pharmacy.stock.adjust", "pharmacy.receipts.create", "pharmacy.receipts.validate",
  "pharmacy.sales.view", "pharmacy.sales.create", "pharmacy.sales.validate", "pharmacy.sales.cancel",
  "pharmacy.prescriptions.view", "pharmacy.prescriptions.validate", "pharmacy.suppliers.view", "pharmacy.purchase_orders.validate",
  "pharmacy.cash.view", "pharmacy.cash.close", "pharmacy.adjustments.validate", "pharmacy.alerts.manage", "pharmacy.quality.manage",
  "pharmacy.documents.view", "pharmacy.reports.view", "pharmacy.settings.update",
  "enterprise.ai.chat", "enterprise.ai.sources.view", "enterprise.ai.sources.manage", "enterprise.ai.tools.read", "enterprise.ai.usage.view", "enterprise.ai.settings.manage",
  "pharmacy.ai.stock.read", "pharmacy.ai.sales.read", "pharmacy.ai.cash.read", "pharmacy.ai.quality.read", "pharmacy.ai.documents.read",
];

const roleLabels: Record<string, string> = {
  OWNER: "Propriétaire",
  ADMIN_ENTREPRISE: "Administrateur entreprise",
  ADMIN_ENTERPRISE: "Administrateur entreprise",
  MANAGER: "Responsable",
  MEMBER: "Collaborateur",
  GUEST: "Invité",
};

const statusLabels: Record<string, string> = {
  ACTIVE: "Actif",
  INVITED: "Invitation en attente",
  SUSPENDED: "Suspendu",
  REMOVED: "Retiré",
};

const permissionLabels: Record<string, string> = {
  "enterprise.admin.manage": "Gérer l'administration entreprise",
  "enterprise.admin.members.manage": "Gérer les collaborateurs et postes",
  "enterprise.activities.manage": "Superviser les activités entreprise",
  "enterprise.activities.submit": "Soumettre des activités entreprise",
  "enterprise.ai.chat": "Utiliser l'assistant IA entreprise",
  "enterprise.ai.sources.view": "Consulter les sources IA",
  "enterprise.ai.sources.manage": "Gérer les sources IA",
  "enterprise.ai.tools.read": "Utiliser les outils IA en lecture",
  "enterprise.ai.usage.view": "Voir l'usage IA",
  "enterprise.ai.settings.manage": "Gérer les paramètres IA",
  "enterprise.retail.pos.read": "Consulter le point de vente",
  "enterprise.retail.pos.create": "Encaisser au point de vente",
  "enterprise.retail.pos.manage": "Superviser le point de vente et les dérogations",
  "enterprise.retail.mobile_money.read": "Consulter Mobile Money",
  "enterprise.retail.mobile_money.create": "Effectuer les opérations Mobile Money",
  "enterprise.retail.mobile_money.manage": "Superviser Mobile Money",
  "enterprise.retail.telco.read": "Consulter les opérations Télécom",
  "enterprise.retail.telco.create": "Effectuer les recharges Télécom",
  "enterprise.retail.telco.manage": "Superviser les opérations Télécom",
  "enterprise.retail.close.read": "Consulter les clôtures du commerce de détail",
  "enterprise.retail.close.submit": "Soumettre une clôture du commerce de détail",
  "enterprise.retail.close.validate": "Valider indépendamment une clôture du commerce de détail",
  "enterprise.retail.close.manage": "Administrer les clôtures du commerce de détail",
  "enterprise.suppliers.view": "Consulter les fournisseurs",
  "enterprise.suppliers.manage": "Gérer les fournisseurs",
  "enterprise.purchases.manage": "Gérer les achats et réapprovisionnements",
};

function humanizeCode(value: string | null | undefined) {
  if (!value) return "Non renseigné";
  return value
    .replaceAll("_", " ")
    .replaceAll(".", " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase()
    .replace(/(^|\s)\S/g, (letter) => letter.toUpperCase());
}

function permissionLabel(permission: string) {
  return permissionLabels[permission] || humanizeCode(permission);
}

function positionPermissions(position: EnterprisePositionItem | null | undefined) {
  return Array.isArray(position?.permissionsJson)
    ? position.permissionsJson.filter((permission): permission is string => typeof permission === "string")
    : [];
}

function permissionsForSector(sectorCode?: string | null) {
  const base = [
    "enterprise.admin.manage",
    "enterprise.admin.members.manage",
    "enterprise.activities.manage",
    "enterprise.activities.submit",
  ];
  const sectorPermissions = sectorCode === "COMMERCE_RETAIL"
    ? RETAIL_PERMISSION_CATALOG
    : sectorCode === "PHARMACY"
      ? pharmacyPermissions
      : sectorCode === "HEALTH_CARE"
        ? healthcarePermissions
        : [];
  return Array.from(new Set([...base, ...sectorPermissions]));
}

const workflowCategories = [
  "Accueil patient",
  "Consultation",
  "Laboratoire",
  "Pharmacie",
  "Facturation",
  "Assurance / prise en charge",
  "Incident qualité",
  "Confidentialité",
  "Urgence",
  "Administration",
];

const settingsPanelCopy = {
  fr: {
    settingsTitle: "Paramètres entreprise",
    settingsDescription: "Modifiez les paramètres généraux et sectoriels persistés pour cette entreprise.",
    generalSettings: "Paramètres généraux",
    shopSettings: "Paramètres RETAIL",
    shopSettingsDescription: "Les sites, dépôts et caisses se configurent dans les modules RETAIL communs ; Mobile Money et Télécom restent facultatifs selon l’abonnement. Cette page conserve uniquement l’identité et les paramètres généraux de l’entreprise.",
  },
  en: {
    settingsTitle: "Company settings",
    settingsDescription: "Edit the persistent general and sector-specific settings for this company.",
    generalSettings: "General settings",
    shopSettings: "Retail settings",
    shopSettingsDescription: "Stores, warehouses and tills use Retail Core; Mobile Money and telecom services remain optional according to the subscription. This page only keeps the company identity and general settings.",
  },
} as const;

type AdminMutationHandler = (event: FormEvent<HTMLFormElement>, successMessage: string) => void | Promise<void>;
type InviteMemberResult = { ok: boolean; message?: string; fieldErrors?: Record<string, string> };
type InviteMemberHandler = (event: FormEvent<HTMLFormElement>) => Promise<InviteMemberResult>;
type ToggleModuleHandler = (enterpriseModule: EnterpriseModuleItem) => void | Promise<void>;

function jsonObject(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function nestedJsonText(value: unknown, key: string) {
  const objectValue = jsonObject(value);
  const nested = objectValue[key];
  return typeof nested === "string" ? nested : "";
}

export function EnterpriseDashboardSummary({
  organization,
  dashboard,
  entitlements,
  activeMembers,
  pendingMembers,
  visibleModules,
}: {
  organization: EnterpriseAdminOrganization;
  dashboard: EnterpriseAdminDashboard;
  entitlements: EnterpriseSaasEntitlements;
  activeMembers: EnterpriseMemberItem[];
  pendingMembers: EnterpriseMemberItem[];
  visibleModules: EnterpriseModuleItem[];
}) {
  return (
    <>
      <section className="dtsc-panel p-5 sm:p-6">
        <p className="text-xs font-black uppercase tracking-[0.18em] text-cyan-700 dark:text-cyan-300">Administration entreprise</p>
        <h1 className="mt-2 text-3xl font-black tracking-tight text-dtsc-ink sm:text-4xl">Administration {organization.name}</h1>
        <p className="mt-3 max-w-3xl text-sm leading-6 text-dtsc-muted">
          Modules, postes, permissions, procédures et paramètres isolés pour {organization.name}. Les actions restent limitées à cette organisation.
        </p>
      </section>

      <section className="dtsc-panel p-4 sm:p-5">
        <p className="text-xs font-black uppercase tracking-[0.16em] text-cyan-700 dark:text-cyan-300">Contexte entreprise</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <span className="rounded-full bg-cyan-400/14 px-3 py-1 text-xs font-black text-cyan-700 dark:text-cyan-300">{organization.businessSector?.labelFr || organization.sector || "Secteur à préciser"}</span>
          <span className="rounded-full bg-dtsc-page px-3 py-1 text-xs font-black text-dtsc-muted">{organization.sectorCode || "NO_SECTOR"}</span>
          <span className="rounded-full bg-dtsc-page px-3 py-1 text-xs font-black text-dtsc-muted">Plan {entitlements.planLabel}</span>
          <span className={`rounded-full px-2 py-1 text-xs font-black ${entitlements.subscriptionActive ? "bg-emerald-400/14 text-emerald-700 dark:text-emerald-300" : "bg-amber-400/18 text-amber-800 dark:text-amber-300"}`}>
            {entitlements.subscriptionActive ? "Abonnement actif" : `Statut ${entitlements.subscriptionStatus}`}
          </span>
        </div>
      </section>

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <Metric label="Collaborateurs actifs" value={activeMembers.length} />
        <Metric label="Limite utilisateurs" value={entitlements.limits.maxUsers} />
        <Metric label="Modules actifs" value={`${visibleModules.filter((enterpriseModule) => enterpriseModule.isEnabled).length}/${visibleModules.length}`} />
        <Metric label="Limite modules" value={entitlements.limits.maxActiveModules} />
        <Metric label="Demandes ouvertes" value={dashboard.openRequestsCount} />
        <Metric label="Invitations" value={pendingMembers.length} />
        <Metric label="Tâches ouvertes" value={dashboard.openTasksCount} />
        <Metric label="Tâches en retard" value={dashboard.overdueTasksCount} />
        <Metric label="Validations en attente" value={dashboard.pendingValidationsCount} />
        <Metric label="Documents récents" value={dashboard.recentDocumentsCount} />
        <Metric label="Budgets actifs" value={dashboard.activeBudgetsCount} />
        <Metric label="Fournisseurs actifs" value={dashboard.activeSuppliersCount} />
      </section>
    </>
  );
}

export function EnterpriseHealthcareSection({
  organizationId,
  sectorCode,
  sectorRecords,
  activeMembers,
  departments,
  positions,
  activeHealthcareModuleCodes,
  locale,
}: {
  organizationId: string;
  sectorCode: string | null;
  sectorRecords: EnterpriseSectorRecordItem[];
  activeMembers: EnterpriseMemberItem[];
  departments: EnterpriseDepartmentItem[];
  positions: EnterprisePositionItem[];
  activeHealthcareModuleCodes: Set<string>;
  locale?: string | null;
}) {
  if (sectorCode !== "HEALTH_CARE") {
    return null;
  }

  return (
    <AccordionItem title={translate(locale, "enterpriseHealthcare.accordionTitle")} defaultOpen>
      <HealthcareAdminWorkspace
        organizationId={organizationId}
        records={sectorRecords}
        members={activeMembers}
        departments={departments}
        positions={positions}
        activeModuleCodes={activeHealthcareModuleCodes}
        locale={locale}
      />
    </AccordionItem>
  );
}

export function EnterprisePharmacySection({
  organizationId, sectorCode, sectorRecords, activeMembers, departments, activePharmacyModuleCodes,
}: {
  organizationId: string; sectorCode: string | null; sectorRecords: EnterpriseSectorRecordItem[]; activeMembers: EnterpriseMemberItem[]; departments: EnterpriseDepartmentItem[]; activePharmacyModuleCodes: Set<string>;
}) {
  if (sectorCode !== "PHARMACY") return null;
  return <AccordionItem title="Pharmacie - sous-modules métier" defaultOpen><PharmacyAdminWorkspace organizationId={organizationId} records={sectorRecords} members={activeMembers} departments={departments} activeModuleCodes={activePharmacyModuleCodes} /></AccordionItem>;
}

export function EnterpriseModulesPanel({
  organization,
  visibleModules,
  toggleModule,
}: {
  organization: EnterpriseAdminOrganization;
  visibleModules: EnterpriseModuleItem[];
  toggleModule: ToggleModuleHandler;
}) {
  return (
    <AccordionItem title="Modules entreprise" defaultOpen>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {visibleModules.map((enterpriseModule) => (
          <article key={enterpriseModule.id} className="dtsc-glass-list-item rounded-2xl p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-black uppercase tracking-[0.16em] text-cyan-700 dark:text-cyan-300">{enterpriseModule.isCore ? "Socle commun" : organization.businessSector?.labelFr || enterpriseModule.moduleCategory}</p>
                <h3 className="mt-1 text-base font-black text-dtsc-ink">{enterpriseModule.labelFr}</h3>
                <p className="mt-1 line-clamp-2 text-xs font-semibold text-dtsc-muted">{enterpriseModule.descriptionFr || enterpriseModule.moduleCode}</p>
              </div>
              <ActionMenu
                label="Actions module"
                items={[
                  {
                    key: "open",
                    label: "Ouvrir le module",
                    icon: ExternalLink,
                    disabled: !enterpriseModule.isEnabled || enterpriseModule.accessAllowed === false,
                    onSelect: () => window.location.assign(`/enterprise-modules/${encodeURIComponent(enterpriseModule.moduleCode)}`),
                  },
                  {
                    key: "toggle",
                    label: enterpriseModule.isEnabled ? "Désactiver" : "Activer",
                    icon: enterpriseModule.isEnabled ? ToggleLeft : ToggleRight,
                    disabled: (enterpriseModule.isCore && !isRetailOptionalExtensionModule(enterpriseModule.moduleCode) && enterpriseModule.isEnabled) || (!enterpriseModule.isEnabled && enterpriseModule.accessAllowed === false),
                    onSelect: () => void toggleModule(enterpriseModule),
                  },
                ]}
              />
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <span className={`inline-flex rounded-full px-2 py-1 text-[0.68rem] font-black ${enterpriseModule.isEnabled ? "bg-emerald-400/14 text-emerald-700 dark:text-emerald-300" : "bg-slate-500/14 text-dtsc-muted"}`}>
                {enterpriseModule.isEnabled ? "Activé" : "Désactivé"} {enterpriseModule.isCore && !isRetailOptionalExtensionModule(enterpriseModule.moduleCode) ? "· socle" : ""}
              </span>
              {enterpriseModule.createdAt && <span className="inline-flex rounded-full bg-dtsc-page px-2 py-1 text-[0.68rem] font-black text-dtsc-muted">Activation {new Date(enterpriseModule.createdAt).toLocaleDateString("fr-FR")}</span>}
              {enterpriseModule.requiredPlan && <span className="inline-flex rounded-full bg-dtsc-page px-2 py-1 text-[0.68rem] font-black text-dtsc-muted">Plan {enterpriseModule.requiredPlan}</span>}
              {enterpriseModule.accessAllowed === false && <span className="inline-flex rounded-full bg-amber-400/18 px-2 py-1 text-[0.68rem] font-black text-amber-800 dark:text-amber-300">Non inclus</span>}
            </div>
            {enterpriseModule.accessAllowed === false && enterpriseModule.accessMessage && (
              <p className="mt-3 rounded-xl bg-amber-400/12 px-3 py-2 text-xs font-semibold leading-5 text-amber-800 dark:text-amber-300">{enterpriseModule.accessMessage}</p>
            )}
          </article>
        ))}
      </div>
    </AccordionItem>
  );
}

export function EnterpriseCalendarPanel({
  organizationName,
  calendarEvents,
  locale,
}: {
  organizationName: string;
  calendarEvents: EnterpriseCalendarEventItem[];
  locale?: string | null;
}) {
  return (
    <AccordionItem title={translate(locale, "enterpriseCalendar.title")}>
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_18rem]">
        <section className="rounded-2xl border border-dtsc-border bg-dtsc-page p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-black uppercase tracking-[0.16em] text-cyan-700 dark:text-cyan-300">{translate(locale, "enterpriseCalendar.eyebrow")}</p>
              <h2 className="mt-1 text-lg font-black text-dtsc-ink">{translate(locale, "enterpriseCalendar.eventsTitle")} {organizationName}</h2>
              <p className="mt-1 text-sm font-semibold leading-6 text-dtsc-muted">{translate(locale, "enterpriseCalendar.description")}</p>
            </div>
            <Button asChild className="rounded-xl bg-[#002b5b] text-white hover:bg-[#001736]">
              <a href="/calendar">
                <CalendarDays className="h-4 w-4" />
                {translate(locale, "enterpriseCalendar.open")}
              </a>
            </Button>
          </div>
          <div className="mt-4 grid gap-3">
            {calendarEvents.map((event) => (
              <article key={event.id} className="rounded-2xl border border-dtsc-border bg-dtsc-surface p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-black uppercase tracking-[0.14em] text-cyan-700 dark:text-cyan-300">{event.eventType} · {event.priority}</p>
                    <h3 className="mt-1 truncate text-base font-black text-dtsc-ink">{event.title}</h3>
                    <p className="mt-1 text-xs font-semibold text-dtsc-muted">
                      {new Date(event.startDateTime).toLocaleString("fr-FR")} - {new Date(event.endDateTime).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}
                    </p>
                  </div>
                  <span className="rounded-full bg-cyan-400/14 px-2 py-1 text-[0.68rem] font-black text-cyan-700 dark:text-cyan-300">{event.status}</span>
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <span className="rounded-full bg-dtsc-page px-2 py-1 text-[0.68rem] font-black text-dtsc-muted">{event.visibility}</span>
                  <span className="rounded-full bg-dtsc-page px-2 py-1 text-[0.68rem] font-black text-dtsc-muted">{event.participants?.length || 0} participant(s)</span>
                </div>
              </article>
            ))}
            {!calendarEvents.length && <EmptyState text={translate(locale, "enterpriseCalendar.empty")} />}
          </div>
        </section>
        <aside className="rounded-2xl border border-cyan-300/25 bg-cyan-400/10 p-4">
          <CalendarDays className="h-6 w-6 text-cyan-600" />
          <h3 className="mt-3 font-black text-dtsc-ink">{translate(locale, "enterpriseCalendar.privacyTitle")}</h3>
          <p className="mt-2 text-sm font-semibold leading-6 text-dtsc-muted">{translate(locale, "enterpriseCalendar.privacyDescription")}</p>
        </aside>
      </div>
    </AccordionItem>
  );
}

export function EnterpriseMembersPanel({
  organizationId,
  organizationName,
  members,
  positions,
  inviteMember,
  updateMember,
  removeMember,
}: {
  organizationId: string;
  organizationName: string;
  members: EnterpriseMemberItem[];
  positions: EnterprisePositionItem[];
  inviteMember: InviteMemberHandler;
  updateMember: (memberId: string, payload: Record<string, unknown>, successMessage: string) => Promise<boolean>;
  removeMember: (memberId: string) => Promise<boolean>;
}) {
  const locale = useAppLocale();
  const english = locale === "en";
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [page, setPage] = useState(1);
  const [pageCount, setPageCount] = useState(1);
  const [total, setTotal] = useState(members.length);
  const [directory, setDirectory] = useState(members);
  const [statusCounts, setStatusCounts] = useState<Record<string, number>>({});
  const [loadingMembers, setLoadingMembers] = useState(false);
  const [listError, setListError] = useState("");
  const [reloadIndex, setReloadIndex] = useState(0);
  const [memberError, setMemberError] = useState("");
  const [exporting, setExporting] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteError, setInviteError] = useState("");
  const [inviteFieldErrors, setInviteFieldErrors] = useState<Record<string, string>>({});
  const [inviting, setInviting] = useState(false);
  const [editingMember, setEditingMember] = useState<EnterpriseMemberItem | null>(null);
  const [memberToRemove, setMemberToRemove] = useState<EnterpriseMemberItem | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoadingMembers(true);
      try {
        const query = new URLSearchParams({ page: String(page), pageSize: "20", search, status: statusFilter });
        const response = await fetch(`/api/enterprise/${organizationId}/members?${query}`, { cache: "no-store", signal: controller.signal });
        const body = await response.json().catch(() => null) as { items?: EnterpriseMemberItem[]; pagination?: { total: number; pageCount: number }; counts?: Record<string, number> } | null;
        if (!response.ok || !body?.items || !body.pagination) throw new Error("MEMBERS_DIRECTORY_UNAVAILABLE");
        setDirectory(body.items);
        setTotal(body.pagination.total);
        setPageCount(body.pagination.pageCount);
        setStatusCounts(body.counts || {});
        setListError("");
      } catch {
        if (!controller.signal.aborted) setListError(english ? "Unable to load collaborators. Try again." : "Impossible de charger les collaborateurs. Réessayez.");
      } finally {
        if (!controller.signal.aborted) setLoadingMembers(false);
      }
    }, search ? 250 : 0);
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [organizationId, page, search, statusFilter, reloadIndex, english]);

  const filterOptions = [
    { value: "ALL", label: english ? "All" : "Tous", count: Object.values(statusCounts).reduce((sum, value) => sum + value, 0) },
    { value: "ACTIVE", label: english ? "Active" : "Actifs", count: statusCounts.ACTIVE || 0 },
    { value: "INVITED", label: english ? "Invited" : "Invités", count: statusCounts.INVITED || 0 },
    { value: "SUSPENDED", label: english ? "Suspended" : "Suspendus", count: statusCounts.SUSPENDED || 0 },
  ];

  async function exportDirectory(format: "CSV" | "EXCEL" | "PDF") {
    if (exporting) return;
    setExporting(true);
    setListError("");
    try {
      const perPage = 100;
      const firstQuery = new URLSearchParams({ page: "1", pageSize: String(perPage), search, status: statusFilter });
      const response = await fetch(`/api/enterprise/${organizationId}/members?${firstQuery}`, { cache: "no-store" });
      const first = await response.json().catch(() => null) as { items?: EnterpriseMemberItem[]; pagination?: { total: number; pageCount: number } } | null;
      if (!response.ok || !first?.items || !first.pagination) throw new Error("DIRECTORY_EXPORT_FETCH_FAILED");
      if (first.pagination.total > 5_000) throw new Error("DIRECTORY_EXPORT_TOO_LARGE");
      const all = [...first.items];
      for (let start = 2; start <= first.pagination.pageCount; start += 4) {
        const batch = await Promise.all(Array.from({ length: Math.min(4, first.pagination.pageCount - start + 1) }, async (_, index) => {
          const params = new URLSearchParams({ page: String(start + index), pageSize: String(perPage), search, status: statusFilter });
          const pageResponse = await fetch(`/api/enterprise/${organizationId}/members?${params}`, { cache: "no-store" });
          const body = await pageResponse.json().catch(() => null) as { items?: EnterpriseMemberItem[] } | null;
          if (!pageResponse.ok || !body?.items) throw new Error("DIRECTORY_EXPORT_FETCH_FAILED");
          return body.items;
        }));
        all.push(...batch.flat());
      }
      const model: ProfessionalReportExportModel = {
        title: english ? "Company collaborators" : "Registre des collaborateurs",
        organizationName, filenameBase: `dtsc-administration-collaborateurs-${organizationId}`,
        generatedLabel: new Date().toLocaleString(english ? "en" : "fr"),
        kpis: [{ label: english ? "Exported collaborators" : "Collaborateurs exportés", value: String(all.length) }], chart: [],
        columns: [{ key: "name", label: english ? "Name" : "Nom" }, { key: "email", label: "Email" }, { key: "role", label: english ? "Role" : "Rôle" }, { key: "position", label: english ? "Position" : "Poste" }, { key: "status", label: english ? "Status" : "Statut" }],
        rows: all.map((member) => ({ name: member.user.name, email: member.user.email, role: member.role, position: member.positionTitle || "—", status: member.status })),
        insights: [{ title: english ? "Scope" : "Périmètre", body: english ? "All matching collaborators are included, including suspended accounts; access is governed by company permissions." : "Tous les collaborateurs correspondant aux filtres sont inclus, y compris les comptes suspendus. L’accès dépend des permissions de l’entreprise." }],
        filters: [{ label: english ? "Status" : "Statut", value: statusFilter }, { label: english ? "Search" : "Recherche", value: search || "—" }],
      };
      if (format === "CSV") downloadProfessionalCsv(model);
      else if (format === "EXCEL") downloadProfessionalXlsx(model);
      else downloadProfessionalPdfV2(model);
    } catch (error) {
      setListError(error instanceof Error && error.message === "DIRECTORY_EXPORT_TOO_LARGE"
        ? (english ? "More than 5,000 results. Narrow the filters before exporting." : "Plus de 5 000 résultats. Affinez les filtres avant l’export.")
        : (english ? "Unable to export the complete directory. Please retry." : "Impossible d’exporter l’annuaire complet. Réessayez."));
    } finally {
      setExporting(false);
    }
  }

  async function confirmSuspend(member: EnterpriseMemberItem) {
    const { confirmSensitiveAction } = await import("@/lib/client-confirmation");
    const decision = await confirmSensitiveAction({
      title: english ? "Suspend collaborator" : "Suspendre le collaborateur",
      description: english ? `${member.user.name} will lose access to this company until reactivated.` : `${member.user.name} perdra l’accès à cette entreprise jusqu’à sa réactivation.`,
      confirmLabel: english ? "Suspend" : "Suspendre", cancelLabel: english ? "Cancel" : "Annuler", tone: "warning",
    });
    if (!decision.confirmed) return;
    if (await updateMember(member.id, { action: "suspend" }, english ? "Collaborator suspended." : "Collaborateur suspendu.")) setReloadIndex((value) => value + 1);
  }

  async function submitInvite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inviting) return;
    setInviting(true);
    setInviteError("");
    setInviteFieldErrors({});
    try {
      const result = await inviteMember(event);
      if (result.ok) {
        setInviteOpen(false);
        setStatusFilter("INVITED");
        setPage(1);
        setReloadIndex((value) => value + 1);
      } else {
        setInviteError(result.message || (locale === "en" ? "Please check the invitation fields." : "Vérifiez les champs d'invitation."));
        setInviteFieldErrors(result.fieldErrors || {});
      }
    } catch {
      setInviteError(locale === "en" ? "The invitation could not be sent. Try again." : "L'invitation n'a pas pu être envoyée. Réessayez.");
    } finally {
      setInviting(false);
    }
  }

  function invitationFieldError(field: "email" | "role" | "positionId" | "message") {
    if (!inviteFieldErrors[field]) return null;
    if (locale !== "en") return inviteFieldErrors[field];
    return {
      email: "Enter a valid email address (maximum 180 characters).",
      role: "Choose Manager, Collaborator or Guest. Company administrators are granted by DTSC.",
      positionId: "Choose an active position in this company.",
      message: "The invitation message must not exceed 800 characters.",
    }[field];
  }

  async function submitMemberUpdate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editingMember) return;
    const form = new FormData(event.currentTarget);
    const nextStatus = form.get("status");
    setMemberError("");
    const saved = await updateMember(
      editingMember.id,
      {
        action: "update",
        ...(typeof form.get("role") === "string" && form.get("role") ? { role: String(form.get("role")) } : {}),
        ...(typeof nextStatus === "string" && nextStatus ? { status: nextStatus } : {}),
        positionId: String(form.get("positionId") || ""),
      },
      english ? "Collaborator updated." : "Collaborateur mis à jour."
    );
    if (saved) {
      setEditingMember(null);
      setReloadIndex((value) => value + 1);
    } else {
      setMemberError(english ? "The changes were not saved. Check the fields and try again." : "La modification n'a pas été enregistrée. Vérifiez les champs et réessayez.");
    }
  }

  return (
    <section className="rounded-2xl border border-dtsc-border bg-dtsc-page p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-black uppercase tracking-[0.16em] text-cyan-700 dark:text-cyan-300">{english ? "Collaborators and assignments" : "Collaborateurs et affectations"}</p>
          <h2 className="mt-1 text-lg font-black text-dtsc-ink">{english ? "Access, roles and positions" : "Accès, rôles et postes"}</h2>
          <p className="mt-1 max-w-3xl text-sm font-semibold leading-6 text-dtsc-muted">
            {english ? "Invite team members, assign a position and inspect their permissions from one workspace." : "Invitez les membres, affectez un poste et gardez les permissions lisibles depuis un centre de contrôle unique."}
          </p>
        </div>
        <Button type="button" onClick={() => setInviteOpen(true)} className="rounded-xl bg-[#002b5b] text-white hover:bg-[#001736]">
          <MailPlus className="h-4 w-4" />
          {english ? "Invite / assign" : "Inviter / affecter"}
        </Button>
      </div>

      <div className="mt-4">
        <EnterpriseAdminListToolbar search={search} onSearchChange={(value) => { setSearch(value); setPage(1); }} searchPlaceholder={english ? "Name, email, position or role…" : "Nom, email, poste ou rôle…"} filters={filterOptions} filter={statusFilter} onFilterChange={(value) => { setStatusFilter(value); setPage(1); }} resultCount={total} locale={locale}>
          <details className="relative shrink-0"><summary className="flex min-h-11 cursor-pointer list-none items-center rounded-xl border border-dtsc-border bg-dtsc-surface px-3 text-xs font-bold text-dtsc-ink [&::-webkit-details-marker]:hidden">{exporting ? (english ? "Exporting…" : "Export…") : (english ? "Export all" : "Tout exporter")}</summary><div className="absolute right-0 z-40 mt-2 w-36 rounded-xl border border-dtsc-border bg-dtsc-surface p-2 shadow-xl">{(["EXCEL", "CSV", "PDF"] as const).map((format) => <button key={format} type="button" disabled={exporting || loadingMembers} onClick={() => void exportDirectory(format)} className="block min-h-10 w-full rounded-lg px-3 text-left text-xs font-bold text-dtsc-ink hover:bg-dtsc-page disabled:opacity-40">{format === "EXCEL" ? "Excel" : format}</button>)}</div></details>
        </EnterpriseAdminListToolbar>
      </div>
      {listError ? <p role="alert" className="mt-3 rounded-xl bg-rose-500/10 p-3 text-sm text-rose-700 dark:text-rose-300">{listError}</p> : null}
      {loadingMembers ? <p role="status" className="mt-2 text-xs text-dtsc-muted">{english ? "Loading…" : "Chargement…"}</p> : null}
      <div className="mt-3 grid gap-2">
        {directory.map((member) => {
          const assignedPosition = positions.find((position) => position.id === member.positionId) || null;
          return (
            <MemberCard
              key={member.id}
              member={member}
              position={assignedPosition}
              onEdit={() => setEditingMember(member)}
              onSuspend={() => void confirmSuspend(member)}
              onRestore={() => void updateMember(member.id, { action: "restore" }, english ? "Collaborator reactivated." : "Collaborateur réactivé.").then((saved) => { if (saved) setReloadIndex((value) => value + 1); })}
              onRemove={() => setMemberToRemove(member)}
            />
          );
        })}
        {!loadingMembers && !directory.length && !listError ? <EmptyState text={english ? "No collaborator matches the selected filters." : "Aucun collaborateur ne correspond aux filtres sélectionnés."} /> : null}
      </div>
      <div className="mt-3"><EnterpriseAdminPagination page={page} pageCount={pageCount} onPageChange={setPage} locale={locale} /></div>

      <Dialog open={inviteOpen} title={locale === "en" ? "Invite a collaborator" : "Inviter un collaborateur"} description={locale === "en" ? "The collaborator must accept before joining this company." : "Le collaborateur devra accepter l'invitation avant d'accéder à l'entreprise."} onClose={() => { if (!inviting) { setInviteOpen(false); setInviteError(""); setInviteFieldErrors({}); } }} className="h-[92dvh] max-w-4xl">
        <form onSubmit={(event) => void submitInvite(event)} className="grid min-w-0 max-w-full gap-4 md:grid-cols-2">
          {inviteError && <p role="alert" className="min-w-0 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-sm font-semibold text-rose-700 dark:text-rose-300 md:col-span-2">{inviteError}</p>}
          <FormField label={locale === "en" ? "DTSC account email" : "Email du compte DTSC"} hint={locale === "en" ? "The user must already have an active account." : "L'utilisateur doit déjà avoir un compte actif."}>
            <Input name="email" type="email" placeholder="nom@entreprise.com" required aria-invalid={Boolean(inviteFieldErrors.email)} />
            {invitationFieldError("email") && <p role="alert" className="text-xs font-semibold text-rose-700 dark:text-rose-300">{invitationFieldError("email")}</p>}
          </FormField>
          <div className="grid min-w-0 gap-1">
            <RoleSelect defaultValue="MEMBER" />
            {invitationFieldError("role") && <p role="alert" className="text-xs font-semibold text-rose-700 dark:text-rose-300">{invitationFieldError("role")}</p>}
          </div>
          <div className="grid min-w-0 gap-1">
            <PositionSelect positions={positions} />
            {invitationFieldError("positionId") && <p role="alert" className="text-xs font-semibold text-rose-700 dark:text-rose-300">{invitationFieldError("positionId")}</p>}
          </div>
          <FormField label={locale === "en" ? "Invitation message" : "Message d'invitation"} hint={locale === "en" ? "Shown in the invitation and email if available." : "Message visible dans l'invitation interne et l'email si disponible."} className="min-w-0 md:col-span-2">
            <textarea name="message" maxLength={800} aria-invalid={Boolean(inviteFieldErrors.message)} className="min-h-28 w-full max-w-full rounded-xl border border-dtsc-border bg-dtsc-surface px-3 py-2 text-sm text-dtsc-ink" />
            {invitationFieldError("message") && <p role="alert" className="text-xs font-semibold text-rose-700 dark:text-rose-300">{invitationFieldError("message")}</p>}
          </FormField>
          <Button disabled={inviting} aria-busy={inviting} className="w-fit rounded-xl bg-[#002b5b] text-white hover:bg-[#001736]">
            <MailPlus className="h-4 w-4" />
            {inviting ? (locale === "en" ? "Sending..." : "Envoi en cours...") : (locale === "en" ? "Send invitation" : "Envoyer l'invitation")}
          </Button>
        </form>
      </Dialog>

      <Dialog open={Boolean(editingMember)} title={english ? "Edit collaborator" : "Modifier le collaborateur"} description={english ? "Update the company role, status and position." : "Mettez à jour son rôle global, son statut et son poste métier."} onClose={() => { setEditingMember(null); setMemberError(""); }} className="h-[92dvh] max-w-4xl">
        {editingMember && (
          <form onSubmit={(event) => void submitMemberUpdate(event)} className="grid gap-4 md:grid-cols-2">
            {memberError ? <p role="alert" className="rounded-xl bg-rose-500/10 p-3 text-sm text-rose-700 dark:text-rose-300 md:col-span-2">{memberError}</p> : null}
            <InfoCard label="Collaborateur" value={`${editingMember.user.name} · ${editingMember.user.email}`} />
            <RoleSelect defaultValue={editingMember.role} />
            {editingMember.status === "INVITED" ? (
              <InfoCard label="Statut" value="Invitation en attente - seul le collaborateur invité peut accepter ou refuser." />
            ) : (
              <StatusSelect defaultValue={editingMember.status} />
            )}
            <PositionSelect positions={positions} defaultValue={editingMember.positionId || ""} />
            <Button className="w-fit rounded-xl bg-[#002b5b] text-white hover:bg-[#001736]">
              <UserCog className="h-4 w-4" />
              {english ? "Save" : "Enregistrer"}
            </Button>
          </form>
        )}
      </Dialog>

      <Dialog
        open={Boolean(memberToRemove)}
        title="Retirer le collaborateur"
        description="Cette action retire l'accès à l'entreprise sans supprimer le compte utilisateur DTSC."
        onClose={() => setMemberToRemove(null)}
        footer={(
          <>
            <Button type="button" variant="secondary" onClick={() => setMemberToRemove(null)}>Annuler</Button>
            <Button type="button" variant="destructive" onClick={() => { if (memberToRemove) void removeMember(memberToRemove.id).then((saved) => { if (saved) { setMemberToRemove(null); setReloadIndex((value) => value + 1); } }); }}>Retirer</Button>
          </>
        )}
      >
        <p className="text-sm font-semibold leading-6 text-dtsc-muted">{memberToRemove?.user.name} ne verra plus les modules de cette entreprise après retrait.</p>
      </Dialog>
    </section>
  );
}

export function EnterprisePositionsPanel({
  sectorCode,
  departments,
  positions,
  submitAdminMutation,
}: {
  sectorCode?: string | null;
  departments: EnterpriseDepartmentItem[];
  positions: EnterprisePositionItem[];
  submitAdminMutation: AdminMutationHandler;
}) {
  const [formOpen, setFormOpen] = useState(false);
  const [editingPosition, setEditingPosition] = useState<EnterprisePositionItem | null>(null);
  const permissionOptions = permissionsForSector(sectorCode);

  function openCreateForm() {
    setEditingPosition(null);
    setFormOpen(true);
  }

  function openEditForm(position: EnterprisePositionItem) {
    setEditingPosition(position);
    setFormOpen(true);
  }

  async function submitPosition(event: FormEvent<HTMLFormElement>) {
    await submitAdminMutation(event, editingPosition ? "Poste mis à jour." : "Poste enregistré.");
    setFormOpen(false);
    setEditingPosition(null);
  }

  return (
    <>
      <section className="rounded-2xl border border-dtsc-border bg-dtsc-page p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-cyan-600" />
              <h2 className="text-lg font-black text-dtsc-ink">Postes et permissions</h2>
            </div>
            <p className="mt-1 max-w-3xl text-sm font-semibold leading-6 text-dtsc-muted">
              Chaque poste porte ses permissions métier. Les collaborateurs affectés héritent de ces accès dans l&apos;administration et les activités entreprise.
            </p>
          </div>
          <Button type="button" onClick={openCreateForm} className="rounded-xl bg-[#002b5b] text-white hover:bg-[#001736]">
            <Plus className="h-4 w-4" />
            Nouveau poste
          </Button>
        </div>
      </section>

      <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {positions.map((position) => (
          <article key={position.id} className="relative rounded-2xl border border-dtsc-border bg-dtsc-surface p-4 pr-16">
            <div className="absolute right-3 top-3">
              <ActionMenu
                label="Actions poste"
                items={[
                  { key: "edit", label: "Modifier", icon: Edit3, onSelect: () => openEditForm(position) },
                  { key: "toggle", label: position.isActive ? "Désactiver" : "Réactiver", icon: position.isActive ? ToggleLeft : ToggleRight, onSelect: () => openEditForm({ ...position, isActive: !position.isActive }) },
                ]}
              />
            </div>
            <p className="text-xs font-black uppercase tracking-[0.14em] text-cyan-700 dark:text-cyan-300">{humanizeCode(position.positionCode)}</p>
            <h3 className="mt-1 font-black text-dtsc-ink">{position.labelFr}</h3>
            <p className="text-xs font-bold text-dtsc-muted">{position.department?.labelFr || "Département à assigner"} · niveau {position.hierarchyLevel}</p>
            {position.descriptionFr && <p className="mt-2 line-clamp-2 text-xs font-semibold leading-5 text-dtsc-muted">{position.descriptionFr}</p>}
            <div className="mt-2 flex flex-wrap gap-2">
              <span className={`rounded-full px-2 py-1 text-[0.68rem] font-black ${position.isActive ? "bg-emerald-400/14 text-emerald-700 dark:text-emerald-300" : "bg-slate-500/14 text-dtsc-muted"}`}>{position.isActive ? "Actif" : "Inactif"}</span>
              {position.isKeyPosition && <span className="rounded-full bg-cyan-400/14 px-2 py-1 text-[0.68rem] font-black text-cyan-700 dark:text-cyan-300">Poste clé</span>}
            </div>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {positionPermissions(position).slice(0, 4).map((permission) => (
                <span key={permission} className="rounded-full bg-dtsc-page px-2 py-1 text-[0.68rem] font-black text-dtsc-muted">{permissionLabel(permission)}</span>
              ))}
              {positionPermissions(position).length > 4 && <span className="rounded-full bg-dtsc-page px-2 py-1 text-[0.68rem] font-black text-dtsc-muted">+{positionPermissions(position).length - 4}</span>}
            </div>
          </article>
        ))}
        {!positions.length && <EmptyState text="Aucun poste configuré pour cette entreprise." />}
      </div>

      <Dialog
        open={formOpen}
        title={editingPosition ? "Modifier le poste" : "Créer un poste"}
        description="Configurez le libellé, le département et les permissions disponibles pour les collaborateurs affectés."
        onClose={() => { setFormOpen(false); setEditingPosition(null); }}
        className="h-[92dvh] max-w-6xl"
      >
        <form onSubmit={(event) => void submitPosition(event)} className="grid gap-4 md:grid-cols-2">
          <input type="hidden" name="entityType" value="position" />
          <FormField label="Code interne" hint="Utilisé comme identifiant stable. Il est affiché sous forme lisible dans l'interface.">
            <Input name="positionCode" defaultValue={editingPosition?.positionCode || ""} placeholder="RESPONSABLE_OPERATIONS" required pattern="[A-Z0-9_]+" />
          </FormField>
          <FormField label="Nom du poste">
            <Input name="labelFr" defaultValue={editingPosition?.labelFr || ""} placeholder="Responsable des opérations" required />
          </FormField>
          <FormField label="Nom anglais">
            <Input name="labelEn" defaultValue={editingPosition?.labelEn || editingPosition?.labelFr || ""} placeholder="Operations manager" required />
          </FormField>
          <FormField label="Département">
            <select name="departmentId" defaultValue={editingPosition?.departmentId || ""} className="h-11 rounded-xl border border-dtsc-border bg-dtsc-surface px-3 text-sm font-semibold text-dtsc-ink">
              <option value="">Département par défaut</option>
              {departments.map((department) => <option key={department.id} value={department.id}>{department.labelFr}</option>)}
            </select>
          </FormField>
          <FormField label="Niveau hiérarchique" hint="Plus le nombre est faible, plus le poste est prioritaire dans les listes.">
            <Input name="hierarchyLevel" type="number" defaultValue={String(editingPosition?.hierarchyLevel || 50)} placeholder="50" />
          </FormField>
          <FormField label="Description" className="md:col-span-2">
            <textarea name="descriptionFr" defaultValue={editingPosition?.descriptionFr || ""} placeholder="Responsabilités principales du poste" className="min-h-24 rounded-xl border border-dtsc-border bg-dtsc-surface px-3 py-2 text-sm text-dtsc-ink" />
          </FormField>
          <div className="flex flex-wrap gap-4 md:col-span-2">
            <input type="hidden" name="isActive" value="off" />
            <input type="hidden" name="isKeyPosition" value="off" />
            <label className="flex items-center gap-2 text-sm font-bold text-dtsc-ink"><input name="isKeyPosition" type="checkbox" defaultChecked={editingPosition?.isKeyPosition || false} /> Poste clé</label>
            <label className="flex items-center gap-2 text-sm font-bold text-dtsc-ink"><input name="isActive" type="checkbox" defaultChecked={editingPosition?.isActive !== false} /> Poste actif</label>
          </div>
          <div className="md:col-span-2">
            <p className="text-xs font-black uppercase tracking-[0.14em] text-dtsc-muted">Permissions du poste</p>
            <div className="mt-2 grid max-h-[42dvh] gap-2 overflow-y-auto rounded-2xl border border-dtsc-border bg-dtsc-surface p-3 md:grid-cols-2">
              {permissionOptions.map((permission) => (
                <label key={permission} className="flex items-start gap-2 rounded-xl bg-dtsc-page px-3 py-2 text-xs font-bold leading-5 text-dtsc-ink">
                  <input name="permissions" value={permission} type="checkbox" defaultChecked={positionPermissions(editingPosition).includes(permission)} className="mt-0.5" />
                  <span>{permissionLabel(permission)}</span>
                </label>
              ))}
            </div>
          </div>
          <Button className="w-fit rounded-xl bg-[#002b5b] text-white hover:bg-[#001736]">
            <Save className="h-4 w-4" />
            Enregistrer le poste
          </Button>
        </form>
      </Dialog>
    </>
  );
}

export function EnterpriseDepartmentsPanel({
  departments,
  activeMembers,
  memberNameById,
  submitAdminMutation,
}: {
  departments: EnterpriseDepartmentItem[];
  activeMembers: EnterpriseMemberItem[];
  memberNameById: Map<string, string>;
  submitAdminMutation: AdminMutationHandler;
}) {
  return (
    <AccordionItem title="Départements">
      <EnterpriseFormDialogCard title="Manager les départements" description="Créez ou mettez à jour les départements de cette entreprise dans une vue dédiée." buttonLabel="Ouvrir le formulaire département" icon={<Building2 className="h-4 w-4" />}>
        <form onSubmit={(event) => void submitAdminMutation(event, "Département enregistré.")} className="grid gap-3 md:grid-cols-2">
          <input type="hidden" name="entityType" value="department" />
          <Input name="departmentCode" placeholder="CODE_DEPARTEMENT" required pattern="[A-Z0-9_]+" />
          <Input name="labelFr" placeholder="Nom du département" required />
          <Input name="labelEn" placeholder="Department name" required />
          <select name="responsibleUserId" className="h-11 rounded-xl border border-dtsc-border bg-dtsc-surface px-3 text-sm font-semibold text-dtsc-ink">
            <option value="">Responsable optionnel</option>
            {activeMembers.map((member) => <option key={member.user.id} value={member.user.id}>{member.user.name}</option>)}
          </select>
          <Input name="sortOrder" type="number" placeholder="Ordre d'affichage" defaultValue="0" />
          <Input name="descriptionFr" placeholder="Description courte" />
          <input type="hidden" name="isActive" value="off" />
          <label className="flex items-center gap-2 text-sm font-bold text-dtsc-ink"><input name="isActive" type="checkbox" defaultChecked /> Département actif</label>
          <Button className="w-fit rounded-xl bg-[#002b5b] text-white hover:bg-[#001736]">
            <Building2 className="h-4 w-4" />
            Enregistrer le département
          </Button>
        </form>
      </EnterpriseFormDialogCard>
      <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {departments.map((department) => (
          <article key={department.id} className="rounded-2xl border border-dtsc-border bg-dtsc-surface p-4">
            <p className="text-xs font-black uppercase tracking-[0.14em] text-cyan-700 dark:text-cyan-300">{department.departmentCode}</p>
            <h3 className="mt-1 font-black text-dtsc-ink">{department.labelFr}</h3>
            <p className="mt-1 line-clamp-2 text-xs font-semibold text-dtsc-muted">{department.descriptionFr || department.labelEn}</p>
            <p className="mt-3 text-xs font-bold text-dtsc-muted">
              Responsable: {department.responsibleUserId ? memberNameById.get(department.responsibleUserId) || "Membre non disponible" : "Non assigné"}
            </p>
          </article>
        ))}
      </div>
    </AccordionItem>
  );
}

export function EnterpriseWorkflowsPanel({
  sectorCode,
  workflows,
  departments,
  activeMembers,
  submitAdminMutation,
}: {
  sectorCode?: string | null;
  workflows: EnterpriseWorkflowItem[];
  departments: EnterpriseDepartmentItem[];
  activeMembers: EnterpriseMemberItem[];
  submitAdminMutation: AdminMutationHandler;
}) {
  const categories = sectorCode === "PHARMACY"
    ? ["Vente comptoir", "Réception stock", "Inventaire", "Gestion péremptions", "Réapprovisionnement", "Gestion retour client", "Gestion rappel de lot", "Caisse", "Incident qualité", "Ordonnance / prescription", "Conservation / stockage", "Administration"]
    : sectorCode === "COMMERCE_RETAIL"
      ? ["Vente comptoir", "Mobile Money", "Télécom & forfaits", "Stock", "Réapprovisionnement", "Achats", "Caisse", "Clôture", "Contrôle", "Administration"]
      : workflowCategories;
  return (
    <AccordionItem title="Workflows / Procédures">
      <EnterpriseFormDialogCard title="Workflows / Procédures" description="Créez une procédure interne, assignez des responsables et partagez-la aux collaborateurs concernés." buttonLabel="Ouvrir le formulaire workflow" icon={<Route className="h-4 w-4" />}>
        <form onSubmit={(event) => void submitAdminMutation(event, "Workflow enregistré et partagé si des destinataires ont été sélectionnés.")} className="grid gap-3 md:grid-cols-2">
          <input type="hidden" name="entityType" value="workflow" />
          <Input name="workflowCode" placeholder="CODE_WORKFLOW" required pattern="[A-Z0-9_]+" />
          <Input name="labelFr" placeholder="Titre de la procédure" required />
          <Input name="labelEn" placeholder="Procedure title" required />
          <select name="category" className="h-11 rounded-xl border border-dtsc-border bg-dtsc-surface px-3 text-sm font-semibold text-dtsc-ink">
            {categories.map((category) => <option key={category} value={category}>{category}</option>)}
          </select>
          <select name="departmentId" className="h-11 rounded-xl border border-dtsc-border bg-dtsc-surface px-3 text-sm font-semibold text-dtsc-ink">
            <option value="">Département concerné</option>
            {departments.map((department) => <option key={department.id} value={department.id}>{department.labelFr}</option>)}
          </select>
          <Input name="recommendedDelay" placeholder="Délai recommandé" />
          <select name="status" defaultValue="ACTIVE" className="h-11 rounded-xl border border-dtsc-border bg-dtsc-surface px-3 text-sm font-semibold text-dtsc-ink">
            <option value="DRAFT">Brouillon</option>
            <option value="ACTIVE">Actif</option>
            <option value="SHARED">Partagé</option>
            <option value="ARCHIVED">Archivé</option>
          </select>
          <textarea name="descriptionFr" placeholder="Description" className="min-h-24 rounded-xl border border-dtsc-border bg-dtsc-surface px-3 py-2 text-sm text-dtsc-ink md:col-span-2" />
          <textarea name="steps" placeholder="Étapes, une par ligne" className="min-h-32 rounded-xl border border-dtsc-border bg-dtsc-surface px-3 py-2 text-sm text-dtsc-ink md:col-span-2" />
          <textarea name="documents" placeholder="Documents liés ou références internes" className="min-h-20 rounded-xl border border-dtsc-border bg-dtsc-surface px-3 py-2 text-sm text-dtsc-ink md:col-span-2" />
          <UserMultiSelect name="responsibleUserIds" label="Responsables" members={activeMembers} />
          <UserMultiSelect name="recipientUserIds" label="Collaborateurs destinataires" members={activeMembers} />
          <input type="hidden" name="isEnabled" value="off" />
          <label className="flex items-center gap-2 text-sm font-bold text-dtsc-ink"><input name="isEnabled" type="checkbox" defaultChecked /> Workflow actif</label>
          <Button className="w-fit rounded-xl bg-[#002b5b] text-white hover:bg-[#001736]">
            <Route className="h-4 w-4" />
            Enregistrer le workflow
          </Button>
        </form>
      </EnterpriseFormDialogCard>
      <div className="mt-4 grid gap-3 md:grid-cols-2">
        {workflows.map((workflow) => (
          <article key={workflow.id} className="rounded-2xl border border-dtsc-border bg-dtsc-surface p-4">
            <p className="text-xs font-black uppercase tracking-[0.14em] text-cyan-700 dark:text-cyan-300">{workflow.workflowCode}</p>
            <h3 className="mt-1 font-black text-dtsc-ink">{workflow.labelFr}</h3>
            <p className="mt-1 line-clamp-2 text-xs font-semibold text-dtsc-muted">{workflow.descriptionFr || "Procédure interne entreprise."}</p>
          </article>
        ))}
      </div>
    </AccordionItem>
  );
}

export function EnterpriseBrandingSettingsPanel({
  sectorCode,
  organization,
  submitAdminMutation,
}: {
  sectorCode?: string | null;
  organization: EnterpriseAdminOrganization;
  submitAdminMutation: AdminMutationHandler;
}) {
  const locale = useAppLocale() === "en" ? "en" : "fr";
  const settingsText = settingsPanelCopy[locale];
  const settings = jsonObject(organization.settingsJson);
  const healthSettings = jsonObject(settings.health);
  const pharmacySettings = jsonObject(settings.pharmacy);
  const branding = jsonObject(organization.brandingJson);

  return (
    <AccordionItem title={settingsText.settingsTitle}>
      <EnterpriseFormDialogCard title={settingsText.settingsTitle} description={settingsText.settingsDescription} buttonLabel="Ouvrir les paramètres entreprise" icon={<SlidersHorizontal className="h-4 w-4" />}>
        <form onSubmit={(event) => void submitAdminMutation(event, "Paramètres entreprise enregistrés.")} className="grid gap-4">
          <input type="hidden" name="entityType" value="settings" />
          <section className="grid gap-3 rounded-2xl border border-dtsc-border bg-dtsc-page p-4 md:grid-cols-2">
            <h3 className="text-sm font-black uppercase tracking-[0.14em] text-cyan-700 dark:text-cyan-300 md:col-span-2">{settingsText.generalSettings}</h3>
            <Input name="displayName" defaultValue={organization.name} placeholder="Nom affiché" required />
            <Input name="logoUrl" defaultValue={organization.logoUrl || ""} placeholder="URL logo" />
            <Input name="primaryColor" defaultValue={nestedJsonText(branding, "primaryColor")} placeholder="Couleur principale" />
            <Input name="country" defaultValue={organization.country || ""} placeholder="Pays" />
            <Input name="city" defaultValue={organization.city || ""} placeholder="Ville" />
            <Input name="address" defaultValue={organization.address || ""} placeholder="Adresse" />
            <Input name="phone" defaultValue={organization.phone || ""} placeholder="Téléphone" />
            <Input name="email" defaultValue={organization.email || ""} placeholder="Email principal" />
            <select name="defaultLanguage" defaultValue={nestedJsonText(settings, "defaultLanguage") || "fr"} className="h-11 rounded-xl border border-dtsc-border bg-dtsc-surface px-3 text-sm font-semibold text-dtsc-ink">
              <option value="fr">Français</option>
              <option value="en">English</option>
            </select>
            <Input name="timezone" defaultValue={organization.timezone || "Africa/Kinshasa"} placeholder="Fuseau horaire" />
          </section>
          {sectorCode === "PHARMACY" ? <section className="grid gap-3 rounded-2xl border border-dtsc-border bg-dtsc-page p-4 md:grid-cols-2">
            <h3 className="text-sm font-black uppercase tracking-[0.14em] text-emerald-700 dark:text-emerald-300 md:col-span-2">Paramètres pharmacie</h3>
            <Input name="pharmacyType" defaultValue={nestedJsonText(pharmacySettings, "pharmacyType")} placeholder="Officine, pharmacie interne, dépôt léger..." />
            <Input name="pharmacyCurrency" defaultValue={nestedJsonText(pharmacySettings, "currency") || "USD"} placeholder="Devise" />
            <Input name="pharmacySalePrefix" defaultValue={nestedJsonText(pharmacySettings, "salePrefix") || "VTE-"} placeholder="Préfixe vente" />
            <Input name="pharmacyOrderPrefix" defaultValue={nestedJsonText(pharmacySettings, "orderPrefix") || "CMD-"} placeholder="Préfixe commande" />
            <Input name="pharmacyReceiptPrefix" defaultValue={nestedJsonText(pharmacySettings, "receiptPrefix") || "REC-"} placeholder="Préfixe réception" />
            <Input name="pharmacyExpiryAlertDays" type="number" defaultValue={String(pharmacySettings.expiryAlertDays || 90)} placeholder="Alerte péremption en jours" />
            <input type="hidden" name="pharmacyFefoEnabled" value="off" />
            <label className="flex items-center gap-2 text-sm font-bold text-dtsc-ink"><input name="pharmacyFefoEnabled" type="checkbox" defaultChecked={pharmacySettings.fefoEnabled !== false} /> Rotation FEFO activée</label>
            <input type="hidden" name="pharmacyNegativeStockBlocked" value="off" />
            <label className="flex items-center gap-2 text-sm font-bold text-dtsc-ink"><input name="pharmacyNegativeStockBlocked" type="checkbox" defaultChecked={pharmacySettings.negativeStockBlocked !== false} /> Bloquer le stock négatif</label>
          </section> : sectorCode === "HEALTH_CARE" ? <section className="grid gap-3 rounded-2xl border border-dtsc-border bg-dtsc-page p-4 md:grid-cols-2">
            <h3 className="text-sm font-black uppercase tracking-[0.14em] text-cyan-700 dark:text-cyan-300 md:col-span-2">Paramètres santé</h3>
            <select name="establishmentType" defaultValue={nestedJsonText(healthSettings, "establishmentType") || "CLINIC"} className="h-11 rounded-xl border border-dtsc-border bg-dtsc-surface px-3 text-sm font-semibold text-dtsc-ink">
              <option value="CABINET">Cabinet</option>
              <option value="CLINIC">Clinique</option>
              <option value="HOSPITAL">Hôpital</option>
              <option value="MEDICAL_CENTER">Centre médical</option>
            </select>
            <Input name="patientPrefix" defaultValue={nestedJsonText(healthSettings, "patientPrefix") || "PAT-"} placeholder="Préfixe patient" />
            <Input name="invoicePrefix" defaultValue={nestedJsonText(healthSettings, "invoicePrefix") || "FAC-"} placeholder="Préfixe facture" />
            <Input name="consultationLockHours" type="number" defaultValue={String(healthSettings.consultationLockHours || 48)} placeholder="Verrouillage consultation clôturée" />
            <Input name="activeServices" defaultValue={nestedJsonText(healthSettings, "activeServices")} placeholder="Services actifs" />
            <Input name="medicalRecordRoles" defaultValue={nestedJsonText(healthSettings, "medicalRecordRoles")} placeholder="Rôles dossier médical" />
            <Input name="closeConsultationRoles" defaultValue={nestedJsonText(healthSettings, "closeConsultationRoles")} placeholder="Rôles clôture consultation" />
            <Input name="reopenConsultationRoles" defaultValue={nestedJsonText(healthSettings, "reopenConsultationRoles")} placeholder="Rôles réouverture consultation" />
            <Input name="labValidationRoles" defaultValue={nestedJsonText(healthSettings, "labValidationRoles")} placeholder="Rôles validation labo" />
            <Input name="pharmacyAlertOptions" defaultValue={nestedJsonText(healthSettings, "pharmacyAlertOptions")} placeholder="Alertes pharmacie" />
            <Input name="laboratoryAlertOptions" defaultValue={nestedJsonText(healthSettings, "laboratoryAlertOptions")} placeholder="Alertes laboratoire" />
            <Input name="criticalIncidentOptions" defaultValue={nestedJsonText(healthSettings, "criticalIncidentOptions")} placeholder="Incidents critiques" />
            <input type="hidden" name="enhancedMedicalPrivacy" value="off" />
            <label className="flex items-center gap-2 text-sm font-bold text-dtsc-ink"><input name="enhancedMedicalPrivacy" type="checkbox" defaultChecked={healthSettings.enhancedMedicalPrivacy !== false} /> Confidentialité médicale renforcée</label>
          </section> : sectorCode === "COMMERCE_RETAIL" ? <section className="rounded-2xl border border-cyan-400/25 bg-cyan-400/10 p-4">
            <h3 className="text-sm font-black uppercase tracking-[0.14em] text-cyan-700 dark:text-cyan-300">{settingsText.shopSettings}</h3>
            <p className="mt-2 text-sm font-semibold leading-6 text-dtsc-muted">{settingsText.shopSettingsDescription}</p>
          </section> : null}
          <Button className="w-fit rounded-xl bg-[#002b5b] text-white hover:bg-[#001736]">
            <SlidersHorizontal className="h-4 w-4" />
            Enregistrer les paramètres
          </Button>
        </form>
      </EnterpriseFormDialogCard>
    </AccordionItem>
  );
}

export function EnterpriseRecentRequestsPanel({ recentRequests }: { recentRequests: EnterpriseRequestItem[] }) {
  if (!recentRequests.length) {
    return null;
  }

  return (
    <section className="rounded-2xl border border-dtsc-border bg-dtsc-page p-4">
      <h2 className="text-lg font-black text-dtsc-ink">Historique récent</h2>
      <div className="mt-3 grid gap-2">
        {recentRequests.map((request) => (
          <article key={request.id} className="rounded-xl border border-dtsc-border bg-dtsc-surface p-3">
            <p className="text-xs font-black text-cyan-700 dark:text-cyan-300">{request.priority} · {request.status}</p>
            <h3 className="mt-1 font-black text-dtsc-ink">{request.title}</h3>
            <p className="text-xs text-dtsc-muted">{request.createdBy.name}</p>
          </article>
        ))}
      </div>
    </section>
  );
}

function Metric({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-2xl border border-dtsc-border bg-dtsc-surface p-4">
      <p className="text-xs font-black uppercase tracking-[0.14em] text-dtsc-muted">{label}</p>
      <p className="mt-2 text-2xl font-black text-dtsc-ink">{value}</p>
    </div>
  );
}

function MemberCard({
  member,
  position,
  onEdit,
  onSuspend,
  onRestore,
  onRemove,
}: {
  member: EnterpriseMemberItem;
  position: EnterprisePositionItem | null;
  onEdit: () => void;
  onSuspend: () => void;
  onRestore: () => void;
  onRemove: () => void;
}) {
  return (
    <article className="relative rounded-2xl border border-dtsc-border bg-dtsc-surface p-4 pr-16">
      <div className="absolute right-3 top-3">
        <ActionMenu
          label="Actions collaborateur"
          items={[
            { key: "edit", label: "Modifier l'affectation", icon: UserCog, onSelect: onEdit },
            member.status === "SUSPENDED"
              ? { key: "restore", label: "Réactiver", icon: RotateCcw, onSelect: onRestore }
              : { key: "suspend", label: "Suspendre", icon: Ban, onSelect: onSuspend, disabled: member.status !== "ACTIVE" },
            { key: "remove", label: "Retirer", icon: Trash2, destructive: true, onSelect: onRemove },
          ]}
        />
      </div>
      <p className="text-xs font-black uppercase tracking-[0.14em] text-cyan-700 dark:text-cyan-300">{roleLabels[member.role] || humanizeCode(member.role)}</p>
      <h3 className="mt-1 font-black text-dtsc-ink">{member.user.name}</h3>
      <p className="text-xs font-semibold text-dtsc-muted">{member.user.email}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <span className={`rounded-full px-2 py-1 text-[0.68rem] font-black ${member.status === "ACTIVE" ? "bg-emerald-400/14 text-emerald-700 dark:text-emerald-300" : member.status === "SUSPENDED" ? "bg-amber-400/18 text-amber-800 dark:text-amber-300" : "bg-dtsc-page text-dtsc-muted"}`}>
          {statusLabels[member.status] || humanizeCode(member.status)}
        </span>
        <span className="rounded-full bg-dtsc-page px-2 py-1 text-[0.68rem] font-black text-dtsc-muted">
          {position?.labelFr || member.positionTitle || "Poste à assigner"}
        </span>
      </div>
      {position && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {positionPermissions(position).slice(0, 3).map((permission) => (
            <span key={permission} className="rounded-full bg-cyan-400/10 px-2 py-1 text-[0.68rem] font-black text-cyan-700 dark:text-cyan-300">{permissionLabel(permission)}</span>
          ))}
          {positionPermissions(position).length > 3 && <span className="rounded-full bg-cyan-400/10 px-2 py-1 text-[0.68rem] font-black text-cyan-700 dark:text-cyan-300">+{positionPermissions(position).length - 3}</span>}
        </div>
      )}
    </article>
  );
}

function FormField({
  label,
  hint,
  className,
  children,
}: {
  label: string;
  hint?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <label className={`grid gap-1 text-sm font-black text-dtsc-ink ${className || ""}`}>
      <span className="text-xs uppercase tracking-[0.14em] text-dtsc-muted">{label}</span>
      {children}
      {hint && <span className="text-xs font-semibold leading-5 text-dtsc-muted">{hint}</span>}
    </label>
  );
}

function RoleSelect({ defaultValue }: { defaultValue: string }) {
  const locale = useAppLocale();
  if (isEnterprisePrivilegedRole(defaultValue)) {
    return (
      <FormField label={locale === "en" ? "Company role" : "Rôle entreprise"} hint={locale === "en" ? "Only DTSC may change privileged roles from its Console." : "Seule DTSC peut modifier les rôles administratifs depuis sa Console."}>
        <p className="min-w-0 rounded-xl border border-dtsc-border bg-dtsc-surface px-3 py-3 text-sm font-semibold text-dtsc-ink">{defaultValue === "OWNER" ? (locale === "en" ? "Owner" : "Propriétaire") : (locale === "en" ? "Company administrator" : "Administrateur entreprise")}</p>
      </FormField>
    );
  }
  return (
    <FormField label={locale === "en" ? "Company role" : "Rôle entreprise"} hint={locale === "en" ? "Administrators are designated by DTSC from its Console." : "Les administrateurs sont désignés par DTSC depuis sa Console."}>
      <select name="role" defaultValue={defaultValue} className="h-11 w-full min-w-0 max-w-full rounded-xl border border-dtsc-border bg-dtsc-surface px-3 text-sm font-semibold text-dtsc-ink">
        {ENTERPRISE_INVITABLE_ROLE_OPTIONS.map(({ value, labelFr, labelEn }) => <option key={value} value={value}>{locale === "en" ? labelEn : labelFr}</option>)}
      </select>
    </FormField>
  );
}

function StatusSelect({ defaultValue }: { defaultValue: string }) {
  const assignableStatusLabels = Object.entries(statusLabels).filter(([value]) => value !== "INVITED");
  return (
    <FormField label="Statut">
      <select name="status" defaultValue={defaultValue} className="h-11 rounded-xl border border-dtsc-border bg-dtsc-surface px-3 text-sm font-semibold text-dtsc-ink">
        {assignableStatusLabels.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select>
    </FormField>
  );
}

function PositionSelect({ positions, defaultValue = "" }: { positions: EnterprisePositionItem[]; defaultValue?: string }) {
  return (
    <FormField label="Poste métier" hint="Le poste pilote les permissions visibles dans les modules entreprise.">
      <select name="positionId" defaultValue={defaultValue} className="h-11 rounded-xl border border-dtsc-border bg-dtsc-surface px-3 text-sm font-semibold text-dtsc-ink">
        <option value="">Aucun poste assigné</option>
        {positions.filter((position) => position.isActive).map((position) => (
          <option key={position.id} value={position.id}>{position.labelFr}</option>
        ))}
      </select>
    </FormField>
  );
}

function InfoCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-dtsc-border bg-dtsc-page p-3">
      <p className="text-xs font-black uppercase tracking-[0.14em] text-dtsc-muted">{label}</p>
      <p className="mt-1 break-words text-sm font-black text-dtsc-ink">{value}</p>
    </div>
  );
}

function EmptyState({ text }: { text: string }) {
  return <p className="rounded-2xl border border-dtsc-border bg-dtsc-surface p-4 text-sm font-semibold text-dtsc-muted">{text}</p>;
}

function EnterpriseFormDialogCard({
  title,
  description,
  buttonLabel,
  icon,
  children,
}: {
  title: string;
  description: string;
  buttonLabel: string;
  icon: ReactNode;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <div className="rounded-2xl border border-dtsc-border bg-dtsc-page p-4">
        <p className="text-sm font-semibold leading-6 text-dtsc-muted">{description}</p>
        <Button type="button" onClick={() => setOpen(true)} className="mt-4 w-fit rounded-xl bg-[#002b5b] text-white hover:bg-[#001736]">
          {icon}
          {buttonLabel}
        </Button>
      </div>
      <Dialog open={open} title={title} description={description} onClose={() => setOpen(false)} className="h-[92dvh] max-w-6xl">
        {children}
      </Dialog>
    </>
  );
}

function UserMultiSelect({ name, label, members }: { name: string; label: string; members: EnterpriseMemberItem[] }) {
  return (
    <div className="grid gap-1 text-sm font-black text-dtsc-ink">
      <span className="text-xs uppercase tracking-[0.14em] text-dtsc-muted">{label}</span>
      <div className="max-h-44 min-h-32 overflow-y-auto rounded-xl border border-dtsc-border bg-dtsc-surface p-2">
        {members.length > 0 ? (
          <div className="grid gap-2">
            {members.map((member) => (
              <label key={member.user.id} className="flex min-w-0 items-start gap-2 rounded-xl bg-dtsc-page px-3 py-2 text-sm font-semibold text-dtsc-ink">
                <input name={name} value={member.user.id} type="checkbox" className="mt-1 h-4 w-4 rounded border-dtsc-border text-cyan-700 dark:text-cyan-300" />
                <span className="min-w-0">
                  <span className="block truncate">{member.user.name}</span>
                  <span className="block truncate text-xs text-dtsc-muted">{member.user.email}</span>
                </span>
              </label>
            ))}
          </div>
        ) : (
          <p className="rounded-xl bg-dtsc-page px-3 py-2 text-sm font-semibold text-dtsc-muted">Aucun collaborateur actif disponible.</p>
        )}
      </div>
      <span className="text-xs font-semibold text-dtsc-muted">Cochez les collaborateurs concernés par ce workflow.</span>
    </div>
  );
}
