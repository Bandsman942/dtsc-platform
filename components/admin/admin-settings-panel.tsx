"use client";

import type { FormEvent, ReactNode, RefObject } from "react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { RichTextEditor } from "@/components/ui/rich-text-editor";
import { useAppLocale } from "@/components/i18n/locale-provider";
import { confirmSensitiveAction } from "@/lib/client-confirmation";
import { toastError, toastSuccess } from "@/lib/client-toast";
import { translate } from "@/lib/i18n";

type Settings = {
  defaultDailyMessageLimit: number;
  defaultDailyTokenLimit: number;
  chatbotEnabled: boolean;
  publicAgentEnabled: boolean;
  allowNonClientPublicationDrafts: boolean;
  maintenanceMode: boolean;
  supportAutoCloseDays: number;
  allowClientAnnouncements: boolean;
  commentEditWindowMinutes: number;
  notificationRetentionDays: number;
  signUpOtpEnabled: boolean;
  signUpOtpExpirationMinutes: number;
};

export function AdminSettingsPanel({
  settings,
  canEdit = true,
}: {
  settings: Settings;
  canEdit?: boolean;
}) {
  const router = useRouter();
  const locale = useAppLocale();
  const t = (key: string) => translate(locale, `console.reliability.${key}`);
  const [settingsSubmitting, setSettingsSubmitting] = useState(false);
  const [broadcastMessage, setBroadcastMessage] = useState("");
  const [broadcastSubmitting, setBroadcastSubmitting] = useState(false);
  const [newsletterSubmitting, setNewsletterSubmitting] = useState(false);
  const [newsletterBroadcastMessage, setNewsletterBroadcastMessage] = useState("");
  const broadcastBodyRef = useRef<HTMLDivElement>(null);
  const newsletterContentRef = useRef<HTMLDivElement>(null);

  function insertUserPlaceholder(target: RefObject<HTMLDivElement | null>) {
    const editor = target.current;
    if (!editor) {
      return;
    }

    editor.focus();
    document.execCommand("insertText", false, "{user}");
  }

  async function confirmMassSend(kind: "Broadcast" | "Newsletter") {
    const answer = await confirmSensitiveAction({
      title: t(`confirm${kind}Title`), description: t(`confirm${kind}Text`),
      confirmLabel: t("confirmSend"), cancelLabel: t("cancel"), tone: "warning",
    });
    return answer.confirmed;
  }

  async function saveSettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (settingsSubmitting) return;
    setSettingsSubmitting(true);
    const form = new FormData(event.currentTarget);
    const payload = {
      defaultDailyMessageLimit: form.get("defaultDailyMessageLimit"),
      defaultDailyTokenLimit: form.get("defaultDailyTokenLimit"),
      supportAutoCloseDays: form.get("supportAutoCloseDays"),
      commentEditWindowMinutes: form.get("commentEditWindowMinutes"),
      notificationRetentionDays: form.get("notificationRetentionDays"),
      chatbotEnabled: form.get("chatbotEnabled") === "on",
      publicAgentEnabled: form.get("publicAgentEnabled") === "on",
      allowNonClientPublicationDrafts: form.get("allowNonClientPublicationDrafts") === "on",
      maintenanceMode: form.get("maintenanceMode") === "on",
      allowClientAnnouncements: form.get("allowClientAnnouncements") === "on",
      signUpOtpEnabled: form.get("signUpOtpEnabled") === "on",
      signUpOtpExpirationMinutes: form.get("signUpOtpExpirationMinutes"),
      applyLimitsToExistingUsers: form.get("applyLimitsToExistingUsers") === "on",
      reason: form.get("reason"),
    };
    const response = await fetch("/api/admin/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }).catch(() => null);
    setSettingsSubmitting(false);
    if (!response) { toastError(t("networkSettings")); return; }
    if (!response.ok) { toastError("Impossible d'enregistrer les paramètres."); return; }
    toastSuccess("Paramètres globaux enregistrés.");
    router.refresh();
  }

  async function broadcast(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (broadcastSubmitting) return;
    const form = event.currentTarget;
    setBroadcastMessage("");
    setBroadcastSubmitting(true);
    if (!await confirmMassSend("Broadcast")) { setBroadcastSubmitting(false); return; }
    const payload = Object.fromEntries(new FormData(form).entries());

    try {
      const response = await fetch("/api/admin/broadcast", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = await response.json().catch(() => null);
      if (response.ok && body?.queued && body?.zoho?.queued) {
        const count = Number.isFinite(body.recipientCount) ? body.recipientCount : 0;
        setBroadcastMessage(
          `Diffusion mise en file pour ${count} utilisateur(s). ${body?.zoho?.personalized
            ? "L'envoi personnalisé sera traité en arrière-plan."
            : "L'envoi groupé en CCI sera traité en arrière-plan."} Ce message ne confirme pas encore la livraison des e-mails.`,
        );
        form.reset();
      } else {
        const reference = typeof body?.incidentId === "string" ? ` Référence incident : ${body.incidentId}.` : "";
        setBroadcastMessage(
          `${body?.message || "Impossible de mettre en file cette diffusion. Aucun envoi n'est confirmé."}${reference}`,
        );
      }
    } catch {
      setBroadcastMessage("Connexion momentanément indisponible. Vérifiez l'état de la diffusion avant de réessayer pour éviter un doublon.");
    } finally {
      setBroadcastSubmitting(false);
    }
  }

  async function newsletterBroadcast(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (newsletterSubmitting) return;
    const form = event.currentTarget;
    setNewsletterBroadcastMessage("");
    setNewsletterSubmitting(true);
    if (!await confirmMassSend("Newsletter")) { setNewsletterSubmitting(false); return; }
    const payload = Object.fromEntries(new FormData(form).entries());
    const response = await fetch("/api/admin/newsletter-broadcast", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }).catch(() => null);
    const body = await response?.json().catch(() => null);
    setNewsletterSubmitting(false);
    if (!response) {
      setNewsletterBroadcastMessage(t("newsletterNetwork"));
    } else if (!response.ok) {
      setNewsletterBroadcastMessage(body?.message || "Impossible d'envoyer la diffusion newsletter.");
    } else if (!body?.zoho?.sent) {
      setNewsletterBroadcastMessage(t("newsletterNotSent"));
    } else {
      setNewsletterBroadcastMessage(body.zoho.personalized
        ? `Email personnalisé transmis à ${body.zoho.delivered || 0} abonné(s) newsletter.`
        : `Email transmis à ${body.recipientCount || 0} abonné(s) newsletter en CCI.`);
      form.reset();
    }
  }

  return (
    <section className="grid gap-6 xl:grid-cols-2">
      <div className="dtsc-card p-6">
        <h2 className="font-black text-dtsc-ink">Paramètres globaux</h2>
        <p className="mt-1 text-sm text-dtsc-muted">Réglages appliqués aux futurs comptes et, si demandé, aux comptes existants.</p>
        <form data-admin-settings-form onSubmit={saveSettings} className="mt-5 grid gap-4 md:grid-cols-2">
          <Field label="Messages / jour">
            <Input name="defaultDailyMessageLimit" type="number" defaultValue={settings.defaultDailyMessageLimit} min={1} max={1000} />
          </Field>
          <Field label="Tokens / jour">
            <Input name="defaultDailyTokenLimit" type="number" defaultValue={settings.defaultDailyTokenLimit} min={1000} max={2000000} />
          </Field>
          <Field label="Auto-clôture support (jours)">
            <Input name="supportAutoCloseDays" type="number" defaultValue={settings.supportAutoCloseDays} min={1} max={90} />
          </Field>
          <Field label="Modification commentaires (minutes)">
            <Input name="commentEditWindowMinutes" type="number" defaultValue={settings.commentEditWindowMinutes} min={1} max={1440} />
          </Field>
          <Field label="Rétention notifications (jours)">
            <Input name="notificationRetentionDays" type="number" defaultValue={settings.notificationRetentionDays} min={7} max={365} />
          </Field>
          <Field label="Expiration OTP inscription (minutes)">
            <Input name="signUpOtpExpirationMinutes" type="number" defaultValue={settings.signUpOtpExpirationMinutes} min={2} max={60} />
          </Field>
          <label className="flex items-center justify-between rounded-xl border border-dtsc-border bg-dtsc-page px-4 py-3 text-sm font-bold text-dtsc-ink">
            Chatbot actif
            <input name="chatbotEnabled" type="checkbox" defaultChecked={settings.chatbotEnabled} className="h-4 w-4 accent-cyan-500" />
          </label>
          <label className="flex items-center justify-between rounded-xl border border-dtsc-border bg-dtsc-page px-4 py-3 text-sm font-bold text-dtsc-ink">
            Assistant IA landing page
            <input name="publicAgentEnabled" type="checkbox" defaultChecked={settings.publicAgentEnabled} className="h-4 w-4 accent-cyan-500" />
          </label>
          <label className="flex items-center justify-between gap-4 rounded-xl border border-dtsc-border bg-dtsc-page px-4 py-3 text-sm font-bold text-dtsc-ink">
            Brouillons publics par non-clients
            <input name="allowNonClientPublicationDrafts" type="checkbox" defaultChecked={settings.allowNonClientPublicationDrafts} className="h-4 w-4 accent-cyan-500" />
          </label>
          <label className="flex items-center justify-between rounded-xl border border-dtsc-border bg-dtsc-page px-4 py-3 text-sm font-bold text-dtsc-ink">
            Mode maintenance
            <input name="maintenanceMode" type="checkbox" defaultChecked={settings.maintenanceMode} className="h-4 w-4 accent-cyan-500" />
          </label>
          <label className="flex items-center justify-between rounded-xl border border-dtsc-border bg-dtsc-page px-4 py-3 text-sm font-bold text-dtsc-ink">
            Clients peuvent publier annonces
            <input name="allowClientAnnouncements" type="checkbox" defaultChecked={settings.allowClientAnnouncements} className="h-4 w-4 accent-cyan-500" />
          </label>
          <label className="flex items-center justify-between rounded-xl border border-dtsc-border bg-dtsc-page px-4 py-3 text-sm font-bold text-dtsc-ink">
            OTP obligatoire à l&apos;inscription
            <input name="signUpOtpEnabled" type="checkbox" defaultChecked={settings.signUpOtpEnabled} className="h-4 w-4 accent-cyan-500" />
          </label>
          <Field label="Motif du changement">
            <Input name="reason" required minLength={3} maxLength={500} placeholder="Motif administratif et impact attendu" />
          </Field>
          <label className="md:col-span-2 flex items-center justify-between rounded-xl border border-dtsc-border bg-dtsc-page px-4 py-3 text-sm font-bold text-dtsc-ink">
            Appliquer les limites à tous les utilisateurs existants
            <input name="applyLimitsToExistingUsers" type="checkbox" className="h-4 w-4 accent-cyan-500" />
          </label>
          <div className="md:col-span-2 flex flex-wrap items-center gap-3">
            <Button disabled={!canEdit || settingsSubmitting} title={canEdit ? "Enregistrer les paramètres globaux." : "Modification réservée au rôle ADMIN."} className="rounded-xl bg-[#002b5b] text-white hover:bg-[#001736]">{settingsSubmitting ? t("saving") : "Enregistrer"}</Button>
          </div>
        </form>
      </div>

      <div className="dtsc-card p-6">
        <h2 className="font-black text-dtsc-ink">Diffusion utilisateurs</h2>
        <p className="mt-1 text-sm text-dtsc-muted">
          Crée une notification interne et met en file un email pour les utilisateurs actifs. Ajoutez <span className="font-black text-cyan-300">{"{user}"}</span> pour remplacer automatiquement par le nom du destinataire.
        </p>
        <form onSubmit={broadcast} className="mt-5 space-y-3">
          <Input name="title" placeholder="Objet / titre" required disabled={!canEdit} />
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-dtsc-border bg-dtsc-page p-2 text-xs text-dtsc-muted">
            <span>Variable disponible:</span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="rounded-lg border-cyan-400/40 text-cyan-200 hover:bg-cyan-400/10"
              onClick={() => insertUserPlaceholder(broadcastBodyRef)}
              disabled={!canEdit}
            >
              Insérer {"{user}"}
            </Button>
          </div>
          <RichTextEditor
            ref={broadcastBodyRef}
            textName="body"
            htmlName="bodyHtml"
            disabled={!canEdit}
            placeholder="Bonjour {user}, collez ici un message riche ou rédigez votre diffusion..."
          />
          <p className="text-xs leading-6 text-dtsc-muted">
            Sans <span className="font-bold text-dtsc-ink">{"{user}"}</span>, l&apos;envoi est groupé en CCI. Avec <span className="font-bold text-dtsc-ink">{"{user}"}</span>, chaque destinataire reçoit une version personnalisée.
          </p>
          <Button disabled={!canEdit || broadcastSubmitting} title={canEdit ? "Créer une notification et mettre l'email en file pour les utilisateurs actifs." : "Modification réservée au rôle ADMIN."} className="rounded-xl bg-[#002b5b] text-white hover:bg-[#001736]">{broadcastSubmitting ? "Mise en file en cours..." : "Notifier et mettre en file"}</Button>
        </form>
      </div>

      <div className="dtsc-card p-6 xl:col-span-2">
        <h2 className="font-black text-dtsc-ink">Diffusion newsletter</h2>
        <p className="mt-1 text-sm text-dtsc-muted">
          Envoie un email aux visiteurs inscrits via le formulaire public. La variable <span className="font-black text-cyan-300">{"{user}"}</span> reprend le nom saisi lors de l&apos;inscription newsletter.
        </p>
        <form data-newsletter-form onSubmit={newsletterBroadcast} className="mt-5 grid gap-3 lg:grid-cols-[320px_1fr_auto]">
          <Input name="subject" placeholder="Objet de l'email newsletter" required disabled={!canEdit} />
          <div className="grid gap-2">
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-dtsc-border bg-dtsc-page p-2 text-xs text-dtsc-muted">
              <span>Variable disponible:</span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="rounded-lg border-cyan-400/40 text-cyan-200 hover:bg-cyan-400/10"
                onClick={() => insertUserPlaceholder(newsletterContentRef)}
                disabled={!canEdit}
              >
                Insérer {"{user}"}
              </Button>
            </div>
            <RichTextEditor
              ref={newsletterContentRef}
              textName="content"
              htmlName="contentHtml"
              disabled={!canEdit}
              placeholder="Bonjour {user}, collez ici le contenu riche de votre newsletter..."
            />
          </div>
          <div className="grid content-start gap-2">
            <Button disabled={!canEdit || newsletterSubmitting} title={canEdit ? "Envoyer la diffusion aux abonnés newsletter." : "Modification réservée au rôle ADMIN."} className="rounded-xl bg-[#002b5b] text-white hover:bg-[#001736]">{newsletterSubmitting ? t("sending") : "Envoyer"}</Button>
            <p className="text-xs leading-5 text-dtsc-muted">Les destinataires restent en CCI.</p>
          </div>
        </form>
      </div>
      <Dialog open={Boolean(broadcastMessage)} title="Diffusion DTSC" onClose={() => setBroadcastMessage("")}>
        <p className="text-sm leading-7 text-dtsc-muted">{broadcastMessage}</p>
      </Dialog>
      <Dialog open={Boolean(newsletterBroadcastMessage)} title="Diffusion newsletter" onClose={() => setNewsletterBroadcastMessage("")}>
        <p className="text-sm leading-7 text-dtsc-muted">{newsletterBroadcastMessage}</p>
      </Dialog>
    </section>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="grid gap-1 text-xs font-black uppercase tracking-[0.12em] text-dtsc-muted">
      {label}
      {children}
    </label>
  );
}
