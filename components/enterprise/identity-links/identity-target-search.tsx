"use client";

import { useEffect, useRef, useState } from "react";
import { useAppLocale } from "@/components/i18n/locale-provider";
import type { IdentityAdminTarget } from "@/components/enterprise/identity-links/identity-admin-detail";

export function IdentityTargetSearch({ organizationId, onResults }: {
  organizationId: string;
  onResults: (targets: IdentityAdminTarget[] | null) => void;
}) {
  const english = useAppLocale() === "en";
  const tr = (fr: string, en: string) => english ? en : fr;
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState("");
  const [applied, setApplied] = useState<{ query: string; kind: string; page: number; hasMore: boolean; count: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  async function run(nextQuery: string, nextKind: string, page: number) {
    controller.current?.abort();
    const abort = new AbortController();
    controller.current = abort;
    setBusy(true); setError(""); setApplied(null);
    onResults([]);
    try {
      const response = await fetch(`/api/enterprise/${encodeURIComponent(organizationId)}/identity-link-targets`, {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ query: nextQuery.trim(), kind: nextKind, page }), signal: abort.signal, cache: "no-store",
      });
      const data = await response.json().catch(() => null);
      if (!response.ok || !Array.isArray(data?.targets)) throw new Error(response.status === 429 ? tr("Trop de recherches. Réessayez.", "Too many searches. Retry shortly.") : tr("Recherche impossible. Réessayez.", "Search failed. Try again."));
      if (abort.signal.aborted) return;
      onResults(data.targets);
      setApplied({ query: nextQuery, kind: nextKind, page: data.page, hasMore: data.hasMore, count: data.targets.length });
    } catch (cause) {
      if (!abort.signal.aborted) setError(cause instanceof Error ? cause.message : tr("Recherche impossible.", "Search failed."));
    } finally {
      if (!abort.signal.aborted) setBusy(false);
    }
  }
  function reset() {
    controller.current?.abort(); setQuery(""); setKind(""); setApplied(null); setBusy(false); setError(""); onResults(null);
  }
  return (
    <div data-identity-target-search className="grid min-w-0 gap-2">
      <div className="grid min-w-0 gap-2 sm:grid-cols-2">
        <label className="min-w-0 text-sm font-bold">{tr("Rechercher une fiche", "Search business records")}<input value={query} maxLength={120} onChange={event => setQuery(event.target.value)} onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); if (!busy) void run(query, kind, 1); } }} className="mt-1 min-h-11 w-full min-w-0 rounded-xl border border-dtsc-border bg-dtsc-surface px-3" placeholder={tr("Nom, référence ou contact", "Name, reference or contact")} /></label>
        <label className="min-w-0 text-sm font-bold">{tr("Type de fiche", "Record type")}<select value={kind} onChange={event => setKind(event.target.value)} className="mt-1 min-h-11 w-full min-w-0 rounded-xl border border-dtsc-border bg-dtsc-surface px-3">
          <option value="">{tr("Tous les types", "All types")}</option><option value="businessPartyId">{tr("Tiers", "Business parties")}</option><option value="businessPartyContactId">{tr("Contact de tiers", "Party contacts")}</option><option value="supplierId">{tr("Fournisseur personne", "Individual suppliers")}</option><option value="supplierContactId">{tr("Contact fournisseur", "Supplier contacts")}</option><option value="employeeId">{tr("Employé ou collaborateur", "Employees or collaborators")}</option>
        </select></label>
      </div>
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <button type="button" disabled={busy} onClick={() => void run(query, kind, 1)} className="min-h-11 rounded-xl border border-dtsc-border px-3 text-sm font-bold text-dtsc-blue">{busy ? tr("Recherche…", "Searching…") : tr("Rechercher les fiches", "Search records")}</button>
        <button type="button" onClick={reset} className="min-h-11 rounded-xl px-3 text-sm text-dtsc-muted">{tr("Réinitialiser", "Reset")}</button>
        {applied && <span role="status" className="text-xs text-dtsc-muted">{applied.count} {tr("fiches sur cette page", "records on this page")} · Page {applied.page}</span>}
        {applied && applied.page > 1 && <button type="button" onClick={() => void run(applied.query, applied.kind, applied.page - 1)} className="min-h-11 rounded-xl border border-dtsc-border px-3 text-sm">{tr("Précédent", "Previous")}</button>}
        {applied?.hasMore && applied.page < 10000 && <button type="button" onClick={() => void run(applied.query, applied.kind, applied.page + 1)} className="min-h-11 rounded-xl border border-dtsc-border px-3 text-sm">{tr("Suivant", "Next")}</button>}
      </div>
      {error && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{error}</p>}
    </div>
  );
}
