import { refusalLabel, toolRefusalLabel } from "@/lib/console/ai-refusal-labels";
import type { ConsoleAiKnowledgeSecurity } from "@/lib/console/console-ai-knowledge-security";

export function ConsoleAiKnowledgeSecurityPanel({
  data, locale,
}: { data: ConsoleAiKnowledgeSecurity; locale: "fr" | "en" }) {
  const en = locale === "en";
  const t = (fr: string, english: string) => en ? english : fr;
  const n = (v: number) => v.toLocaleString(en ? "en-US" : "fr-FR");
  const statuses = ["READY", "PROCESSING", "FAILED", "OTHER"] as const;
  const statusLabel = (status: typeof statuses[number]) => ({
    READY: t("Prête", "Ready"),
    PROCESSING: t("En traitement", "Processing"),
    FAILED: t("Échec", "Failed"),
    OTHER: t("Autre", "Other"),
  })[status];

  return (
    <section className="min-w-0 space-y-4" aria-label={t("Connaissances et sécurité IA", "AI knowledge and safety")}>
      <div>
        <h3 className="text-xl font-semibold text-dtsc-ink">{t("Connaissances et sécurité IA", "AI knowledge and safety")}</h3>
        <p className="mt-1 text-xs text-dtsc-muted">{t("Période :", "Window:")} {new Date(data.window.from).toLocaleDateString(en ? "en-US" : "fr-FR")} – {new Date(data.window.to).toLocaleDateString(en ? "en-US" : "fr-FR")} · {t("Actualisé", "Refreshed")} {new Date(data.window.refreshedAt).toLocaleString(en ? "en-US" : "fr-FR")} · {t("Nombre de sources et d'événements, sans contenu privé", "Source and event counts, without private content")}</p>
      </div>
      <article className="dtsc-card min-w-0 overflow-hidden p-4">
        <h4 className="font-bold text-dtsc-ink">{t("Sources documentaires", "Document sources")}</h4>
        <p className="mt-1 text-xs text-dtsc-muted">{t("Documents des personnes et des entreprises", "Personal and company documents")}</p>
        {data.knowledge === null ? <p className="mt-3 text-sm text-dtsc-muted">{t("Indicateurs indisponibles", "Metrics unavailable")}</p> : (
          <div role="group" tabIndex={0} aria-label={t("Tableau à faire défiler", "Scrollable table")} className="mt-3 overflow-x-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus">
            <table className="w-full min-w-[26rem] text-left text-sm">
              <thead><tr className="border-b border-dtsc-border text-xs text-dtsc-muted"><th className="py-2">{t("Statut", "Status")}</th><th>{t("Personnel", "Personal")}</th><th>{t("Entreprise (hors archives)", "Company (not archived)")}</th></tr></thead>
              <tbody>{statuses.map((status) => <tr key={status} className="border-b border-dtsc-border/60">
                <th scope="row" className="py-2 text-dtsc-ink">{statusLabel(status)}</th>
                <td className="tabular-nums">{n(data.knowledge!.personal[status])}</td>
                <td className="tabular-nums">{n(data.knowledge!.enterprise[status])}</td>
              </tr>)}</tbody>
            </table>
          </div>
        )}
        {data.knowledgeFailures?.length ? (
          <div className="mt-3" data-ai-knowledge-failures>
            <h5 className="text-sm font-semibold text-dtsc-ink">{t("Motifs des échecs", "Failure reasons")}</h5>
            <ul className="mt-1 grid gap-1 text-sm text-dtsc-ink">{data.knowledgeFailures.map(({ reason, documents }) => <li key={reason}>{refusalLabel(reason, locale)} {n(documents)} {documents > 1 ? t("documents", "documents") : t("document", "document")}.</li>)}</ul>
          </div>
        ) : null}
      </article>
      <article className="dtsc-card min-w-0 overflow-hidden p-4">
        <h4 className="text-sm font-bold text-dtsc-ink">{t("Préparation des documents", "Document preparation")}</h4>
        <p className="mt-1 text-xs text-dtsc-muted">{t("Un document est préparé pour que l’assistant le retrouve. « Récent » désigne la préparation actuelle.", "A document is prepared so the assistant can find it. “Recent” is the current preparation.")}</p>
        {data.indexing === null ? <p className="mt-2 text-sm text-dtsc-muted">{t("Répartition indisponible", "Distribution unavailable")}</p>
          : <div className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
              <div><span className="block text-dtsc-muted">{t("Personnel · ancien", "Personal · older")}</span><strong className="text-lg text-dtsc-ink">{n(data.indexing.legacyPersonal)}</strong></div>
              <div><span className="block text-dtsc-muted">{t("Personnel · récent", "Personal · recent")}</span><strong className="text-lg text-dtsc-ink">{n(data.indexing.versionedPersonal)}</strong></div>
              <div><span className="block text-dtsc-muted">{t("Entreprise · ancien", "Company · older")}</span><strong className="text-lg text-dtsc-ink">{n(data.indexing.legacyEnterprise)}</strong></div>
              <div><span className="block text-dtsc-muted">{t("Entreprise · récent", "Company · recent")}</span><strong className="text-lg text-dtsc-ink">{n(data.indexing.versionedEnterprise)}</strong></div>
            </div>}
        <p className="mt-2 text-xs text-dtsc-muted">{t("Documents à préparer de nouveau :", "Documents to prepare again:")} {data.reindexPreview === null
          ? t("nombre non lu", "number not read")
          : `${n(data.reindexPreview.personalCandidates)} ${t("personnels", "personal")} · ${n(data.reindexPreview.enterpriseCandidates)} ${t("d’entreprises", "company")} · ${t("maximum", "at most")} ${data.reindexPreview.maxPerDomain} ${t("de chaque", "of each")}`}</p>
        <p className="mt-1 text-xs text-dtsc-muted">{t("Rien n’est modifié ici : chaque document se prépare de nouveau depuis son espace.", "No document is changed here: each one is prepared again from its own space.")}</p>
      </article>
      <div className="grid min-w-0 gap-4 lg:grid-cols-2">
        <article className="dtsc-card min-w-0 space-y-2 overflow-hidden p-4">
          <h4 className="font-bold text-dtsc-ink">{t("Réponses en échec", "Failed answers")}</h4>
          <p className="text-xs text-dtsc-muted">{t("Appels échoués ou annulés", "Failed or cancelled calls")} · {t("10 premiers motifs", "Top 10 reasons")}</p>
          {data.modelFailures === null ? <p className="text-sm text-dtsc-muted">{t("Indisponible", "Unavailable")}</p> : data.modelFailures.length === 0 ? <p className="text-sm text-dtsc-muted">{t("Aucun événement enregistré sur la période", "No recorded event in window")}</p> : <div className="space-y-2">{data.modelFailures.map((r, i) => <div key={i} className="flex justify-between gap-2 border-b border-dtsc-border/50 py-2 text-xs"><span className="min-w-0 break-words">{r.status === "CANCELLED" ? t("Annulé", "Cancelled") : t("Échec", "Failed")} · {refusalLabel(r.reasonCode, locale)}</span><strong className="tabular-nums">{n(r.calls)}</strong></div>)}</div>}
        </article>
        <article className="dtsc-card min-w-0 space-y-2 overflow-hidden p-4">
          <h4 className="font-bold text-dtsc-ink">{t("Actions refusées à l’IA", "Actions refused to the AI")}</h4>
          <p className="text-xs text-dtsc-muted">{t("Actions refusées par les contrôles de sécurité", "Actions denied by security checks")} · {t("10 premiers motifs", "Top 10 reasons")}</p>
          {data.toolDenials === null ? <p className="text-sm text-dtsc-muted">{t("Indisponible", "Unavailable")}</p> : data.toolDenials.length === 0 ? <p className="text-sm text-dtsc-muted">{t("Aucun événement enregistré sur la période", "No recorded event in window")}</p> : <div className="space-y-2">{data.toolDenials.map((r, i) => <div key={i} className="flex justify-between gap-2 border-b border-dtsc-border/50 py-2 text-xs"><span className="min-w-0 break-words">{toolRefusalLabel(r.reasonCode, locale)}</span><strong className="tabular-nums">{n(r.executions)}</strong></div>)}</div>}
        </article>
      </div>
      <article className="dtsc-card min-w-0 space-y-2 p-4" aria-label={t("Sources jointes aux réponses", "Sources attached to answers")}>
        <h4 className="font-bold text-dtsc-ink">{t("Sources jointes aux réponses", "Sources attached to answers")}</h4>
        {data.citationAttachments === null ? (
          <p className="text-sm text-dtsc-muted">{t("Nombre non lu", "Number not read")}</p>
        ) : (
          <dl className="grid grid-cols-2 gap-3 text-xs">
            <div><dt className="text-dtsc-muted">{t("Réponses avec sources jointes", "Answers with attached sources")}</dt><dd className="text-lg font-bold tabular-nums text-dtsc-ink">{n(data.citationAttachments.assistantMessagesWithCandidates)}</dd></div>
            <div><dt className="text-dtsc-muted">{t("Sources jointes", "Attached sources")}</dt><dd className="text-lg font-bold tabular-nums text-dtsc-ink">{n(data.citationAttachments.attachedCandidates)}</dd></div>
          </dl>
        )}
        <p className="text-xs text-dtsc-muted">{t("Une source jointe ne prouve pas qu’elle a été citée dans la réponse. Aucun contenu, auteur ou nom d’entreprise n’est affiché.", "A source attached to an answer is not proof it was quoted in it. No content, author or company name is shown.")}</p>
      </article>
      <article className="dtsc-card min-w-0 space-y-2 p-4" aria-label={t("Contexte réutilisé par l’IA", "Context reused by the AI")}>
        <h4 className="font-bold text-dtsc-ink">{t("Contexte réutilisé par l’IA", "Context reused by the AI")}</h4>
        {data.cag.status === "UNAVAILABLE" ? (
          <p className="text-xs text-dtsc-muted">{t("Mesure momentanément indisponible", "Measurement temporarily unavailable")}</p>
        ) : data.cag.status === "NO_OBSERVATIONS" ? (
          <p className="text-xs text-dtsc-muted">{t("Aucune mesure sur cette période", "No measurement in this period")}</p>
        ) : (
          <div className="grid grid-cols-3 gap-2 text-xs">
            <div><span className="block text-dtsc-muted">{t("Réutilisés", "Reused")}</span><strong className="text-lg tabular-nums text-dtsc-ink">{n(data.cag.hits ?? 0)}</strong></div>
            <div><span className="block text-dtsc-muted">{t("Relus", "Read again")}</span><strong className="text-lg tabular-nums text-dtsc-ink">{n(data.cag.misses ?? 0)}</strong></div>
            <div><span className="block text-dtsc-muted">{t("Part réutilisée", "Share reused")}</span><strong className="text-lg tabular-nums text-dtsc-ink">{data.cag.cacheHitRate?.toLocaleString(en ? "en-US" : "fr-FR")}%</strong></div>
          </div>
        )}
        <p className="text-xs text-dtsc-muted">{t("Part des réponses préparées sans relire tout le contexte. Mesure partielle : elle ne couvre pas toute la plateforme.", "Share of answers prepared without reading the whole context again. Partial measure: it does not cover the whole platform.")}</p>
      </article>
      <p className="text-xs text-dtsc-muted">{t("Les sources réellement citées dans une réponse ne sont pas encore mesurées.", "The sources actually quoted in an answer are not measured yet.")}</p>
    </section>
  );
}
