"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Edit3, Layers3, Link2, ShieldCheck, Trash2 } from "lucide-react";
import { useAppLocale } from "@/components/i18n/locale-provider";
import { RetailSectorPacksPanel } from "@/components/admin/retail-sector-packs-panel";
import { useConsoleCopy } from "@/components/admin/use-console-copy";
import { ActionMenu, type ActionMenuItem } from "@/components/ui/action-menu";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { ReferenceCombobox } from "@/components/ui/reference-combobox";
import { ConsoleUserPicker } from "./console-user-picker";
import { awaitsApproval, consoleFetch } from "@/lib/client-console-fetch";
import { notifyToast, type ToastTone } from "@/lib/client-toast";
import { translateClientOrganizations, type ClientOrganizationsLocale } from "@/lib/console/client-organizations-i18n";
import { clientCompanyHref, getConsoleSectionHref } from "@/lib/console/console-routes";

export type ClientOrganization = {
  id: string;
  name: string;
  slug: string | null;
  status: string;
  industry: string | null;
  sectorId: string | null;
  sectorCode: string | null;
  businessSector?: { labelFr: string; labelEn: string } | null;
  country: string | null;
  city: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  timezone: string | null;
  notes: string | null;
  updatedAt: string;
  /** The administrators only, active or invited. */
  members: Array<{ id: string; role: string; status: string; user: { id: string; name: string; email: string } }>;
  subscriptions: Array<{ id: string; status: string; expiresAt: string | null; trialEndsAt: string | null; plan: { id: string; name: string } }>;
};

export type ClientSectorOption = { id: string; labelFr: string; labelEn: string };

type OrganizationUpdateBody = { message?: string; error?: string; reasonCode?: string; field?: string | null };
type OrganizationUpdateResult = { ok: boolean; message: string; /** Sent to a second person: nothing has changed yet. */ waiting?: boolean };

/** Names of the administrators of a company, active or invited. */
export const administratorNames = (organization: Pick<ClientOrganization, "members">, status: "ACTIVE" | "INVITED") =>
  organization.members.filter((member) => member.status === status).map((member) => member.user.name).join(", ");

