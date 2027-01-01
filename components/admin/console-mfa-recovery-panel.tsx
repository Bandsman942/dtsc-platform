"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useConsoleCopy } from "@/components/admin/use-console-copy";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { toastError, toastSuccess } from "@/lib/client-toast";
import { securityRefusal } from "@/lib/console/security-refusals";
import { formatUserDateTime, type UserDatePreferences } from "@/lib/user-format";

type Recovery = {
  id: string; status: string; reason: string; createdAt: string; expiresAt: string;
  requestedByUserId: string;
  target: { id: string; name: string; email: string };
  requester: { name: string }; approver: { name: string } | null;
};
export function ConsoleMfaRecoveryPanel({ preferences, canManage = false, decidedBy }: { preferences: UserDatePreferences; canManage?: boolean; /** The queue: only the requests this person may answer. */ decidedBy?: string }) {
  const { tr, locale } = useConsoleCopy();
  const [asking, setAsking] = useState(false);
  const [requests, setRequests] = useState<Recovery[]>([]);
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [targetEmail, setTargetEmail] = useState("");
  const [reason, setReason] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [decision, setDecision] = useState<{ id: string; action: "APPROVE" | "REJECT" } | null>(null);

  async function load() {
    try {
      const res = await fetch("/api/admin/security/mfa-recovery", { cache: "no-store" });
      const body = await res.json().catch(() => null);
      if (!res.ok) throw new Error(tr("Les demandes n’ont pas pu être lues. Réessayez."));
      setRequests(((body.requests || []) as Recovery[]).filter((item) => !decidedBy || ![item.requestedByUserId, item.target.id].includes(decidedBy)));
      setLoaded(true);
    } catch (err) { toastError(err instanceof Error ? err.message : tr("Connexion interrompue. Réessayez.")); }
  }
  useEffect(() => { void load(); }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canManage || busy) return;
    setBusy(true);
    try {
      const auth = await fetch("/api/auth/step-up", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password, ...(code.trim() ? { code: code.trim() } : {}) }),
      });
      if (!auth.ok) throw new Error(securityRefusal(auth.status, locale));
      const url = decision
        ? "/api/admin/security/mfa-recovery/" + encodeURIComponent(decision.id)
        : "/api/admin/security/mfa-recovery";
      const body = decision ? { decision: decision.action, reason } : { targetEmail, reason };
      const res = await fetch(url, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error(securityRefusal(res.status, locale));
      toastSuccess(decision ? tr("Décision enregistrée.") : tr("Demande créée. Une autre personne doit l’accorder."));
      setPassword(""); setCode(""); setReason(""); setTargetEmail(""); setDecision(null); setAsking(false);
      await load();
    } catch (err) { toastError(err instanceof Error ? err.message : tr("Connexion interrompue. Réessayez.")); }
    finally { setBusy(false); }
  }

  const form = decision || asking;
  return (
    <section data-console-recovery className={decidedBy ? "min-w-0 space-y-4" : "min-w-0 space-y-4 border-t border-dtsc-border pt-6"}>
      <div className="min-w-0">
        <h3 className="text-heading text-dtsc-ink">{tr("Administrateur qui a perdu son téléphone")}</h3>
        <p className="mt-1 max-w-3xl text-sm text-dtsc-muted">{tr("Une personne demande, une autre accorde. Le compte ajoute ensuite une nouvelle application de codes, et toutes ses connexions se ferment.")}</p>
      </div>
      <div className="min-w-0 divide-y divide-dtsc-border border-y border-dtsc-border" aria-live="polite">
        {requests.map(item => (
          <article key={item.id} className="min-w-0 space-y-2 py-3">
            <p className="break-words text-body font-semibold text-dtsc-ink [overflow-wrap:anywhere]">{item.target.name}</p>
            <p className="break-words text-meta text-dtsc-muted [overflow-wrap:anywhere]">{item.target.email} · {tr("à décider avant {0}", [formatUserDateTime(item.expiresAt, preferences)])}</p>
            <p className="break-words text-sm text-dtsc-ink">{item.requester.name} : {item.reason}</p>
            {canManage ? (
              <div className="flex flex-wrap gap-2">
                <Button type="button" disabled={busy} onClick={() => { setDecision({ id: item.id, action: "APPROVE" }); setReason(""); }}>{tr("Accorder")}</Button>
                <Button type="button" variant="outline" disabled={busy} onClick={() => { setDecision({ id: item.id, action: "REJECT" }); setReason(""); }}>{tr("Refuser")}</Button>
              </div>
            ) : null}
          </article>
        ))}
        {loaded && requests.length === 0 ? <p className="py-4 text-sm text-dtsc-muted">{tr("Aucune demande en attente.")}</p> : null}
      </div>
      {canManage && !decidedBy && !form ? <Button type="button" variant="outline" onClick={() => setAsking(true)}>{tr("Demander une récupération")}</Button> : null}
      {canManage && form ? (
        <form onSubmit={e => void submit(e)} className="grid min-w-0 max-w-xl gap-4 rounded-group border border-dtsc-border bg-dtsc-surface p-4">
          <h4 className="text-body font-semibold text-dtsc-ink">{decision ? decision.action === "APPROVE" ? tr("Accorder la récupération") : tr("Refuser la récupération") : tr("Demander une récupération")}</h4>
          {!decision ? <FormField label={tr("E-mail de l’administrateur")} required><Input required type="email" value={targetEmail} onChange={e => setTargetEmail(e.target.value)} /></FormField> : null}
          <FormField label={tr("Motif")} hint={tr("20 caractères au moins.")} required><Input required minLength={20} maxLength={1000} value={reason} onChange={e => setReason(e.target.value)} /></FormField>
          <FormField label={tr("Votre mot de passe")} required><PasswordInput required autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} /></FormField>
          <FormField label={tr("Code du téléphone ou code de secours")} hint={tr("Si votre compte utilise la double authentification.")}><Input autoComplete="one-time-code" value={code} onChange={e => setCode(e.target.value.slice(0, 30))} /></FormField>
          <div className="flex flex-wrap gap-2">
            <Button disabled={busy || !password || reason.trim().length < 20} type="submit">{tr("Confirmer")}</Button>
            <Button type="button" variant="outline" disabled={busy} onClick={() => { setDecision(null); setAsking(false); setReason(""); setPassword(""); setCode(""); }}>{tr("Annuler")}</Button>
          </div>
        </form>
      ) : null}
    </section>
  );
}
