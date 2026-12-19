"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Dialog } from "@/components/ui/dialog";
import { useAppLocale } from "@/components/i18n/locale-provider";
import { toastError, toastSuccess } from "@/lib/client-toast";

type FileRow = { id: string; title: string; fileName: string; sizeBytes: number; createdAt: Date; status: "READY" | "PROCESSING" | "FAILED" };
const button = "inline-flex min-h-11 items-center gap-2 rounded-xl bg-dtsc-soft px-3 text-sm font-semibold text-dtsc-blue disabled:opacity-50";
const input = "mt-2 block min-h-11 w-full min-w-0 rounded-xl border border-dtsc-border bg-dtsc-page p-2 text-sm";
export function DocumentManager({ documents, total, ready, pending, failed, maxDocuments, scope, timezone }: {
  documents: FileRow[]; total: number; ready: number; pending: number; failed: number; maxDocuments: number; scope: string | null; timezone: string;
}) {
  const router = useRouter();
  const locale = useAppLocale() === "en" ? "en" : "fr";
  const t = (fr: string, en: string) => locale === "en" ? en : fr;
  const [dialog, setDialog] = useState<{ remove?: FileRow; retry?: FileRow } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const used = ready + pending;
  const statuses = { PROCESSING: t("Indexation en cours", "Indexing"), READY: t("Disponible pour l’IA", "Ready for AI"), FAILED: t("Indexation échouée", "Indexing failed") };
  const previousReady = useRef(ready);
  const previousFailed = useRef(failed);
  useEffect(() => {
    if (ready > previousReady.current) toastSuccess(statuses.READY);
    if (failed > previousFailed.current) toastError(statuses.FAILED);
    previousReady.current = ready;
    previousFailed.current = failed;
  }, [ready, failed, statuses.READY, statuses.FAILED]);
  // No background session keepalive. Stop after two minutes or on leaving this section.
  useEffect(() => {
    if (!pending) return;
    let attempts = 0;
    const timer = window.setInterval(() => {
      if (++attempts >= 15) window.clearInterval(timer);
      if (!document.hidden && !lock.current) router.refresh();
    }, 8000);
    return () => window.clearInterval(timer);
  }, [pending, router]);
  function open(value: typeof dialog) {
    if (!lock.current) { setError(""); setDialog(value); }
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (lock.current || !dialog) return;
    const data = new FormData(event.currentTarget);
    const remove = dialog.remove;
    lock.current = true; setBusy(true); setError("");
    let message = t("Vérifiez le fichier, l’espace et votre connexion.", "Check file, workspace and connection.");
    try {
      const response = await fetch(remove ? "/api/documents/" + encodeURIComponent(remove.id) : "/api/documents", {
        method: remove ? "DELETE" : "POST", headers: { "X-Company-Scope": scope ?? "" }, body: remove ? undefined : data,
      });
      if (response.status === 429) message = t("Quota atteint. Vérifiez votre abonnement.", "Quota reached. Check your plan.");
      if (response.status === 413) message = t("Fichier trop volumineux.", "File too large.");
      const result = await response.json();
      if (!response.ok || !result.ok || (!remove && !["PROCESSING", "READY"].includes(result.document?.status))) throw Error();
      toastSuccess(remove ? t("Document supprimé.", "Document removed.") : result.document.status === "READY" ? statuses.READY : statuses.PROCESSING);
      setDialog(null); router.refresh();
    } catch { setError(message); toastError(message); }
    finally { lock.current = false; setBusy(false); }
  }
  return <section className="min-w-0 space-y-3 text-sm text-dtsc-ink">
    <h2 className="text-base font-bold">{t("Documents privés", "Private documents")} · {total}</h2>
    <p data-document-counts aria-live="polite">{t("Quota utilisé", "Quota used")} {used}/{maxDocuments} · {statuses.READY} {ready} · {statuses.PROCESSING} {pending} · {statuses.FAILED} {failed}</p>
    {maxDocuments > 0 && <progress value={used} max={maxDocuments} aria-label={t("Quota utilisé", "Quota used")} className="h-2 w-full accent-teal-600" />}
    <div className="flex flex-wrap items-center gap-2">
      <button className={button} disabled={used >= maxDocuments} onClick={() => open({})}>{t("Ajouter un document", "Upload document")}</button>
      {pending > 0 && <button className={button} onClick={() => router.refresh()}>{t("Actualiser", "Refresh")}</button>}
      {used >= maxDocuments && <span>{t("Aucun emplacement disponible dans votre offre.", "No slots available on your plan.")}</span>}
    </div>
    {!documents.length && <p role="status">{t("Aucun document trouvé.", "No matching documents.")}</p>}
    {documents.map(doc => <article key={doc.id} data-document-status={doc.status} className="min-w-0 space-y-2 border-t border-dtsc-border py-3">
      <h3 className="font-semibold">{doc.title}</h3>
      <p className="text-xs text-dtsc-muted">{doc.fileName} · {new Intl.NumberFormat(locale, { style: "unit", unit: "byte" }).format(doc.sizeBytes)} · {new Intl.DateTimeFormat(locale, { timeZone: timezone, dateStyle: "medium", timeStyle: "short" }).format(new Date(doc.createdAt))}</p>
      <div className="flex flex-wrap items-center gap-2">
        <strong className={doc.status === "READY" ? "text-emerald-700 dark:text-emerald-300" : doc.status === "FAILED" ? "text-rose-700 dark:text-rose-300" : "text-amber-700 dark:text-amber-300"}>{statuses[doc.status]}</strong>
        {doc.status === "FAILED" && <button className={button} disabled={used >= maxDocuments} onClick={() => open({ retry: doc })}>{t("Renvoyer", "Resubmit")}</button>}
        <button className={button} onClick={() => open({ remove: doc })}>{t("Supprimer", "Delete")}</button>
      </div>
    </article>)}
    <Dialog open={!!dialog} title={dialog?.remove ? t("Supprimer ce document ?", "Delete document?") : t("Envoyer un fichier", "Upload a file")} onClose={() => open(null)}>
      {dialog && <form onSubmit={submit} className="min-w-0 space-y-3 text-sm text-dtsc-ink">
        {dialog.remove ? <p className="break-words">{dialog.remove.title}</p> : <>
          {dialog.retry && <p>{t("Sélectionnez de nouveau le fichier. La tentative précédente restera visible.", "Select the file again. The previous attempt will remain visible.")}</p>}
          <label className="block">{t("Titre facultatif", "Optional title")}<input name="title" defaultValue={dialog.retry?.title ?? ""} maxLength={120} className={input} /></label>
          <label className="block">{t("Fichier", "File")} · PDF, TXT, Markdown, CSV, JSON <input name="file" type="file" required accept=".pdf,.txt,.md,.csv,.json" className={input} /></label>
        </>}
        {error && <p role="alert">{error}</p>}
        <button disabled={busy} className={button}>{busy ? t("Traitement…", "Working…") : dialog.remove ? t("Confirmer la suppression", "Confirm deletion") : t("Envoyer", "Upload")}</button>
      </form>}
    </Dialog>
  </section>;
}
