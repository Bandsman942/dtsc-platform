"use client";

import { confirmShorterRetention, NotificationRetentionStatus, type NotificationRetentionState } from "@/components/admin/notification-retention";
import { BroadcastHistory } from "@/components/admin/broadcast-history";
import { useConsoleCopy } from "@/components/admin/use-console-copy";
import type { FormEvent, ReactNode, RefObject } from "react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { RichTextEditor } from "@/components/ui/rich-text-editor";
import { useAppLocale } from "@/components/i18n/locale-provider";
import { confirmSensitiveAction } from "@/lib/client-confirmation";
import { consoleFetch } from "@/lib/client-console-fetch";
import type { BroadcastSummary } from "@/lib/mail/broadcast-summary";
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
  notificationRetention,
  broadcasts,
  canEdit = true,
}: {
  settings: Settings;
  notificationRetention: NotificationRetentionState;
  broadcasts: BroadcastSummary[];
  canEdit?: boolean;
}) {
  const { tr } = useConsoleCopy();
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
    const days = Number(payload.notificationRetentionDays);
    if (days < settings.notificationRetentionDays) {
      const confirmed = await confirmShorterRetention(days, notificationRetention.active, locale);
      if (!confirmed) {
        setSettingsSubmitting(false);
        if (confirmed === null) toastError(translate(locale, "console.notificationRetention.countFailed"));
        return;
      }
    }
    const response = await consoleFetch("/api/admin/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }).catch(() => null);
    setSettingsSubmitting(false);
    if (!response) { toastError(t("networkSettings")); return; }
    if (!response.ok) { toastError(tr("Impossible d'enregistrer les paramètres.")); return; }
    toastSuccess(tr("Paramètres globaux enregistrés."));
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
      const response = await consoleFetch("/api/admin/broadcast", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = await response.json().catch(() => null);
      if (response.ok && body?.queued && body?.zoho?.queued) {
        const count = Number.isFinite(body.recipientCount) ? body.recipientCount : 0;
        setBroadcastMessage(
          tr("Diffusion mise en file pour {0} utilisateur(s). {1} Ce message ne confirme pas encore la livraison des e-mails.", [count, body?.zoho?.personalized
            ? tr("L'envoi personnalisé sera traité en arrière-plan.")
            : tr("L'envoi groupé en CCI sera traité en arrière-plan.")]),
        );
        form.reset();
        router.refresh();
      } else {
        const reference = typeof body?.incidentId === "string" ? ` ${tr("Référence incident : {0}.", [body.incidentId])}` : "";
        setBroadcastMessage(
          `${body?.message || tr("Impossible de mettre en file cette diffusion. Aucun envoi n'est confirmé.")}${reference}`,
        );
      }
    } catch {
      setBroadcastMessage(tr("Connexion momentanément indisponible. Vérifiez l'état de la diffusion avant de réessayer pour éviter un doublon."));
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
    const response = await consoleFetch("/api/admin/newsletter-broadcast", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }).catch(() => null);
    const body = await response?.json().catch(() => null);
    setNewsletterSubmitting(false);
    if (!response) {
      setNewsletterBroadcastMessage(t("newsletterNetwork"));
    } else if (!response.ok) {
      setNewsletterBroadcastMessage(body?.message || tr("Impossible d'envoyer la diffusion newsletter."));
    } else if (!body?.zoho?.sent) {
      setNewsletterBroadcastMessage(t("newsletterNotSent"));
    } else {
      setNewsletterBroadcastMessage(body.zoho.personalized
        ? tr("Email personnalisé transmis à {0} abonné(s) newsletter.", [body.zoho.delivered || 0])
        : tr("Email transmis à {0} abonné(s) newsletter en CCI.", [body.recipientCount || 0]));
      form.reset();
    }
  }

  return (
    <section className="grid gap-6 xl:grid-cols-2">
      <div className="dtsc-card p-6">
        <h2 className="font-black text-dtsc-ink">{tr("Paramètres globaux")}</h2>
        <p className="mt-1 text-sm text-dtsc-muted">{tr("Réglages appliqués aux futurs comptes et, si demandé, aux comptes existants.")}</p>
        <form data-admin-settings-form onSubmit={saveSettings} className="mt-5 grid gap-4 md:grid-cols-2">
          <Field label={tr("Messages / jour")}>
            <Input name="defaultDailyMessageLimit" type="number" defaultValue={settings.defaultDailyMessageLimit} min={1} max={1000} />
          </Field>
          <Field label={tr("Tokens / jour")}>
            <Input name="defaultDailyTokenLimit" type="number" defaultValue={settings.defaultDailyTokenLimit} min={1000} max={2000000} />
          </Field>
          <Field label={tr("Auto-clôture support (jours)")}>
            <Input name="supportAutoCloseDays" type="number" defaultValue={settings.supportAutoCloseDays} min={1} max={90} />
          </Field>
          <Field label={tr("Modification commentaires (minutes)")}>
            <Input name="commentEditWindowMinutes" type="number" defaultValue={settings.commentEditWindowMinutes} min={1} max={1440} />
          </Field>
          <div className="md:col-span-2">
            <Field label={translate(locale, "console.notificationRetention.label")}>
              <Input name="notificationRetentionDays" type="number" required aria-describedby="notification-retention-status" defaultValue={settings.notificationRetentionDays} min={7} max={365} className="sm:max-w-48" />
            </Field>
            <NotificationRetentionStatus id="notification-retention-status" state={notificationRetention} />
          </div>
          <Field label={tr("Expiration OTP inscription (minutes)")}>
            <Input name="signUpOtpExpirationMinutes" type="number" defaultValue={settings.signUpOtpExpirationMinutes} min={2} max={60} />
          </Field>
          <label className="flex items-center justify-between rounded-xl border border-dtsc-border bg-dtsc-page px-4 py-3 text-sm font-bold text-dtsc-ink">
            {tr("Chatbot actif")}
            <input name="chatbotEnabled" type="checkbox" defaultChecked={settings.chatbotEnabled} className="h-4 w-4 accent-cyan-500" />
          </label>
          <label className="flex items-center justify-between rounded-xl border border-dtsc-border bg-dtsc-page px-4 py-3 text-sm font-bold text-dtsc-ink">
            {tr("Assistant IA landing page")}
            <input name="publicAgentEnabled" type="checkbox" defaultChecked={settings.publicAgentEnabled} className="h-4 w-4 accent-cyan-500" />
          </label>
          <label className="flex items-center justify-between gap-4 rounded-xl border border-dtsc-border bg-dtsc-page px-4 py-3 text-sm font-bold text-dtsc-ink">
            {tr("Brouillons publics par non-clients")}
            <input name="allowNonClientPublicationDrafts" type="checkbox" defaultChecked={settings.allowNonClientPublicationDrafts} className="h-4 w-4 accent-cyan-500" />
          </label>
          <label className="flex items-center justify-between rounded-xl border border-dtsc-border bg-dtsc-page px-4 py-3 text-sm font-bold text-dtsc-ink">
            {tr("Mode maintenance")}
            <input name="maintenanceMode" type="checkbox" defaultChecked={settings.maintenanceMode} className="h-4 w-4 accent-cyan-500" />
          </label>
          <label className="flex items-center justify-between rounded-xl border border-dtsc-border bg-dtsc-page px-4 py-3 text-sm font-bold text-dtsc-ink">
            {tr("Clients peuvent publier annonces")}
            <input name="allowClientAnnouncements" type="checkbox" defaultChecked={settings.allowClientAnnouncements} className="h-4 w-4 accent-cyan-500" />
          </label>
          <label className="flex items-center justify-between rounded-xl border border-dtsc-border bg-dtsc-page px-4 py-3 text-sm font-bold text-dtsc-ink">
            {tr("OTP obligatoire à l'inscription")}
            <input name="signUpOtpEnabled" type="checkbox" defaultChecked={settings.signUpOtpEnabled} className="h-4 w-4 accent-cyan-500" />
          </label>
          <Field label={tr("Motif du changement")}>
            <Input name="reason" aria-label={tr("Motif du changement")} required minLength={3} maxLength={500} placeholder={tr("Motif administratif et impact attendu")} />
          </Field>
          <label className="md:col-span-2 flex items-center justify-between rounded-xl border border-dtsc-border bg-dtsc-page px-4 py-3 text-sm font-bold text-dtsc-ink">
            {tr("Appliquer les limites à tous les utilisateurs existants")}
            <input name="applyLimitsToExistingUsers" type="checkbox" className="h-4 w-4 accent-cyan-500" />
          </label>
          <div className="md:col-span-2 flex flex-wrap items-center gap-3">
            <Button disabled={!canEdit || settingsSubmitting} title={canEdit ? tr("Enregistrer les paramètres globaux.") : tr("Modification réservée au rôle Administrateur.")} className="rounded-xl bg-dtsc-action text-dtsc-action-text hover:bg-dtsc-action-hover">{settingsSubmitting ? t("saving") : tr("Enregistrer")}</Button>
          </div>
        </form>
      </div>

      <div className="dtsc-card p-6">
        <h2 className="font-black text-dtsc-ink">{tr("Diffusion utilisateurs")}</h2>
        <p className="mt-1 text-sm text-dtsc-muted">
          {tr("Crée une notification interne et met en file un email pour les utilisateurs actifs. Ajoutez")} <span className="font-black text-dtsc-blue">{"{user}"}</span> {tr("pour remplacer automatiquement par le nom du destinataire.")}
        </p>
        <form onSubmit={broadcast} className="mt-5 space-y-3">
          <Input name="title" placeholder={tr("Objet / titre")} required disabled={!canEdit} />
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-dtsc-border bg-dtsc-page p-2 text-xs text-dtsc-muted">
            <span>{tr("Variable disponible:")}</span>
            <Button
              type="button"
              variant="outline"
              className="rounded-lg border-cyan-500/50 text-dtsc-blue hover:bg-cyan-400/10"
              onClick={() => insertUserPlaceholder(broadcastBodyRef)}
              disabled={!canEdit}
            >
              {tr("Insérer")} {"{user}"}
            </Button>
          </div>
          <RichTextEditor
            ref={broadcastBodyRef}
            textName="body"
            htmlName="bodyHtml"
            disabled={!canEdit}
            placeholder={tr("Bonjour {user}, collez ici un message riche ou rédigez votre diffusion...")}
          />
          <p className="text-xs leading-6 text-dtsc-muted">
            {tr("Sans")} <span className="font-bold text-dtsc-ink">{"{user}"}</span>{tr(", l'envoi est groupé en CCI. Avec")} <span className="font-bold text-dtsc-ink">{"{user}"}</span>{tr(", chaque destinataire reçoit une version personnalisée.")}
          </p>
          <Button disabled={!canEdit || broadcastSubmitting} title={canEdit ? tr("Créer une notification et mettre l'email en file pour les utilisateurs actifs.") : tr("Modification réservée au rôle Administrateur.")} className="rounded-xl bg-dtsc-action text-dtsc-action-text hover:bg-dtsc-action-hover">{broadcastSubmitting ? tr("Mise en file en cours...") : tr("Notifier et mettre en file")}</Button>
        </form>
        <BroadcastHistory broadcasts={broadcasts} canEdit={canEdit} />
      </div>

      <div className="dtsc-card p-6 xl:col-span-2">
        <h2 className="font-black text-dtsc-ink">{tr("Diffusion newsletter")}</h2>
        <p className="mt-1 text-sm text-dtsc-muted">
          {tr("Envoie un email aux visiteurs inscrits via le formulaire public. La variable")} <span className="font-black text-dtsc-blue">{"{user}"}</span> {tr("reprend le nom saisi lors de l'inscription newsletter.")}
        </p>
        <form data-newsletter-form onSubmit={newsletterBroadcast} className="mt-5 grid gap-3 lg:grid-cols-[320px_1fr_auto]">
          <Input name="subject" placeholder={tr("Objet de l'email newsletter")} required disabled={!canEdit} />
          <div className="grid gap-2">
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-dtsc-border bg-dtsc-page p-2 text-xs text-dtsc-muted">
              <span>{tr("Variable disponible:")}</span>
              <Button
                type="button"
                variant="outline"
                className="rounded-lg border-cyan-500/50 text-dtsc-blue hover:bg-cyan-400/10"
                onClick={() => insertUserPlaceholder(newsletterContentRef)}
                disabled={!canEdit}
              >
                {tr("Insérer")} {"{user}"}
              </Button>
            </div>
            <RichTextEditor
              ref={newsletterContentRef}
              textName="content"
              htmlName="contentHtml"
              disabled={!canEdit}
              placeholder={tr("Bonjour {user}, collez ici le contenu riche de votre newsletter...")}
            />
          </div>
          <div className="grid content-start gap-2">
            <Button disabled={!canEdit || newsletterSubmitting} title={canEdit ? tr("Envoyer la diffusion aux abonnés newsletter.") : tr("Modification réservée au rôle Administrateur.")} className="rounded-xl bg-dtsc-action text-dtsc-action-text hover:bg-dtsc-action-hover">{newsletterSubmitting ? t("sending") : tr("Envoyer")}</Button>
            <p className="text-xs leading-5 text-dtsc-muted">{tr("Les destinataires restent en CCI.")}</p>
          </div>
        </form>
      </div>
      <Dialog open={Boolean(broadcastMessage)} title={tr("Diffusion DTSC")} onClose={() => setBroadcastMessage("")}>
        <p className="text-sm leading-7 text-dtsc-muted">{broadcastMessage}</p>
      </Dialog>
      <Dialog open={Boolean(newsletterBroadcastMessage)} title={tr("Diffusion newsletter")} onClose={() => setNewsletterBroadcastMessage("")}>
        <p className="text-sm leading-7 text-dtsc-muted">{newsletterBroadcastMessage}</p>
      </Dialog>
    </section>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="grid gap-1 text-meta font-medium text-dtsc-ink">
      {label}
      {children}
    </label>
  );
}
