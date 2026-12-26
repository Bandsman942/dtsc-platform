"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Field, NativeSelect } from "@/components/enterprise/core-v2/erp-v2-ui";
import { FinanceCriticalStepUpFields, performFinanceCriticalStepUp } from "@/components/enterprise/professional/finance-critical-step-up";
import { FINANCE_TEXTAREA, FinanceFormDialog } from "@/components/enterprise/professional/finance-register";
import { useHrSaver } from "@/components/enterprise/professional/hr-contracts-view";
import { hrText } from "@/components/enterprise/professional/hr-parts";
import type { PayrollLookups, PayrollPeriod, PayrollRun } from "@/components/enterprise/professional/payroll-parts";
import { professionalErpDate, professionalErpEnumLabel, professionalErpMoney, useProfessionalErpLocale } from "@/components/enterprise/professional/professional-erp-i18n";
import { ProfessionalError, ProfessionalFormSection, ProfessionalLoading, professionalMutation, professionalRequest } from "@/components/enterprise/professional/professional-erp-ui";
import { approverChoices, dayRange, localToday } from "@/components/enterprise/professional/time-parts";
import { Input } from "@/components/ui/input";
import { StatusBadge } from "@/components/workspace/status-badge";

type Common = { organizationId: string; onClose: () => void; onChanged: () => void };
const value = (data: FormData, name: string) => String(data.get(name) || "").trim();

/** The month that follows the last period, or the current one: what is opened nine times out of ten. */
function nextMonth(periods: PayrollPeriod[], locale: "fr" | "en") {
  const last = periods.map((period) => period.periodEnd.slice(0, 10)).sort().pop();
  const first = last ? new Date(Date.parse(`${last}T00:00:00.000Z`) + 86_400_000) : new Date(`${localToday().slice(0, 8)}01T00:00:00.000Z`);
  const [year, month] = [first.getUTCFullYear(), first.getUTCMonth()];
  const key = (day: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "UTC" }).format(day);
  const name = new Intl.DateTimeFormat(locale === "en" ? "en-GB" : "fr-FR", { month: "long", year: "numeric", timeZone: "UTC" }).format(first);
  return { code: key(first).slice(0, 7), name, start: key(first), end: key(new Date(Date.UTC(year, month + 1, 0))) };
}

export function PeriodForm({ organizationId, lookups, onClose, onChanged }: Common & { lookups: PayrollLookups }) {
  const locale = useProfessionalErpLocale();
  const t = hrText(locale);
  const { saving, error, setError, save } = useHrSaver(onChanged);
  const [usual] = useState(() => nextMonth(lookups.payrollPeriods, locale));
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const [periodStart, periodEnd, payDate] = ["periodStart", "periodEnd", "payDate"].map((name) => value(data, name));
    if (periodEnd < periodStart) { setError(t("tm.leave.endBeforeStart")); return; }
    if (payDate && payDate < periodEnd) { setError(t("pr.payDateEarly")); return; }
    void save(() => professionalMutation(`/api/enterprise/${organizationId}/payroll-periods`, { code: value(data, "code"), name: value(data, "name"), periodStart, periodEnd, payDate: payDate || null }), t("payroll.periodOpened"), onClose);
  }
  return <FinanceFormDialog open locale={locale} title={t("payroll.newPeriod")} formId="hr-payroll-period" submitLabel={t("payroll.openPeriod")} busy={saving} error={error} className="max-w-2xl" onClose={onClose} onSubmit={submit}>
    <ProfessionalFormSection title={t("payroll.period")} description={t("pr.periodHelp")}>
      <Field label={t("payroll.name")} required help=""><Input name="name" defaultValue={usual.name.charAt(0).toUpperCase() + usual.name.slice(1)} maxLength={240} required /></Field>
      <Field label={t("payroll.code")} required help=""><Input name="code" defaultValue={usual.code} maxLength={80} required /></Field>
      <Field label={t("payroll.start")} required help=""><Input name="periodStart" type="date" defaultValue={usual.start} required /></Field>
      <Field label={t("payroll.end")} required help=""><Input name="periodEnd" type="date" defaultValue={usual.end} required /></Field>
      <Field label={t("payroll.payDate")} help=""><Input name="payDate" type="date" /></Field>
    </ProfessionalFormSection>
  </FinanceFormDialog>;
}

