"use client";

import { FlaskConical, MailCheck, Send } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { useConsoleCopy } from "@/components/admin/use-console-copy";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { RichTextEditor } from "@/components/ui/rich-text-editor";
import { consoleFetch } from "@/lib/client-console-fetch";
import { toastError, toastSuccess } from "@/lib/client-toast";
import { NEWSLETTER_FOOTER } from "@/lib/mail/newsletter-footer";
import { sanitizeRichHtml } from "@/lib/rich-content";

const NAME = "{user}";
const RULES = { BROADCAST: { text: 2000, subject: 160 }, NEWSLETTER: { text: 6000, subject: 160 } } as const;
const MIN_TEXT = 10;

/** Write, check, send. Nothing leaves before the person has seen the message and the number of people who get it. */
export function MailingComposer({ kind, recipients, notified, userName, canEdit, dispatchActive }: { kind: "BROADCAST" | "NEWSLETTER"; recipients: number; notified: number; userName: string; canEdit: boolean; dispatchActive: boolean }) {
  const { tr, locale } = useConsoleCopy();
  const router = useRouter();
  const editor = useRef<HTMLDivElement>(null);
  const running = useRef(false);
  const [subject, setSubject] = useState("");
  const [content, setContent] = useState({ text: "", html: "" });
  const [draft, setDraft] = useState(0);
  const [checking, setChecking] = useState(false);
  const [pending, setPending] = useState<"test" | "send" | null>(null);
  const [error, setError] = useState("");
  const newsletter = kind === "NEWSLETTER";
  const number = (value: number) => new Intl.NumberFormat(locale === "en" ? "en-US" : "fr-FR").format(value);
  const people = number(recipients);
  const named = (value: string) => value.replace(/\{user\}/gi, userName);

  function insertName() {
    if (!editor.current) return;
    editor.current.focus();
    document.execCommand("insertText", false, NAME);
  }
  function check(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const length = content.text.trim().length;
    const { text: limit } = RULES[kind];
    if (length < MIN_TEXT) { setError(tr("Écrivez au moins {0} caractères.", [MIN_TEXT])); return; }
    if (length > limit) { setError(tr("Le message compte {0} caractères. La limite est de {1}.", [number(length), number(limit)])); return; }
    setError("");
    setChecking(true);
  }
  async function send(test: boolean) {
    if (running.current) return;
    running.current = true;
    setPending(test ? "test" : "send");
    setError("");
    const mail = { subject: subject.trim(), content: content.text, contentHtml: content.html };
    // A test goes through the same address for both: it writes to the author alone.
    const response = await (newsletter || test
      ? consoleFetch("/api/admin/newsletter-broadcast", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(test ? { ...mail, test } : mail) })
      : consoleFetch("/api/admin/broadcast", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title: mail.subject, body: mail.content, bodyHtml: mail.contentHtml }) })
    ).catch(() => null);
    const body = await response?.json().catch(() => null) as { queued?: boolean; recipientCount?: number; reasonCode?: string; incidentId?: string } | null;
    running.current = false;
    setPending(null);
    if (test && response?.ok) { toastSuccess(tr("Essai envoyé à votre adresse.")); return; }
    if (!test && response?.ok && body?.queued) {
      setChecking(false);
      setSubject("");
      setContent({ text: "", html: "" });
      setDraft((current) => current + 1);
      toastSuccess(tr("Envoi lancé vers {0} personnes. Le bilan se met à jour dans l’historique.", [number(body.recipientCount ?? recipients)]));
      router.refresh();
      return;
    }
    // An unknown outcome must never invite a second sending.
    if (!response) setError(test ? tr("Connexion interrompue. Réessayez.") : tr("Connexion interrompue. L’envoi a peut-être commencé : regardez l’historique avant de recommencer. Votre texte est conservé."));
    else if (response.status === 428) setError(tr("Action annulée : votre identité n’a pas été confirmée."));
    else if (response.status === 429) setError(tr("Trop d’essais. Attendez une heure."));
    else if (body?.reasonCode === "NEWSLETTER_REPEAT_BLOCKED") setError(tr("Cette newsletter vient d’être lancée. Le même texte reste bloqué pendant dix minutes."));
    else if (body?.reasonCode === "NO_RECIPIENT") setError(tr("Aucun abonné ne peut recevoir cette newsletter."));
    else if (body?.reasonCode === "MAIL_UNAVAILABLE") setError(tr("L’essai n’est pas parti : la messagerie ne répond pas. Vérifiez-la avant l’envoi."));
    else if (response.status === 400) setError(tr("Vérifiez l’objet et le message."));
    else setError(`${tr("Rien n’est parti. Réessayez.")}${body?.incidentId ? ` ${tr("Référence incident : {0}.", [body.incidentId])}` : ""}`);
  }
  const alert = error ? <p role="alert" className="text-sm text-dtsc-danger">{error}</p> : null;

  return (
    <div data-mailing={kind} className="min-w-0 space-y-4">
      {dispatchActive ? null : (
        <p role="status" className="rounded-group border border-dtsc-warning/25 bg-dtsc-warning-soft p-4 text-sm text-dtsc-ink">
          {newsletter ? tr("L’envoi automatique est coupé sur le serveur. La newsletter part aussitôt, mais un e-mail refusé ne sera pas réessayé tout seul.") : tr("L’envoi automatique est coupé sur le serveur. La notification part, mais les e-mails restent en attente jusqu’à sa remise en marche.")}
        </p>
      )}
      <form onSubmit={check} className="grid min-w-0 gap-4">
        <p className="text-sm text-dtsc-muted">
          {newsletter ? tr("Destinataires : {0} abonnés à la newsletter.", [people]) : tr("Destinataires : {0} comptes actifs par e-mail, dont {1} avec une notification.", [people, number(notified)])}
        </p>
        <FormField label={tr("Objet")} required><Input name="mailingSubject" value={subject} onChange={(event) => setSubject(event.target.value)} minLength={3} maxLength={RULES[kind].subject} required disabled={!canEdit} /></FormField>
        <div className="min-w-0 space-y-2">
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
            <span className="text-meta font-medium text-dtsc-ink">{tr("Message")}</span>
            <Button type="button" variant="outline" onClick={insertName} disabled={!canEdit}>{tr("Insérer le nom du destinataire")}</Button>
          </div>
          <RichTextEditor key={draft} ref={editor} textName="mailingText" htmlName="mailingHtml" disabled={!canEdit} onContentChange={setContent} placeholder={tr("Bonjour {user}, écrivez votre message ici.")} />
        </div>
        {checking ? null : alert}
        <Button type="submit" disabled={!canEdit || !recipients} className="justify-self-start"><MailCheck aria-hidden="true" />{tr("Vérifier avant l’envoi")}</Button>
      </form>

      <Dialog open={checking} title={newsletter ? tr("Envoyer la newsletter ?") : tr("Envoyer la diffusion ?")} description={newsletter ? tr("{0} abonnés vont recevoir cet e-mail. Un envoi lancé ne peut pas être rappelé.", [people]) : tr("{0} comptes vont recevoir cet e-mail, et {1} une notification. Un envoi lancé ne peut pas être rappelé.", [people, number(notified)])} onClose={() => { if (!pending) setChecking(false); }} footer={<>
        <Button type="button" variant="outline" disabled={pending !== null} onClick={() => void send(true)}><FlaskConical aria-hidden="true" />{pending === "test" ? tr("Envoi…") : tr("M’envoyer un essai")}</Button>
        <Button type="button" disabled={pending !== null} onClick={() => void send(false)}><Send aria-hidden="true" />{pending === "send" ? tr("Envoi…") : tr("Envoyer à {0} personnes", [people])}</Button>
      </>}>
        <div className="grid min-w-0 gap-3">
          {alert}
          <article data-mailing-preview aria-label={tr("Aperçu du message")} className="min-w-0 rounded-group border border-dtsc-border bg-dtsc-surface p-4">
            <h3 className="break-words text-body font-semibold text-dtsc-ink">{named(subject)}</h3>
            <div className="dtsc-publication-content mt-3 min-w-0 break-words text-sm text-dtsc-ink" dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(named(content.html)) }} />
            {newsletter ? <p className="mt-4 border-t border-dtsc-border pt-3 text-meta text-dtsc-muted">{NEWSLETTER_FOOTER}</p> : null}
          </article>
        </div>
      </Dialog>
    </div>
  );
}
