"use client";

import { consoleStatusTone } from "@/components/admin/console-status-tone";
import { EmptyState } from "@/components/workspace/empty-state";
import { useConsoleCopy } from "@/components/admin/use-console-copy";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Building2, CreditCard, Edit3, Layers3, ShieldCheck, Trash2 } from "lucide-react";
import { useAppLocale } from "@/components/i18n/locale-provider";
import { RetailSectorPacksPanel } from "@/components/admin/retail-sector-packs-panel";
import { ConsolePrimaryAction } from "@/components/admin/console-primary-action";
import { ConsoleRecord } from "@/components/admin/console-record";
import { BusinessList, BusinessListItem } from "@/components/workspace/business-list";
import { HeaderActionLabel } from "@/components/workspace/header-action-label";
import { StatusBadge } from "@/components/workspace/status-badge";
import { ActionMenu, type ActionMenuItem } from "@/components/ui/action-menu";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { ConsoleUserPicker } from "./console-user-picker";
import { ReferenceCombobox } from "@/components/ui/reference-combobox";
import { awaitsApproval, consoleFetch } from "@/lib/client-console-fetch";
import { notifyToast, type ToastTone } from "@/lib/client-toast";
import { translateClientOrganizations, type ClientOrganizationsLocale } from "@/lib/console/client-organizations-i18n";

type ClientOrganization = {
  id: string;
  name: string;
  slug: string | null;
  status: string;
  industry: string | null;
  sectorId: string | null;
  sectorCode: string | null;
  businessSector?: { labelFr: string; labelEn: string; icon: string | null; color: string | null } | null;
  country: string | null;
  city: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  timezone: string | null;
  notes: string | null;
  members: Array<{ id: string; role: string; status: string; user: { id: string; name: string; email: string } }>;
  subscriptions: Array<{
    id: string;
    status: string;
    startedAt: string | null;
    expiresAt: string | null;
    trialEndsAt: string | null;
    plan: { id: string; name: string; slug: string };
  }>;
};

type AdminUserOption = { id: string; name: string; email: string };
type PlanOption = { id: string; name: string; slug: string };
type BusinessSectorOption = {
  id: string;
  code: string;
  labelFr: string;
  labelEn: string;
  descriptionFr: string | null;
  descriptionEn: string | null;
  icon: string | null;
  color: string | null;
};
type BusinessSubtypeOption = {
  code: string;
  labelFr: string;
  labelEn: string;
  descriptionFr: string;
  descriptionEn: string;
};
type TemplatePreview = {
  sector: { id: string; code: string; labelFr: string; labelEn: string; descriptionFr: string | null };
  businessSubtype?: BusinessSubtypeOption | null;
  modules: Array<{ code: string; labelFr: string; category: string; isCore: boolean }>;
  positions: Array<{ code: string; labelFr: string; isKeyPosition: boolean }>;
  departments: Array<{ code: string; labelFr: string }>;
  activityBlocks: Array<{ code: string; labelFr: string; targetModuleCode: string | null }>;
};
type SectorTemplateApiBody = {
  preview?: TemplatePreview;
  businessSubtypes?: BusinessSubtypeOption[];
};
type OrganizationUpdateBody = {
  message?: string;
  error?: string;
  reasonCode?: string;
  field?: string | null;
  adminInvitationNotificationCreated?: boolean;
};
type OrganizationUpdateResult = { ok: boolean; message: string; /** Sent to a second person: nothing has changed yet. */ waiting?: boolean };

const ADMIN_ROLES = new Set(["ADMIN_ENTREPRISE", "ADMIN_ENTERPRISE", "OWNER"]);

