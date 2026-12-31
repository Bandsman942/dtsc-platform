"use client";
import { useState } from "react";
import { filterAiCatalog, type CatalogFilters } from "@/lib/console/console-ai-catalog-filter";
import type { ConsoleAiConfiguration } from "@/lib/console/console-ai-configuration";
import { translate } from "@/lib/i18n";

/** What a refusal code means for DTSC, and where to act. */
const REFUSALS: Record<string, [string, string]> = {
  PROVIDER_TERMS: ["Refusé par les conditions du fournisseur du modèle.", "Refused under the terms of the model provider."],
  REGION: ["Refusé pour le pays ou la région.", "Refused for the country or region."],
  ACCOUNT_RULE: ["Refusé par une règle du compte OpenRouter.", "Refused by a rule of the OpenRouter account."],
  KEY_BUDGET: ["Budget de la clé atteint.", "Key budget reached."],
  ACCOUNT_CREDIT: ["Crédit du compte épuisé.", "Account credit used up."],
  KEY: ["Clé refusée par le fournisseur.", "Key refused by the provider."],
  AUTHENTICATION_FAILED: ["Accès refusé par le fournisseur.", "Access refused by the provider."],
  CONTENT: ["Demande refusée pour son contenu.", "Request refused for its content."],
  CONTENT_REJECTED: ["Demande refusée pour son contenu.", "Request refused for its content."],
  MODEL_ACCESS_DENIED: ["Refusé par le fournisseur, sans motif précis.", "Refused by the provider, without a precise reason."],
  MODEL_UNAVAILABLE: ["Modèle introuvable chez le fournisseur.", "Model not found at the provider."],
  RATE_LIMITED: ["Trop de demandes en même temps.", "Too many requests at once."],
  TIMEOUT: ["Réponse trop lente.", "Answer too slow."],
};
const OTHER_FAILURE: [string, string] = ["Erreur du fournisseur.", "Provider error."];