/** The one way to change a company from the Console. A change that waits for a second person is not announced as saved. */
export function useClientOrganizationUpdate() {
  const { tr } = useConsoleCopy();
  const router = useRouter();
  const locale: ClientOrganizationsLocale = useAppLocale() === "en" ? "en" : "fr";
  const t = (key: Parameters<typeof translateClientOrganizations>[1]) => translateClientOrganizations(locale, key);
  const feedback = (description: string, tone: ToastTone) => notifyToast({ description, tone });

  function resolveUpdateError(body: OrganizationUpdateBody | null, responseStatus: number) {
    if (body?.reasonCode === "RECORD_CHANGED") return tr("La fiche a changé entre-temps. Actualisez la page avant de réessayer.");
    if (body?.reasonCode === "ADMIN_ALREADY_ACTIVE") return t("adminAlreadyActive");
    if (body?.reasonCode === "ADMIN_INVITATION_ALREADY_PENDING") return t("adminInvitationAlreadyPending");
    if (body?.reasonCode === "ADMIN_TARGET_PRIVILEGED") return t("adminTargetPrivileged");
    if (body?.reasonCode === "DTSC_ACCOUNT_REFUSED") return tr("Cette entreprise a déjà ses propres personnes. Un compte DTSC ne peut pas y être ajouté : demandez un accès d’assistance.");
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

  return { requestOrganizationUpdate, updateOrganization, feedback, t, locale };
}

/** What can be done to a company, with its forms. Shared by the list and by the page of the company. */
export function ClientOrganizationActions({ organization, sectors, onPage = false }: {
  organization: ClientOrganization;
  sectors: ClientSectorOption[];
  /** On the page of the company: its link can be copied, and deleting leads back to the list. */
  onPage?: boolean;
}) {
  const { tr, trStatus } = useConsoleCopy();
  const router = useRouter();
  const { requestOrganizationUpdate, updateOrganization, feedback, t, locale } = useClientOrganizationUpdate();
  const [editing, setEditing] = useState(false);
  const [retailOpen, setRetailOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [nextStatus, setNextStatus] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);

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
      setEditing(false);
      router.refresh();
    }
    return result.ok;
  }

  async function submitOrganizationEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const payload = Object.fromEntries(new FormData(event.currentTarget).entries()) as Record<string, string>;
    delete payload.userId;
    delete payload.status;

    const organizationResult = await requestOrganizationUpdate(organization.id, { ...payload, action: "update", expectedUpdatedAt: organization.updatedAt });
    if (!organizationResult.ok) {
      feedback(organizationResult.message, "error");
      return;
    }

    feedback(t("companyUpdated"), "success");
    setEditing(false);
    router.refresh();
  }

  async function changeStatus() {
    if (!nextStatus || saving || reason.trim().length < 3) return;
    setSaving(true);
    try {
      if (await updateOrganization(organization.id, { action: "set_status", status: nextStatus, expectedStatus: organization.status, reason: reason.trim() })) setNextStatus(null);
    } finally { setSaving(false); }
  }

  async function confirmDeleteOrganization() {
    if (saving || reason.trim().length < 3) return;
    setSaving(true);
    try {
      const result = await requestOrganizationUpdate(organization.id, { action: "soft_delete", reason: reason.trim() });
      if (!result.waiting) feedback(result.message, result.ok ? "success" : "error");
      if (!result.ok) return;
      setDeleting(false);
      if (onPage && !result.waiting) router.replace(getConsoleSectionHref("organizations"));
      else router.refresh();
    } finally { setSaving(false); }
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}${clientCompanyHref(organization.id)}`);
      feedback(tr("Lien copié."), "success");
    } catch {
      feedback(tr("Le lien n’a pas pu être copié."), "error");
    }
  }

  const askStatus = (status: string) => { setReason(""); setNextStatus(status); };
  const items: ActionMenuItem[] = [
    { key: "edit", label: tr("Modifier l'entreprise"), icon: Edit3, onSelect: () => setEditing(true) },
    ...(onPage ? [{ key: "copy", label: tr("Copier le lien"), icon: Link2, onSelect: () => { void copyLink(); } }] : []),
    ...(organization.sectorCode === "COMMERCE_RETAIL" ? [{ key: "retail-packs", label: locale === "en" ? "Retail extensions" : "Modules spécialisés RETAIL", icon: Layers3, onSelect: () => setRetailOpen(true) }] : []),
    ...(organization.sectorId ? [{ key: "apply-template", label: tr("Appliquer le modèle sectoriel"), icon: Layers3, onSelect: () => { void updateOrganization(organization.id, { action: "apply_sector_template", sectorId: organization.sectorId || "" }); } }] : []),
    { key: "activate", label: tr("Activer"), icon: ShieldCheck, disabled: organization.status === "ACTIVE", onSelect: () => askStatus("ACTIVE") },
    { key: "suspend", label: tr("Suspendre"), icon: ShieldCheck, disabled: organization.status === "SUSPENDED", onSelect: () => askStatus("SUSPENDED") },
    { key: "archive", label: tr("Archiver"), icon: ShieldCheck, destructive: true, separatorBefore: true, disabled: organization.status === "ARCHIVED", onSelect: () => askStatus("ARCHIVED") },
    { key: "delete", label: tr("Supprimer"), icon: Trash2, destructive: true, onSelect: () => { setReason(""); setDeleting(true); } },
  ];
  /** Archiving and deleting read alike: each one says what it changes. */
  const consequence = nextStatus === "ACTIVE"
    ? tr("L’entreprise retrouve l’accès à son espace.")
    : nextStatus === "ARCHIVED"
      ? tr("L’espace se ferme. L’entreprise reste dans la liste et son abonnement ne change pas.")
      : tr("L’espace se ferme jusqu’à la prochaine activation. L’abonnement ne change pas.");
  const reasonField = (
    <FormField label={tr("Motif")} hint={tr("Conservé dans le journal.")} required>
      <textarea required minLength={3} maxLength={500} value={reason} onChange={(event) => setReason(event.target.value)} className="min-h-24 w-full min-w-0 rounded-control border border-dtsc-border bg-dtsc-surface px-3 py-2 text-body text-dtsc-ink" />
    </FormField>
  );

  return (
    <>
      <ActionMenu label={tr("Actions sur {0}", [organization.name])} items={items} orientation={onPage ? "horizontal" : "vertical"} />
      <Dialog
        open={Boolean(nextStatus)} title={nextStatus ? `${trStatus(organization.status)} → ${trStatus(nextStatus)}` : ""} description={organization.name} onClose={() => setNextStatus(null)} className="max-w-lg"
        footer={<>
          <Button type="button" variant="outline" onClick={() => setNextStatus(null)}>{tr("Annuler")}</Button>
          <Button type="button" variant={nextStatus === "ACTIVE" ? "default" : "destructive"} disabled={saving || reason.trim().length < 3} onClick={() => void changeStatus()}>{tr("Confirmer")}</Button>
        </>}
      >
        <div className="space-y-4"><p className="text-body text-dtsc-ink">{consequence}</p>{reasonField}</div>
      </Dialog>
      <Dialog
        open={deleting} title={tr("Supprimer l'entreprise")} description={organization.name} onClose={() => setDeleting(false)} className="max-w-lg"
        footer={<>
          <Button type="button" variant="outline" onClick={() => setDeleting(false)}>{tr("Annuler")}</Button>
          <Button type="button" variant="destructive" disabled={saving || reason.trim().length < 3} onClick={() => void confirmDeleteOrganization()}>{tr("Supprimer")}</Button>
        </>}
      >
        <div className="space-y-4">
          <p className="text-body text-dtsc-ink">{tr("L’entreprise quitte les listes, son espace se ferme et ses abonnements en cours s’arrêtent. Ses données et la note interne sont conservées.")}</p>
          {reasonField}
        </div>
      </Dialog>
      {editing ? <OrganizationEditDialog organization={organization} sectors={sectors} locale={locale} onClose={() => setEditing(false)} onSubmit={submitOrganizationEdit} onInviteAdmin={inviteOrganizationAdmin} /> : null}
      {retailOpen ? <RetailSectorPacksPanel
        organizationId={organization.id} organizationName={organization.name}
        locale={locale} onClose={() => setRetailOpen(false)}
        onChanged={() => router.refresh()}
      /> : null}
    </>
  );
}

function OrganizationEditDialog({
  organization,
  sectors,
  locale,
  onClose,
  onSubmit,
  onInviteAdmin,
}: {
  organization: ClientOrganization;
  sectors: ClientSectorOption[];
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

  const organizationId = organization.id;
  const activeAdmins = organization.members.filter((member) => member.status === "ACTIVE");
  const pendingAdmins = organization.members.filter((member) => member.status === "INVITED");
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
