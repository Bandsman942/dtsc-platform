"use client";

import { ChevronDown, Plus, Trash2 } from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";
import { Field, NativeSelect, type EnterpriseChoice } from "@/components/enterprise/core-v2/erp-v2-ui";
import { BUDGET_SCENARIOS, dateFieldValue, financeCodeName, financeTranslator, FORECAST_METHODS, type BudgetDetail, type BudgetLine } from "@/components/enterprise/core-v2/finance-budget-shared";
import { FinanceReferenceSelect, type FinanceReferenceOption } from "@/components/enterprise/core-v2/finance-reference-select";
import { formatAnalyticsAmount } from "@/components/enterprise/professional/finance-design2-controls";
import type { FinanceLocale } from "@/components/enterprise/professional/finance-professional-ui";
import { ProfessionalError, ProfessionalFormSection } from "@/components/enterprise/professional/professional-erp-ui";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

export const FINANCE_TEXTAREA = "min-h-20 w-full rounded-xl border border-dtsc-border bg-dtsc-surface p-3 text-base text-dtsc-ink disabled:opacity-60 md:text-sm";

/** What is not needed to save a draft, one tap away. It stays in the form when it is closed: nothing entered is lost. */
export function FormDetails({ label, children }: { label: string; children: ReactNode }) {
  return <details className="group min-w-0">
    <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-1.5 rounded-control text-body font-semibold text-dtsc-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus [&::-webkit-details-marker]:hidden">{label}<ChevronDown aria-hidden="true" className="size-4 text-dtsc-muted transition-transform group-open:rotate-180" /></summary>
    <div className="mt-2 grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3 md:grid-cols-2">{children}</div>
  </details>;
}

type LineDraft = {
  key: string; name: string; code: string; category: string; plannedAmount: string; forecastAmount: string; costCenterCode: string; departmentId: string; responsibleUserId: string; hypothesis: string;
  accountCode: string; fundingFinancialAccountId: string;
  /** Not in the form, and still part of the line: sent back as they are. */
  kept: Record<string, string | number>;
  account: FinanceReferenceOption | null; funding: FinanceReferenceOption | null;
};
let lineNumber = 0;
const emptyLine = (): LineDraft => ({ key: `line-${lineNumber += 1}`, name: "", code: "", category: "", plannedAmount: "0", forecastAmount: "", costCenterCode: "", departmentId: "", responsibleUserId: "", hypothesis: "", accountCode: "", fundingFinancialAccountId: "", kept: {}, account: null, funding: null });
const lineOf = (line: BudgetLine, locale: FinanceLocale): LineDraft => ({
  ...emptyLine(), name: line.name, code: line.code || "", category: line.category || "", plannedAmount: String(Number(line.plannedAmount)), forecastAmount: line.forecastAmount === null ? "" : String(Number(line.forecastAmount)),
  costCenterCode: line.costCenterCode || "", departmentId: line.departmentId || "", responsibleUserId: line.responsibleUserId || "", hypothesis: line.hypothesis || "",
  accountCode: line.accountCode || "", fundingFinancialAccountId: line.fundingFinancialAccountId || "",
  kept: Object.fromEntries(Object.entries({ description: line.description, projectId: line.projectId, siteId: line.siteId, unitCode: line.unitCode, quantity: line.quantity === null || line.quantity === undefined ? null : Number(line.quantity) }).filter((entry): entry is [string, string | number] => entry[1] !== null && entry[1] !== undefined && entry[1] !== "")),
  account: line.accountCode ? { id: line.ledgerAccount?.id || line.accountCode, accountCode: line.accountCode, label: line.ledgerAccount ? `${line.accountCode} · ${locale === "en" ? line.ledgerAccount.nameEn : line.ledgerAccount.nameFr}` : line.accountCode } : null,
  funding: line.fundingFinancialAccountId ? { id: line.fundingFinancialAccountId, label: line.fundingAccountLabel || "—" } : null,
});
const linePayload = ({ kept, name, code, category, plannedAmount, forecastAmount, costCenterCode, departmentId, responsibleUserId, hypothesis, accountCode, fundingFinancialAccountId }: LineDraft) => ({
  ...kept, name, code, category, costCenterCode, departmentId, responsibleUserId, hypothesis, accountCode, fundingFinancialAccountId,
  plannedAmount: Number(plannedAmount), forecastAmount: forecastAmount ? Number(forecastAmount) : undefined,
});