export function ConsoleAiConfigurationPanel({ data, locale }: { data: ConsoleAiConfiguration; locale: "fr" | "en" }) {
  const en = locale === "en";
  const t = (fr: string, english: string) => en ? english : fr;
  const number = (value: number) => new Intl.NumberFormat(en ? "en-US" : "fr-FR").format(value);
  const [filters,setFilters]=useState<CatalogFilters>({query:"",provider:"",cost:"all"});
  const visibleModels=filterAiCatalog(data.models,filters);
  const date = (value: string, time = true) => new Intl.DateTimeFormat(en ? "en-US" : "fr-FR", { dateStyle: "medium", ...(time ? { timeStyle: "short" as const } : { timeZone: "UTC" }) }).format(new Date(value));
  const toWatch = data.models.filter((model) => (model.failures > 0 && model.answers === 0) || model.endsOn);
  const profileCopy = (key: string) => translate(locale, "consoleAiProfiles." + key);
  return (
    <section className="min-w-0 space-y-4" aria-label={t("Modèles et politiques IA", "AI models and policies")}>
      <div>
        <h3 className="text-xl font-black text-dtsc-ink">{t("Fournisseurs, modèles et budgets", "Providers, models and budgets")}</h3>
        <p className="mt-1 text-sm text-dtsc-muted">{t("Vue des sources de vérité actuellement appliquées. Aucune politique n'est modifiée depuis cette page.", "Current canonical policies. This view does not modify any policy.")}</p>
      </div>

      <div className="dtsc-card min-w-0 overflow-hidden p-4">
        <h4 className="text-base font-bold text-dtsc-ink">{t("Fournisseurs", "Providers")}</h4>
        <p className="mt-1 text-xs text-dtsc-muted">{t("Présence de clés uniquement : aucun identifiant secret n'est affiché.", "Only credential presence is shown; no secret is exposed.")}</p>
        <div role="group" tabIndex={0} aria-label={t("Tableau à faire défiler", "Scrollable table")} className="mt-3 overflow-x-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus">
          <table className="w-full min-w-[32rem] text-left text-xs sm:text-sm">
            <thead className="text-dtsc-muted"><tr className="border-b border-dtsc-border"><th className="py-2">{t("Fournisseur", "Provider")}</th><th>{t("Statut de catalogue", "Catalog status")}</th><th>{t("Clé serveur", "Server key")}</th><th className="text-right">{t("Modèles", "Models")}</th></tr></thead>
            <tbody>{data.providers.map((p) => <tr key={p.code} className="border-b border-dtsc-border/60"><th scope="row" className="py-3 font-bold text-dtsc-ink">{p.code}</th><td>{p.status}</td><td>{p.credentialConfigured ? t("Configurée", "Configured") : t("Non configurée", "Not configured")}</td><td className="text-right">{number(p.modelCount)}</td></tr>)}</tbody>
          </table>
        </div>
      </div>

      <div className="dtsc-card min-w-0 overflow-hidden p-4">
        <h4 className="text-base font-bold text-dtsc-ink">{t("Modèles certifiés et répertoriés", "Cataloged and certified models")}</h4>
        <p className="mt-1 text-xs text-dtsc-muted">{t("Être au catalogue ne garantit pas l'accès : permissions, abonnement, capacités et disponibilité sont revérifiés à l'exécution.", "Being cataloged does not grant access: permissions, plan, capabilities and availability are checked at runtime.")}</p>
        {data.attemptDays === null ? <p role="status" className="mt-3 rounded-lg bg-dtsc-warning-soft p-3 text-sm text-dtsc-warning">{t("Les réponses des modèles n’ont pas pu être lues. Actualisez la page.", "Model answers could not be read. Refresh the page.")}</p> : null}
        {toWatch.length ? (
          <div className="mt-3 rounded-lg bg-dtsc-warning-soft p-3" data-ai-models-to-watch>
            <h5 className="text-sm font-semibold text-dtsc-warning">{t("Modèles à surveiller", "Models to watch")}</h5>
            <ul className="mt-2 grid min-w-0 gap-2 text-sm leading-6 text-dtsc-ink">
              {toWatch.map((m) => (
                <li key={m.code} className="min-w-0 [overflow-wrap:anywhere]">
                  <strong className="font-semibold">{m.code}</strong>
                  {data.policy.disabledModelCodes.includes(m.code) ? ` · ${t("désactivé", "disabled")}` : ""}
                  {m.failures > 0 && m.answers === 0 ? <span className="block">{t(`Aucune réponse en ${data.attemptDays} jours, ${number(m.failures)} échec${m.failures > 1 ? "s" : ""}.`, `No answer in ${data.attemptDays} days, ${number(m.failures)} failure${m.failures > 1 ? "s" : ""}.`)} {m.lastRefusal ? `${(REFUSALS[m.lastRefusal.reason] || OTHER_FAILURE)[en ? 1 : 0]} ${t("Dernier échec", "Last failure")} : ${date(m.lastRefusal.at)}.` : ""}</span> : null}
                  {m.endsOn ? <span className="block">{t("Arrêt annoncé par OpenAI", "End announced by OpenAI")} : {date(m.endsOn, false)}. {t("Il quittera la liste ce jour-là.", "It leaves the list on that day.")}</span> : null}
                </li>
              ))}
            </ul>
            <p className="mt-2 text-sm leading-6 text-dtsc-ink">{t("Un modèle refusé peut être désactivé plus bas, dans la politique IA. Les autres modèles prennent le relais.", "A refused model can be disabled below, in the AI policy. The other models take over.")}</p>
          </div>
        ) : null}
        <div className="mt-3 grid min-w-0 gap-2 sm:grid-cols-3">
          <label className="grid gap-1 text-xs font-semibold">{t("Rechercher","Search")}<input value={filters.query} maxLength={120} onChange={e=>setFilters(f=>({...f,query:e.target.value}))} className="min-h-11 min-w-0 rounded-lg border border-dtsc-border bg-dtsc-page px-2"/></label>
          <label className="grid gap-1 text-xs font-semibold">{t("Fournisseur","Provider")}<select value={filters.provider} onChange={e=>setFilters(f=>({...f,provider:e.target.value}))} className="min-h-11 min-w-0 rounded-lg border border-dtsc-border bg-dtsc-page px-2"><option value="">{t("Tous","All")}</option>{data.providers.map(provider=><option key={provider.code} value={provider.code}>{provider.code}</option>)}</select></label>
          <label className="grid gap-1 text-xs font-semibold">{t("Tarification","Pricing")}<select value={filters.cost} onChange={e=>setFilters(f=>({...f,cost:e.target.value as CatalogFilters["cost"]}))} className="min-h-11 rounded-lg border border-dtsc-border bg-dtsc-page px-2"><option value="all">{t("Toutes","All")}</option><option value="known">{t("Connue","Known")}</option><option value="unknown">{t("Inconnue","Unknown")}</option></select></label>
        </div>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-dtsc-muted"><span role="status">{visibleModels.length}/{data.models.length} {t("modèles","models")}</span><button type="button" className="min-h-11 underline" onClick={()=>setFilters({query:"",provider:"",cost:"all"})}>{t("Réinitialiser","Reset")}</button></div>
        <div role="group" tabIndex={0} aria-label={t("Tableau à faire défiler", "Scrollable table")} className="mt-3 max-h-[30rem] overflow-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus">
          <table className="w-full min-w-[42rem] text-left text-xs sm:text-sm">
            <thead className="sticky top-0 bg-dtsc-surface text-dtsc-muted"><tr className="border-b border-dtsc-border"><th className="py-2">{t("Modèle", "Model")}</th><th>{t("Fournisseur", "Provider")}</th><th>{t("Profils", "Profiles")}</th><th>{t("Statut", "Status")}</th><th>{t("Tarifs connus", "Priced")}</th>{data.attemptDays === null ? null : <><th className="text-right">{t(`Réponses, ${data.attemptDays} j`, `Answers, ${data.attemptDays} d`)}</th><th className="text-right">{t(`Échecs, ${data.attemptDays} j`, `Failures, ${data.attemptDays} d`)}</th></>}</tr></thead>
            <tbody>{visibleModels.map((m) => <tr key={m.code} className="border-b border-dtsc-border/60"><th scope="row" className="max-w-[17rem] break-words py-3 font-semibold text-dtsc-ink">{m.code}</th><td>{m.providerCode}</td><td>{m.profileCodes.join(", ") || "—"}</td><td>{m.status}</td><td>{m.costKnown ? t("Oui", "Yes") : t("Inconnu", "Unknown")}</td>{data.attemptDays === null ? null : <><td className="text-right tabular-nums">{number(m.answers)}</td><td className="text-right tabular-nums">{number(m.failures)}</td></>}</tr>)}</tbody>
          </table>
        </div>
        <p className="mt-3 text-xs text-dtsc-muted">{t("Source", "Source")}: getAiModelCatalog() · {t("métadonnées uniquement", "metadata only")}</p>
      </div>

      <div className="dtsc-card min-w-0 p-4">
        <h4 className="text-base font-bold text-dtsc-ink">{profileCopy("title")}</h4>
        <p className="mt-1 text-xs text-dtsc-muted">{profileCopy("description")}</p>
        <ul className="mt-3 grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2">
          {data.intelligenceProfiles.map(profile => (
            <li key={profile.code} className="min-w-0 rounded-xl border border-dtsc-border">
              <details className="min-w-0">
                <summary className="min-h-11 cursor-pointer rounded-xl px-3 py-2 font-semibold text-dtsc-ink [overflow-wrap:anywhere] focus-visible:outline focus-visible:outline-2 focus-visible:outline-dtsc-focus">
                  {en ? profile.labelEn : profile.labelFr} · {profile.registeredReadToolCodes.length}/{profile.registeredReadToolCodes.length+profile.unavailableToolCodes.length}
                </summary>
                <div className="min-w-0 space-y-2 px-3 pb-3 text-sm [overflow-wrap:anywhere]">
                  <p className="text-dtsc-muted">{en ? profile.limitationEn : profile.limitationFr}</p>
                  <p>{profileCopy("authorization")}{profile.adminOnly ? " · " + profileCopy("adminOnly") : ""}</p>
                  <p>{profileCopy("costUnknown")}</p>
                  <dl className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2 sm:grid-cols-2">
                    <div className="min-w-0">
                      <dt className="font-semibold">{profileCopy("registered")}</dt>
                      <dd className="text-xs text-dtsc-muted">{profile.registeredReadToolCodes.join(", ") || profileCopy("none")}</dd>
                    </div>
                    <div className="min-w-0">
                      <dt className="font-semibold">{profileCopy("unavailable")}</dt>
                      <dd className="text-xs text-dtsc-muted">{profile.unavailableToolCodes.join(", ") || profileCopy("none")}</dd>
                    </div>
                  </dl>
                </div>
              </details>
            </li>
          ))}
        </ul>
      </div>

      <div className="dtsc-card min-w-0 overflow-hidden p-4">
        <h4 className="text-base font-bold text-dtsc-ink">{t("Plafonds de sécurité du mode Agent", "Agent execution safety ceilings")}</h4>
        <p className="mt-1 text-xs text-dtsc-muted">{t("Plafonds techniques par niveau, distincts des droits commerciaux et des dépenses de facturation.", "Technical ceilings by capability tier, separate from plan entitlements and billed usage.")}</p>
        <div role="group" tabIndex={0} aria-label={t("Tableau à faire défiler", "Scrollable table")} className="mt-3 overflow-x-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus"><table className="w-full min-w-[36rem] text-left text-xs sm:text-sm"><thead className="text-dtsc-muted"><tr className="border-b border-dtsc-border"><th className="py-2">{t("Niveau", "Tier")}</th><th>{t("Étapes", "Steps")}</th><th>{t("Outils", "Tools")}</th><th>Tokens</th><th>{t("Budget USD", "Budget USD")}</th><th>{t("Durée max.", "Max duration")}</th></tr></thead><tbody>{data.agentBudgets.map((b) => <tr key={b.planCode} className="border-b border-dtsc-border/60"><th className="py-3 text-dtsc-ink">{en ? b.labelEn : b.labelFr}</th><td>{number(b.maxSteps)}</td><td>{number(b.maxToolCalls)}</td><td>{number(b.maxTokens)}</td><td>{b.maxEstimatedCost.toFixed(2)}</td><td>{number(b.maxDurationMs / 1000)} s</td></tr>)}</tbody></table></div>
        <p className="mt-3 text-xs text-dtsc-muted">{t("Source", "Source")}: SERVER_LIMITS / resolveAiAgentBudget() · {t("le plan et les restrictions de données restent prioritaires", "plan and data policies still apply")}</p>
      </div>

      <div className="dtsc-card min-w-0 overflow-hidden p-4">
        <h4 className="text-base font-bold text-dtsc-ink">{t("Offres commerciales IA", "Commercial AI offers")}</h4>
        <p className="mt-1 text-xs text-dtsc-muted">{t("Les valeurs proviennent exclusivement des offres actives de facturation, sans duplication de prix ou quotas.", "Values are read from active BillingPlan offers, with no duplicate prices or quotas.")}</p>
        {data.commercialOffers === null
          ? <p className="mt-3 text-sm text-amber-700 dark:text-amber-300">{t("Offres indisponibles : données non vérifiées.", "Offers unavailable: data not verified.")}</p>
          : data.commercialOffers.length === 0
            ? <p className="mt-3 text-sm text-dtsc-muted">{t("Aucune offre active.", "No active offer.")}</p>
            : <div role="group" tabIndex={0} aria-label={t("Tableau à faire défiler", "Scrollable table")} className="mt-3 overflow-x-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus"><table className="w-full min-w-[32rem] text-left text-xs sm:text-sm"><thead className="text-dtsc-muted"><tr className="border-b border-dtsc-border"><th className="py-2">{t("Offre", "Offer")}</th><th>{t("Audience", "Audience")}</th><th>{t("Messages/jour", "Messages/day")}</th><th>{t("Tokens/jour", "Tokens/day")}</th></tr></thead><tbody>{data.commercialOffers.map((p, i) => <tr key={i} className="border-b border-dtsc-border/60"><th scope="row" className="py-3 text-dtsc-ink">{p.name}</th><td>{p.audience}</td><td>{number(p.dailyMessageLimit)}</td><td>{number(p.dailyTokenLimit)}</td></tr>)}</tbody></table></div>}
        <p className="mt-3 text-xs text-dtsc-muted">{t("Source", "Source")}: BillingPlan · {t("limites par abonnement effectif résolues ailleurs", "effective subscription entitlements are resolved separately")}</p>
      </div>
    </section>
  );
}
