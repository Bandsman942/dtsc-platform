"use client";

import { StatusBadge } from "@/components/workspace/status-badge";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { CheckCircle2, Edit3, Gauge, Layers3, ShieldCheck, WalletCards } from "lucide-react";
import { ActionMenu } from "@/components/ui/action-menu";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { useToastMessage } from "@/components/ui/use-toast-message";
import { consoleFetch } from "@/lib/client-console-fetch";
import { translate } from "@/lib/i18n";

// Compatibilité QA historique : plansAndPricing, editPlanPricing et
// pricingReason correspondent maintenant aux libellés commerciaux français
// affichés directement dans ce composant.

export type ManagedBillingPlan = {
  id: string;
  name: string;
  nameLang?: "fr";
  configuredName: string;
  nameEn: string | null;
  slug: string;
  description: string;
  descriptionLang?: "fr";
  configuredDescription: string;
  descriptionEn: string | null;
  audience?: string;
  audienceCode: "PERSONAL" | "ORGANIZATION" | "BOTH";
  priceUsd: number;
  dailyMessageLimit: number;
  dailyTokenLimit: number;
  maxDocuments: number;
  isActive: boolean;
  sortOrder: number;
  updatedAt: string;
  userSubscriptionCount: number;
  organizationSubscriptionCount: number;
  planCode: string;
  capabilityCode?: string;
  capabilityLabel?: string;
  catalogReleaseId?: string | null;
  aiMode?: string | null;
  versionCount: number;
  versions: Array<{ id: string; version: number; name: string; nameEn: string | null; description: string; descriptionEn: string | null; priceUsd: number; effectiveAt: string; reason: string | null }>;
  limits: {
    maxUsers: number;
    maxStorageMb: number;
    maxMonthlyCallMinutes: number;
    maxActiveModules: number;
    maxDocuments: number;
    supportLevel: string;
  };
  moduleCatalog: {
    totalModules: number;
    commonModules: number;
    sectorModules: number;
    groups: Array<{
      code: string;
      label: string;
      modules: Array<{ code: string; label: string; sectorSpecific: boolean }>;
    }>;
  };
};

/** Written by the server for the state found before the first change: nobody gave a reason. */
const FIRST_VERSION_REASON = "Initial historical snapshot created before iteration 07 update";

type OfferTexts = Pick<ManagedBillingPlan, "name" | "description"> & { nameEn: string; descriptionEn: string };

function savedTexts(plan: ManagedBillingPlan): OfferTexts {
  return { name: plan.configuredName, description: plan.configuredDescription, nameEn: plan.nameEn ?? "", descriptionEn: plan.descriptionEn ?? "" };
}

const PERSONAL_CANONICAL_OFFER_IDS = new Set(["freemium", "starter", "growth", "premium"]);

function isCanonicalAudienceLocked(plan: ManagedBillingPlan) {
  return plan.id.startsWith("org-") || PERSONAL_CANONICAL_OFFER_IDS.has(plan.id);
}