/** One form to create a budget and to modify its draft. `editing`: the record as the server gave it. */
export function BudgetFormDialog({ organizationId, locale, editing, members, departments, currencyCode, busy, error, onClose, onSave }: {
  organizationId: string; locale: FinanceLocale; editing: BudgetDetail | null; members: EnterpriseChoice[]; departments: EnterpriseChoice[];
  /** The currency of the company, proposed for a new budget. */
  currencyCode: string; busy: boolean; error: string; onClose: () => void; onSave: (payload: Record<string, unknown>) => void;
}) {
  const t = financeTranslator(locale);
  const budget = editing?.budget;
  const [lines, setLines] = useState<LineDraft[]>(() => editing?.lines.length ? editing.lines.map((line) => lineOf(line, locale)) : [emptyLine()]);
  const [savedLines] = useState(() => JSON.stringify(lines.map(linePayload)));
  const [typedCurrency, setTypedCurrency] = useState<string | null>(null);
  const currency = typedCurrency ?? budget?.currency ?? currencyCode;
  const note = typeof budget?.assumptionsJson?.note === "string" ? budget.assumptionsJson.note : "";
  const update = (key: string, patch: Partial<LineDraft>) => setLines((current) => current.map((line) => line.key === key ? { ...line, ...patch } : line));
  const total = lines.reduce((sum, line) => sum + Number(line.plannedAmount || 0), 0);

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) || "").trim();
    const optionalNumber = (name: string) => text(name) ? Number(text(name)) : editing ? null : undefined;
    const assumptions = text("assumptionsText");
    const entered = lines.map(linePayload);
    onSave({
      ...(budget ? { revision: budget.revision } : {}),
      title: text("title"), description: text("description"), periodStart: text("periodStart"), periodEnd: text("periodEnd"), currency: text("currency").toUpperCase(),
      scenarioCode: text("scenarioCode"), fiscalYearCode: text("fiscalYearCode"), departmentId: text("departmentId"), ownerUserId: text("ownerUserId"),
      forecastAmount: optionalNumber("forecastAmount"), forecastMethod: text("forecastMethod") || (editing ? null : undefined), forecastConfidence: optionalNumber("forecastConfidence"),
      ...(assumptions !== note ? { assumptions: { ...(budget?.assumptionsJson || {}), note: assumptions } } : {}),
      // Untouched lines are not sent back: they keep their identity, and the alerts set on them.
      ...(!editing || JSON.stringify(entered) !== savedLines || currency !== budget?.currency ? { lines: entered } : {}),
    });
  }

  return <Dialog open onClose={() => { if (!busy) onClose(); }} title={t(editing ? "editBudget" : "newBudget")} presentation="editor" className="h-[96dvh] max-w-5xl"
    footer={<><Button type="button" variant="outline" disabled={busy} onClick={onClose}>{t("cancel")}</Button><Button type="submit" form="finance-budget-form" disabled={busy}>{busy ? t("saving") : t(editing ? "saveChanges" : "createDraft")}</Button></>}>
    <form id="finance-budget-form" onSubmit={save} data-dtsc-guided-form="finance-budget" className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-6 p-4 sm:p-5">
      {budget ? <p className="text-meta text-dtsc-muted">{budget.reference}</p> : null}
      {error ? <ProfessionalError message={error} notify={false} /> : null}
      {editing?.refusal ? <p className="rounded-control bg-dtsc-warning-soft px-3 py-2 text-body text-dtsc-warning"><span className="font-semibold">{t("returnedToAuthor")}</span> {editing.refusal.reason}</p> : null}
      <ProfessionalFormSection title={t("budgetSection")} description={t("budgetNoMoney")}>
        <div className="md:col-span-2"><Field label={t("budgetTitleField")} help={t("budgetTitleHelp")}><Input name="title" defaultValue={budget?.title} required disabled={busy} /></Field></div>
        <Field label={t("periodStart")}><Input name="periodStart" type="date" defaultValue={dateFieldValue(budget?.periodStart)} required disabled={busy} /></Field>
        <Field label={t("periodEnd")}><Input name="periodEnd" type="date" defaultValue={dateFieldValue(budget?.periodEnd)} required disabled={busy} /></Field>
        <Field label={t("currency")}><Input name="currency" value={currency} onChange={(event) => setTypedCurrency(event.target.value.toUpperCase())} maxLength={3} required disabled={busy} /></Field>
        <Field label={t("budgetOwner")}><NativeSelect name="ownerUserId" defaultValue={budget?.ownerUserId || ""} items={members} disabled={busy} /></Field>
      </ProfessionalFormSection>
      <ProfessionalFormSection title={t("budgetLines")}>
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4 md:col-span-2">
          {lines.map((line, index) => <div key={line.key} data-budget-line className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3 border-b border-dtsc-border pb-4">
            <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
              <Field label={`${t("budgetLine")} ${index + 1}`}><Input value={line.name} onChange={(event) => update(line.key, { name: event.target.value })} placeholder={t("lineName")} required disabled={busy} /></Field>
              <Field label={t("plannedAmountField")}><Input value={line.plannedAmount} onChange={(event) => update(line.key, { plannedAmount: event.target.value })} type="number" min="0" step="0.01" required disabled={busy} /></Field>
            </div>
            <FormDetails label={t("lineDetails")}>
              <Field label={t("ledgerAccount")} help={t("lineAccountHelp")}><FinanceReferenceSelect organizationId={organizationId} kind="expense-account" moduleCode="FINANCE_BUDGETS" name={`budgetAccount_${index}`} label={t("ledgerAccount")} locale={locale} disabled={busy} initialOption={line.account} onOptionChange={(option) => update(line.key, { accountCode: option?.accountCode || "" })} /></Field>
              <Field label={t("fundingAccount")} help={t("fundingHelp")}><FinanceReferenceSelect organizationId={organizationId} kind="financial-account" moduleCode="FINANCE_BUDGETS" name={`budgetFunding_${index}`} label={t("fundingAccount")} locale={locale} disabled={busy} initialOption={line.funding} onOptionChange={(option) => update(line.key, { fundingFinancialAccountId: option?.id || "" })} /></Field>
              <Field label={t("forecast")}><Input value={line.forecastAmount} onChange={(event) => update(line.key, { forecastAmount: event.target.value })} type="number" min="0" step="0.01" disabled={busy} /></Field>
              <Field label={t("responsible")}><NativeSelect value={line.responsibleUserId} onChange={(value) => update(line.key, { responsibleUserId: value })} items={members} disabled={busy} /></Field>
              <Field label={t("department")}><NativeSelect value={line.departmentId} onChange={(value) => update(line.key, { departmentId: value })} items={departments} disabled={busy} /></Field>
              <Field label={t("costCenter")}><Input value={line.costCenterCode} onChange={(event) => update(line.key, { costCenterCode: event.target.value })} disabled={busy} /></Field>
              <Field label={t("lineCode")}><Input value={line.code} onChange={(event) => update(line.key, { code: event.target.value })} disabled={busy} /></Field>
              <Field label={t("lineCategory")}><Input value={line.category} onChange={(event) => update(line.key, { category: event.target.value })} disabled={busy} /></Field>
              <div className="md:col-span-2"><Field label={t("lineAssumption")}><textarea value={line.hypothesis} onChange={(event) => update(line.key, { hypothesis: event.target.value })} disabled={busy} className={FINANCE_TEXTAREA} /></Field></div>
            </FormDetails>
            {lines.length > 1 ? <Button type="button" variant="outline" className="w-fit" disabled={busy} aria-label={`${t("remove")} · ${t("budgetLine")} ${index + 1}`} onClick={() => setLines((current) => current.filter((item) => item.key !== line.key))}><Trash2 aria-hidden="true" />{t("remove")}</Button> : null}
          </div>)}
          <Button type="button" variant="outline" className="w-fit" disabled={busy} onClick={() => setLines((current) => [...current, emptyLine()])}><Plus aria-hidden="true" />{t("addLine")}</Button>
          <p aria-live="polite" className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-4 text-body font-semibold text-dtsc-ink"><span>{t("plannedTotal")}</span><span className="tabular-nums [overflow-wrap:anywhere]">{/^[A-Z]{3}$/.test(currency) ? formatAnalyticsAmount({ amount: total.toFixed(2), currencyCode: currency }, locale) : total.toFixed(2)}</span></p>
        </div>
      </ProfessionalFormSection>
      <FormDetails label={t("moreOptions")}>
        <Field label={t("scenario")}><NativeSelect name="scenarioCode" defaultValue={budget?.scenarioCode || "BASE"} items={BUDGET_SCENARIOS.map((id) => ({ id, label: financeCodeName(t, "scenario", id) }))} disabled={busy} required /></Field>
        <Field label={t("fiscalYearField")}><Input name="fiscalYearCode" defaultValue={budget?.fiscalYearCode || ""} disabled={busy} /></Field>
        <Field label={t("department")}><NativeSelect name="departmentId" defaultValue={budget?.departmentId || ""} items={departments} disabled={busy} /></Field>
        <Field label={t("forecastMethod")}><NativeSelect name="forecastMethod" defaultValue={budget?.forecastMethod || ""} items={FORECAST_METHODS.map((id) => ({ id, label: financeCodeName(t, "method", id) }))} disabled={busy} /></Field>
        <Field label={t("forecastAmountField")}><Input name="forecastAmount" type="number" min="0" step="0.01" defaultValue={budget?.forecastAmount === null || budget?.forecastAmount === undefined ? "" : String(Number(budget.forecastAmount))} disabled={busy} /></Field>
        <Field label={t("confidence")}><Input name="forecastConfidence" type="number" min="0" max="100" step="0.1" defaultValue={budget?.forecastConfidence === null || budget?.forecastConfidence === undefined ? "" : String(Number(budget.forecastConfidence))} disabled={busy} /></Field>
        <div className="md:col-span-2"><Field label={t("descriptionField")}><textarea name="description" defaultValue={budget?.description || ""} disabled={busy} className={FINANCE_TEXTAREA} /></Field></div>
        <div className="md:col-span-2"><Field label={t("assumptions")}><textarea name="assumptionsText" defaultValue={note} disabled={busy} className={FINANCE_TEXTAREA} /></Field></div>
      </FormDetails>
    </form>
  </Dialog>;
}
