"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useSearchParams } from "next/navigation";
import { CheckCircle2, Eye, XCircle } from "lucide-react";
import { Field, NativeSelect } from "@/components/enterprise/core-v2/erp-v2-ui";
import { financeDate, safeFinanceError } from "@/components/enterprise/professional/finance-professional-ui";
import { FinanceApiError, financeMutation } from "@/components/enterprise/professional/finance-professional-workspace-shared";
import { FinanceDecisionDialog, FinanceFormDialog, FinanceRecordDialog, FinanceRefusalNote, useFinanceSaver, type FinanceDecision } from "@/components/enterprise/professional/finance-register";
import { ProfessionalError, ProfessionalFormSection, ProfessionalLoading } from "@/components/enterprise/professional/professional-erp-ui";
import { RecordFacts, RegisterStanding, replaceAddress } from "@/components/enterprise/professional/register-parts";
import { Input } from "@/components/ui/input";
import { BusinessList, BusinessListItem } from "@/components/workspace/business-list";
import { ContextActions, type BusinessContextAction } from "@/components/workspace/context-actions";
import { EmptyState } from "@/components/workspace/empty-state";
import { MODULE_REFRESH_EVENT } from "@/components/workspace/module-refresh-button";
import { StatusBadge } from "@/components/workspace/status-badge";
import { translateEnterpriseFinance, type EnterpriseFinanceKey } from "@/lib/i18n";

type TaxCode = { id: string; code: string; nameFr: string; nameEn: string; category: string; taxTreatment: string; jurisdiction: string | null };
type Rule = {
  id: string; sourceType: string; priority: number; isActive: boolean; updatedAt: string; createdAt?: string;
  taxCode: { code: string; nameFr: string; nameEn: string };
  criteriaJson: { legalReference?: string; evidenceReference?: string; approvalStatus?: string; reviewReason?: string } | null;
  capabilities?: { canReview?: boolean };
};
type Props = { organizationId: string; locale: "fr" | "en"; canCreate: boolean; canManage: boolean; proposing: boolean; onProposed: () => void; onChanged: () => void };
const SOURCES: Record<string, EnterpriseFinanceKey> = { SALES_INVOICE: "customerInvoices", SUPPLIER_INVOICE: "supplierInvoices" };

