"use client";

import { Check, RotateCcw, Send } from "lucide-react";
import { useState } from "react";
import { useSiteMessageAction } from "@/components/admin/site-messages/use-site-message-action";
import { useConsoleCopy } from "@/components/admin/use-console-copy";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { toastError, toastSuccess } from "@/lib/client-toast";
import { CONTACT_NOTE_MAX } from "@/lib/contact-messages/contact-message";

/** What DTSC did with a message. The words stay in the history, even after a message is opened again. */
export function SiteMessageFollowUp({ id, handled, note, doneBy }: { id: string; handled: boolean; note: string | null; doneBy: string | null }) {
  const { tr } = useConsoleCopy();
  const { pending, run } = useSiteMessageAction();
  const [text, setText] = useState("");

  async function change(action: "HANDLE" | "REOPEN") {
    const answer = await run(action === "HANDLE" ? { action, id, note: text } : { action, id });
    if (answer === undefined) return;
    if (answer?.ok) toastSuccess(action === "HANDLE" ? tr("Message marqué traité.") : tr("Message remis à traiter."));
    else if (answer?.status === 409) toastError(tr("Une autre personne vient de changer ce message. La fiche est à jour."));
    else toastError(answer ? tr("Le changement n’est pas enregistré. Réessayez.") : tr("Connexion interrompue. Réessayez."));
  }

  if (handled) return (
    <div className="min-w-0 space-y-3">
      {doneBy ? <p className="text-sm text-dtsc-ink">{doneBy}</p> : null}
      {note ? <p className="max-w-[68ch] whitespace-pre-wrap break-words text-body text-dtsc-ink">{note}</p> : null}
      <Button type="button" variant="outline" disabled={pending} onClick={() => void change("REOPEN")}><RotateCcw aria-hidden="true" />{tr("Remettre à traiter")}</Button>
    </div>
  );
  return (
    <form className="grid min-w-0 max-w-2xl gap-3" onSubmit={(event) => { event.preventDefault(); void change("HANDLE"); }}>
      <FormField label={tr("Ce que vous avez fait")} hint={tr("Facultatif. Par exemple : rappelé, visite prévue lundi.")}>
        <Input multiline rows={3} name="siteMessageNote" maxLength={CONTACT_NOTE_MAX} value={text} onChange={(event) => setText(event.target.value)} />
      </FormField>
      <Button type="submit" disabled={pending} className="justify-self-start"><Check aria-hidden="true" />{pending ? tr("Enregistrement…") : tr("Marquer traité")}</Button>
    </form>
  );
}

export function SiteMessageResend({ id }: { id: string }) {
  const { tr } = useConsoleCopy();
  const { pending, run } = useSiteMessageAction();
  async function resend() {
    const answer = await run({ action: "RESEND", id });
    if (answer === undefined) return;
    if (answer?.ok) toastSuccess(tr("E-mail renvoyé."));
    else if (answer?.status === 409) toastError(tr("Cet e-mail est déjà parti, ou une autre personne le renvoie."));
    else toastError(answer ? tr("L’e-mail n’est toujours pas parti. Répondez depuis la fiche.") : tr("Connexion interrompue. Réessayez."));
  }
  return <Button type="button" variant="outline" disabled={pending} className="shrink-0" onClick={() => void resend()}><Send aria-hidden="true" />{pending ? tr("Envoi…") : tr("Renvoyer l’e-mail")}</Button>;
}
