"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { confirmShorterRetention, NotificationRetentionStatus, type NotificationRetentionState } from "@/components/admin/notification-retention";
import { useConsoleCopy } from "@/components/admin/use-console-copy";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { confirmSensitiveAction } from "@/lib/client-confirmation";
import { consoleFetch } from "@/lib/client-console-fetch";
import { toastError, toastSuccess } from "@/lib/client-toast";
import { PLATFORM_SETTING_GROUPS, PLATFORM_SETTINGS, settingLabel, settingValue, type PlatformSetting } from "@/lib/console/platform-settings-catalog";

export type PlatformSettingValues = Record<string, boolean | number>;
const LIMITS = ["defaultDailyMessageLimit", "defaultDailyTokenLimit"];

/** Every setting says what it does. What changes is listed, with its former value, before it is saved with a reason. */
export function PlatformSettingsForm({ values: saved, canEdit, notificationRetention, staffAccounts, maintenanceApplied }: {
  values: PlatformSettingValues;
  canEdit: boolean;
  notificationRetention: NotificationRetentionState;
  /** Accounts of the DTSC team, the only ones the limits of the assistant apply to. */
  staffAccounts: number;
  /** False when the saved maintenance mode is not the one the platform applies; null when it could not be checked. */
  maintenanceApplied: boolean | null;
}) {
  const { tr, locale } = useConsoleCopy();
  const router = useRouter();
  const index = locale === "en" ? 1 : 0;
  const [draft, setDraft] = useState<Record<string, boolean | string>>({});
  const [everyone, setEveryone] = useState(false);
  const [saving, setSaving] = useState(false);
  const current = (key: string) => draft[key] ?? saved[key];
  const read = (setting: PlatformSetting) => setting.kind === "switch" ? draft[setting.key] === true : Number(draft[setting.key]);
  const touched = PLATFORM_SETTINGS.filter((setting) => setting.key in draft && (setting.kind === "switch" ? draft[setting.key] !== saved[setting.key] : String(draft[setting.key]).trim() !== String(saved[setting.key])));
  const invalid = (setting: PlatformSetting) => {
    if (setting.kind === "switch" || !(setting.key in draft)) return false;
    const value = Number(draft[setting.key]);
    return !String(draft[setting.key]).trim() || !Number.isInteger(value) || value < setting.min! || value > setting.max!;
  };
  const limitsChange = touched.some(({ key }) => LIMITS.includes(key));

  async function save() {
    if (saving || !touched.length) return;
    const wrong = touched.find(invalid);
    if (wrong) { document.querySelector<HTMLElement>(`[name="${wrong.key}"]`)?.focus(); return; }
    setSaving(true);
    const change = Object.fromEntries(touched.map((setting) => [setting.key, read(setting)]));
    const days = change.notificationRetentionDays;
    if (typeof days === "number" && days < Number(saved.notificationRetentionDays)) {
      const confirmed = await confirmShorterRetention(days, notificationRetention.active, locale);
      if (confirmed === null) toastError(tr("Le nombre de notifications à effacer n’a pas pu être lu. Rien n’a changé."));
      if (!confirmed) { setSaving(false); return; }
    }
    const answer = await confirmSensitiveAction({
      title: change.maintenanceMode === true ? tr("Passer en maintenance ?") : tr("Enregistrer ces réglages ?"),
      description: [
        change.maintenanceMode === true ? tr("Dans les 15 secondes, aucun client ne pourra plus enregistrer, tant que la maintenance dure.") : null,
        everyone && limitsChange ? tr("Les limites des {0} comptes DTSC seront remplacées.", [staffAccounts]) : null,
        touched.map((setting) => `${setting.label[index]} : ${settingValue(setting.key, read(setting), locale)}`).join(" · "),
      ].filter(Boolean).join(" "),
      confirmLabel: change.maintenanceMode === true ? tr("Passer en maintenance") : tr("Enregistrer"), cancelLabel: tr("Annuler"), tone: change.maintenanceMode === true ? "warning" : "default", reason: { label: tr("Motif"), minLength: 3 },
    });
    if (!answer.confirmed) { setSaving(false); return; }
    const response = await consoleFetch("/api/admin/settings", {
      method: "PATCH", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...change, reason: answer.reason, ...(everyone && limitsChange ? { applyLimitsToExistingUsers: true } : {}) }),
    }).catch(() => null);
    const body = await response?.json().catch(() => null) as { reasonCode?: string } | null;
    setSaving(false);
    if (response?.ok) { toastSuccess(tr("Réglages enregistrés.")); setDraft({}); setEveryone(false); router.refresh(); return; }
    toastError(!response ? tr("Connexion interrompue. Votre saisie est conservée : réessayez.")
      : body?.reasonCode === "MAINTENANCE_UNAVAILABLE" ? tr("La maintenance n’a pas pu être appliquée à toute la plateforme. Rien n’a changé : réessayez dans une minute.")
      : tr("Les réglages n’ont pas été enregistrés. Votre saisie est conservée : réessayez."));
  }

  return (
    <form data-platform-settings noValidate onSubmit={(event) => { event.preventDefault(); void save(); }} className="min-w-0 space-y-8">
      {maintenanceApplied === false ? <p role="alert" className="max-w-3xl rounded-group border border-dtsc-danger/25 bg-dtsc-danger-soft px-4 py-3 text-sm text-dtsc-ink">{saved.maintenanceMode ? tr("La maintenance est enregistrée, mais les clients peuvent encore enregistrer. Désactivez-la, puis activez-la de nouveau.") : tr("La maintenance est terminée, mais l’enregistrement est encore bloqué pour les clients. Activez-la, puis désactivez-la.")}</p> : null}
      {PLATFORM_SETTING_GROUPS.map((group) => (
        <fieldset key={group.id} disabled={!canEdit || saving} className="min-w-0">
          <legend className="mb-2 text-heading text-dtsc-ink">{group.label[index]}</legend>
          <div className="min-w-0 divide-y divide-dtsc-border border-y border-dtsc-border">
            {group.settings.map((setting) => {
              const help = `setting-${setting.key}`;
              return (
                <div key={setting.key} data-setting={setting.key} className="min-w-0 py-3">
                  <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-6 gap-y-2">
                    <div className="min-w-0 flex-1 basis-60">
                      <label htmlFor={`${help}-control`} className="break-words text-body font-medium text-dtsc-ink">{setting.label[index]}</label>
                      <p id={help} className="break-words text-sm text-dtsc-muted">{setting.effect[index]}</p>
                    </div>
                    {setting.kind === "switch" ? (
                      <span className="flex min-h-11 shrink-0 items-center gap-2">
                        <span aria-hidden="true" className="text-sm text-dtsc-muted">{settingValue(setting.key, current(setting.key), locale)}</span>
                        <input id={`${help}-control`} name={setting.key} type="checkbox" role="switch" aria-describedby={help} checked={current(setting.key) === true} onChange={(event) => setDraft((old) => ({ ...old, [setting.key]: event.target.checked }))} className="relative h-6 w-11 shrink-0 cursor-pointer appearance-none rounded-full border border-dtsc-border bg-dtsc-soft transition-colors before:absolute before:left-0.5 before:top-0.5 before:size-[1.125rem] before:rounded-full before:bg-dtsc-muted before:transition-transform checked:border-dtsc-action checked:bg-dtsc-action checked:before:translate-x-5 checked:before:bg-dtsc-action-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus disabled:cursor-not-allowed disabled:opacity-60" />
                      </span>
                    ) : (
                      <span className="flex shrink-0 items-center gap-2 text-sm text-dtsc-muted">
                        <Input id={`${help}-control`} name={setting.key} type="number" inputMode="numeric" min={setting.min} max={setting.max} aria-describedby={help} aria-invalid={invalid(setting) || undefined} value={String(current(setting.key))} onChange={(event) => setDraft((old) => ({ ...old, [setting.key]: event.target.value }))} className="w-28 text-right tabular-nums" />
                        {setting.unit?.[index]}
                      </span>
                    )}
                  </div>
                  {invalid(setting) ? <p role="alert" className="mt-1 text-sm font-medium text-dtsc-danger">{tr("Un nombre entier, de {0} à {1}.", [setting.min!, setting.max!])}</p> : null}
                  {setting.key === "notificationRetentionDays" ? <NotificationRetentionStatus id="notification-retention-status" state={notificationRetention} /> : null}
                </div>
              );
            })}
          </div>
        </fieldset>
      ))}
      {canEdit ? null : <p className="text-sm text-dtsc-muted">{tr("Vous pouvez consulter ces réglages, pas les modifier.")}</p>}
      {touched.length ? (
        <div data-settings-changes role="status" className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-10 min-w-0 space-y-3 rounded-group border border-dtsc-border bg-dtsc-surface p-4 shadow-lg lg:bottom-4">
          <ul className="max-h-32 min-w-0 space-y-1 overflow-y-auto text-sm text-dtsc-ink">
            {touched.map((setting) => <li key={setting.key} className="break-words">{settingLabel(setting.key, locale)} : <span className="text-dtsc-muted">{settingValue(setting.key, saved[setting.key], locale)}</span> → <span className="font-medium">{invalid(setting) ? "…" : settingValue(setting.key, read(setting), locale)}</span></li>)}
          </ul>
          {limitsChange ? <label className="flex min-h-11 items-center gap-3 text-sm text-dtsc-ink"><input type="checkbox" checked={everyone} onChange={(event) => setEveryone(event.target.checked)} className="size-5 shrink-0 accent-dtsc-action" />{tr("Remplacer aussi les limites des {0} comptes DTSC existants", [staffAccounts])}</label> : null}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={saving || touched.some(invalid)}>{saving ? tr("Enregistrement…") : tr("Enregistrer")}</Button>
            <Button type="button" variant="outline" disabled={saving} onClick={() => { setDraft({}); setEveryone(false); }}>{tr("Annuler")}</Button>
          </div>
        </div>
      ) : null}
    </form>
  );
}