/** A tax computed on another one needs a legal basis, and the agreement of someone else than its author. */
export function TaxRulesPanel({ organizationId, locale, canCreate, canManage, proposing, onProposed, onChanged }: Props) {
  const t = useCallback((key: EnterpriseFinanceKey) => translateEnterpriseFinance(locale, key), [locale]);
  const root = `/api/enterprise/${organizationId}/taxes`;
  const linked = useSearchParams().get("rule") || "";
  const { busy, error, setError, save } = useFinanceSaver(locale);
  const [rules, setRules] = useState<Rule[] | null>(null);
  const [codes, setCodes] = useState<TaxCode[]>([]);
  const [failure, setFailure] = useState("");
  const [detail, setDetail] = useState<Rule | null>(null);
  const [decision, setDecision] = useState<FinanceDecision | null>(null);

  const load = useCallback(async () => {
    setFailure("");
    try {
      const read = async (url: string) => {
        const response = await fetch(url, { cache: "no-store" });
        const body = await response.json().catch(() => ({}));
        if (!response.ok) throw new FinanceApiError({ code: body.error || "TAX_RULES_READ_FAILED", message: body.message, status: response.status });
        return body;
      };
      const [taxData, ruleData] = await Promise.all([read(`${root}?pageSize=100&status=ACTIVE`), read(`${root}/rules`)]);
      setCodes((taxData.items || []).filter((tax: TaxCode) => ["VAT", "GST", "SALES_TAX", "LOCAL_LEVY"].includes(tax.category) && tax.taxTreatment === "STANDARD" && Boolean(tax.jurisdiction)));
      setRules(ruleData.items || []);
    } catch (cause) { setFailure(safeFinanceError(cause, t("accountingLoadFailed"), locale)); }
  }, [locale, root, t]);
  useEffect(() => { void load(); const refresh = () => void load(); window.addEventListener(MODULE_REFRESH_EVENT, refresh); return () => window.removeEventListener(MODULE_REFRESH_EVENT, refresh); }, [load]);
  // A notice names one rule: it opens once the list has been read.
  useEffect(() => { if (linked && rules) { const found = rules.find((rule) => rule.id === linked); if (found) setDetail(found); } }, [linked, rules]);

  const closeDetail = () => { setDetail(null); if (linked) replaceAddress((params) => params.delete("rule")); };
  const nameOf = (rule: Rule) => (locale === "en" ? rule.taxCode.nameEn : rule.taxCode.nameFr) || rule.taxCode.code;
  const state = (rule: Rule) => rule.isActive ? "APPROVED" : rule.criteriaJson?.approvalStatus || "DRAFT";
  const standing = (rule: Rule, inRecord = false) => <RegisterStanding inRecord={inRecord}>{rule.capabilities?.canReview ? <StatusBadge tone="warning">{t("decisionRequired")}</StatusBadge> : <StatusBadge tone={state(rule) === "APPROVED" ? "success" : state(rule) === "REJECTED" ? "danger" : "warning"}>{t(state(rule) === "APPROVED" ? "ruleActive" : state(rule) === "REJECTED" ? "ruleRefused" : "ruleToReview")}</StatusBadge>}</RegisterStanding>;

  function propose(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) || "");
    void save(() => financeMutation(`${root}/rules`, {
      taxCodeId: text("taxCodeId"), sourceType: text("sourceType"), calculationMode: "SEQUENTIAL", legalReference: text("legalReference"), evidenceReference: text("evidenceReference"), priority: Number(form.get("priority") || 10),
    }), () => { onProposed(); void load(); onChanged(); return t("taxRuleProposed"); }, t("accountingActionFailed"));
  }
  const review = (rule: Rule, action: "APPROVE" | "REJECT") => () => { closeDetail(); setError(""); setDecision({
    title: `${t(action === "APPROVE" ? "actionApprove" : "actionReject")} · ${nameOf(rule)}`, confirmLabel: t(action === "APPROVE" ? "actionApprove" : "actionReject"), destructive: action === "REJECT",
    consequence: t(action === "APPROVE" ? "taxRuleApproveHelp" : "taxRuleRejectHelp"), reason: "required", reasonMin: 8, reasonMax: 500,
    submit: (form) => save(() => financeMutation(`${root}/rules/${rule.id}`, { action, revision: new Date(rule.updatedAt).toISOString(), reason: String(form.get("reason") || "").trim() }, "PATCH"),
      () => { setDecision(null); void load(); onChanged(); return t(action === "APPROVE" ? "taxRuleApproved" : "taxRuleRefused"); }, t("accountingActionFailed")),
  }); };
  const actionsFor = (rule: Rule): BusinessContextAction[] => [
    { id: "open", label: t("openRecord"), icon: Eye, onSelect: () => setDetail(rule) },
    ...(canManage && rule.capabilities?.canReview ? [
      { id: "APPROVE", label: t("actionApprove"), icon: CheckCircle2, onSelect: review(rule, "APPROVE") },
      { id: "REJECT", label: t("actionReject"), icon: XCircle, destructive: true, separatorBefore: true, onSelect: review(rule, "REJECT") },
    ] : []),
  ];

  return <section aria-label={t("taxRulesTab")} className="grid min-w-0 gap-3">
    <p className="text-meta text-dtsc-muted">{t("taxRulesHelp")}</p>
    {failure ? <ProfessionalError message={failure} notify={false} /> : !rules ? <ProfessionalLoading rows={3} /> : !rules.length ? <EmptyState compact title={t("noTaxRuleYet")} description={t("noTaxRuleYetHelp")} />
      : <BusinessList ariaLabel={t("taxRulesTab")}>{rules.map((rule) => <BusinessListItem key={rule.id} title={nameOf(rule)} status={standing(rule)} meta={[t(SOURCES[rule.sourceType] || "tax"), rule.createdAt ? financeDate(rule.createdAt, locale) : ""].filter(Boolean).join(" · ")} description={rule.criteriaJson?.legalReference}
        onOpen={() => setDetail(rule)} openLabel={`${t("openRecord")} ${nameOf(rule)}`} actions={<ContextActions label={`${t("recordActions")} ${nameOf(rule)}`} actions={actionsFor(rule)} />} />)}</BusinessList>}

    <FinanceRecordDialog open={Boolean(detail)} locale={locale} title={detail ? nameOf(detail) : ""} description={detail?.taxCode.code} actions={detail ? actionsFor(detail).filter((action) => action.id !== "open") : []} next="APPROVE" busy={busy} error="" onClose={closeDetail}>
      {detail ? <>
        {standing(detail, true)}
        {state(detail) === "REJECTED" && detail.criteriaJson?.reviewReason ? <FinanceRefusalNote locale={locale} final refusal={{ reason: detail.criteriaJson.reviewReason }} /> : null}
        <RecordFacts facts={[
          { label: t("appliesTo"), value: t(SOURCES[detail.sourceType] || "tax") }, { label: t("legalBasis"), value: detail.criteriaJson?.legalReference || "—" },
          { label: t("evidenceReference"), value: detail.criteriaJson?.evidenceReference || "—" }, { label: t("calculationOrder"), value: String(detail.priority) },
        ]} />
      </> : null}
    </FinanceRecordDialog>
    <FinanceFormDialog open={proposing && canCreate} locale={locale} title={t("newTaxRule")} formId="finance-tax-rule-form" submitLabel={t("save")} busy={busy} error={error} className="max-w-3xl" onClose={onProposed} onSubmit={propose}>
      <p className="text-meta text-dtsc-muted">{t("newTaxRuleHelp")}</p>
      <ProfessionalFormSection title={t("tax")}>
        <Field label={t("tax")} help={codes.length ? undefined : t("noEligibleTax")}><NativeSelect name="taxCodeId" required disabled={busy} items={codes.map((tax) => ({ id: tax.id, label: `${tax.code} · ${locale === "en" ? tax.nameEn : tax.nameFr}` }))} /></Field>
        <Field label={t("appliesTo")}><NativeSelect name="sourceType" defaultValue="SALES_INVOICE" required disabled={busy} items={Object.entries(SOURCES).map(([id, key]) => ({ id, label: t(key) }))} /></Field>
        <Field label={t("legalBasis")}><Input name="legalReference" minLength={6} maxLength={220} required disabled={busy} /></Field>
        <Field label={t("evidenceReference")}><Input name="evidenceReference" minLength={6} maxLength={180} required disabled={busy} /></Field>
        <Field label={t("calculationOrder")} help={t("calculationOrderHelp")}><Input name="priority" type="number" inputMode="numeric" min="0" max="1000" defaultValue="10" required disabled={busy} /></Field>
      </ProfessionalFormSection>
    </FinanceFormDialog>
    <FinanceDecisionDialog decision={decision} organizationId={organizationId} locale={locale} busy={busy} error={error} onClose={() => { if (!busy) setDecision(null); }} />
  </section>;
}
