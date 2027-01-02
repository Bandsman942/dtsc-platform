"use client";

import { administratorNames, ClientOrganizationActions, type ClientOrganization } from "@/components/admin/client-organization-actions";
import { consoleStatusTone } from "@/components/admin/console-status-tone";
import { EmptyState } from "@/components/workspace/empty-state";
import { useConsoleCopy } from "@/components/admin/use-console-copy";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { Building2, ChevronDown } from "lucide-react";
import { useAppLocale } from "@/components/i18n/locale-provider";
import { ConsolePrimaryAction } from "@/components/admin/console-primary-action";
import { BusinessList, BusinessListItem } from "@/components/workspace/business-list";
import { HeaderActionLabel } from "@/components/workspace/header-action-label";
import { StatusBadge } from "@/components/workspace/status-badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { ConsoleUserPicker } from "./console-user-picker";
import { ReferenceCombobox } from "@/components/ui/reference-combobox";
import { notifyToast, type ToastTone } from "@/lib/client-toast";
import { translateClientOrganizations, type ClientOrganizationsLocale } from "@/lib/console/client-organizations-i18n";
import { clientCompanyHref } from "@/lib/console/console-routes";

type AdminUserOption = { id: string; name: string; email: string };
type PlanOption = { id: string; name: string };
type BusinessSectorOption = {
  id: string;
  code: string;
  labelFr: string;
  labelEn: string;
  descriptionFr: string | null;
  descriptionEn: string | null;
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
type OrganizationCreateBody = { message?: string; adminInvitationNotificationCreated?: boolean };

const control = "w-full min-w-0 max-w-full rounded-control border border-dtsc-border bg-dtsc-surface px-3 text-body text-dtsc-ink";
const area = "min-h-24 w-full min-w-0 max-w-full rounded-control border border-dtsc-border bg-dtsc-surface px-3 py-2 text-body text-dtsc-ink outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus";

/** The client companies. A line leads to the page of the company; the filters stay in the address, so « Entreprises » leads back to the same list. */
export function ClientOrganizationsPanel({ canManage, organizations, plans, sectors }: {
  canManage: boolean;
  organizations: ClientOrganization[];
  plans: PlanOption[];
  sectors: BusinessSectorOption[];
}) {
  const { tr, trStatus } = useConsoleCopy();
  const router = useRouter();
  const current = useSearchParams();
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
      const body = (await response.json().catch(() => null)) as OrganizationCreateBody | null;
      if (!response.ok) {
        feedback(body?.message || t("companyCreationFailed", { company: companyName }), "error");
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

  const sectorOf = (organization: ClientOrganization) => (locale === "en" ? organization.businessSector?.labelEn : organization.businessSector?.labelFr) || organization.industry;
  const labelOf = (item: { labelFr: string; labelEn: string }) => (locale === "en" ? item.labelEn : item.labelFr);

  return (
    <section className="min-w-0 space-y-3">
      {canManage && <>
      <ConsolePrimaryAction>
        <Button type="button" aria-label={tr("Créer une entreprise")} onClick={() => { resetCreateAdminInvitation(); resetCreateClassification(); setCreateOpen(true); }}>
          <Building2 aria-hidden="true" /><HeaderActionLabel label={tr("Créer une entreprise")} />
        </Button>
      </ConsolePrimaryAction>

      <Dialog open={createOpen} title={tr("Créer une entreprise cliente")} description={tr("Le nom suffit pour commencer. Le reste se complète plus tard sur la page de l’entreprise.")} onClose={closeCreateDialog} className="max-w-2xl">
      <form onSubmit={createOrganization} className="grid min-w-0 max-w-full gap-4">
        <FormField label={tr("Nom de l'entreprise")} hint={tr("Nom officiel ou commercial qui apparaîtra dans le sélecteur d'espace.")} required>
          <Input name="name" placeholder={tr("Nom de l'entreprise")} required />
        </FormField>
        <FormField label={tr("Secteur d'activité")} hint={tr("Choisissez un secteur pour prévisualiser et appliquer le template adapté.")}>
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
              <div className="mt-2 max-h-56 max-w-full overflow-y-auto rounded-group border border-dtsc-border bg-dtsc-surface p-1">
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
                      className={`flex min-h-11 w-full min-w-0 items-start gap-3 rounded-control px-3 py-2 text-left transition-colors ${active ? "bg-dtsc-selected text-dtsc-ink" : "text-dtsc-ink hover:bg-dtsc-soft"}`}
                    >
                      <span className="min-w-0">
                        <span className="block break-words text-body font-medium">{locale === "en" ? sector.labelEn : sector.labelFr}</span>
                        <span className="line-clamp-2 break-words text-meta text-dtsc-muted">{locale === "en" ? sector.descriptionEn || sector.labelFr : sector.descriptionFr || sector.labelEn}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </FormField>

        {businessSubtypeOptions.length > 0 ? (
          <FormField label={t("businessSubtypeLabel")} hint={selectedBusinessSubtypeCode ? t("businessSubtypeSelectedHint") : t("businessSubtypeGeneralHint")}>
            <ReferenceCombobox
              key={`business-subtype-${selectedSectorId}`}
              name="businessSubtypeCode"
              options={businessSubtypeOptions.map((subtype) => ({ id: subtype.code, label: labelOf(subtype) }))}
              allowCustom={false}
              emptyLabel={selectedSector ? `${t("businessSubtypeEmpty")} · ${labelOf(selectedSector)}` : t("businessSubtypeEmpty")}
              onValueChange={setSelectedBusinessSubtypeCode}
            />
          </FormField>
        ) : null}
        {templatePreview ? (
          <section className="min-w-0 rounded-group border border-dtsc-border bg-dtsc-page p-4">
            <h3 className="break-words text-body font-semibold text-dtsc-ink">{tr("Aperçu du modèle sectoriel")}</h3>
            <dl className="mt-2 grid min-w-0 gap-2 text-meta">
              <PreviewLine title={tr("Modules")} items={templatePreview.modules.map((item) => item.labelFr)} />
              <PreviewLine title={tr("Postes")} items={templatePreview.positions.map((item) => item.labelFr)} />
              <PreviewLine title={tr("Départements")} items={templatePreview.departments.map((item) => item.labelFr)} />
              <PreviewLine title={tr("Activités")} items={templatePreview.activityBlocks.map((item) => item.labelFr)} />
            </dl>
            <label className="mt-3 flex min-h-11 items-center gap-3 text-body text-dtsc-ink">
              <input type="checkbox" name="applySectorTemplate" value="true" className="size-5 shrink-0 accent-dtsc-blue" />
              {tr("Appliquer après création")}
            </label>
          </section>
        ) : null}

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
                className={area}
              />
            </FormField>
            <p className="min-w-0 break-words text-meta text-dtsc-muted">{t("acceptanceHint")}</p>
          </>
        ) : null}

        <div className="grid min-w-0 gap-4 sm:grid-cols-2">
          <FormField label={tr("Plan initial")} hint={tr("Plan d'abonnement à rattacher maintenant ou plus tard.")}>
            <select name="planId" className={`h-11 ${control}`}>
              <option value="">{tr("Plan à lier plus tard")}</option>
              {plans.map((plan) => <option key={plan.id} value={plan.id}>{plan.name}</option>)}
            </select>
          </FormField>
          <FormField label={tr("Statut")} hint={tr("État administratif de l'espace client.")}>
            <select name="status" defaultValue="DRAFT" className={`h-11 ${control}`}>
              {["DRAFT", "ACTIVE", "SUSPENDED", "ARCHIVED"].map((status) => <option key={status} value={status}>{trStatus(status)}</option>)}
            </select>
          </FormField>
        </div>

        <MoreFields title={tr("Coordonnées")}>
          <FormField label={tr("Email principal")} hint={tr("Adresse administrative de contact.")}><Input name="email" type="email" placeholder={tr("Email principal")} /></FormField>
          <FormField label={tr("Téléphone")} hint={tr("Numéro administratif de contact.")}><Input name="phone" placeholder={tr("Téléphone")} /></FormField>
          <FormField label={tr("Pays")} hint={tr("Pays principal de l'entreprise.")}><Input name="country" placeholder={tr("Pays")} /></FormField>
          <FormField label={tr("Ville")} hint={tr("Ville ou zone principale.")}><Input name="city" placeholder={tr("Ville")} /></FormField>
          <FormField label={tr("Adresse")} hint={tr("Adresse physique ou administrative.")} className="sm:col-span-2"><Input name="address" placeholder={tr("Adresse")} /></FormField>
        </MoreFields>
        <MoreFields title={tr("Note interne et adresse web")}>
          <FormField label={tr("Slug")} hint={tr("Identifiant court en minuscules, utilisé pour les URLs et références.")} className="sm:col-span-2">
            <Input name="slug" placeholder={tr("slug-entreprise")} pattern="[a-z0-9]+(-[a-z0-9]+)*" />
          </FormField>
          <FormField label={tr("Notes internes DTSC")} hint={tr("Notes administratives visibles uniquement côté DTSC.")} className="sm:col-span-2">
            <textarea name="notes" maxLength={1000} placeholder={tr("Notes internes DTSC")} className={area} />
          </FormField>
        </MoreFields>
        <div className="flex min-w-0 justify-end" data-responsive-actions>
          <Button disabled={creating || (Boolean(createAdminUserId) && createAdminReason.trim().length < 3)}>
            <Building2 aria-hidden="true" />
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
              description={administratorNames(organization, "ACTIVE") ? undefined : <span className="text-dtsc-warning">{tr("Aucun administrateur actif")}</span>}
              href={clientCompanyHref(organization.id, Object.fromEntries(current))}
              openLabel={tr("Ouvrir {0}", [organization.name])}
              actions={canManage ? <ClientOrganizationActions organization={organization} sectors={sectors} /> : undefined}
            />
          ))}
        </BusinessList>
      ) : <EmptyState compact title={tr("Aucune entreprise cliente trouvée.")} />}
      <p className="text-meta text-dtsc-muted">{tr("DTSC gère l’abonnement et l’ouverture de l’espace. Les données de l’entreprise restent à elle : DTSC n’en voit une partie que si elle l’accepte, pour quelques heures.")}</p>
    </section>
  );
}

function MoreFields({ title, children }: { title: string; children: ReactNode }) {
  return (
    <details className="group/more min-w-0 border-t border-dtsc-border">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 rounded-control text-body font-medium text-dtsc-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus [&::-webkit-details-marker]:hidden">
        {title}<ChevronDown className="size-4 shrink-0 text-dtsc-muted transition-transform group-open/more:rotate-180" aria-hidden="true" />
      </summary>
      <div className="grid min-w-0 gap-4 pb-4 pt-2 sm:grid-cols-2">{children}</div>
    </details>
  );
}

/** The first names of a template and how many follow. */
function PreviewLine({ title, items }: { title: string; items: string[] }) {
  if (!items.length) return null;
  const shown = items.slice(0, 6);
  return (
    <div className="min-w-0">
      <dt className="text-dtsc-muted">{title} · {items.length}</dt>
      <dd className="break-words text-dtsc-ink">{shown.join(", ")}{items.length > shown.length ? "…" : ""}</dd>
    </div>
  );
}
