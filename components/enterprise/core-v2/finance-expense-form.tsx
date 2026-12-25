"use client";

import { useState, type FormEvent } from "react";
import { Field, NativeSelect, type EnterpriseChoice } from "@/components/enterprise/core-v2/erp-v2-ui";
import { FINANCE_TEXTAREA, FormDetails } from "@/components/enterprise/core-v2/finance-budget-form";
import { dateFieldValue, EXPENSE_CATEGORIES, financeCodeName, financeTranslator, supplierName, type ExpenseDetail, type Site } from "@/components/enterprise/core-v2/finance-budget-shared";
import { FinanceReferenceSelect, type FinanceReferenceOption } from "@/components/enterprise/core-v2/finance-reference-select";
import type { FinanceLocale } from "@/components/enterprise/professional/finance-professional-ui";
import { ProfessionalError, ProfessionalFormSection } from "@/components/enterprise/professional/professional-erp-ui";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

const SPECIALIZED = ["STOCK_PURCHASE", "FIXED_ASSET", "TAX_PAYMENT"];

/** One form to create an expense and to modify its draft. `editing`: the record as the server gave it, with the names of its choices. */
export function ExpenseFormDialog({ organizationId, locale, editing, sites, departments, businessDate, busy, error, onClose, onSave }: {
  organizationId: string; locale: FinanceLocale; editing: ExpenseDetail | null; sites: Site[]; departments: EnterpriseChoice[];
  businessDate: string; busy: boolean; error: string; onClose: () => void; onSave: (payload: Record<string, unknown>) => void;
}) {
  const t = financeTranslator(locale);
  const expense = editing?.expense;
  const [category, setCategory] = useState(expense?.category || (expense ? "" : "OPERATING"));
  const [typedDate, setTypedDate] = useState<string | null>(null);
  // The purchase already linked brings the supplier and the line this expense was saved with.
  const [savedPurchase] = useState<FinanceReferenceOption | null>(() => expense?.purchase ? { id: expense.purchase.id, label: `${expense.purchase.reference} · ${expense.purchase.title}`, supplierId: expense.supplierId, budgetLineId: expense.budgetLineId } : null);
  const [purchase, setPurchase] = useState(savedPurchase);
  const reimbursement = category === "HR_REIMBURSEMENT";
  /** Reimbursing someone hides the purchase, and coming back shows the saved one: the choice kept here says the same. */
  const selectCategory = (value: string) => { if ((value === "HR_REIMBURSEMENT") !== reimbursement) setPurchase(savedPurchase); setCategory(value); };
  const siteChoices = [{ id: "", label: t("generalExpense") }, ...sites.map((site) => ({ id: site.id, label: `${site.code} · ${site.name}` }))];
  const documentIds = (editing?.links || []).filter((link) => link.sourceEntityType === "EnterpriseDocument" && link.linkType === "SUPPORTING_DOCUMENT").map((link) => link.sourceEntityId);

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) || "").trim();
    const documentId = text("documentId");
    const linked = purchase && !reimbursement;
    onSave({
      ...(expense ? { revision: expense.revision } : {}),
      title: text("title"), description: text("description"), expenseDate: text("expenseDate"), category, siteId: text("siteId"), departmentId: text("departmentId"),
      amount: text("amount") ? Number(text("amount")) : undefined, currency: text("currency").toUpperCase() || undefined, amountVarianceReason: text("amountVarianceReason"),
      settlementMode: text("settlementMode"), preferredFinancialAccountId: text("preferredFinancialAccountId"),
      ...(text("paymentDueDate") ? { paymentDueDate: text("paymentDueDate") } : editing ? { paymentDueDate: null } : {}),
      purchaseId: linked ? purchase.id : "", beneficiaryEmployeeId: reimbursement ? text("beneficiaryEmployeeId") : "",
      // A new expense lets the server read its purchase; a saved one names what the purchase brings, or the former choices would stay.
      ...(linked ? (editing ? { supplierId: purchase.supplierId || "", budgetLineId: purchase.budgetLineId || "" } : {}) : { supplierId: reimbursement ? "" : text("supplierId"), budgetLineId: text("budgetLineId") }),
      ...(!editing ? { documentIds: documentId ? [documentId] : [] } : documentId ? { documentIds: [...new Set([...documentIds, documentId])] } : {}),
    });
  }

  return <Dialog open onClose={() => { if (!busy) onClose(); }} title={t(editing ? "editExpense" : "newExpense")} presentation="editor" className="h-[96dvh] max-w-4xl"
    footer={<><Button type="button" variant="outline" disabled={busy} onClick={onClose}>{t("cancel")}</Button><Button type="submit" form="finance-expense-form" disabled={busy}>{busy ? t("saving") : t(editing ? "saveChanges" : "createDraft")}</Button></>}>
    <form id="finance-expense-form" onSubmit={save} data-dtsc-guided-form="finance-expense" className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-6 p-4 sm:p-5">
      {expense ? <p className="text-meta text-dtsc-muted">{expense.reference}</p> : null}
      {error ? <ProfessionalError message={error} notify={false} /> : null}
      {editing?.refusal ? <p className="rounded-control bg-dtsc-warning-soft px-3 py-2 text-body text-dtsc-warning"><span className="font-semibold">{t("returnedToAuthor")}</span> {editing.refusal.reason}</p> : null}
      <ProfessionalFormSection title={t("expenseSection")}>
        <div className="md:col-span-2"><Field label={t("budgetTitleField")} help={t("expenseTitleHelp")}><Input name="title" defaultValue={expense?.title} required disabled={busy} /></Field></div>
        <Field label={t("amount")}><Input name="amount" type="number" min="0" step="0.01" defaultValue={expense ? String(Number(expense.amount)) : undefined} required={!purchase} disabled={busy} /></Field>
        <Field label={t("currency")} help={t("currencyHelp")}><Input name="currency" defaultValue={expense?.currency} maxLength={3} disabled={busy} /></Field>
        <Field label={t("expenseDate")} help={t("expenseDateHelp")}><Input name="expenseDate" type="date" value={typedDate ?? (dateFieldValue(expense?.expenseDate) || businessDate)} onChange={(event) => setTypedDate(event.target.value)} required disabled={busy} /></Field>
        <Field label={t("expenseCategory")} help={t("expenseCategoryHelp")}><NativeSelect name="category" value={category} onChange={selectCategory} items={EXPENSE_CATEGORIES.map((id) => ({ id, label: financeCodeName(t, "category", id) }))} disabled={busy} /></Field>
        {SPECIALIZED.includes(category) ? <p role="status" className="rounded-control bg-dtsc-warning-soft px-3 py-2 text-meta text-dtsc-warning md:col-span-2">{t("specializedCategory")}</p> : null}
      </ProfessionalFormSection>
      <ProfessionalFormSection title={t("allocationSection")}>
        <Field label={t("expenseSite")}><NativeSelect name="siteId" key={sites.length} defaultValue={expense?.siteId || ""} disabled={busy} items={siteChoices} /></Field>
        <Field label={t("department")}><NativeSelect name="departmentId" defaultValue={expense?.departmentId || ""} items={departments} disabled={busy} /></Field>
        {reimbursement ? <Field label={t("beneficiary")}><FinanceReferenceSelect organizationId={organizationId} kind="employee" moduleCode="FINANCE_BUDGETS" name="beneficiaryEmployeeId" label={t("beneficiary")} locale={locale} disabled={busy} initialOption={editing?.references?.beneficiaryEmployee} /></Field>
          : <Field label={t("sourcePurchase")}><FinanceReferenceSelect organizationId={organizationId} kind="purchase" name="purchaseId" label={t("sourcePurchase")} locale={locale} disabled={busy} initialOption={savedPurchase} onOptionChange={setPurchase} /></Field>}
        {purchase && !reimbursement ? <>
          <p role="status" className="rounded-control bg-dtsc-soft px-3 py-2 text-meta text-dtsc-ink md:col-span-2">{t("purchaseInherits")}</p>
          <div className="md:col-span-2"><Field label={t("varianceReason")}><Input name="amountVarianceReason" defaultValue={expense?.amountVarianceReason || ""} disabled={busy} /></Field></div>
        </> : <>
          {!reimbursement ? <Field label={t("supplier")}><FinanceReferenceSelect organizationId={organizationId} kind="supplier" name="supplierId" label={t("supplier")} locale={locale} disabled={busy} initialOption={expense?.supplier ? { id: expense.supplier.id, label: supplierName(expense.supplier) } : null} /></Field> : null}
          <Field label={t("budgetLine")}><FinanceReferenceSelect organizationId={organizationId} kind="budget-line" name="budgetLineId" label={t("budgetLine")} locale={locale} disabled={busy} initialOption={expense?.budgetLine ? { id: expense.budgetLine.id, label: `${expense.budgetLine.budget.reference} · ${expense.budgetLine.name} · ${expense.budgetLine.budget.currency}` } : null} /></Field>
        </>}
        <div className="min-w-0 md:col-span-2">
          {editing?.documents.length ? <p className="mb-2 text-meta text-dtsc-muted [overflow-wrap:anywhere]">{t("supportingDocuments")} : {editing.documents.map((document) => document.title).join(", ")}</p> : null}
          <Field label={t(editing ? "addDocument" : "supportingDocument")}><FinanceReferenceSelect organizationId={organizationId} kind="document" name="documentId" label={t("supportingDocument")} locale={locale} disabled={busy} /></Field>
        </div>
      </ProfessionalFormSection>
      <FormDetails label={t("settlementSection")}>
        <Field label={t("plannedSettlement")} help={t("plannedSettlementHelp")}><NativeSelect name="settlementMode" defaultValue={expense?.settlementMode || "DEFERRED"} items={["IMMEDIATE", "DEFERRED", "INSTALLMENTS"].map((id) => ({ id, label: financeCodeName(t, "settlement", id) }))} required disabled={busy} /></Field>
        <Field label={t("expectedDueDate")}><Input name="paymentDueDate" type="date" defaultValue={dateFieldValue(expense?.paymentDueDate)} disabled={busy} /></Field>
        <div className="md:col-span-2"><Field label={t("preferredAccount")}><FinanceReferenceSelect organizationId={organizationId} kind="financial-account" moduleCode="FINANCE_BUDGETS" name="preferredFinancialAccountId" label={t("preferredAccount")} locale={locale} disabled={busy} initialOption={editing?.references?.preferredFinancialAccount} /></Field></div>
      </FormDetails>
      <Field label={t("descriptionField")}><textarea name="description" defaultValue={expense?.description || ""} disabled={busy} className={FINANCE_TEXTAREA} /></Field>
    </form>
  </Dialog>;
}
