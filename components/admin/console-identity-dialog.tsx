"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { useConsoleCopy } from "@/components/admin/use-console-copy";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { CONSOLE_IDENTITY_EVENT, type ConsoleIdentityAnswer, type ConsoleIdentityRequest } from "@/lib/client-console-fetch";

/** The one identity check of the Console, opened by `consoleFetch` when the server asks for it. */
export function ConsoleIdentityDialog() {
  const { tr } = useConsoleCopy();
  const waiting = useRef<ConsoleIdentityRequest[]>([]);
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const answer = useCallback((result: ConsoleIdentityAnswer) => {
    for (const request of waiting.current.splice(0)) request.resolve(result);
    setOpen(false);
    setPassword("");
    setCode("");
    setError("");
  }, []);
  const cancelled = tr("Action annulée : votre identité n’a pas été confirmée.");
  const cancel = useCallback(() => answer({ confirmed: false, message: cancelled }), [answer, cancelled]);

  useEffect(() => {
    function receive(event: Event) {
      const request = (event as CustomEvent<ConsoleIdentityRequest>).detail;
      request.handled = true;
      waiting.current.push(request);
      setOpen(true);
    }
    window.addEventListener(CONSOLE_IDENTITY_EVENT, receive);
    return () => window.removeEventListener(CONSOLE_IDENTITY_EVENT, receive);
  }, []);

  async function confirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // The dialog can sit inside another form in the React tree: this submit is its own.
    event.stopPropagation();
    if (busy) return;
    setBusy(true);
    setError("");
    const response = await fetch("/api/auth/step-up", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password, ...(code.trim() ? { code: code.trim() } : {}) }),
    }).catch(() => null);
    setBusy(false);
    if (response?.ok) return answer({ confirmed: true });
    setError(!response
      ? tr("Connexion interrompue. Réessayez.")
      : response.status === 429
        ? tr("Trop d’essais. Attendez quinze minutes avant de recommencer.")
        : tr("Votre identité n’a pas pu être confirmée. Vérifiez votre mot de passe et votre code de sécurité."));
  }

  return (
    <Dialog
      open={open}
      title={tr("Confirmez votre identité")}
      description={tr("Cette action est sensible. Elle part dès que votre mot de passe est vérifié. La confirmation reste valable cinq minutes.")}
      onClose={cancel}
      className="max-w-md"
    >
      <form data-console-identity onSubmit={confirm} className="grid min-w-0 gap-4">
        <FormField label={tr("Votre mot de passe")} error={error} required>
          <PasswordInput
            value={password}
            onChange={(event) => { setPassword(event.target.value); setError(""); }}
            autoComplete="current-password"
            required
            showPasswordLabel={tr("Afficher le mot de passe")}
            hidePasswordLabel={tr("Masquer le mot de passe")}
          />
        </FormField>
        <FormField label={tr("Votre code de sécurité")} hint={tr("À remplir si la double authentification est active sur votre compte.")}>
          <Input value={code} onChange={(event) => setCode(event.target.value.slice(0, 30))} autoComplete="one-time-code" />
        </FormField>
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="outline" className="min-h-11" onClick={cancel}>{tr("Annuler")}</Button>
          <Button type="submit" className="min-h-11" disabled={busy || !password}>{busy ? tr("Vérification…") : tr("Confirmer")}</Button>
        </div>
      </form>
    </Dialog>
  );
}
