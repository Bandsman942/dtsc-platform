"use client";

import { confirmShorterRetention, NotificationRetentionStatus, type NotificationRetentionState } from "@/components/admin/notification-retention";
import { useConsoleCopy } from "@/components/admin/use-console-copy";
import type { FormEvent, ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAppLocale } from "@/components/i18n/locale-provider";
import { consoleFetch } from "@/lib/client-console-fetch";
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
  canEdit = true,
}: {
  settings: Settings;
  notificationRetention: NotificationRetentionState;
  canEdit?: boolean;
}) {
  const { tr } = useConsoleCopy();
  const router = useRouter();
  const locale = useAppLocale();
  const t = (key: string) => translate(locale, `console.reliability.${key}`);
  const [settingsSubmitting, setSettingsSubmitting] = useState(false);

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

  return (
    <section className="min-w-0">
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
