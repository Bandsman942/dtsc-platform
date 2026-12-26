"use client";

import { useAppLocale } from "@/components/i18n/locale-provider";
import { confirmSensitiveAction } from "@/lib/client-confirmation";
import { translate } from "@/lib/i18n";
import { formatUserDateTime } from "@/lib/user-format";

export type NotificationRetentionState = { active: boolean; expired: number; lastRunAt: string | null };

const text = (locale: string | null | undefined, key: string, values: Record<string, string> = {}) =>
  Object.entries(values).reduce((copy, [name, value]) => copy.replaceAll(`{${name}}`, value), translate(locale, `console.notificationRetention.${key}`));
const number = (locale: string | null | undefined, value: number) => new Intl.NumberFormat(locale === "en" ? "en-US" : "fr-FR").format(value);

/** What the saved duration does, under its field. */
export function NotificationRetentionStatus({ id, state }: { id: string; state: NotificationRetentionState }) {
  const locale = useAppLocale();
  return <div id={id} className="mt-2 grid gap-1 text-sm font-normal leading-6 text-dtsc-muted">
    <p>{text(locale, "rule")}</p>
    {state.active ? null : <p role="status" className="rounded-control border border-dtsc-warning bg-dtsc-warning-soft px-3 py-2 text-dtsc-ink">{text(locale, "off")}</p>}
    <dl className="divide-y divide-dtsc-border border-y border-dtsc-border">
      <div className="flex flex-wrap justify-between gap-x-4 py-1.5"><dt>{text(locale, "expired")}</dt><dd className="font-semibold tabular-nums text-dtsc-ink">{number(locale, state.expired)}</dd></div>
      <div className="flex flex-wrap justify-between gap-x-4 py-1.5"><dt>{text(locale, "last")}</dt><dd className="font-semibold text-dtsc-ink">{state.lastRunAt ? formatUserDateTime(state.lastRunAt, { locale }) : text(locale, "never")}</dd></div>
    </dl>
  </div>;
}

/** A shorter duration erases for good: the number is announced before anything is saved. `null` when it could not be read. */
export async function confirmShorterRetention(days: number, active: boolean, locale: string | null | undefined): Promise<boolean | null> {
  const response = await fetch(`/api/admin/settings?notificationRetentionDays=${days}`, { credentials: "same-origin", cache: "no-store" }).catch(() => null);
  const body = response?.ok ? await response.json().catch(() => null) : null;
  if (typeof body?.expired !== "number") return null;
  const answer = await confirmSensitiveAction({
    title: text(locale, "confirmTitle", { days: number(locale, days) }),
    description: `${text(locale, active ? "confirmTonight" : "confirmLater", { count: number(locale, body.expired) })} ${text(locale, body.expired ? "confirmWarning" : "confirmNoLoss")}`,
    confirmLabel: text(locale, "confirm"), cancelLabel: translate(locale, "console.reliability.cancel"), tone: body.expired ? "danger" : "warning",
  });
  return answer.confirmed;
}
