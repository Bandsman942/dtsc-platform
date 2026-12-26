"use client";

import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { translate } from "@/lib/i18n";
import { formatUserDateTime } from "@/lib/user-format";

/** `expired` and `lastRunAt` only reach the people who set the duration. */
export type RetentionState = { active: boolean; expired?: number; lastRunAt?: string | null };
export type RetentionChange = { days: number; expired: number };

const DAY_MS = 86_400_000;
const text = (locale: string, key: string, values: Record<string, string | number> = {}) =>
  Object.entries(values).reduce((copy, [name, value]) => copy.replaceAll(`{${name}}`, String(value)), translate(locale, `enterpriseAiShell.${key}`));
const number = (locale: string, value: number) => new Intl.NumberFormat(locale === "en" ? "en-US" : "fr-FR").format(value);

export function RetentionField({ days, savedDays, state, readOnly, locale, onChange }: {
  days: number; savedDays: number; state: RetentionState | null; readOnly: boolean; locale: string; onChange: (days: number) => void;
}) {
  return <div className="grid min-w-0 gap-3 text-sm text-dtsc-ink">
    <label className="flex min-w-0 flex-wrap items-center justify-between gap-3">
      <span className="min-w-0 flex-1 basis-52"><strong className="block font-medium">{text(locale, "retention")}</strong><span className="block text-sm leading-6 text-dtsc-muted">{text(locale, "retentionHelp")}</span></span>
      <Input className="w-28 max-w-full" type="number" min={30} max={3650} step={1} required value={days || ""} disabled={readOnly} onChange={(event) => onChange(Number(event.target.value))} />
    </label>
    <p className="leading-6">{text(locale, "retentionRule", { days: number(locale, savedDays) })}</p>
    {state && !state.active ? <p role="status" className="rounded-control border border-dtsc-warning bg-dtsc-warning-soft p-3 leading-6">{text(locale, "retentionOff")}</p> : null}
    {typeof state?.expired === "number" ? <dl className="divide-y divide-dtsc-border border-y border-dtsc-border">
      <div className="flex flex-wrap justify-between gap-x-4 py-2"><dt className="text-dtsc-muted">{text(locale, "retentionExpired")}</dt><dd className="font-semibold tabular-nums">{number(locale, state.expired)}</dd></div>
      <div className="flex flex-wrap justify-between gap-x-4 py-2"><dt className="text-dtsc-muted">{text(locale, "retentionLast")}</dt><dd className="font-semibold">{state.lastRunAt ? formatUserDateTime(state.lastRunAt, { locale }) : text(locale, "retentionNever")}</dd></div>
    </dl> : null}
    <p className="leading-6 text-dtsc-muted">{text(locale, "retentionKept")}</p>
  </div>;
}

/** A shorter duration erases for good: the number is announced before anything is saved. */
export function RetentionConfirmation({ change, active, saving, locale, onCancel, onConfirm }: {
  change: RetentionChange | null; active: boolean; saving: boolean; locale: string; onCancel: () => void; onConfirm: () => void;
}) {
  return <Dialog open={Boolean(change)} title={text(locale, "retentionConfirmTitle")} onClose={onCancel} footer={<>
    <Button type="button" variant="outline" disabled={saving} onClick={onCancel}>{text(locale, "cancel")}</Button>
    <Button type="button" variant={change?.expired ? "destructive" : "default"} disabled={saving} onClick={onConfirm}>{text(locale, saving ? "saving" : "retentionConfirm")}</Button>
  </>}>
    {change ? <div className="grid gap-3 text-sm leading-6 text-dtsc-ink">
      <p>{text(locale, "retentionRule", { days: number(locale, change.days) })}</p>
      <p className="flex flex-wrap justify-between gap-x-4 rounded-control border border-dtsc-border bg-dtsc-page p-3"><span>{text(locale, active ? "retentionTonight" : "retentionExpired")}</span><strong className="tabular-nums">{number(locale, change.expired)}</strong></p>
      <p className="text-dtsc-muted">{text(locale, change.expired ? "retentionWarning" : "retentionNoLoss")}</p>
    </div> : null}
  </Dialog>;
}

/** Shown to every member, so that nobody loses useful work by surprise. */
export function RetentionNotice({ days, locale }: { days: number; locale: string }) {
  return <p className="text-sm leading-6 text-dtsc-muted">{text(locale, "retentionRule", { days: number(locale, days) })} {text(locale, "retentionExport")}</p>;
}

export function conversationErasureDate(lastMessageAt: string, days: number, locale: string) {
  return formatUserDateTime(new Date(new Date(lastMessageAt).getTime() + days * DAY_MS), { locale }, { hour: undefined, minute: undefined });
}

export function deletionCopy(kind: "conversation" | "message", active: boolean, locale: string) {
  return text(locale, `${kind}Delete${active ? "Erased" : "Hidden"}`);
}
