"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Search } from "lucide-react";
import { useConsoleCopy } from "@/components/admin/use-console-copy";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { StatusBadge } from "@/components/workspace/status-badge";
import { toastError, toastSuccess } from "@/lib/client-toast";
import { securityRefusal } from "@/lib/console/security-refusals";
import { formatUserDateTime, type UserDatePreferences } from "@/lib/user-format";

type Row = { id: string; userId: string; name: string; email: string; device: string; createdAt: string; lastSeenAt: string; current: boolean };
type Result = { sessions: Row[]; total: number; nextCursor: string | null };

export function ConsoleSessionsSecurityPanel({ canManage, preferences }: { canManage: boolean; preferences: UserDatePreferences }) {
  const { tr, locale } = useConsoleCopy();
  const [rows, setRows] = useState<Row[]>([]);
  const [total, setTotal] = useState(0);
  const [search, setSearch] = useState("");
  const [cursor, setCursor] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [selected, setSelected] = useState<Row | null>(null);
  const [reason, setReason] = useState("");
  const [password, setPassword] = useState("");
  async function load(nextCursor?: string, query = search) {
    setBusy(true);
    try {
      const params = new URLSearchParams();
      if (query.trim()) params.set("search", query.trim().slice(0, 120));
      if (nextCursor) params.set("cursor", nextCursor);
      const res = await fetch("/api/admin/security/sessions?" + params.toString(), { cache: "no-store" });
      const body = await res.json().catch(() => null) as Result & { error?: string };
      if (!res.ok) throw new Error(tr("Les connexions n’ont pas pu être lues. Réessayez."));
      setRows((prev) => nextCursor ? [...prev, ...body.sessions] : body.sessions);
      setTotal(body.total);
      setCursor(body.nextCursor);
      setLoaded(true);
    } catch (e) { toastError(e instanceof Error ? e.message : tr("Connexion interrompue. Réessayez.")); }
    finally { setBusy(false); }
  }
  useEffect(() => { void load(undefined, ""); }, []); // Initial request, no background polling.
  async function revoke(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected) return;
    setBusy(true);
    try {
      const res = await fetch("/api/admin/security/sessions", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: selected.userId, sessionId: selected.id, reason, password }),
      });
      if (!res.ok) throw new Error(securityRefusal(res.status, locale));
      setSelected(null); setPassword(""); setReason("");
      toastSuccess(tr("Connexion fermée."));
      if (selected.current) window.location.assign("/session-expired");
      else await load();
    } catch (e) { toastError(e instanceof Error ? e.message : tr("Connexion interrompue. Réessayez.")); }
    finally { setBusy(false); }
  }
  /** A browser says who it is in a long technical line: only its name and its system are useful here. */
  const device = (agent: string) => {
    const browser = /Edg\//.test(agent) ? "Edge" : /OPR\//.test(agent) ? "Opera" : /Firefox\//.test(agent) ? "Firefox" : /Chrome\//.test(agent) ? "Chrome" : /Safari\//.test(agent) ? "Safari" : null;
    const system = /Android/.test(agent) ? "Android" : /iPhone|iPad/.test(agent) ? "iOS" : /Windows/.test(agent) ? "Windows" : /Mac OS/.test(agent) ? "macOS" : /Linux/.test(agent) ? "Linux" : null;
    return [browser, system].filter(Boolean).join(" · ") || tr("Appareil non reconnu");
  };
  return (
    <section data-console-sessions className="min-w-0 space-y-4 border-t border-dtsc-border pt-6">
      <div className="min-w-0">
        <h3 className="text-heading text-dtsc-ink">{tr("Connexions en cours")}</h3>
        <p className="mt-1 max-w-3xl text-sm text-dtsc-muted">{loaded ? tr("Connexions ouvertes, tous comptes confondus : {0}.", [total.toLocaleString(preferences.locale === "en" ? "en-US" : "fr-FR")]) : tr("Lecture…")} {canManage ? tr("En fermer une déconnecte la personne aussitôt.") : ""}</p>
      </div>
      <form role="search" onSubmit={(e) => { e.preventDefault(); void load(undefined, search); }} className="flex min-w-0 gap-2 sm:max-w-xl">
        <Input type="search" maxLength={120} value={search} onChange={e => setSearch(e.target.value)} aria-label={tr("Nom ou e-mail")} placeholder={tr("Nom ou e-mail")} />
        <Button type="submit" variant="outline" disabled={busy}><Search aria-hidden="true" />{tr("Chercher")}</Button>
      </form>
      <div className="min-w-0 divide-y divide-dtsc-border border-y border-dtsc-border" aria-live="polite">
        {rows.map((row) => (
          <div key={row.id} data-console-session className="min-w-0 py-3">
            <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="break-words text-body font-semibold text-dtsc-ink [overflow-wrap:anywhere]">{row.name}</p>
                <p className="break-words text-meta text-dtsc-muted [overflow-wrap:anywhere]">{row.email} · {device(row.device)} · {tr("vu le {0}", [formatUserDateTime(row.lastSeenAt, preferences)])}</p>
                {row.current ? <StatusBadge tone="info">{tr("Cet appareil")}</StatusBadge> : null}
              </div>
              {canManage && selected?.id !== row.id ? <Button type="button" disabled={busy} variant="outline" aria-label={tr("Fermer la connexion de {0}", [row.name])} onClick={() => { setSelected(row); setReason(""); setPassword(""); }}>{tr("Fermer")}</Button> : null}
            </div>
            {selected?.id === row.id ? (
              <form onSubmit={(e) => void revoke(e)} className="mt-3 grid min-w-0 max-w-xl gap-4 rounded-group border border-dtsc-warning/25 bg-dtsc-warning-soft p-4">
                <p className="text-sm text-dtsc-ink">{tr("La personne devra se connecter de nouveau. Votre motif est gardé dans le journal.")}</p>
                <FormField label={tr("Motif")} hint={tr("10 caractères au moins.")} required><Input required minLength={10} maxLength={500} value={reason} onChange={e => setReason(e.target.value)} /></FormField>
                <FormField label={tr("Votre mot de passe")} required><PasswordInput required autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} /></FormField>
                <div className="flex flex-wrap gap-2">
                  <Button type="submit" disabled={busy || reason.trim().length < 10 || !password}>{tr("Fermer la connexion")}</Button>
                  <Button variant="outline" type="button" disabled={busy} onClick={() => { setSelected(null); setPassword(""); }}>{tr("Annuler")}</Button>
                </div>
              </form>
            ) : null}
          </div>
        ))}
        {loaded && rows.length === 0 ? <p className="py-4 text-sm text-dtsc-muted">{tr("Aucune connexion ne correspond.")}</p> : null}
      </div>
      {cursor ? <Button type="button" variant="outline" onClick={() => void load(cursor)} disabled={busy}>{tr("Afficher plus")}</Button> : null}
    </section>
  );
}
