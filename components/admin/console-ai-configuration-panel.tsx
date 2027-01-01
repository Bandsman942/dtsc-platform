"use client";
import { useState } from "react";
import { filterAiCatalog, type CatalogFilters } from "@/lib/console/console-ai-catalog-filter";
import { refusalLabel } from "@/lib/console/ai-refusal-labels";
import { aiWord } from "@/lib/console/ai-words";
import type { ConsoleAiConfiguration } from "@/lib/console/console-ai-configuration";
import { translate } from "@/lib/i18n";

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
        <h3 className="text-xl font-semibold text-dtsc-ink">{t("Fournisseurs et modèles", "Providers and models")}</h3>
        <p className="mt-1 text-sm text-dtsc-muted">{t("Ce qui répond aujourd’hui. Pour suspendre un fournisseur ou un modèle, allez à « Politique de l’IA », plus bas.", "What answers today. To suspend a provider or a model, go to “AI policy” below.")}</p>
      </div>

      <div className="dtsc-card min-w-0 overflow-hidden p-4">
        <h4 className="text-base font-bold text-dtsc-ink">{t("Fournisseurs", "Providers")}</h4>
        <p className="mt-1 text-xs text-dtsc-muted">{t("Une clé est un mot de passe chez le fournisseur. Elle n’est jamais affichée.", "A key is a password at the provider. It is never shown.")}</p>
        <div role="group" tabIndex={0} aria-label={t("Tableau à faire défiler", "Scrollable table")} className="mt-3 overflow-x-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus">
          <table className="w-full min-w-[32rem] text-left text-xs sm:text-sm">
            <thead className="text-dtsc-muted"><tr className="border-b border-dtsc-border"><th className="py-2">{t("Fournisseur", "Provider")}</th><th>{t("État", "State")}</th><th>{t("Clé", "Key")}</th><th className="text-right">{t("Modèles", "Models")}</th></tr></thead>
            <tbody>{data.providers.map((p) => <tr key={p.code} className="border-b border-dtsc-border/60"><th scope="row" className="py-3 font-bold text-dtsc-ink">{aiWord(p.code, locale)}</th><td>{aiWord(p.status, locale)}{p.backup ? <span className="block text-dtsc-muted">{t("Secours : répond si aucun autre fournisseur ne le peut.", "Reserve: answers when no other provider can.")}</span> : null}</td><td>{p.credentialConfigured ? t("Configurée", "Configured") : t("Non configurée", "Not configured")}</td><td className="text-right">{number(p.modelCount)}</td></tr>)}</tbody>
          </table>
        </div>
      </div>

      <div className="dtsc-card min-w-0 overflow-hidden p-4">
        <h4 className="text-base font-bold text-dtsc-ink">{t("Modèles", "Models")}</h4>
        <p className="mt-1 text-xs text-dtsc-muted">{t("L’offre et les droits de la personne décident du modèle qui lui répond.", "The offer and the rights of the person decide which model answers.")}</p>
        {data.attemptDays === null ? <p role="status" className="mt-3 rounded-lg bg-dtsc-warning-soft p-3 text-sm text-dtsc-warning">{t("Les réponses des modèles n’ont pas pu être lues. Actualisez la page.", "Model answers could not be read. Refresh the page.")}</p> : null}
        {toWatch.length ? (
          <div className="mt-3 rounded-lg bg-dtsc-warning-soft p-3" data-ai-models-to-watch>
            <h5 className="text-sm font-semibold text-dtsc-warning">{t("Modèles à surveiller", "Models to watch")}</h5>
            <ul className="mt-2 grid min-w-0 gap-2 text-sm leading-6 text-dtsc-ink">
              {toWatch.map((m) => (
                <li key={m.code} className="min-w-0 [overflow-wrap:anywhere]">
                  <strong className="font-semibold">{m.code}</strong>
                  {data.policy.disabledModelCodes.includes(m.code) ? ` · ${t("désactivé", "disabled")}` : ""}
                  {m.failures > 0 && m.answers === 0 ? <span className="block">{t(`Aucune réponse en ${data.attemptDays} jours, ${number(m.failures)} échec${m.failures > 1 ? "s" : ""}.`, `No answer in ${data.attemptDays} days, ${number(m.failures)} failure${m.failures > 1 ? "s" : ""}.`)} {m.lastRefusal ? `${refusalLabel(m.lastRefusal.reason, locale)} ${t("Dernier échec", "Last failure")} : ${date(m.lastRefusal.at)}.` : ""}</span> : null}
                  {m.endsOn ? <span className="block">{t("Arrêt annoncé par OpenAI", "End announced by OpenAI")} : {date(m.endsOn, false)}. {m.successor ? t(`${m.successor} prendra sa place ce jour-là.`, `${m.successor} takes its place on that day.`) : t("Il quittera la liste ce jour-là.", "It leaves the list on that day.")}</span> : null}
                </li>
              ))}
            </ul>
            <p className="mt-2 text-sm leading-6 text-dtsc-ink">{t("Un modèle refusé peut être désactivé plus bas, dans la politique IA. Les autres modèles prennent le relais.", "A refused model can be disabled below, in the AI policy. The other models take over.")}</p>
          </div>
        ) : null}
        <div className="mt-3 grid min-w-0 gap-2 sm:grid-cols-3">
          <label className="grid gap-1 text-xs font-semibold">{t("Rechercher","Search")}<input value={filters.query} maxLength={120} onChange={e=>setFilters(f=>({...f,query:e.target.value}))} className="min-h-11 min-w-0 rounded-lg border border-dtsc-border bg-dtsc-page px-2"/></label>
          <label className="grid gap-1 text-xs font-semibold">{t("Fournisseur","Provider")}<select value={filters.provider} onChange={e=>setFilters(f=>({...f,provider:e.target.value}))} className="min-h-11 min-w-0 rounded-lg border border-dtsc-border bg-dtsc-page px-2"><option value="">{t("Tous","All")}</option>{data.providers.map(provider=><option key={provider.code} value={provider.code}>{aiWord(provider.code, locale)}</option>)}</select></label>
          <label className="grid gap-1 text-xs font-semibold">{t("Tarification","Pricing")}<select value={filters.cost} onChange={e=>setFilters(f=>({...f,cost:e.target.value as CatalogFilters["cost"]}))} className="min-h-11 rounded-lg border border-dtsc-border bg-dtsc-page px-2"><option value="all">{t("Toutes","All")}</option><option value="known">{t("Connue","Known")}</option><option value="unknown">{t("Inconnue","Unknown")}</option></select></label>
        </div>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-dtsc-muted"><span role="status">{visibleModels.length}/{data.models.length} {t("modèles","models")}</span><button type="button" className="min-h-11 underline" onClick={()=>setFilters({query:"",provider:"",cost:"all"})}>{t("Réinitialiser","Reset")}</button></div>
        <div role="group" tabIndex={0} aria-label={t("Tableau à faire défiler", "Scrollable table")} className="mt-3 max-h-[30rem] overflow-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus">
          <table className="w-full min-w-[42rem] text-left text-xs sm:text-sm">
            <thead className="sticky top-0 bg-dtsc-surface text-dtsc-muted"><tr className="border-b border-dtsc-border"><th className="py-2">{t("Modèle", "Model")}</th><th>{t("Fournisseur", "Provider")}</th><th>{t("Usage", "Use")}</th><th>{t("Statut", "Status")}</th><th>{t("Prix connu", "Price known")}</th>{data.attemptDays === null ? null : <><th className="text-right">{t(`Réponses, ${data.attemptDays} j`, `Answers, ${data.attemptDays} d`)}</th><th className="text-right">{t(`Échecs, ${data.attemptDays} j`, `Failures, ${data.attemptDays} d`)}</th></>}</tr></thead>
            <tbody>{visibleModels.map((m) => <tr key={m.code} className="border-b border-dtsc-border/60"><th scope="row" className="max-w-[17rem] break-words py-3 font-semibold text-dtsc-ink">{m.code}</th><td>{aiWord(m.providerCode, locale)}</td><td>{m.profileCodes.map((code) => aiWord(code, locale)).join(", ") || "—"}</td><td>{aiWord(m.status, locale)}</td><td>{m.costKnown ? t("Oui", "Yes") : t("Inconnu", "Unknown")}</td>{data.attemptDays === null ? null : <><td className="text-right tabular-nums">{number(m.answers)}</td><td className="text-right tabular-nums">{number(m.failures)}</td></>}</tr>)}</tbody>
          </table>
        </div>
      </div>

      <div className="dtsc-card min-w-0 p-4">
        <h4 className="text-base font-bold text-dtsc-ink">{profileCopy("title")}</h4>
        <p className="mt-1 text-xs text-dtsc-muted">{profileCopy("description")}</p>
        <ul className="mt-3 grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2">
          {data.intelligenceProfiles.map(profile => (
            <li key={profile.code} className="min-w-0 rounded-control border border-dtsc-border">
              <details className="min-w-0">
                <summary className="min-h-11 cursor-pointer rounded-control px-3 py-2 font-semibold text-dtsc-ink [overflow-wrap:anywhere] focus-visible:outline focus-visible:outline-2 focus-visible:outline-dtsc-focus">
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
        <h4 className="text-base font-bold text-dtsc-ink">{t("Limites d’une tâche de l’agent", "Limits of an agent task")}</h4>
        <p className="mt-1 text-xs text-dtsc-muted">{t("Une tâche s’arrête quand elle atteint l’une de ces limites. Elles ne changent pas l’offre du client.", "A task stops when it reaches one of these limits. They do not change the client’s offer.")}</p>
        <div role="group" tabIndex={0} aria-label={t("Tableau à faire défiler", "Scrollable table")} className="mt-3 overflow-x-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus"><table className="w-full min-w-[36rem] text-left text-xs sm:text-sm"><thead className="text-dtsc-muted"><tr className="border-b border-dtsc-border"><th className="py-2">{t("Niveau", "Tier")}</th><th>{t("Étapes", "Steps")}</th><th>{t("Outils", "Tools")}</th><th>{t("Tokens", "Tokens")}</th><th>{t("Budget USD", "Budget USD")}</th><th>{t("Durée max.", "Max duration")}</th></tr></thead><tbody>{data.agentBudgets.map((b) => <tr key={b.planCode} className="border-b border-dtsc-border/60"><th className="py-3 text-dtsc-ink">{en ? b.labelEn : b.labelFr}</th><td>{number(b.maxSteps)}</td><td>{number(b.maxToolCalls)}</td><td>{number(b.maxTokens)}</td><td>{b.maxEstimatedCost.toFixed(2)}</td><td>{number(b.maxDurationMs / 1000)} s</td></tr>)}</tbody></table></div>
      </div>

      <div className="dtsc-card min-w-0 overflow-hidden p-4">
        <h4 className="text-base font-bold text-dtsc-ink">{t("Ce que chaque offre comprend", "What each offer includes")}</h4>
        <p className="mt-1 text-xs text-dtsc-muted">{t("Ces limites se règlent dans « Abonnements », vue « Offres ».", "These limits are set in “Subscriptions”, view “Offers”.")}</p>
        {data.commercialOffers === null
          ? <p className="mt-3 text-sm text-dtsc-warning">{t("Offres indisponibles : données non vérifiées.", "Offers unavailable: data not verified.")}</p>
          : data.commercialOffers.length === 0
            ? <p className="mt-3 text-sm text-dtsc-muted">{t("Aucune offre active.", "No active offer.")}</p>
            : <div role="group" tabIndex={0} aria-label={t("Tableau à faire défiler", "Scrollable table")} className="mt-3 overflow-x-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus"><table className="w-full min-w-[32rem] text-left text-xs sm:text-sm"><thead className="text-dtsc-muted"><tr className="border-b border-dtsc-border"><th className="py-2">{t("Offre", "Offer")}</th><th>{t("Pour", "For")}</th><th>{t("Messages/jour", "Messages/day")}</th><th>{t("Tokens/jour", "Tokens/day")}</th></tr></thead><tbody>{data.commercialOffers.map((p, i) => <tr key={i} className="border-b border-dtsc-border/60"><th scope="row" className="py-3 text-dtsc-ink">{p.name}</th><td>{aiWord(p.audience, locale)}</td><td>{number(p.dailyMessageLimit)}</td><td>{number(p.dailyTokenLimit)}</td></tr>)}</tbody></table></div>}
      </div>
    </section>
  );
}