export function ClientOrganizationsPanel({
  canManage, canBill, organizations,
  plans,
  sectors,
}: {
  canManage: boolean; canBill: boolean; organizations: ClientOrganization[];
  plans: PlanOption[];
  sectors: BusinessSectorOption[];
}) {
  const { tr, trStatus } = useConsoleCopy();
  const router = useRouter();
  const appLocale = useAppLocale();
  const locale: ClientOrganizationsLocale = appLocale === "en" ? "en" : "fr";
  const [creating, setCreating] = useState(false);
  const [selectedSectorId, setSelectedSectorId] = useState("");
  const [selectedBusinessSubtypeCode, setSelectedBusinessSubtypeCode] = useState("");
  const [businessSubtypeOptions, setBusinessSubtypeOptions] = useState<BusinessSubtypeOption[]>([]);
  const [sectorQuery, setSectorQuery] = useState("");
  const [templatePreview, setTemplatePreview] = useState<TemplatePreview | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [createAdminUserId, setCreateAdminUserId] = useState("");
  const [createAdminReason, setCreateAdminReason] = useState("");
  const [editingOrganization, setEditingOrganization] = useState<ClientOrganization | null>(null);
  const [subscriptionOrganization, setSubscriptionOrganization] = useState<ClientOrganization | null>(null);
  const [retailOrganization, setRetailOrganization] = useState<ClientOrganization | null>(null);
  const [organizationToDelete, setOrganizationToDelete] = useState<ClientOrganization | null>(null);
  const [transition, setTransition] = useState<{ organization: ClientOrganization; status: string } | null>(null);
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [selectedAdmin, setSelectedAdmin] = useState<AdminUserOption>();
  const selectedSector = useMemo(() => sectors.find((sector) => sector.id === selectedSectorId) || null, [sectors, selectedSectorId]);
  const filteredSectors = useMemo(() => {
    const query = sectorQuery.trim().toLowerCase();
    if (!query) {
      return sectors;
    }
    return sectors.filter((sector) => `${sector.labelFr} ${sector.labelEn} ${sector.code}`.toLowerCase().includes(query));
  }, [sectorQuery, sectors]);
  const t = (key: Parameters<typeof translateClientOrganizations>[1], values?: Record<string, string>) => translateClientOrganizations(locale, key, values);
  const feedback = (description: string, tone: ToastTone) => notifyToast({ description, tone });

  useEffect(() => {
    let cancelled = false;
    if (!selectedSectorId) {
      setTemplatePreview(null);
      setBusinessSubtypeOptions([]);
      return;
    }
    const params = new URLSearchParams({ sectorId: selectedSectorId });
    if (selectedBusinessSubtypeCode) {
      params.set("businessSubtypeCode", selectedBusinessSubtypeCode);
    }
    fetch(`/api/admin/sector-templates?${params.toString()}`)
      .then((response) => response.ok ? response.json() : null)
      .then((body: SectorTemplateApiBody | null) => {
        if (cancelled) return;
        const nextOptions = body?.businessSubtypes || [];
        setBusinessSubtypeOptions(nextOptions);
        setTemplatePreview(body?.preview || null);
        if (selectedBusinessSubtypeCode && !nextOptions.some((option) => option.code === selectedBusinessSubtypeCode)) {
          setSelectedBusinessSubtypeCode("");
        }
      })
      .catch(() => {
        if (!cancelled) {
          setTemplatePreview(null);
          setBusinessSubtypeOptions([]);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [selectedBusinessSubtypeCode, selectedSectorId]);

  function resetCreateAdminInvitation() {
    setCreateAdminUserId("");
    setCreateAdminReason("");
  }

  function resetCreateClassification() {
    setSelectedSectorId("");
    setSelectedBusinessSubtypeCode("");
    setBusinessSubtypeOptions([]);
    setSectorQuery("");
    setTemplatePreview(null);
  }

  function closeCreateDialog() {
    if (creating) return;
    setCreateOpen(false);
    resetCreateAdminInvitation();
    resetCreateClassification();
  }

  async function createOrganization(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (creating) return;
    const formElement = event.currentTarget;
    const payload = Object.fromEntries(new FormData(formElement).entries()) as Record<string, string>;
    const companyName = String(payload.name || "").trim();

    if (createAdminUserId) {
      const normalizedReason = createAdminReason.trim();
      if (normalizedReason.length < 3) {
        feedback(t("adminReasonRequired"), "error");
        return;
      }
      payload.adminUserId = createAdminUserId;
      payload.adminReason = normalizedReason;
    } else {
      delete payload.adminUserId;
      delete payload.adminReason;
    }
    if (!selectedBusinessSubtypeCode) {
      delete payload.businessSubtypeCode;
    }
    setCreating(true);
    try {
      const response = await fetch("/api/admin/client-organizations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = (await response.json().catch(() => null)) as OrganizationUpdateBody | null;
      if (!response.ok) {
        feedback(resolveUpdateError(body, response.status) || t("companyCreationFailed", { company: companyName }), "error");
        return;
      }
      const hasAdmin = Boolean(createAdminUserId);
      const values = { company: companyName, admin: selectedAdmin ? `${selectedAdmin.name} (${selectedAdmin.email})` : "" };
      const notificationMissing = hasAdmin && !body?.adminInvitationNotificationCreated;
      feedback(notificationMissing ? t("companyCreatedNotificationPending", values) : hasAdmin ? t("companyCreatedWithAdmin", values) : t("companyCreated", values), notificationMissing ? "warning" : "success");
      formElement.reset();
      setCreateOpen(false);
      resetCreateAdminInvitation();
      resetCreateClassification();
      router.refresh();
    } catch {
      feedback(t("companyCreationNetworkFailed", { company: companyName }), "error");
    } finally {
      setCreating(false);
    }
  }

  function resolveUpdateError(body: OrganizationUpdateBody | null, responseStatus: number) {
    if (body?.reasonCode === "ADMIN_ALREADY_ACTIVE") return t("adminAlreadyActive");
    if (body?.reasonCode === "ADMIN_INVITATION_ALREADY_PENDING") return t("adminInvitationAlreadyPending");
    if (body?.reasonCode === "ADMIN_TARGET_PRIVILEGED") return t("adminTargetPrivileged");
    if (body?.reasonCode === "VALIDATION_ERROR" && (body.field === "reason" || body.field === "adminReason")) return t("adminReasonRequired");
    if (
      body?.reasonCode === "BUSINESS_SUBTYPE_INVALID_OR_SECTOR_MISMATCH" ||
      body?.reasonCode === "RETAIL_BUSINESS_SUBTYPE_INVALID" ||
      body?.reasonCode === "RETAIL_BUSINESS_SUBTYPE_SECTOR_MISMATCH"
    ) return body.message || t("invalidForm");
    if (body?.reasonCode === "VALIDATION_ERROR" || body?.error === "Invalid payload" || responseStatus === 400) return body?.message || t("invalidForm");
    return body?.message || t("actionImpossible");
  }

  async function requestOrganizationUpdate(organizationId: string, payload: Record<string, string>): Promise<OrganizationUpdateResult> {
    const response = await consoleFetch(`/api/admin/client-organizations/${organizationId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }).catch(() => null);
    if (!response) return { ok: false, message: tr("Connexion interrompue. Réessayez.") };
    const body = (await response.json().catch(() => null)) as OrganizationUpdateBody | null;
    if (awaitsApproval(response)) return { ok: true, waiting: true, message: "" };
    return response.ok
      ? { ok: true, message: t("actionSaved") }
      : { ok: false, message: resolveUpdateError(body, response.status) };
  }

  async function updateOrganization(organizationId: string, payload: Record<string, string>) {
    const result = await requestOrganizationUpdate(organizationId, payload);
    if (!result.waiting) feedback(result.message, result.ok ? "success" : "error");
    if (result.ok) {
      router.refresh();
    }
    return result.ok;
  }

  async function inviteOrganizationAdmin(organizationId: string, userId: string, reason: string) {
    const normalizedReason = reason.trim();
    if (!userId || normalizedReason.length < 3) {
      feedback(t("adminReasonRequired"), "error");
      return false;
    }
    const result = await requestOrganizationUpdate(organizationId, {
      action: "grant_admin",
      userId,
      reason: normalizedReason,
    });
    feedback(result.ok ? t("adminInvitationSent") : result.message, result.ok ? "success" : "error");
    if (result.ok) {
      setEditingOrganization(null);
      router.refresh();
    }
    return result.ok;
  }

  async function submitOrganizationEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editingOrganization) {
      return;
    }
    const payload = Object.fromEntries(new FormData(event.currentTarget).entries()) as Record<string, string>;
    delete payload.userId;
    delete payload.status;

    const organizationResult = await requestOrganizationUpdate(editingOrganization.id, { ...payload, action: "update" });
    if (!organizationResult.ok) {
      feedback(organizationResult.message, "error");
      return;
    }


    feedback(t("companyUpdated"), "success");
    setEditingOrganization(null);
    router.refresh();
  }

  async function submitSubscriptionEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!subscriptionOrganization) {
      return;
    }
    const payload = Object.fromEntries(new FormData(event.currentTarget).entries()) as Record<string, string>;
    const saved = await updateOrganization(subscriptionOrganization.id, { ...payload, action: "update_subscription", expectedSubscriptionId: subscriptionOrganization.subscriptions[0]?.id || "" });
    if (saved) {
      setSubscriptionOrganization(null);
    }
  }

  async function confirmDeleteOrganization() {
    if (!organizationToDelete) {
      return;
    }
    const deleted = await updateOrganization(organizationToDelete.id, {
      action: "soft_delete",
      reason: reason.trim(),
    });
    if (deleted) {
      setOrganizationToDelete(null);
    }
  }

  const sectorOf = (organization: ClientOrganization) => (locale === "en" ? organization.businessSector?.labelEn : organization.businessSector?.labelFr) || organization.industry;
  const adminNames = (organization: ClientOrganization, status: string) => organization.members.filter((member) => ADMIN_ROLES.has(member.role) && member.status === status).map((member) => member.user.name).join(", ");
  const activeAdmins = (organization: ClientOrganization) => adminNames(organization, "ACTIVE");
  const askTransition = (organization: ClientOrganization, status: string) => { setReason(""); setTransition({ organization, status }); };
  const organizationActions = (organization: ClientOrganization): ActionMenuItem[] => [
    { key: "edit", label: tr("Modifier l'entreprise"), icon: Edit3, onSelect: () => setEditingOrganization(organization) },
    ...(canBill ? [{ key: "subscription", label: tr("Gérer l'abonnement"), icon: CreditCard, onSelect: () => setSubscriptionOrganization(organization) }] : []),
    ...(organization.sectorCode === "COMMERCE_RETAIL" ? [{ key: "retail-packs", label: locale === "en" ? "Retail extensions" : "Modules spécialisés RETAIL", icon: Layers3, onSelect: () => setRetailOrganization(organization) }] : []),
    ...(organization.sectorId ? [{ key: "apply-template", label: tr("Appliquer le modèle sectoriel"), icon: Layers3, onSelect: () => { void updateOrganization(organization.id, { action: "apply_sector_template", sectorId: organization.sectorId || "" }); } }] : []),
    { key: "activate", label: tr("Activer"), icon: ShieldCheck, disabled: organization.status === "ACTIVE", onSelect: () => askTransition(organization, "ACTIVE") },
    { key: "suspend", label: tr("Suspendre"), icon: ShieldCheck, disabled: organization.status === "SUSPENDED", onSelect: () => askTransition(organization, "SUSPENDED") },
    { key: "archive", label: tr("Archiver"), icon: ShieldCheck, destructive: true, separatorBefore: true, disabled: organization.status === "ARCHIVED", onSelect: () => askTransition(organization, "ARCHIVED") },
    { key: "delete", label: tr("Supprimer"), icon: Trash2, destructive: true, onSelect: () => { setReason(""); setOrganizationToDelete(organization); } },
  ];
  const [openedId, setOpenedId] = useState<string | null>(null);
  const [closeRecord] = useState(() => () => setOpenedId(null));
  const opened = organizations.find((organization) => organization.id === openedId);

  return (
    <section className="min-w-0 space-y-3">
      {canManage && <>
      <ConsolePrimaryAction>
        <Button type="button" aria-label={tr("Créer une entreprise")} onClick={() => { resetCreateAdminInvitation(); resetCreateClassification(); setCreateOpen(true); }}>
          <Building2 aria-hidden="true" /><HeaderActionLabel label={tr("Créer une entreprise")} />
        </Button>
      </ConsolePrimaryAction>

      <Dialog open={createOpen} title={tr("Créer une entreprise cliente")} description={tr("DTSC crée l'espace client, sélectionne le secteur et peut appliquer un modèle sectoriel sans accéder aux données privées futures.")} onClose={closeCreateDialog} className="h-[92dvh] max-w-6xl">
      <form onSubmit={createOrganization} className="grid min-w-0 max-w-full gap-4 md:grid-cols-2 xl:grid-cols-3">
        <FormField label={tr("Nom de l'entreprise")} hint={tr("Nom officiel ou commercial qui apparaîtra dans le sélecteur d'espace.")}>
          <Input name="name" placeholder={tr("Nom de l'entreprise")} required />
        </FormField>
        <FormField label={tr("Slug")} hint={tr("Identifiant court en minuscules, utilisé pour les URLs et références.")}>
          <Input name="slug" placeholder={tr("slug-entreprise")} pattern="[a-z0-9]+(-[a-z0-9]+)*" />
        </FormField>
        <FormField label={tr("Secteur d'activité")} hint={tr("Choisissez un secteur pour prévisualiser et appliquer le template adapté.")} className="md:col-span-2 xl:col-span-1">
          <div className="relative min-w-0 max-w-full">
            <input type="hidden" name="sectorId" value={selectedSectorId} />
            <Input
              value={sectorQuery}
              onChange={(event) => {
                setSectorQuery(event.currentTarget.value);
                setSelectedSectorId("");
                setSelectedBusinessSubtypeCode("");
                setBusinessSubtypeOptions([]);
              }}
              placeholder={tr("Choisir un secteur d'activité")}
              aria-label={tr("Secteur d'activité")}
            />
            {filteredSectors.length > 0 && (
              <div className="mt-2 max-h-56 max-w-full overflow-y-auto rounded-2xl border border-dtsc-border bg-[color-mix(in_srgb,var(--dtsc-surface)_88%,transparent)] p-2 shadow-[0_18px_55px_rgba(0,23,54,0.14)] backdrop-blur-xl">
                {filteredSectors.map((sector) => {
                  const active = selectedSectorId === sector.id;
                  return (
                    <button
                      key={sector.id}
                      type="button"
                      onClick={() => {
                        setSelectedSectorId(sector.id);
                        setSectorQuery(locale === "en" ? sector.labelEn : sector.labelFr);
                        setSelectedBusinessSubtypeCode("");
                        setBusinessSubtypeOptions([]);
                      }}
                      className={`flex w-full min-w-0 items-start gap-3 rounded-xl px-3 py-2 text-left transition ${active ? "bg-cyan-400/18 text-cyan-700 dark:text-cyan-300" : "text-dtsc-ink hover:bg-dtsc-soft"}`}
                    >
                      <span className="mt-0.5 h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: sector.color || "#22d3ee" }} />
                      <span className="min-w-0">
                        <span className="block break-words text-sm font-black">{locale === "en" ? sector.labelEn : sector.labelFr}</span>
                        <span className="line-clamp-2 break-words text-xs font-semibold text-dtsc-muted">{locale === "en" ? sector.descriptionEn || sector.labelFr : sector.descriptionFr || sector.labelEn}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </FormField>

        {businessSubtypeOptions.length > 0 ? (
          <section className="grid min-w-0 gap-3 rounded-2xl border border-cyan-300/30 bg-cyan-400/10 p-4 md:col-span-2 xl:col-span-3">
            <FormField label={t("businessSubtypeLabel")} hint={t("businessSubtypeHint")}>
              <ReferenceCombobox
                key={`business-subtype-${selectedSectorId}`}
                name="businessSubtypeCode"
                options={businessSubtypeOptions.map((subtype) => ({ id: subtype.code, label: locale === "en" ? subtype.labelEn : subtype.labelFr }))}
                allowCustom={false}
                emptyLabel={selectedSector
                  ? `${t("businessSubtypeEmpty")} · ${locale === "en" ? selectedSector.labelEn : selectedSector.labelFr}`
                  : t("businessSubtypeEmpty")}
                onValueChange={setSelectedBusinessSubtypeCode}
              />
            </FormField>
            <p className="text-sm font-semibold leading-6 text-dtsc-muted">
              {selectedBusinessSubtypeCode ? t("businessSubtypeSelectedHint") : t("businessSubtypeGeneralHint")}
            </p>
          </section>
        ) : null}

        <FormField label={tr("Pays")} hint={tr("Pays principal de l'entreprise.")}><Input name="country" placeholder={tr("Pays")} /></FormField>
        <FormField label={tr("Ville")} hint={tr("Ville ou zone principale.")}><Input name="city" placeholder={tr("Ville")} /></FormField>
        <FormField label={tr("Email principal")} hint={tr("Adresse administrative de contact.")}><Input name="email" type="email" placeholder={tr("Email principal")} /></FormField>
        <FormField label={tr("Téléphone")} hint={tr("Numéro administratif de contact.")}><Input name="phone" placeholder={tr("Téléphone")} /></FormField>
        <FormField label={tr("Adresse")} hint={tr("Adresse physique ou administrative.")}><Input name="address" placeholder={tr("Adresse")} /></FormField>
        <FormField label={tr("Statut")} hint={tr("État administratif de l'espace client.")}>
          <select name="status" defaultValue="DRAFT" className="h-11 w-full min-w-0 max-w-full rounded-xl border border-dtsc-border bg-dtsc-surface px-3 text-sm font-semibold text-dtsc-ink">
            <option value="DRAFT">{tr("Brouillon")}</option>
            <option value="ACTIVE">{tr("Actif")}</option>
            <option value="SUSPENDED">{tr("Suspendu")}</option>
            <option value="ARCHIVED">{tr("Archivé")}</option>
          </select>
        </FormField>

        <section className="grid min-w-0 max-w-full grid-cols-[minmax(0,1fr)] gap-4 rounded-2xl border border-cyan-300/30 bg-cyan-400/10 p-4 md:col-span-2 xl:col-span-3">
          <FormField label={t("createAdminLabel")} hint={t("createAdminHint")}>
            {createOpen && <ConsoleUserPicker name="adminUserId" onChange={user => {
              setSelectedAdmin(user);
              setCreateAdminUserId(user?.id || "");
              setCreateAdminReason("");
            }} />}
          </FormField>
          {createAdminUserId ? (
            <>
              <FormField label={t("reasonLabel")} hint={t("reasonHint")} required>
                <textarea
                  name="adminReason"
                  value={createAdminReason}
                  onChange={(event) => setCreateAdminReason(event.currentTarget.value)}
                  placeholder={t("reasonPlaceholder")}
                  aria-label={t("reasonLabel")}
                  aria-required="true"
                  required
                  minLength={3}
                  maxLength={500}
                  className="min-h-28 w-full min-w-0 max-w-full rounded-xl border border-dtsc-border bg-dtsc-surface px-3 py-2 text-sm text-dtsc-ink outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus"
                />
              </FormField>
              <p className="min-w-0 break-words text-sm leading-6 text-dtsc-muted">{t("acceptanceHint")}</p>
            </>
          ) : null}
        </section>

        <FormField label={tr("Plan initial")} hint={tr("Plan d'abonnement à rattacher maintenant ou plus tard.")}>
          <select name="planId" className="h-11 w-full min-w-0 max-w-full rounded-xl border border-dtsc-border bg-dtsc-surface px-3 text-sm font-semibold text-dtsc-ink">
            <option value="">{tr("Plan à lier plus tard")}</option>
            {plans.map((plan) => (
              <option key={plan.id} value={plan.id}>{plan.name}</option>
            ))}
          </select>
        </FormField>
        <FormField label={tr("Notes internes DTSC")} hint={tr("Notes administratives visibles uniquement côté DTSC.")} className="xl:col-span-3">
          <textarea name="notes" placeholder={tr("Notes internes DTSC")} className="min-h-24 w-full min-w-0 max-w-full rounded-xl border border-dtsc-border bg-dtsc-surface px-3 py-2 text-sm text-dtsc-ink" />
        </FormField>
        {templatePreview && (
          <div className="min-w-0 max-w-full rounded-2xl border border-cyan-300/30 bg-cyan-400/10 p-4 xl:col-span-3">
            <div className="flex min-w-0 flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-black uppercase tracking-[0.16em] text-cyan-700 dark:text-cyan-300">{tr("Aperçu du modèle sectoriel")}</p>
                <h3 className="mt-1 break-words text-lg font-black text-dtsc-ink">
                  {locale === "en" ? templatePreview.sector.labelEn : templatePreview.sector.labelFr}
                  {templatePreview.businessSubtype ? ` · ${locale === "en" ? templatePreview.businessSubtype.labelEn : templatePreview.businessSubtype.labelFr}` : ""}
                </h3>
                <p className="mt-1 max-w-3xl break-words text-sm text-dtsc-muted">
                  {locale === "en"
                    ? templatePreview.businessSubtype?.descriptionEn || templatePreview.sector.descriptionFr
                    : templatePreview.businessSubtype?.descriptionFr || templatePreview.sector.descriptionFr}
                </p>
              </div>
              <label className="flex items-center gap-2 rounded-xl border border-dtsc-border bg-dtsc-surface px-3 py-2 text-xs font-black text-dtsc-ink">
                <input type="checkbox" name="applySectorTemplate" value="true" className="h-4 w-4 accent-cyan-500" />
                {tr("Appliquer après création")}
              </label>
            </div>
            <div className="mt-4 grid min-w-0 gap-3 md:grid-cols-4">
              <PreviewColumn title={tr("Modules")} items={templatePreview.modules.slice(0, 8).map((item) => item.labelFr)} moreCount={Math.max(0, templatePreview.modules.length - 8)} />
              <PreviewColumn title={tr("Postes")} items={templatePreview.positions.slice(0, 6).map((item) => item.labelFr)} moreCount={Math.max(0, templatePreview.positions.length - 6)} />
              <PreviewColumn title={tr("Départements")} items={templatePreview.departments.slice(0, 5).map((item) => item.labelFr)} moreCount={Math.max(0, templatePreview.departments.length - 5)} />
              <PreviewColumn title={tr("Activités")} items={templatePreview.activityBlocks.slice(0, 6).map((item) => item.labelFr)} moreCount={Math.max(0, templatePreview.activityBlocks.length - 6)} />
            </div>
          </div>
        )}
        <div className="flex min-w-0 justify-end xl:col-span-3" data-responsive-actions>
          <Button disabled={creating || (Boolean(createAdminUserId) && createAdminReason.trim().length < 3)} className="w-full rounded-xl bg-dtsc-action text-dtsc-action-text hover:bg-dtsc-action-hover sm:w-auto">
            <Building2 className="h-4 w-4" />
            {creating ? t("creatingCompany") : tr("Créer l’entreprise cliente")}
          </Button>
        </div>
      </form>
      </Dialog>


      </>}
      {organizations.length ? (
        <BusinessList ariaLabel={tr("Entreprises clientes")}>
          {organizations.map((organization) => (
            <BusinessListItem
              key={organization.id}
              title={organization.name}
              status={<StatusBadge tone={consoleStatusTone(organization.status)}>{trStatus(organization.status)}</StatusBadge>}
              meta={[organization.subscriptions[0]?.plan.name || tr("Aucun plan actif"), sectorOf(organization), organization.city].filter(Boolean).join(" · ")}
              description={activeAdmins(organization) ? undefined : <span className="text-dtsc-warning">{tr("Aucun administrateur actif")}</span>}
              onOpen={() => setOpenedId(organization.id)}
              openLabel={tr("Ouvrir {0}", [organization.name])}
              actions={canManage ? <ActionMenu label={tr("Actions sur {0}", [organization.name])} items={organizationActions(organization)} /> : undefined}
            />
          ))}
        </BusinessList>
      ) : <EmptyState compact title={tr("Aucune entreprise cliente trouvée.")} />}
      <p className="text-meta text-dtsc-muted">{tr("DTSC gère l'abonnement et l'activation de l'espace client, mais ne peut pas accéder aux données internes privées de cette entreprise.")}</p>
      <ConsoleRecord
        open={Boolean(opened)}
        title={opened?.name || ""}
        subtitle={tr("Entreprise cliente")}
        onClose={closeRecord}
        status={opened ? <StatusBadge tone={consoleStatusTone(opened.status)}>{trStatus(opened.status)}</StatusBadge> : null}
        actions={opened && canManage ? <ActionMenu label={tr("Actions sur {0}", [opened.name])} items={organizationActions(opened)} orientation="horizontal" /> : undefined}
        facts={opened ? [
          { label: tr("Offre"), value: opened.subscriptions[0]?.plan.name || tr("Aucun plan actif") },
          { label: tr("Secteur"), value: sectorOf(opened) || tr("Non défini") },
          { label: t("currentAdmin"), value: activeAdmins(opened) || t("noActiveAdmin") },
          { label: t("pendingInvitation"), value: adminNames(opened, "INVITED") || "—" },
          { label: tr("Email"), value: opened.email || "—" },
          { label: tr("Téléphone"), value: opened.phone || "—" },
          { label: tr("Adresse"), value: [opened.address, opened.city, opened.country].filter(Boolean).join(", ") || "—" },
          { label: tr("Membres"), value: String(opened.members.filter((member) => member.status === "ACTIVE").length) },
        ] : []}
      />
      <Dialog open={Boolean(transition)} title={transition?.organization.name || ""} onClose={() => setTransition(null)}>
        <form className="space-y-4" onSubmit={async event => {
          event.preventDefault();
          if (!transition || saving || reason.trim().length < 3) return;
          setSaving(true);
          try {
            if (await updateOrganization(transition.organization.id, { action: "set_status", status: transition.status, expectedStatus: transition.organization.status, reason: reason.trim() })) setTransition(null);
          } finally { setSaving(false); }
        }}>
          <p>{transition ? `${trStatus(transition.organization.status)} → ${trStatus(transition.status)}` : null}</p>
          <label className="grid gap-2">{locale === "en" ? "Reason" : "Motif de la décision"}
            <textarea required maxLength={500} value={reason} onChange={event => setReason(event.target.value)} className="rounded-lg border border-dtsc-border bg-dtsc-page p-3" />
          </label>
          <Button disabled={saving || reason.trim().length < 3}>{locale === "en" ? "Confirm" : "Confirmer"}</Button>
        </form>
      </Dialog>
      <OrganizationEditDialog
        organization={editingOrganization}
        sectors={sectors}
        locale={locale}
        onClose={() => setEditingOrganization(null)}
        onSubmit={submitOrganizationEdit}
        onInviteAdmin={inviteOrganizationAdmin}
      />
      <SubscriptionDialog
        organization={subscriptionOrganization}
        plans={plans}
        onClose={() => setSubscriptionOrganization(null)}
        onSubmit={submitSubscriptionEdit}
      />
      {retailOrganization ? <RetailSectorPacksPanel
        key={retailOrganization.id}
        organizationId={retailOrganization.id} organizationName={retailOrganization.name}
        locale={locale} onClose={() => setRetailOrganization(null)}
        onChanged={() => router.refresh()}
      /> : null}
      <Dialog
        open={Boolean(organizationToDelete)}
        title={tr("Supprimer l'entreprise")}
        description={organizationToDelete?.name}
        onClose={() => setOrganizationToDelete(null)}
        className="max-w-lg"
        footer={
          <>
            <Button type="button" variant="outline" onClick={() => setOrganizationToDelete(null)} className="rounded-xl">
              {tr("Annuler")}
            </Button>
            <Button type="button" disabled={saving || reason.trim().length < 3} onClick={() => { setSaving(true); void confirmDeleteOrganization().finally(() => setSaving(false)); }} className="rounded-xl bg-red-600 text-white hover:bg-red-700">
              {tr("Supprimer")}
            </Button>
          </>
        }
      >
        <textarea aria-label={tr("Motif")} placeholder={tr("Motif obligatoire")} value={reason} onChange={e => setReason(e.target.value)} maxLength={500} className="mb-3 w-full rounded-lg border border-dtsc-border bg-dtsc-page p-3" />
        <p className="rounded-2xl border border-red-300 bg-red-50 p-4 text-sm font-semibold leading-6 text-red-800 dark:bg-red-950/30 dark:text-red-200">
          {tr("Cette action archive l'entreprise, la retire des listes actives et annule ses abonnements actifs. Les données internes ne sont pas supprimées brutalement afin de préserver l'audit et la traçabilité.")}
        </p>
      </Dialog>
    </section>
  );
}

function formatDateInput(value: string | null | undefined) {
  if (!value) {
    return "";
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  return date.toISOString().slice(0, 10);
}

function OrganizationEditDialog({
  organization,
  sectors,
  locale,
  onClose,
  onSubmit,
  onInviteAdmin,
}: {
  organization: ClientOrganization | null;
  sectors: BusinessSectorOption[];
  locale: ClientOrganizationsLocale;
  onClose: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onInviteAdmin: (organizationId: string, userId: string, reason: string) => Promise<boolean>;
}) {
  const { tr } = useConsoleCopy();
  const [selectedAdminUserId, setSelectedAdminUserId] = useState("");
  const [adminReason, setAdminReason] = useState("");
  const [isInvitingAdmin, setIsInvitingAdmin] = useState(false);
  const t = (key: Parameters<typeof translateClientOrganizations>[1]) => translateClientOrganizations(locale, key);

  useEffect(() => {
    setSelectedAdminUserId("");
    setAdminReason("");
    setIsInvitingAdmin(false);
  }, [organization?.id]);

  if (!organization) {
    return null;
  }

  const organizationId = organization.id;
  const activeAdmins = organization.members.filter((member) => ADMIN_ROLES.has(member.role) && member.status === "ACTIVE");
  const pendingAdmins = organization.members.filter((member) => ADMIN_ROLES.has(member.role) && member.status === "INVITED");
  const unavailableAdminIds = new Set([...activeAdmins, ...pendingAdmins].map((member) => member.user.id));
  async function handleAdminInvitation() {
    if (!selectedAdminUserId || adminReason.trim().length < 3) {
      return;
    }
    setIsInvitingAdmin(true);
    try {
      await onInviteAdmin(organizationId, selectedAdminUserId, adminReason);
    } finally {
      setIsInvitingAdmin(false);
    }
  }

  return (
    <Dialog open title={tr("Modifier l'entreprise")} description={organization.name} onClose={onClose} className="h-[92dvh] max-w-6xl">
      <form onSubmit={onSubmit} className="grid min-w-0 max-w-full gap-4 md:grid-cols-2">
        <FormField label={tr("Nom de l'entreprise")} hint={tr("Nom affiché dans l'espace client.")}><Input name="name" defaultValue={organization.name} placeholder={tr("Nom de l'entreprise")} required /></FormField>
        <FormField label={tr("Slug")} hint={tr("Identifiant URL en minuscules.")}><Input name="slug" defaultValue={organization.slug || ""} placeholder={tr("slug-entreprise")} pattern="[a-z0-9]+(-[a-z0-9]+)*" /></FormField>
        <FormField label={tr("Secteur normalisé")} hint={tr("Sélectionnez un secteur pour adapter les modules.")}>
          <select name="sectorId" defaultValue={organization.sectorId || ""} className="h-11 w-full min-w-0 max-w-full rounded-xl border border-dtsc-border bg-dtsc-surface px-3 text-sm font-semibold text-dtsc-ink">
            <option value="">{tr("Conserver le secteur actuel")}</option>
            {sectors.map((sector) => (
              <option key={sector.id} value={sector.id}>{locale === "en" ? sector.labelEn : sector.labelFr}</option>
            ))}
          </select>
        </FormField>
        <FormField label={tr("Secteur libre")} hint={tr("Complément métier administratif si nécessaire.")}><Input name="industry" defaultValue={organization.industry || ""} placeholder={tr("Secteur libre / industrie")} /></FormField>
        <FormField label={tr("Pays")} hint={tr("Pays principal.")}><Input name="country" defaultValue={organization.country || ""} placeholder={tr("Pays")} /></FormField>
        <FormField label={tr("Ville")} hint={tr("Ville ou zone principale.")}><Input name="city" defaultValue={organization.city || ""} placeholder={tr("Ville")} /></FormField>
        <FormField label={tr("Email principal")} hint={tr("Email administratif de l'entreprise.")}><Input name="email" type="email" defaultValue={organization.email || ""} placeholder={tr("Email principal")} /></FormField>
        <FormField label={tr("Téléphone")} hint={tr("Numéro administratif de l'entreprise.")}><Input name="phone" defaultValue={organization.phone || ""} placeholder={tr("Téléphone")} /></FormField>
        <FormField label={tr("Adresse")} hint={tr("Adresse administrative ou physique.")}><Input name="address" defaultValue={organization.address || ""} placeholder={tr("Adresse")} /></FormField>
        <FormField label={tr("Fuseau horaire")} hint={tr("Fuseau utilisé pour dates, réunions et notifications.")}><Input name="timezone" defaultValue={organization.timezone || "Africa/Kinshasa"} placeholder={tr("Fuseau horaire")} /></FormField>

        <section className="grid min-w-0 max-w-full grid-cols-[minmax(0,1fr)] gap-4 rounded-2xl border border-cyan-300/30 bg-cyan-400/10 p-4 md:col-span-2">
          <div className="min-w-0">
            <p className="break-words text-sm font-black text-dtsc-ink">{t("currentAdmin")}: {activeAdmins.map((member) => member.user.name).join(", ") || t("noActiveAdmin")}</p>
            {pendingAdmins.length > 0 ? (
              <p className="mt-1 break-words text-sm font-semibold text-amber-700 dark:text-amber-300">{t("pendingInvitation")}: {pendingAdmins.map((member) => member.user.name).join(", ")}</p>
            ) : null}
          </div>
          <FormField label={t("changeAdminLabel")} hint={t("changeAdminHint")}>
            <ConsoleUserPicker key={organization.id} organizationId={organization.id} name="userId"
              exclude={unavailableAdminIds} disabled={isInvitingAdmin} onChange={user => {
                setSelectedAdminUserId(user?.id || "");
                setAdminReason("");
              }}>
              {(eligibleAdminOptions, choose) => (
                <ReferenceCombobox name="userId" options={eligibleAdminOptions} allowCustom={false}
                  disabled={isInvitingAdmin} onValueChange={choose} />
              )}
            </ConsoleUserPicker>
          </FormField>
          {selectedAdminUserId ? (
            <>
              <FormField label={t("reasonLabel")} hint={t("reasonHint")} required>
                <textarea
                  value={adminReason}
                  onChange={(event) => setAdminReason(event.currentTarget.value)}
                  placeholder={t("reasonPlaceholder")}
                  aria-label={t("reasonLabel")}
                  aria-required="true"
                  minLength={3}
                  maxLength={500}
                  disabled={isInvitingAdmin}
                  className="min-h-28 w-full min-w-0 max-w-full rounded-xl border border-dtsc-border bg-dtsc-surface px-3 py-2 text-sm text-dtsc-ink outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus disabled:opacity-60"
                />
              </FormField>
              <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center sm:justify-between" data-responsive-actions>
                <p className="min-w-0 break-words text-sm leading-6 text-dtsc-muted">{t("acceptanceHint")}</p>
                <Button
                  type="button"
                  onClick={() => void handleAdminInvitation()}
                  disabled={adminReason.trim().length < 3 || isInvitingAdmin}
                  className="w-full rounded-xl bg-dtsc-action hover:bg-dtsc-action-hover text-dtsc-action-text sm:w-auto"
                >
                  {isInvitingAdmin ? t("sendingInvitation") : t("sendInvitation")}
                </Button>
              </div>
            </>
          ) : null}
        </section>

        <FormField label={tr("Notes internes DTSC")} hint={tr("Notes administratives non visibles par l'entreprise cliente.")} className="md:col-span-2">
          <textarea name="notes" defaultValue={organization.notes || ""} placeholder={tr("Notes internes DTSC")} className="min-h-28 w-full min-w-0 max-w-full rounded-xl border border-dtsc-border bg-dtsc-surface px-3 py-2 text-sm text-dtsc-ink" />
        </FormField>
        <div className="flex flex-wrap justify-end gap-3 md:col-span-2" data-responsive-actions>
          <Button type="button" variant="outline" onClick={onClose} className="rounded-xl">{tr("Annuler")}</Button>
          <Button className="rounded-xl bg-dtsc-action text-dtsc-action-text hover:bg-dtsc-action-hover">{tr("Enregistrer")}</Button>
        </div>
      </form>
    </Dialog>
  );
}

function SubscriptionDialog({
  organization,
  plans,
  onClose,
  onSubmit,
}: {
  organization: ClientOrganization | null;
  plans: PlanOption[];
  onClose: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const { tr } = useConsoleCopy();
  const subscription = organization?.subscriptions[0];
  return (
    <Dialog open={Boolean(organization)} title={tr("Gérer l'abonnement")} description={organization?.name} onClose={onClose} className="h-[92dvh] max-w-4xl">
      {organization && (
        <form onSubmit={onSubmit} className="grid min-w-0 max-w-full gap-4 md:grid-cols-2">
          <FormField label={tr("Plan")} hint={tr("Choisissez le plan que DTSC active pour cette entreprise.")}>
            <select name="planId" defaultValue={subscription?.plan.id || ""} required className="h-11 w-full min-w-0 max-w-full rounded-xl border border-dtsc-border bg-dtsc-surface px-3 text-sm font-semibold text-dtsc-ink">
              <option value="">{tr("Choisir un plan")}</option>
              {plans.map((plan) => (
                <option key={plan.id} value={plan.id}>{plan.name}</option>
              ))}
            </select>
          </FormField>
          <FormField label={tr("Statut")} hint={tr("Contrôle l'accès aux modules dépendants de l'abonnement.")}>
            <select name="subscriptionStatus" defaultValue={subscription?.status || "ACTIVE"} className="h-11 w-full min-w-0 max-w-full rounded-xl border border-dtsc-border bg-dtsc-surface px-3 text-sm font-semibold text-dtsc-ink">
              <option value="ACTIVE">{tr("Actif")}</option>
              <option value="PENDING_PAYMENT">{tr("Paiement en attente")}</option>
              <option value="PAST_DUE">{tr("En retard")}</option>
              <option value="TRIAL">{tr("Essai")}</option>
              <option value="SUSPENDED">{tr("Suspendu")}</option>
              <option value="EXPIRED">{tr("Expiré")}</option>
              <option value="CANCELED">{tr("Annulé")}</option>
            </select>
          </FormField>
          <FormField label={tr("Date de début")} hint={tr("Début de la période active.")}><Input name="startedAt" type="date" defaultValue={formatDateInput(subscription?.startedAt)} /></FormField>
          <FormField label={tr("Date d'expiration")} hint={tr("Fin de période ou renouvellement attendu.")}><Input name="expiresAt" type="date" defaultValue={formatDateInput(subscription?.expiresAt)} /></FormField>
          <FormField label={tr("Fin d'essai")} hint={tr("Optionnel: date de fin de l'essai.")}><Input name="trialEndsAt" type="date" defaultValue={formatDateInput(subscription?.trialEndsAt)} /></FormField>
          <div className="flex flex-wrap justify-end gap-3 md:col-span-2" data-responsive-actions>
            <Button type="button" variant="outline" onClick={onClose} className="rounded-xl">{tr("Annuler")}</Button>
            <Button className="rounded-xl bg-dtsc-action text-dtsc-action-text hover:bg-dtsc-action-hover">{tr("Enregistrer l'abonnement")}</Button>
          </div>
        </form>
      )}
    </Dialog>
  );
}

function PreviewColumn({ title, items, moreCount }: { title: string; items: string[]; moreCount: number }) {
  return (
    <div className="min-w-0 max-w-full rounded-2xl border border-dtsc-border bg-dtsc-surface/70 p-3">
      <p className="break-words text-xs font-black uppercase tracking-[0.14em] text-dtsc-muted">{title}</p>
      <div className="mt-2 flex min-w-0 flex-wrap gap-1.5">
        {items.map((item) => (
          <span key={item} className="max-w-full break-words rounded-full bg-dtsc-page px-2 py-1 text-[0.68rem] font-black text-dtsc-ink">
            {item}
          </span>
        ))}
        {moreCount > 0 && <StatusBadge tone="info">+{moreCount}</StatusBadge>}
      </div>
    </div>
  );
}