type PayrollPerson = { id: string; employeeNumber: string; displayName: string; currency: string | null; baseCompensation: string | number | null; payFrequency: string | null; arrivedOn: string | null; leftOn: string | null; run: { reference: string; status: string } | null };
type Adjustment = { open: boolean; bonus: string; bonusReason: string; deduction: string; deductionReason: string };
const NO_ADJUSTMENT: Adjustment = { open: false, bonus: "", bonusReason: "", deduction: "", deductionReason: "" };

/** A payroll of one currency: who it can pay is read from their contracts, and what a full pay hides is said before it is prepared. */
export function PrepareForm({ organizationId, lookups, periodId: asked, onClose, onChanged, onOpenPeriod }: Common & { lookups: PayrollLookups; periodId?: string; onOpenPeriod: () => void }) {
  const locale = useProfessionalErpLocale();
  const t = hrText(locale);
  const { saving, error, setError, save } = useHrSaver(onChanged);
  const periods = lookups.payrollPeriods.filter((period) => period.status === "OPEN");
  const [periodId, setPeriodId] = useState(asked || (periods.length === 1 ? periods[0].id : ""));
  const [people, setPeople] = useState<PayrollPerson[] | null>(null);
  const [currency, setCurrency] = useState("");
  const [left, setLeft] = useState<string[]>([]);
  const [adjustments, setAdjustments] = useState<Record<string, Adjustment>>({});

  useEffect(() => {
    if (!periodId) return;
    let active = true;
    setPeople(null); setError("");
    void professionalRequest<{ people: PayrollPerson[] }>(`/api/enterprise/${organizationId}/payroll-periods/${periodId}/people`)
      .then(({ people: found }) => {
        if (!active) return;
        const waiting = found.filter((person) => person.currency && !person.run);
        const counts = waiting.reduce<Record<string, number>>((sum, person) => ({ ...sum, [person.currency!]: (sum[person.currency!] || 0) + 1 }), {});
        setPeople(found); setLeft([]);
        setCurrency(Object.keys(counts).sort((one, other) => counts[other] - counts[one])[0] || "");
      })
      .catch((issue) => { if (active) { setPeople([]); setError(issue instanceof Error ? issue.message : hrText(locale)("payroll.dataUnavailable")); } });
    return () => { active = false; };
  }, [locale, organizationId, periodId, setError]);

  const payable = (people || []).filter((person) => person.currency && !person.run);
  const currencies = [...new Set(payable.map((person) => person.currency!))].sort();
  const listed = payable.filter((person) => person.currency === currency);
  const chosen = listed.filter((person) => !left.includes(person.id));
  const held = (people || []).filter((person) => person.run);
  const withoutContract = (people || []).filter((person) => !person.currency && !person.run);
  const amounts = (id: string) => { const line = adjustments[id] || NO_ADJUSTMENT; return { bonus: Number(line.bonus || 0), deduction: Number(line.deduction || 0) }; };
  const net = chosen.reduce((sum, person) => sum + Number(person.baseCompensation || 0) + amounts(person.id).bonus - amounts(person.id).deduction, 0);
  const adjust = (id: string, next: Partial<Adjustment>) => setAdjustments((current) => ({ ...current, [id]: { ...NO_ADJUSTMENT, ...current[id], ...next } }));
  const all = chosen.length === listed.length;
  const peopleOf = (id: string) => { const count = payable.filter((person) => person.currency === id).length; return t(count === 1 ? "pr.onePerson" : "pr.people", { count }); };

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!chosen.length) { setError(t("pr.chooseSomeone")); return; }
    void save(() => professionalMutation(`/api/enterprise/${organizationId}/payroll-runs`, {
      payrollPeriodId: periodId, currency, employeeIds: chosen.map((person) => person.id),
      adjustments: chosen.map((person) => { const line = adjustments[person.id] || NO_ADJUSTMENT; const { bonus, deduction } = amounts(person.id); return { employeeId: person.id, bonusAmount: bonus, bonusReason: bonus ? line.bonusReason.trim() : null, deductionAmount: deduction, deductionReason: deduction ? line.deductionReason.trim() : null }; }),
    }), t("payroll.runPrepared"), onClose);
  }
  return <FinanceFormDialog open locale={locale} title={t("payroll.prepareRun")} formId="hr-payroll-prepare" submitLabel={t("pr.prepare")} busy={saving} error={error} disabled={!chosen.length} className="max-w-3xl" onClose={onClose} onSubmit={submit}>
    {!periods.length ? <div className="grid gap-2"><ProfessionalError message={t("pr.noOpenPeriod")} notify={false} /><button type="button" className="min-h-11 w-fit text-body font-semibold text-dtsc-blue underline-offset-4 hover:underline" onClick={onOpenPeriod}>{t("payroll.newPeriod")}</button></div> : <ProfessionalFormSection title={t("pr.what")}>
      <Field label={t("payroll.period")} required help=""><NativeSelect name="payrollPeriodId" value={periodId} onChange={setPeriodId} required items={[{ id: "", label: t("pr.choosePeriod") }, ...periods.map((period) => ({ id: period.id, label: `${period.name} · ${dayRange(locale, period.periodStart, period.periodEnd)}` }))]} /></Field>
      {currencies.length ? <Field label={t("payroll.currency")} required help={currencies.length > 1 ? t("pr.oneCurrency") : ""}><NativeSelect name="currency" value={currency} onChange={(next) => { setCurrency(next); setLeft([]); }} required items={currencies.map((id) => ({ id, label: `${id} · ${peopleOf(id)}` }))} /></Field> : null}
    </ProfessionalFormSection>}
    {periodId && !people ? <ProfessionalLoading rows={3} /> : null}
    {people ? <section className="grid min-w-0 gap-2" aria-label={t("payroll.employees")}>
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2"><h3 className="text-heading text-dtsc-ink">{t("payroll.employees")}</h3>
        {listed.length > 1 ? <button type="button" className="min-h-11 text-body font-semibold text-dtsc-blue underline-offset-4 hover:underline" onClick={() => setLeft(all ? listed.map((person) => person.id) : [])}>{t(all ? "pr.selectNone" : "pr.selectAll")}</button> : null}</div>
      {!listed.length ? <p className="text-body text-dtsc-muted">{t(held.length ? "pr.everyoneHeld" : "pr.nobody")}</p> : null}
      <ul className="divide-y divide-dtsc-border border-y border-dtsc-border">{listed.map((person) => {
        const line = adjustments[person.id] || NO_ADJUSTMENT;
        const selected = !left.includes(person.id);
        const notes = [
          person.arrivedOn ? t("pr.arrived", { date: professionalErpDate(person.arrivedOn, locale) }) : "",
          person.leftOn ? t("pr.left", { date: professionalErpDate(person.leftOn, locale) }) : "",
          person.payFrequency && person.payFrequency !== "MONTHLY" ? t("pr.frequency", { frequency: professionalErpEnumLabel(locale, "payFrequency", person.payFrequency).toLowerCase() }) : "",
        ].filter(Boolean);
        return <li key={person.id} className="grid min-w-0 gap-2 py-2">
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-4">
            <label className="flex min-h-11 min-w-0 cursor-pointer items-center gap-3 text-body text-dtsc-ink"><input type="checkbox" className="size-5 shrink-0" checked={selected} onChange={(event) => setLeft((current) => event.target.checked ? current.filter((id) => id !== person.id) : [...current, person.id])} /><span className="min-w-0 font-semibold [overflow-wrap:anywhere]">{person.displayName}</span></label>
            <span className="ml-auto text-body tabular-nums text-dtsc-ink">{professionalErpMoney(person.baseCompensation || 0, currency, locale)}</span>
          </div>
          {selected && notes.length ? <p data-payroll-warning className="rounded-control bg-dtsc-warning-soft px-3 py-2 text-meta text-dtsc-warning">{notes.join(" ")} {t("pr.fullPay")}</p> : null}
          {selected ? line.open ? <div className="grid min-w-0 gap-3 sm:grid-cols-2">
            <Field label={t("payroll.bonus")} help=""><Input name={`bonus_${person.id}`} type="number" inputMode="decimal" min="0" step="0.01" value={line.bonus} onChange={(event) => adjust(person.id, { bonus: event.target.value })} /></Field>
            <Field label={t("pr.bonusReason")} required={Number(line.bonus) > 0} help=""><Input name={`bonusReason_${person.id}`} value={line.bonusReason} minLength={3} required={Number(line.bonus) > 0} onChange={(event) => adjust(person.id, { bonusReason: event.target.value })} /></Field>
            <Field label={t("payroll.deduction")} help=""><Input name={`deduction_${person.id}`} type="number" inputMode="decimal" min="0" step="0.01" value={line.deduction} onChange={(event) => adjust(person.id, { deduction: event.target.value })} /></Field>
            <Field label={t("pr.deductionReason")} required={Number(line.deduction) > 0} help=""><Input name={`deductionReason_${person.id}`} value={line.deductionReason} minLength={3} required={Number(line.deduction) > 0} onChange={(event) => adjust(person.id, { deductionReason: event.target.value })} /></Field>
          </div> : <button type="button" className="min-h-11 w-fit text-body font-semibold text-dtsc-blue underline-offset-4 hover:underline" aria-label={t("pr.adjustFor", { name: person.displayName })} onClick={() => adjust(person.id, { open: true })}>{t("pr.adjust")}</button> : null}
        </li>;
      })}</ul>
      {held.length ? <p className="text-meta text-dtsc-muted">{t("pr.alreadyIn", { names: held.map((person) => `${person.displayName} (${person.run?.reference})`).join(", ") })}</p> : null}
      {withoutContract.length ? <p className="text-meta text-dtsc-warning">{t("pr.withoutContract", { names: withoutContract.map((person) => person.displayName).join(", ") })}</p> : null}
      {chosen.length ? <p className="text-body font-semibold tabular-nums text-dtsc-ink" aria-live="polite">{t("pr.netTotal", { people: t(chosen.length === 1 ? "pr.onePerson" : "pr.people", { count: chosen.length }), amount: professionalErpMoney(net, currency, locale) })}</p> : null}
    </section> : null}
  </FinanceFormDialog>;
}

