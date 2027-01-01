import { StatusBadge } from "@/components/workspace/status-badge";
import Link from "next/link";
import { Activity, ArrowUpRight, CircleHelp, Clock3, PlugZap, ShieldCheck } from "lucide-react";
import { aiWord } from "@/lib/console/ai-words";
import type { ConsoleAiDataset } from "@/lib/console/console-ai";
import { getConsoleSectionHref } from "@/lib/console/console-routes";

type Locale = "fr" | "en";

function displayNumber(value: number | null | undefined, locale: Locale) {
  return value === null || value === undefined ? "—" : new Intl.NumberFormat(locale === "en" ? "en-US" : "fr-FR", { maximumFractionDigits: 1 }).format(value);
}

function formatMoment(value: string, locale: Locale) {
  return new Intl.DateTimeFormat(locale === "en" ? "en-US" : "fr-FR", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Kinshasa" }).format(new Date(value));
}

const PERIODS = [1, 7, 30, 90] as const;

export function ConsoleAiOverview({ data, locale, days }: { data: ConsoleAiDataset; locale: Locale; days: number }) {
  const en = locale === "en";
  const t = (fr: string, english: string) => en ? english : fr;
  const m = data.metrics;
  const periodLabel = days === 1 ? t("24 heures", "24 hours") : t(`${days} jours`, `${days} days`);
  const sourceMeta = (source: string) => `${source} · ${periodLabel}`;
  const metrics = [
    { label: t("Appels IA", "Model calls"), value: displayNumber(m?.calls, locale), description: t("Questions envoyées à un modèle, sans compter les nouveaux essais.", "Questions sent to a model, retries not counted."), meta: sourceMeta(t("Journal des appels", "Call log")) },
    { label: t("Tokens", "Tokens"), value: displayNumber(m?.tokens, locale), description: t("Volume de texte lu et écrit par les modèles.", "Amount of text read and written by the models."), meta: sourceMeta(t("Journal des appels", "Call log")) },
    { label: t("Coût estimé, en USD", "Estimated cost, in USD"), value: m?.usdCost === null || m?.usdCost === undefined ? "—" : `${m.usdCost.toFixed(4)} USD`, description: m?.costCoverage === null || m?.costCoverage === undefined ? t("Prix non connu.", "Price not known.") : t(`Couverture : ${m.costCoverage} % des appels réussis.`, `Coverage: ${m.costCoverage}% of successful calls.`), meta: sourceMeta(t("Journal des appels", "Call log")) },
    { label: t("Succès", "Success rate"), value: m?.successRate === null || m?.successRate === undefined ? "—" : `${m.successRate} %`, description: t("Part des questions qui ont reçu une réponse.", "Share of questions that got an answer."), meta: sourceMeta(t("Journal des appels", "Call log")) },
    { label: t("Temps de réponse", "Answer time"), value: m?.p95Ms === null || m?.p95Ms === undefined ? "—" : `${displayNumber(m.p95Ms, locale)} ms`, description: t("95 réponses sur 100 arrivent avant ce délai.", "95 answers out of 100 arrive within this time."), meta: sourceMeta(t("Journal des appels", "Call log")) },
    { label: t("Connecteurs qui répondent", "Connectors that answer"), value: "—", description: t("Non mesuré : être configuré ne prouve pas que le service répond.", "Not measured: being configured does not prove the service answers."), meta: t("À vérifier dans « Connecteurs »", "To check in “Connectors”") },
  ];

  return (
    <section className="min-w-0 space-y-4" aria-label={t("Pilotage de l'intelligence artificielle", "AI operations control")}>
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-xl font-semibold text-dtsc-ink">{t("Utilisation de l’IA", "AI usage")}</h2>
          <p className="mt-1 max-w-3xl text-sm text-dtsc-muted">{t("Des totaux seulement : aucune conversation ni aucun nom.", "Totals only: no conversation and no name.")}</p>
        </div>
        <div className="flex max-w-full flex-wrap gap-1.5" role="group" aria-label={t("Période", "Period")}>
          {PERIODS.map((period) => (
            <Link
              key={period}
              href={getConsoleSectionHref("ai-control-center", { period })}
              aria-current={days === period ? "page" : undefined}
              className={`inline-flex min-h-11 items-center justify-center rounded-control border px-3 text-xs font-bold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-dtsc-focus ${days === period ? "border-dtsc-action bg-dtsc-action hover:bg-dtsc-action-hover text-dtsc-action-text" : "border-dtsc-border bg-dtsc-surface text-dtsc-ink hover:border-dtsc-action"}`}
            >{period === 1 ? "24 h" : t(`${period} j`, `${period} d`)}</Link>
          ))}
        </div>
      </div>

      <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {metrics.map((metric) => (
          <article key={metric.label} className="dtsc-card min-w-0 overflow-hidden p-4">
            <p className="text-xs font-bold uppercase tracking-wide text-dtsc-muted">{metric.label}</p>
            <p className="mt-2 break-words text-2xl font-semibold text-dtsc-ink">{metric.value}</p>
            <p className="mt-2 min-h-8 text-xs leading-5 text-dtsc-muted">{metric.description}</p>
            <p className="mt-3 break-words border-t border-dtsc-border pt-2 text-meta text-dtsc-muted">{metric.meta}</p>
          </article>
        ))}
      </div>
      <p className="flex flex-wrap items-center gap-2 text-xs text-dtsc-muted"><Clock3 className="h-4 w-4 shrink-0" /> {t("Actualisé :", "Refreshed:")} {formatMoment(data.period.refreshedAt, locale)} · {t("Depuis :", "From:")} {formatMoment(data.period.from, locale)} · {t("Jusqu’au :", "Until:")} {formatMoment(data.period.to, locale)}</p>

      <div className="grid min-w-0 gap-4 lg:grid-cols-2">
        <article className="dtsc-card min-w-0 overflow-hidden p-4">
          <h3 className="flex items-center gap-2 text-base font-semibold text-dtsc-ink"><Activity className="h-4 w-4" />{t("Fournisseurs", "Providers")}</h3>
          <p className="mt-1 text-xs text-dtsc-muted">{t("Une ligne par fournisseur de modèles.", "One line per model provider.")}</p>
          {data.providers === null ? <p className="mt-4 text-sm text-dtsc-warning">{t("Indicateurs indisponibles.", "Metrics unavailable.")}</p>
            : data.providers.length === 0 ? <p className="mt-4 text-sm text-dtsc-muted">{t("Aucun appel enregistré sur cette période.", "No recorded calls in this period.")}</p>
            : <div role="group" tabIndex={0} aria-label={t("Tableau à faire défiler", "Scrollable table")} className="mt-3 max-w-full overflow-x-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus"><table className="w-full min-w-[22rem] text-left text-sm"><thead><tr className="border-b border-dtsc-border text-xs text-dtsc-muted"><th className="py-2">{t("Fournisseur", "Provider")}</th><th className="py-2 text-right">{t("Appels", "Calls")}</th><th className="py-2 text-right">{t("Réussis", "Success")}</th><th className="py-2 text-right">{t("Échecs", "Failed")}</th></tr></thead><tbody>{data.providers.map((row) => <tr key={row.provider} className="border-b border-dtsc-border/50"><th scope="row" className="break-words py-2 font-medium text-dtsc-ink">{aiWord(row.provider, locale)}</th><td className="py-2 text-right">{displayNumber(row.calls, locale)}</td><td className="py-2 text-right">{displayNumber(row.successful, locale)}</td><td className="py-2 text-right">{displayNumber(row.failed, locale)}</td></tr>)}</tbody></table></div>}
        </article>
        <article className="dtsc-card min-w-0 p-4">
          <h3 className="flex items-center gap-2 text-base font-semibold text-dtsc-ink"><ShieldCheck className="h-4 w-4" />{t("Tâches de l’agent", "Agent tasks")}</h3>
          <p className="mt-1 text-xs text-dtsc-muted">{t("Tâches en plusieurs étapes commencées sur la période.", "Tasks in several steps started in the period.")}</p>
          <dl className="mt-3 grid grid-cols-2 gap-3">
            {[
              [t("Démarrés", "Started"), data.agent?.runs],
              [t("Terminés", "Completed"), data.agent?.completed],
              [t("Limite atteinte", "Limit reached"), data.agent?.budgetExhausted],
              [t("Échoués", "Failed"), data.agent?.failures],
              [t("En cours","Running"),data.agent?.running],
              [t("Attente de validation","Waiting approval"),data.agent?.waiting],
              [t("Prêts à reprendre","Ready to resume"),data.agent?.ready],
              [t("Annulés","Cancelled"),data.agent?.cancelled],
              [t("Avec la personne","With the person"),data.agent?.interactive],
              [t("En arrière-plan","In the background"),data.agent?.durable],
              [t("État inconnu","Unknown state"),data.agent?.unknownStatus],
              [t("Type inconnu","Unknown type"),data.agent?.unknownClass],
            ].map(([label, value]) => <div key={String(label)} className="rounded-control bg-dtsc-page p-3"><dt className="text-xs text-dtsc-muted">{label}</dt><dd className="mt-1 text-xl font-semibold text-dtsc-ink">{displayNumber(value as number | null | undefined, locale)}</dd></div>)}
          </dl>
        </article>
      </div>

      <article className="dtsc-card min-w-0 p-4"><h3 className="text-base font-semibold text-dtsc-ink">{t("Outils utilisés par l’IA","Tools used by the AI")}</h3><p className="mt-1 text-xs text-dtsc-muted">{t("Ce que l’IA a lu ou préparé avec les outils de la plateforme.","What the AI read or prepared with the tools of the platform.")}</p><dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">{[[t("Total","Total"),data.tools?.total],[t("Réussis","Success"),data.tools?.success],[t("Échecs","Failed"),data.tools?.failed],[t("Démarrés non terminés","Started not finished"),data.tools?.started],[t("État inconnu","Unknown state"),data.tools?.unknownStatus],[t("Lectures","Reads"),data.tools?.reads],[t("Brouillons préparés","Drafts prepared"),data.tools?.prepares],[t("Modifications","Changes"),data.tools?.mutations]].map(([label,value])=><div key={String(label)} className="rounded-control bg-dtsc-page p-3"><dt className="text-xs text-dtsc-muted">{label}</dt><dd className="mt-1 text-xl font-semibold text-dtsc-ink">{displayNumber(value as number|null|undefined,locale)}</dd></div>)}</dl></article>
      <article className="dtsc-card min-w-0 p-4">
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
          <h3 className="flex items-center gap-2 text-base font-semibold text-dtsc-ink"><PlugZap className="h-4 w-4" />{t("Connecteurs", "Connectors")}</h3>
          <StatusBadge tone="warning"><span className="inline-flex items-center gap-1"><CircleHelp className="h-3.5 w-3.5" />{t("Disponibilité non mesurée", "Availability not measured")}</span></StatusBadge>
        </div>
        <dl className="mt-3 flex flex-wrap gap-6 text-sm">
          <div><dt className="text-xs text-dtsc-muted">{t("Connecteurs vérifiés", "Checked connectors")}</dt><dd className="mt-1 text-xl font-semibold text-dtsc-ink">{displayNumber(data.mcp?.certifiedServers, locale)}</dd></div>
          <div><dt className="text-xs text-dtsc-muted">{t("Outils activés", "Tools turned on")}</dt><dd className="mt-1 text-xl font-semibold text-dtsc-ink">{displayNumber(data.mcp?.enabledBindings, locale)}</dd></div>
          <div><dt className="text-xs text-dtsc-muted">{t("Outils utilisables", "Usable tools")}</dt><dd className="mt-1 text-xl font-semibold text-dtsc-ink">—</dd></div>
        </dl>
        <p className="mt-3 text-xs text-dtsc-muted">{t("Ces nombres décrivent la configuration, pas un essai réussi.", "These numbers describe the configuration, not a successful test.")}</p>
        <Link href="/ai/apps" className="mt-3 inline-flex min-h-11 items-center gap-1 rounded-control border border-dtsc-border px-3 text-xs font-bold text-dtsc-blue hover:border-dtsc-action">{t("Voir le catalogue utilisateur", "View user-facing catalog")}<ArrowUpRight className="h-4 w-4" /></Link>
      </article>
    </section>
  );
}