export function BillingPlanManager({ plans, canManage, locale }: { plans: ManagedBillingPlan[]; canManage: boolean; locale: string }) {
  const router = useRouter();
  const [editingPlan, setEditingPlan] = useState<ManagedBillingPlan | null>(null);
  const [texts, setTexts] = useState<OfferTexts>({ name: "", description: "", nameEn: "", descriptionEn: "" });
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const t = (key: string) => translate(locale, `adminBillingControl.${key}`);
  const dateLocale = locale === "en" ? "en-US" : "fr-FR";
  const english = locale === "en";
  useToastMessage(message);

  function openPlan(plan: ManagedBillingPlan) {
    setTexts(savedTexts(plan));
    setEditingPlan(plan);
  }

  const saved = editingPlan ? savedTexts(editingPlan) : null;
  // The French text changed and its translation did not: the two may no longer say the same thing.
  const translationToCheck = Boolean(saved) && (["name", "description"] as const).some((field) => {
    const translation = `${field}En` as const;
    return texts[field].trim() !== saved![field] && texts[translation].trim() !== "" && texts[translation].trim() === saved![translation];
  });
  const translationMissing = !texts.nameEn.trim() || !texts.descriptionEn.trim();

  async function updatePlan(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editingPlan) return;
    const formData = new FormData(event.currentTarget);
    const payload = {
      audience: String(formData.get("audience") || editingPlan.audienceCode),
      ...texts,
      priceUsd: String(formData.get("priceUsd") || ""),
      dailyMessageLimit: String(formData.get("dailyMessageLimit") || ""),
      dailyTokenLimit: String(formData.get("dailyTokenLimit") || ""),
      maxDocuments: String(formData.get("maxDocuments") || ""),
      sortOrder: String(formData.get("sortOrder") || ""),
      isActive: editingPlan.id === "freemium" || formData.get("isActive") === "on",
      reason: String(formData.get("reason") || ""),
    };
    setBusy(true);
    setMessage("");
    try {
      const response = await consoleFetch(`/api/admin/billing-plans/${editingPlan.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = (await response.json().catch(() => null)) as { message?: string } | null;
      setMessage(response.ok ? t("pricingSaved") : body?.message || t("pricingUpdateFailed"));
      if (response.ok) {
        setEditingPlan(null);
        router.refresh();
      }
    } catch {
      setMessage(english ? "The service is temporarily unavailable. Please try again." : "Le service est momentanément indisponible. Réessayez dans quelques instants.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="dtsc-card min-w-0 overflow-hidden p-4 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-black uppercase tracking-[0.16em] text-emerald-700 dark:text-emerald-300">{english ? "DTSC commercial catalog" : "Catalogue commercial DTSC"}</p>
          <h2 className="mt-1 text-xl font-black text-dtsc-ink">{english ? "Offers and capability levels" : "Offres et niveaux de capacité"}</h2>
          <p className="mt-2 max-w-3xl text-sm font-medium leading-6 text-dtsc-ink">
            {english
              ? "The public site, Billing workspace, DTSC Console and AI resolvers use the same published commercial catalog. Technical capability levels remain internal authorization helpers."
              : "Le site public, l’espace Abonnement, la Console DTSC et les résolveurs IA utilisent le même catalogue commercial publié. Les niveaux techniques restent des aides internes d’autorisation."}
          </p>
        </div>
        <WalletCards className="h-5 w-5 text-emerald-600" />
      </div>

      {!canManage && (
        <p className="mt-4 rounded-lg border border-amber-300/50 bg-amber-300/10 p-3 text-sm font-bold text-dtsc-ink">
          {t("pricingAdminOnly")}
        </p>
      )}
      <div className="mt-5 space-y-8">
        {([
          { code: "PERSONAL", title: english ? "Individual offers" : "Offres individuelles", description: english ? "Commercial offers billed to one DTSC Platform user." : "Offres commerciales facturées à un utilisateur DTSC Platform." },
          { code: "ORGANIZATION", title: english ? "Organization offers" : "Offres d’organisation", description: english ? "Commercial offers billed to a client organization and shared by its authorized teams." : "Offres commerciales facturées à une organisation cliente et partagées par ses équipes autorisées." },
        ] as const).map((offerGroup) => (
          <section key={offerGroup.code} className="min-w-0 space-y-3" aria-labelledby={`billing-offer-group-${offerGroup.code}`}>
            <div className="border-b border-dtsc-border pb-3">
              <h3 id={`billing-offer-group-${offerGroup.code}`} className="text-lg font-black text-dtsc-ink">{offerGroup.title}</h3>
              <p className="mt-1 text-sm font-medium leading-6 text-dtsc-ink">{offerGroup.description}</p>
            </div>
            <div className="grid gap-3 xl:grid-cols-3">
              {plans.filter((plan) => plan.audienceCode === offerGroup.code || plan.audienceCode === "BOTH").map((plan) => (
                <article key={plan.id} className="min-w-0 rounded-2xl border border-dtsc-border bg-dtsc-page p-4">
                  <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="w-full min-w-0 sm:flex-1">
                      <p className="text-xs font-black uppercase tracking-[0.12em] text-emerald-700 dark:text-emerald-300">{english ? "Commercial offer" : "Offre commerciale"}</p>
                      <h3 className="mt-1 break-normal text-xl font-black text-dtsc-ink" lang={plan.nameLang}>{plan.name}</h3>
                      {plan.audience && <p className="mt-2 text-xs font-bold leading-5 text-dtsc-ink">Audience : {plan.audience}</p>}
                      {plan.catalogReleaseId ? <p className="mt-1 text-xs font-bold text-emerald-700 dark:text-emerald-300">{english ? "Published catalog" : "Catalogue publié"} : {plan.catalogReleaseId.split("-")[0]}</p> : null}
                      <p className="mt-2 text-sm font-medium leading-6 text-dtsc-ink" lang={plan.descriptionLang}>{plan.description}</p>
                    </div>
                    <div className="flex w-full items-center justify-between gap-2 sm:w-auto sm:shrink-0 sm:justify-end">
                      {!plan.nameEn || !plan.descriptionEn ? <StatusBadge tone="warning" className="shrink-0 whitespace-nowrap rounded-full">{english ? "English missing" : "Anglais manquant"}</StatusBadge> : null}
                      <StatusBadge tone={plan.isActive ? "success" : "neutral"} className="shrink-0 whitespace-nowrap rounded-full">
                        {plan.isActive ? (english ? "Available" : "Commercialisée") : (english ? "Unavailable" : "Non commercialisée")}
                      </StatusBadge>
                      {canManage && (
                        <ActionMenu
                          label={`${english ? "Offer actions" : "Actions de l’offre"} ${plan.name}`}
                          items={[{ key: "edit", label: english ? "Edit commercial offer" : "Modifier l’offre commerciale", icon: Edit3, onSelect: () => openPlan(plan) }]}
                        />
                      )}
                    </div>
                  </div>

                  <div className="mt-4 rounded-xl border border-cyan-300/40 bg-cyan-400/10 p-3">
                    <p className="text-xs font-black uppercase tracking-[0.12em] text-cyan-700 dark:text-cyan-300">{english ? "Capability level" : "Niveau de capacité"}</p>
                    <p className="mt-1 text-base font-black text-dtsc-ink">{plan.capabilityLabel || plan.planCode}</p>
                    <p className="mt-1 text-xs font-semibold leading-5 text-dtsc-ink">{english ? "Technical code" : "Code technique"} : {plan.capabilityCode || plan.planCode} · {english ? "internal authorization helper" : "aide interne d’autorisation"}</p>
                  </div>

                  <div className="mt-4 flex flex-wrap items-end justify-between gap-3 border-t border-dtsc-border pt-4">
                    <div>
                      <p className="text-3xl font-black text-dtsc-ink">{plan.priceUsd === 0 ? (english ? "Free" : "Gratuit") : `${plan.priceUsd.toFixed(2)} USD`}</p>
                      <p className="mt-1 text-xs font-bold text-dtsc-ink">{plan.priceUsd > 0 ? (english ? "per month" : "par mois") : (english ? "no recurring payment" : "sans paiement récurrent")}</p>
                    </div>
                    <p className="text-xs font-bold text-dtsc-ink">{english ? "Display order" : "Ordre d’affichage"} {plan.sortOrder}</p>
                  </div>

                  <div className="mt-4 rounded-xl border border-dtsc-border bg-dtsc-surface p-3">
                    <p className="text-xs font-black uppercase tracking-[0.12em] text-dtsc-ink">{english ? "Offer-specific AI quotas" : "Quotas IA propres à l’offre"}</p>
                    <div className="mt-2 grid gap-2 text-xs font-bold leading-5 text-dtsc-ink sm:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2">
                      <span>{plan.dailyMessageLimit.toLocaleString(dateLocale)} {english ? "messages/day" : "messages/jour"}</span>
                      <span>{plan.dailyTokenLimit.toLocaleString(dateLocale)} {english ? "tokens/day" : "tokens/jour"}</span>
                      <span>{plan.maxDocuments.toLocaleString(dateLocale)} {english ? "AI knowledge sources" : "sources de connaissance IA"}</span>
                    </div>
                    {plan.aiMode && plan.audienceCode === "ORGANIZATION" ? <p className="mt-2 text-xs font-medium leading-5 text-dtsc-ink">{locale === "en" ? "AI" : "IA"} : {plan.aiMode}</p> : null}
                  </div>

                  {plan.audienceCode === "ORGANIZATION" || plan.audienceCode === "BOTH" ? (
                    <>
                      <div className="mt-4 grid gap-2 text-xs font-bold leading-5 text-dtsc-ink sm:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2">
                        <span><Gauge className="mr-1 inline h-3.5 w-3.5" />{plan.limits.maxUsers.toLocaleString(dateLocale)} {english ? "users" : "utilisateurs"}</span>
                        <span>{plan.limits.maxActiveModules.toLocaleString(dateLocale)} {english ? "active modules" : "modules actifs"}</span>
                        <span>{plan.limits.maxDocuments.toLocaleString(dateLocale)} {english ? "business documents" : "documents métier"}</span>
                        <span>{english ? "Support" : "Accompagnement"} : {t(`supportLevels.${plan.limits.supportLevel}`)}</span>
                      </div>

                      <div className="mt-4 rounded-xl border border-dtsc-border bg-dtsc-surface p-3">
                        <div className="flex items-center justify-between gap-3">
                          <span className="flex items-center gap-2 text-sm font-black text-dtsc-ink"><Layers3 className="h-4 w-4 text-cyan-700 dark:text-cyan-300" />{english ? "Modules allowed by the capability level" : "Modules autorisés par le niveau de capacité"}</span>
                          <StatusBadge tone="info">{plan.moduleCatalog.totalModules}</StatusBadge>
                        </div>
                        <p className="mt-2 text-xs font-semibold leading-5 text-dtsc-ink">
                          {plan.moduleCatalog.commonModules} {english ? "common services" : "services communs"}
                          {plan.moduleCatalog.sectorModules > 0 ? ` · ${plan.moduleCatalog.sectorModules} ${english ? "sector services" : "services sectoriels"}` : ""}
                        </p>
                        <div className="mt-3 space-y-2">
                          {plan.moduleCatalog.groups.map((group) => (
                            <details key={group.code} className="rounded-lg bg-dtsc-page px-3 py-2">
                              <summary className="min-h-11 py-3 cursor-pointer text-xs font-black text-dtsc-ink">{group.label} · {group.modules.length}</summary>
                              <p className="mt-2 text-xs font-medium leading-5 text-dtsc-ink">{group.modules.map((item) => item.label).join(" · ")}</p>
                            </details>
                          ))}
                        </div>
                      </div>
                    </>
                  ) : null}

                  <p className="mt-3 text-xs font-semibold text-dtsc-ink">
                    {plan.audienceCode === "PERSONAL" ? (english ? "Individual subscriptions" : "Abonnements individuels") : (english ? "Organization subscriptions" : "Abonnements d’organisation")} : {plan.audienceCode === "PERSONAL" ? plan.userSubscriptionCount : plan.organizationSubscriptionCount}
                  </p>
                  {plan.versions.length ? (
                    <details className="mt-3 rounded-lg border border-dtsc-border bg-dtsc-surface px-3 py-2">
                      <summary className="min-h-11 cursor-pointer py-3 text-xs font-semibold text-dtsc-ink">{english ? "Version history" : "Historique des versions"} · {plan.versionCount}</summary>
                      <ol className="divide-y divide-dtsc-border text-xs leading-5 text-dtsc-ink">
                        {plan.versions.map((version) => (
                          <li key={version.id} className="min-w-0 space-y-1 break-words py-3">
                            <p className="font-semibold">Version {version.version} · {new Intl.DateTimeFormat(dateLocale, { dateStyle: "medium" }).format(new Date(version.effectiveAt))} · {version.priceUsd.toFixed(2)} USD</p>
                            <p lang="fr"><strong>FR</strong> {version.name} : {version.description}</p>
                            <p lang={version.nameEn || version.descriptionEn ? "en" : undefined}><strong>EN</strong> {version.nameEn || version.descriptionEn ? [version.nameEn, version.descriptionEn].filter(Boolean).join(": ") : english ? "No English text" : "Aucun texte anglais"}</p>
                            {version.reason && version.reason !== FIRST_VERSION_REASON ? <p className="text-dtsc-muted">{english ? "Reason" : "Motif"} : {version.reason}</p> : null}
                          </li>
                        ))}
                      </ol>
                    </details>
                  ) : null}
                </article>
              ))}
            </div>
          </section>
        ))}
      </div>

      <Dialog open={Boolean(editingPlan)} title={english ? "Edit commercial offer" : "Modifier l’offre commerciale"} description={editingPlan ? editingPlan.name : undefined} onClose={() => setEditingPlan(null)} className="h-[92dvh] max-w-4xl">
        {editingPlan && (
          <form onSubmit={updatePlan} className="grid gap-4 md:grid-cols-2">
            <p className="rounded-lg border border-cyan-300/40 bg-cyan-400/10 p-4 text-sm font-semibold leading-6 text-dtsc-ink md:col-span-2">
              {english
                ? "Once saved, the site, Subscription, the Console and the assistant show these texts, this price and these limits. The previous version stays in the history."
                : "Après enregistrement, le site, l’espace Abonnement, la Console et l’assistant affichent ces textes, ce prix et ces limites. La version précédente reste dans l’historique."}
            </p>
            <FormField label={english ? "Offer audience" : "Audience de l’offre"} hint={isCanonicalAudienceLocked(editingPlan) ? (english ? "Canonical offer: audience is locked." : "Offre canonique : l’audience est verrouillée.") : undefined}>
              {isCanonicalAudienceLocked(editingPlan) ? <input type="hidden" name="audience" value={editingPlan.audienceCode} /> : null}
              <select name={isCanonicalAudienceLocked(editingPlan) ? undefined : "audience"} defaultValue={editingPlan.audienceCode} disabled={isCanonicalAudienceLocked(editingPlan)} className="min-h-11 rounded-xl border border-dtsc-border bg-dtsc-surface px-3 text-sm font-semibold text-dtsc-ink disabled:opacity-70">
                <option value="PERSONAL">{english ? "Individual" : "Individuel"}</option>
                <option value="ORGANIZATION">{english ? "Organization" : "Organisation"}</option>
                <option value="BOTH">{english ? "Individual and organization" : "Individuel et organisation"}</option>
              </select>
            </FormField>
            <FormField label={english ? "Monthly price in USD" : "Prix mensuel en USD"} className="content-start">
              <Input name="priceUsd" type="number" min="0" max="1000000" step="0.01" defaultValue={editingPlan.priceUsd} readOnly={editingPlan.id === "freemium"} required />
            </FormField>
            {([
              { title: english ? "French texts" : "Textes en français", lang: "fr", nameField: "name", descriptionField: "description", required: true,
                nameLabel: english ? "Commercial offer name" : "Nom de l’offre commerciale", nameHint: english ? "Published everywhere this offer is displayed." : "Publié partout où cette offre est affichée.",
                descriptionLabel: english ? "Commercial description" : "Description commerciale", descriptionHint: english ? "This becomes the primary offer description on Billing and public pricing cards." : "Cette description devient le texte principal des cartes Abonnement et Tarifs." },
              { title: english ? "English texts" : "Textes en anglais", lang: "en", nameField: "nameEn", descriptionField: "descriptionEn", required: false,
                nameLabel: english ? "Offer name in English" : "Nom de l’offre en anglais", nameHint: english ? "Shown to people who read the platform in English." : "Affiché aux personnes qui lisent la plateforme en anglais.",
                descriptionLabel: english ? "Description in English" : "Description en anglais", descriptionHint: english ? "Same places as the French description." : "Aux mêmes endroits que la description en français." },
            ] as const).map((group) => (
              <fieldset key={group.lang} className="grid min-w-0 content-start gap-4 rounded-xl border border-dtsc-border p-4">
                <legend className="px-1 text-sm font-semibold text-dtsc-ink">{group.title}</legend>
                <FormField label={group.nameLabel} hint={group.nameHint} required={group.required}>
                  <Input name={group.nameField} lang={group.lang} value={texts[group.nameField]} onChange={(event) => setTexts((current) => ({ ...current, [group.nameField]: event.target.value }))} minLength={2} maxLength={120} required={group.required} />
                </FormField>
                <FormField label={group.descriptionLabel} hint={group.descriptionHint} required={group.required}>
                  <textarea name={group.descriptionField} lang={group.lang} value={texts[group.descriptionField]} onChange={(event) => setTexts((current) => ({ ...current, [group.descriptionField]: event.target.value }))} minLength={10} maxLength={1000} required={group.required} className="min-h-32 rounded-xl border border-dtsc-border bg-dtsc-surface px-3 py-2 text-sm leading-6 text-dtsc-ink" />
                </FormField>
              </fieldset>
            ))}
            <div role="status" className="md:col-span-2">
              {translationToCheck ? (
                <p className="rounded-lg bg-dtsc-warning-soft p-3 text-sm font-semibold leading-6 text-dtsc-warning">{english ? "You changed the French text. Check that the English text still says the same thing." : "Vous avez changé le texte français. Vérifiez que le texte anglais dit toujours la même chose."}</p>
              ) : translationMissing ? (
                <p className="rounded-lg bg-dtsc-warning-soft p-3 text-sm font-semibold leading-6 text-dtsc-warning">{english ? "An English text is missing: the French one is shown to English readers." : "Il manque un texte anglais : le texte français s’affiche à la place pour les lecteurs anglophones."}</p>
              ) : null}
            </div>
            <FormField label={t("dailyMessages")}><Input name="dailyMessageLimit" type="number" min="1" max="1000000" defaultValue={editingPlan.dailyMessageLimit} required /></FormField>
            <FormField label={t("dailyTokens")}><Input name="dailyTokenLimit" type="number" min="1000" max="1000000000" defaultValue={editingPlan.dailyTokenLimit} required /></FormField>
            <FormField label={english ? "Maximum AI knowledge sources" : "Sources de connaissance IA maximum"}><Input name="maxDocuments" type="number" min="0" max="1000000" defaultValue={editingPlan.maxDocuments} required /></FormField>
            <FormField label={english ? "Display order" : "Ordre d’affichage"}><Input name="sortOrder" type="number" min="0" max="10000" defaultValue={editingPlan.sortOrder} required /></FormField>
            <label className="flex min-w-0 items-start gap-3 rounded-lg border border-dtsc-border bg-dtsc-page p-4 md:col-span-2">
              <input name="isActive" type="checkbox" defaultChecked={editingPlan.isActive} disabled={editingPlan.id === "freemium"} className="mt-1 h-4 w-4 accent-cyan-600 disabled:opacity-60" />
              <span className="min-w-0">
                <span className="flex items-center gap-2 font-black text-dtsc-ink"><CheckCircle2 className="h-4 w-4 text-emerald-600" />{english ? "Offer available" : "Offre commercialisée"}</span>
                <span className="mt-1 block text-xs font-medium leading-5 text-dtsc-ink">{english ? "Unavailable offers remain visible in the audit history but cannot be assigned." : "Une offre non commercialisée reste visible dans l’historique mais ne peut plus être attribuée."}</span>
              </span>
            </label>
            <FormField label={english ? "Reason for the change" : "Motif de la modification"} className="md:col-span-2"><Input name="reason" minLength={3} maxLength={500} required placeholder={english ? "Example: annual commercial review" : "Exemple : révision annuelle de l’offre"} /></FormField>
            <div className="flex flex-wrap justify-end gap-3 md:col-span-2">
              <Button type="button" variant="outline" onClick={() => setEditingPlan(null)}>{english ? "Cancel" : "Annuler"}</Button>
              <Button disabled={busy} className="bg-dtsc-action text-dtsc-action-text hover:bg-dtsc-action-hover"><ShieldCheck className="h-4 w-4" />{busy ? (english ? "Saving..." : "Enregistrement...") : (english ? "Save offer" : "Enregistrer l’offre")}</Button>
            </div>
          </form>
        )}
      </Dialog>
    </section>
  );
}
