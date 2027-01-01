"use client";

import { useCallback, useEffect, useState } from "react";
import { Field } from "@/components/enterprise/core-v2/erp-v2-ui";
import { FinanceDecisionDialog, type FinanceDecision } from "@/components/enterprise/professional/finance-register";
import { useHrSaver } from "@/components/enterprise/professional/hr-contracts-view";
import type { ProfessionalErpLocale } from "@/components/enterprise/professional/professional-erp-i18n";
import { ProfessionalLoading, professionalMutation, professionalRequest } from "@/components/enterprise/professional/professional-erp-ui";
import { workError, workText } from "@/components/enterprise/professional/work-parts";
import { Input } from "@/components/ui/input";
import { BusinessList, BusinessListItem } from "@/components/workspace/business-list";
import { StatusBadge } from "@/components/workspace/status-badge";
import type { ReminderKind } from "@/lib/enterprise/reminders/catalog";

type Reminder = { kind: ReminderKind; on: boolean; days: number; max: number; mode: string; proposed: number; sent: number };

/** One service for every date of the company: what it recalls, to whom, and how many days ahead (#1513). */
export function EnterpriseRemindersPanel({ organizationId, locale }: { organizationId: string; locale: ProfessionalErpLocale }) {
  const t = workText(locale);
  const endpoint = `/api/enterprise/${organizationId}/administration/reminders`;
  const [data, setData] = useState<{ active: boolean; items: Reminder[] } | null>(null);
  const [readError, setReadError] = useState("");
  const [decision, setDecision] = useState<FinanceDecision | null>(null);
  const load = useCallback(() => {
    professionalRequest<{ active: boolean; items: Reminder[] }>(endpoint).then((body) => { setData(body); setReadError(""); }).catch(() => setReadError(workText(locale)("m.readFailed")));
  }, [endpoint, locale]);
  useEffect(() => { load(); }, [load]);
  const { saving, error, setError, save } = useHrSaver(load);

  const delay = (item: Reminder) => item.mode === "after" ? item.days === 1 ? t("m.afterOne") : t("m.after", { count: item.days }) : item.days === 1 ? t("m.beforeOne") : t("m.before", { count: item.days });
  const adjust = (item: Reminder) => {
    setError("");
    setDecision({
      title: t(`m.${item.kind}`), consequence: `${delay(item)}, ${t(`m.to.${item.kind}`)}.`, confirmLabel: t("save"),
      fields: <>
        <label className="flex min-h-11 min-w-0 items-center gap-3 text-body text-dtsc-ink"><input type="checkbox" name="on" defaultChecked={item.on} className="size-5 shrink-0" /><span className="min-w-0">{t("m.turnOn")}</span></label>
        <Field label={t(item.mode === "after" ? "m.days.after" : "m.days.before")} help={t("m.bounds", { max: item.max, proposed: item.proposed })}><Input name="days" type="number" inputMode="numeric" min={1} max={item.max} step={1} required defaultValue={item.days} /></Field>
      </>,
      submit: async (form) => {
        await save(async () => { try { await professionalMutation(endpoint, { kind: item.kind, on: form.get("on") === "on", days: Number(form.get("days")) }, "PATCH"); } catch (issue) { throw workError(locale, issue); } }, t("m.done"), () => setDecision(null));
      },
    });
  };

  return <section data-reminders aria-label={t("m.title")} className="mt-4 grid min-w-0 max-w-full gap-4 border-t border-dtsc-border pt-4">
    <div className="min-w-0">
      <h3 className="text-heading text-dtsc-ink">{t("m.title")}</h3>
      <p className="mt-1 max-w-3xl text-meta text-dtsc-muted">{t("m.help")}</p>
    </div>
    {readError ? <p role="alert" className="rounded-control bg-dtsc-danger-soft px-3 py-2 text-body text-dtsc-danger">{readError}</p> : !data ? <ProfessionalLoading rows={3} /> : <>
      {data.active ? null : <p className="rounded-control bg-dtsc-warning-soft px-3 py-2 text-body text-dtsc-warning">{t("m.inactive")}</p>}
      {data.items.length ? <BusinessList ariaLabel={t("m.title")}>{data.items.map((item) => <BusinessListItem key={item.kind} title={t(`m.${item.kind}`)} status={<StatusBadge tone={item.on ? "success" : "neutral"}>{t(item.on ? "m.on" : "m.off")}</StatusBadge>}
        meta={item.on ? `${delay(item)}, ${t(`m.to.${item.kind}`)}` : undefined} description={data.active ? item.sent ? t("m.sent", { count: item.sent }) : t("m.sentNone") : undefined}
        onOpen={() => adjust(item)} openLabel={`${t("m.adjust")} ${t(`m.${item.kind}`)}`} />)}</BusinessList>
        : <p className="text-meta text-dtsc-muted">{t("m.none")}</p>}
    </>}
    <FinanceDecisionDialog decision={decision} organizationId={organizationId} locale={locale} busy={saving} error={error} onClose={() => { setError(""); setDecision(null); }} />
  </section>;
}