export type PayrollAct = { kind: "SUBMIT" | "WITHDRAW" | "APPROVE" | "REJECT" | "CANCEL" | "POST"; run: PayrollRun } | { kind: "CLOSE" | "REOPEN"; period: PayrollPeriod };

/** One step of a payroll or of its period, with what it does. An approval asks for the identity of whoever takes it. */
export function PayrollActDialog({ organizationId, lookups, act, onClose, onChanged }: Common & { lookups: PayrollLookups; act: PayrollAct | null }) {
  const locale = useProfessionalErpLocale();
  const t = hrText(locale);
  const { saving, error, setError, save } = useHrSaver(onChanged);
  const close = () => { setError(""); onClose(); };
  const kind = act?.kind || "SUBMIT";
  const wording = {
    SUBMIT: { title: t("pr.act.submit"), help: t("pr.act.submitHelp"), submit: t("pr.act.submit"), done: t("pr.act.submitted") },
    WITHDRAW: { title: t("pr.act.withdraw"), help: t("pr.act.withdrawHelp"), submit: t("pr.act.withdraw"), done: t("pr.act.withdrawn") },
    APPROVE: { title: t("pr.act.approve"), help: t("pr.act.approveHelp"), submit: t("people.approve"), done: t("pr.act.approved") },
    REJECT: { title: t("pr.act.reject"), help: t("pr.act.rejectHelp"), submit: t("people.refuse"), done: t("pr.act.rejected") },
    CANCEL: { title: t("pr.act.cancel"), help: t("pr.act.cancelHelp"), submit: t("pr.act.cancel"), done: t("pr.act.cancelled") },
    POST: { title: t("pr.act.post"), help: t("pr.act.postHelp"), submit: t("pr.act.post"), done: t("pr.act.posted") },
    CLOSE: { title: t("pr.act.close"), help: t("pr.act.closeHelp"), submit: t("pr.act.close"), done: t("pr.act.closed") },
    REOPEN: { title: t("pr.act.reopen"), help: t("pr.act.reopenHelp"), submit: t("pr.act.reopen"), done: t("pr.act.reopened") },
  }[kind];
  const decides = kind === "APPROVE" || kind === "REJECT";
  const needsReason = kind === "REJECT" || kind === "CANCEL";

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!act) return;
    const data = new FormData(event.currentTarget);
    const comment = value(data, "comment");
    const base = `/api/enterprise/${organizationId}`;
    void save(async () => {
      if ("period" in act) return professionalMutation(`${base}/payroll-periods/${act.period.id}/transition`, { action: act.kind, revision: act.period.revision });
      const route = `${base}/payroll-runs/${act.run.id}`;
      const { revision } = act.run;
      if (act.kind === "SUBMIT") return professionalMutation(`${route}/submit`, { approverUserId: value(data, "approverUserId"), revision });
      if (act.kind === "WITHDRAW") return professionalMutation(`${route}/withdraw`, { revision });
      if (act.kind === "CANCEL") return professionalMutation(`${route}/cancel`, { revision, reason: comment });
      if (act.kind === "POST") return professionalMutation(`${route}/post-liability`, {});
      await performFinanceCriticalStepUp(data, "APPROVE", locale);
      return professionalMutation(`${route}/decision`, { decision: act.kind, revision, comment: comment || "Paie contrôlée" });
    }, wording.done, close);
  }
  return <FinanceFormDialog open={Boolean(act)} locale={locale} title={wording.title} formId="hr-payroll-act" submitLabel={wording.submit} destructive={needsReason} busy={saving} error={error} disabled={kind === "SUBMIT" && !lookups.approvers.length} editor={false} className="max-w-xl" onClose={close} onSubmit={submit}>
    {act ? <>
      <p className="text-body font-semibold text-dtsc-ink [overflow-wrap:anywhere]">{"period" in act ? act.period.name : `${act.run.payrollPeriod.name} · ${act.run.reference} · ${professionalErpMoney(act.run.netAmount, act.run.currency, locale)}`}</p>
      <p className="text-meta text-dtsc-muted">{wording.help}</p>
      {kind === "SUBMIT" ? <>{lookups.approvers.length ? null : <ProfessionalError message={t("pr.noApprover")} notify={false} />}<Field label={t("payroll.approver")} required help=""><NativeSelect name="approverUserId" required disabled={!lookups.approvers.length} defaultValue={lookups.approvers.length === 1 ? lookups.approvers[0].userId : ""} items={approverChoices(lookups.approvers, locale)} /></Field></> : null}
      {decides || needsReason ? <Field label={t(needsReason ? "hr.reason" : "hr.commentOptional")} required={needsReason} help=""><textarea name="comment" rows={3} required={needsReason} minLength={needsReason ? 3 : undefined} maxLength={1000} disabled={saving} className={FINANCE_TEXTAREA} /></Field> : null}
      {decides ? <FinanceCriticalStepUpFields action="APPROVE" locale={locale} /> : null}
    </> : null}
  </FinanceFormDialog>;
}

/** Shown beside a period: what it can still do. */
export function PeriodBadge({ period }: { period: PayrollPeriod }) {
  const locale = useProfessionalErpLocale();
  return <StatusBadge tone={period.status === "OPEN" ? "success" : "neutral"}>{professionalErpEnumLabel(locale, "payrollStatus", period.status)}</StatusBadge>;
}
