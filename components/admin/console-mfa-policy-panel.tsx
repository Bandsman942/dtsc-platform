"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useConsoleCopy } from "@/components/admin/use-console-copy";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { PasswordInput } from "@/components/ui/password-input";
import { Input } from "@/components/ui/input";
import { toastError, toastSuccess } from "@/lib/client-toast";
import { securityRefusal } from "@/lib/console/security-refusals";

type MfaPolicy = { requireMfaForAllUsers: boolean; requireMfaForDtscInternal: boolean };
export function ConsoleMfaPolicyPanel({ canManage, staff }: { canManage: boolean; /** DTSC accounts, and how many already use it. */ staff: { total: number; protected: number } }) {
  const { tr, locale } = useConsoleCopy();
  const [policy, setPolicy] = useState<MfaPolicy | null>(null);
  const [saved, setSaved] = useState<MfaPolicy | null>(null);
  const [busy, setBusy] = useState(false);
  const [password, setPassword] = useState("");
  const [reason, setReason] = useState("");
  const [code, setCode] = useState("");
  const [factorEnabled, setFactorEnabled] = useState(true);
  const [factorLoaded, setFactorLoaded] = useState(false);

  async function refresh() {
    const res = await fetch("/api/admin/security/mfa-policy", { cache: "no-store" });
    const body = await res.json().catch(() => null);
    if (!res.ok) throw new Error("Unavailable");
    setPolicy(body.policy);
    setSaved(body.policy);
  }
  useEffect(() => { void refresh().catch(() => toastError(tr("La règle n’a pas pu être lue. Actualisez la page."))); }, [tr]);
  useEffect(() => {
    void fetch("/api/account/security/totp", { cache: "no-store" })
      .then(async r => { if (!r.ok) throw new Error("Unavailable"); return r.json(); })
      .then(data => { setFactorEnabled(Boolean(data.enabled)); setFactorLoaded(true); })
      .catch(() => { setFactorEnabled(true); setFactorLoaded(false); });
  }, []);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!policy) return;
    setBusy(true);
    try {
      const elevated = await fetch("/api/auth/step-up", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password, ...(factorEnabled ? { code } : {}) }),
      });
      if (!elevated.ok) throw new Error(securityRefusal(elevated.status, locale));
      const res = await fetch("/api/admin/security/mfa-policy", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...policy, reason, password }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) throw new Error(securityRefusal(res.status, locale));
      setPolicy(body.policy); setSaved(body.policy); setPassword(""); setReason(""); setCode("");
      toastSuccess(tr("Règle enregistrée."));
    } catch (error) { toastError(error instanceof Error ? error.message : tr("Connexion interrompue. Réessayez.")); }
    finally { setBusy(false); }
  }

  const changed = Boolean(policy && saved && (policy.requireMfaForAllUsers !== saved.requireMfaForAllUsers || policy.requireMfaForDtscInternal !== saved.requireMfaForDtscInternal));
  const choice = (key: keyof MfaPolicy, label: string, text: string) => (
    <label className="flex min-h-11 min-w-0 items-start gap-3 py-3">
      <input type="checkbox" className="mt-1 size-5 shrink-0 accent-dtsc-action" disabled={!canManage || busy} checked={Boolean(policy?.[key])} onChange={e => setPolicy(p => p && ({ ...p, [key]: e.target.checked }))} />
      <span className="min-w-0 text-body font-medium text-dtsc-ink">{label}<span className="block text-sm font-normal text-dtsc-muted">{text}</span></span>
    </label>
  );
  return (
    <section data-console-mfa-policy className="min-w-0 space-y-3">
      <h3 className="text-heading text-dtsc-ink">{tr("Double authentification")}</h3>
      <p className="max-w-3xl text-sm text-dtsc-muted">{tr("Un code du téléphone s’ajoute au mot de passe. Une entreprise peut exiger plus, jamais moins.")}</p>
      {policy ? (
        <form onSubmit={(e) => void save(e)} className="min-w-0 space-y-4">
          <div className="min-w-0 divide-y divide-dtsc-border border-y border-dtsc-border">
            {choice("requireMfaForDtscInternal", tr("Obligatoire pour l’équipe DTSC"), tr("Comptes DTSC qui l’utilisent déjà : {0} sur {1}.", [staff.protected, staff.total]))}
            {choice("requireMfaForAllUsers", tr("Obligatoire pour tous les comptes"), tr("Clients compris."))}
          </div>
          {canManage ? changed ? (
            <div className="grid min-w-0 max-w-xl gap-4 rounded-group border border-dtsc-warning/25 bg-dtsc-warning-soft p-4">
              <p className="text-sm text-dtsc-ink">{tr("À sa prochaine connexion, chaque personne concernée devra ajouter l’application de codes ou saisir un code.")}</p>
              <FormField label={tr("Motif")} hint={tr("10 caractères au moins.")} required><Input required minLength={10} maxLength={500} value={reason} onChange={e => setReason(e.target.value)} /></FormField>
              <FormField label={tr("Votre mot de passe")} required><PasswordInput required autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} /></FormField>
              {factorEnabled ? <FormField label={tr("Code du téléphone ou code de secours")} required><Input required autoComplete="one-time-code" value={code} onChange={e => setCode(e.target.value.slice(0, 30))} /></FormField> : null}
              <div className="flex flex-wrap gap-2">
                <Button disabled={busy || !factorLoaded || !password || reason.trim().length < 10 || (factorEnabled && code.trim().length < 6)}>{tr("Appliquer")}</Button>
                <Button type="button" variant="outline" disabled={busy} onClick={() => setPolicy(saved)}>{tr("Annuler")}</Button>
              </div>
            </div>
          ) : null : <p className="text-sm text-dtsc-muted">{tr("Vous pouvez consulter cette règle, pas la modifier.")}</p>}
        </form>
      ) : <p className="text-sm text-dtsc-muted" aria-live="polite">{tr("Lecture…")}</p>}
    </section>
  );
}
