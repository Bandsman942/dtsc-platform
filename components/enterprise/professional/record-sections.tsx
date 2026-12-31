"use client";

import { useEffect, useState, type ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { professionalErpT, useProfessionalErpLocale } from "@/components/enterprise/professional/professional-erp-i18n";
import { ProfessionalError, ProfessionalLoading, professionalRequest } from "@/components/enterprise/professional/professional-erp-ui";

/** One part of a record, open from the start, that folds. */
export function RecordSection({ title, count, children, open = true }: { title: string; count?: number; children: ReactNode; open?: boolean }) {
  return <details open={open} className="group min-w-0 border-t border-dtsc-border pt-2">
    <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-control text-heading text-dtsc-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus [&::-webkit-details-marker]:hidden"><ChevronRight className="size-4 shrink-0 transition-transform group-open:rotate-90" aria-hidden="true" /><span className="min-w-0 break-words">{title}</span>{count ? <span className="text-meta font-normal tabular-nums text-dtsc-muted">{count}</span> : null}</summary>
    <div className="grid min-w-0 gap-3 pb-1 pt-1">{children}</div>
  </details>;
}

/** A longer text of a record, under its name. */
export function RecordWords({ title, children }: { title: string; children: string }) {
  return <section className="min-w-0"><h3 className="text-heading text-dtsc-ink">{title}</h3><p className="mt-1 whitespace-pre-wrap text-body text-dtsc-ink [overflow-wrap:anywhere]">{children}</p></section>;
}

export type RecordChange = { field: string; from: string | number | boolean | null; to?: string | number | boolean | null };
export type RecordEvent = { id: string; type: string; at: string; actor: string | null; subject: string | null; comment: string | null; reason?: string | null; changes: RecordChange[] };

/** Who changed what on a record, and when. Read when it is asked for; the screen of the record knows how to say it. */
export function RecordHistory({ endpoint, say, field, former }: { endpoint: string; say: (entry: RecordEvent) => { what: string; comment: string | null }; field: (name: string, entry: RecordEvent) => string; former: (change: RecordChange) => string }) {
  const locale = useProfessionalErpLocale();
  const t = (key: Parameters<typeof professionalErpT>[1], values?: Record<string, string | number>) => professionalErpT(locale, key, values);
  const [open, setOpen] = useState(false);
  const [entries, setEntries] = useState<RecordEvent[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!open || entries) return;
    let active = true;
    setError("");
    void professionalRequest<{ items: RecordEvent[] }>(endpoint)
      .then((body) => { if (active) setEntries(body.items); })
      .catch((issue) => { if (active) setError(issue instanceof Error ? issue.message : professionalErpT(locale, "hr.actionFailed")); });
    return () => { active = false; };
  }, [endpoint, entries, locale, open]);
  return <details className="group min-w-0 border-t border-dtsc-border pt-2" onToggle={(event) => setOpen(event.currentTarget.open)}>
    <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-control text-heading text-dtsc-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus [&::-webkit-details-marker]:hidden"><ChevronRight className="size-4 shrink-0 transition-transform group-open:rotate-90" aria-hidden="true" />{t("pj.history.title")}</summary>
    {error ? <ProfessionalError message={error} notify={false} /> : !entries ? open ? <ProfessionalLoading rows={2} /> : null : !entries.length ? <p className="py-2 text-meta text-dtsc-muted">{t("pj.history.none")}</p>
      : <ol className="grid min-w-0 divide-y divide-dtsc-border">{entries.map((entry) => { const said = say(entry); return <li key={entry.id} className="min-w-0 py-2.5 text-body text-dtsc-ink [overflow-wrap:anywhere]">
        <p>{said.what}{entry.subject ? <> · <span className="font-semibold">{entry.subject}</span></> : null}</p>
        {said.comment ? <p className="mt-0.5 whitespace-pre-wrap text-dtsc-muted">{said.comment}</p> : null}
        {entry.changes.length ? <ul className="mt-0.5 text-meta text-dtsc-muted">{entry.changes.map((change) => { const was = former(change); return <li key={change.field} className="whitespace-pre-wrap">{field(change.field, entry)}{was ? ` · ${t("pj.history.before", { value: was })}` : ""}</li>; })}</ul> : null}
        <p className="mt-0.5 text-meta text-dtsc-muted">{[new Intl.DateTimeFormat(locale === "en" ? "en-GB" : "fr-FR", { dateStyle: "medium", timeStyle: "short" }).format(new Date(entry.at)), entry.actor].filter(Boolean).join(" · ")}</p>
      </li>; })}</ol>}
  </details>;
}
