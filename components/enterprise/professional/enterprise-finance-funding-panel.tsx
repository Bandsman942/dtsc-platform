"use client";

import { useState, type ComponentProps, type FormEvent } from "react";
import { CheckCircle2, Eye, RotateCcw, ShieldCheck, XCircle } from "lucide-react";
import { Field, NativeSelect } from "@/components/enterprise/core-v2/erp-v2-ui";
import { FinanceReferenceSelect, type FinanceReferenceOption } from "@/components/enterprise/core-v2/finance-reference-select";
import { EnterpriseApproverSelect } from "@/components/enterprise/enterprise-approver-select";
import { financeDate, financeMoney, financeStatusTone, safeFinanceError, type FinanceLocale } from "@/components/enterprise/professional/finance-professional-ui";
import { financeMutation, type FinanceRecord } from "@/components/enterprise/professional/finance-professional-workspace-shared";
import { FINANCE_TEXTAREA, FinanceDecisionDialog, FinanceFormDialog, FinanceRecordDialog, FinanceRefusalNote, FinanceRegister, useFinanceLink, type FinanceDecision } from "@/components/enterprise/professional/finance-register";
import { professionalErpT } from "@/components/enterprise/professional/professional-erp-i18n";
import { ProfessionalFormSection } from "@/components/enterprise/professional/professional-erp-ui";
import { RecordFacts, RegisterStanding } from "@/components/enterprise/professional/register-parts";
import { fetchOperationalFinanceRecord } from "@/components/enterprise/professional/use-operational-finance-collection";
import { useEnterpriseBusinessContext } from "@/components/enterprise/use-enterprise-business-context";
import { Input } from "@/components/ui/input";
import { useToastMessage } from "@/components/ui/use-toast-message";
import type { BusinessContextAction } from "@/components/workspace/context-actions";
import { StatusBadge } from "@/components/workspace/status-badge";
import { translateEnterpriseFinance } from "@/lib/i18n";
import { translateEnterpriseTreasury, type EnterpriseTreasuryCopyKey } from "@/lib/i18n/enterprise-treasury";

type FundingCapabilities = {
  canApprove?: boolean;
  canReject?: boolean;
  canConfirm?: boolean;
  canReverse?: boolean;
};

export type FundingOperationRecord = FinanceRecord & {
  number: string;
  fundingType: "CAPITAL_CONTRIBUTION" | "SHAREHOLDER_ADVANCE" | "LOAN_DRAW";
  financialAccountId: string;
  cashSessionId?: string | null;
  counterpartyLedgerAccountId?: string | null;
  currencyCode: string;
  amount: string | number;
  operationDate: string;
  reference?: string | null;
  description?: string | null;
  revision: number;
  financialAccount: { id: string; code: string; name: string; accountType: string; currencyCode: string };
  cashSession?: { id: string; number: string; status: string; cashierUserId: string } | null;
  counterpartyLedgerAccount?: { id: string; code: string; nameFr: string; nameEn: string; accountType: string } | null;
  approval?: { id: string; approverUserId: string; approverName: string; status: string; canAct: boolean } | null;
  pendingApproverName?: string | null;
  refusal?: { reason: string; decidedAt?: string | null } | null;
  capabilities?: FundingCapabilities;
};

type RegisterProps = ComponentProps<typeof FinanceRegister<FundingOperationRecord>>;
type Props = {
  organizationId: string;
  locale: FinanceLocale;
  rawLocale?: string | null;
  /** The list as the Treasury screen holds it: its search, its views and its counters. */
  register: Omit<RegisterProps, "id" | "searchLabel" | "periodName" | "collection" | "empty" | "row" | "nameOf" | "actionsFor" | "onOpen"> & { collection: unknown };
  viewName: (view: string) => string;
  creating: boolean;
  onCreateClose: () => void;
  onChanged: (message: string) => void;
};
type FundingDecision = "APPROVE" | "REJECT" | "CONFIRM" | "REVERSE";

function typeLabel(type: FundingOperationRecord["fundingType"], t: (key: EnterpriseTreasuryCopyKey) => string) {
  if (type === "CAPITAL_CONTRIBUTION") return t("capitalContribution");
  if (type === "SHAREHOLDER_ADVANCE") return t("shareholderAdvance");
  return t("loanDraw");
}

function newIdempotencyKey() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `funding-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function EnterpriseFinanceFundingPanel({ organizationId, locale, rawLocale, register, viewName, creating, onCreateClose, onChanged }: Props) {
  const t = (key: EnterpriseTreasuryCopyKey) => translateEnterpriseTreasury(locale, key);
  const f = (key: Parameters<typeof translateEnterpriseFinance>[1]) => translateEnterpriseFinance(locale, key);
  const { context: businessContext } = useEnterpriseBusinessContext(organizationId);
  const [detail, setDetail] = useState<FundingOperationRecord | null>(null);
  const [decision, setDecision] = useState<FinanceDecision | null>(null);
  const [fundingType, setFundingType] = useState<FundingOperationRecord["fundingType"]>("CAPITAL_CONTRIBUTION");
  const [selectedAccount, setSelectedAccount] = useState<FinanceReferenceOption | null>(null);
  const [busy, setBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [idempotencyKey, setIdempotencyKey] = useState(newIdempotencyKey);
  useToastMessage(errorMessage, "error");

  const missing = professionalErpT(locale, "common.recordUnavailable");
  const clearLink = useFinanceLink<FundingOperationRecord>({ params: ["fundingOperationId"], entityType: "EnterpriseFundingOperation",
    load: (id) => fetchOperationalFinanceRecord<FundingOperationRecord>(`/api/enterprise/${organizationId}/funding-operations`, id), onFound: setDetail,
    onMissing: (error) => setErrorMessage(error ? safeFinanceError(error, missing, locale) : missing) });
  const closeDetail = () => { setDetail(null); clearLink(); };

  function resetCreate() {
    setFundingType("CAPITAL_CONTRIBUTION");
    setSelectedAccount(null);
    setIdempotencyKey(newIdempotencyKey());
  }

  async function save(write: () => Promise<unknown>, success: string) {
    setBusy(true); setErrorMessage("");
    try { await write(); setDecision(null); closeDetail(); onChanged(success); return true; }
    catch (requestError) { setErrorMessage(safeFinanceError(requestError, t("operationError"), locale)); return false; }
    finally { setBusy(false); }
  }

  async function createFunding(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const saved = await save(() => financeMutation(`/api/enterprise/${organizationId}/funding-operations`, {
      fundingType,
      financialAccountId: String(form.get("financialAccountId") || ""),
      cashSessionId: selectedAccount?.accountType === "CASH" ? String(form.get("cashSessionId") || "") || undefined : undefined,
      counterpartyLedgerAccountId: fundingType === "SHAREHOLDER_ADVANCE" ? String(form.get("counterpartyLedgerAccountId") || "") || undefined : undefined,
      amount: String(form.get("amount") || "0"),
      operationDate: String(form.get("operationDate") || ""),
      reference: String(form.get("reference") || "") || undefined,
      description: String(form.get("description") || "") || undefined,
      approverUserId: String(form.get("approverUserId") || ""),
      idempotencyKey,
    }), t("fundingCreated"));
    if (saved) resetCreate();
  }

  function decide(record: FundingOperationRecord, action: FundingDecision) {
    const words = {
      APPROVE: { label: t("approve"), help: t("approveFundingHelp"), success: t("fundingApproved") },
      REJECT: { label: t("reject"), help: t("rejectFundingHelp"), success: t("fundingRejected") },
      CONFIRM: { label: t("confirmFunding"), help: t("confirmFundingHelp"), success: t("fundingConfirmed") },
      REVERSE: { label: t("reverseFunding"), help: t("reverseFundingHelp"), success: t("fundingReversed") },
    }[action];
    const isCash = record.financialAccount.accountType === "CASH";
    setErrorMessage("");
    setDecision({
      title: `${words.label} · ${record.number}`, description: `${financeMoney(record.amount, record.currencyCode, locale)} · ${record.financialAccount.code} · ${record.financialAccount.name}`,
      consequence: words.help, confirmLabel: words.label, destructive: action === "REJECT" || action === "REVERSE", reason: action === "REJECT" || action === "REVERSE" ? "required" : undefined,
      fields: action === "REVERSE" ? <>
        <Field label={t("reversalDate")}><Input name="accountingDate" type="date" defaultValue={businessContext?.businessDate || ""} required /></Field>
        {isCash ? <Field label={t("cashSession")} help={t("cashSessionHelp")}><FinanceReferenceSelect organizationId={organizationId} moduleCode="FINANCE_TREASURY" kind="cash-session" name="cashSessionId" label={t("cashSession")} locale={rawLocale} parentId={record.financialAccountId} required emptyLabel={t("cashSessionSelect")} emptyStateLabel={t("cashSessionEmpty")} autoSelectSingle /></Field> : null}
      </> : undefined,
      submit: async (form) => {
        const reason = String(form.get("reason") || "");
        await save(() => action === "REVERSE"
          ? financeMutation(`/api/enterprise/${organizationId}/funding-operations/${record.id}/reverse`, { revision: record.revision, reason, accountingDate: String(form.get("accountingDate") || ""), cashSessionId: isCash ? String(form.get("cashSessionId") || "") || undefined : undefined })
          : financeMutation(`/api/enterprise/${organizationId}/funding-operations/${record.id}/transition`, { action, revision: record.revision, ...(action === "REJECT" ? { reason } : {}) }), words.success);
      },
    });
  }

  const actionsFor = (record: FundingOperationRecord): BusinessContextAction[] => [
    { id: "open", label: f("openRecord"), icon: Eye, onSelect: () => { setErrorMessage(""); setDetail(record); } },
    ...(record.capabilities?.canApprove ? [{ id: "APPROVE", label: t("approve"), icon: CheckCircle2, onSelect: () => decide(record, "APPROVE") }] : []),
    ...(record.capabilities?.canConfirm ? [{ id: "CONFIRM", label: t("confirmFunding"), icon: ShieldCheck, onSelect: () => decide(record, "CONFIRM") }] : []),
    ...(record.capabilities?.canReject ? [{ id: "REJECT", label: t("reject"), icon: XCircle, destructive: true, separatorBefore: true, onSelect: () => decide(record, "REJECT") }] : []),
    ...(record.capabilities?.canReverse ? [{ id: "REVERSE", label: t("reverseFunding"), icon: RotateCcw, destructive: true, separatorBefore: true, onSelect: () => decide(record, "REVERSE") }] : []),
  ];
  const waitingFor = (record: FundingOperationRecord) => record.pendingApproverName && !record.capabilities?.canApprove ? `${f("waitingFor")} ${record.pendingApproverName}` : "";
  const standing = (record: FundingOperationRecord, inRecord = false) => <RegisterStanding inRecord={inRecord} amount={financeMoney(record.amount, record.currencyCode, locale)}>
    {record.capabilities?.canApprove ? <StatusBadge tone="warning">{f("decisionRequired")}</StatusBadge> : <StatusBadge tone={financeStatusTone(record.status)}>{viewName(String(record.status))}</StatusBadge>}
  </RegisterStanding>;

  return <>
    <FinanceRegister<FundingOperationRecord> {...register} collection={register.collection as RegisterProps["collection"]} id="finance-funding-register" searchLabel={t("searchFunding")} periodName={t("operationDate")}
      empty={{ title: t("noFundingYet"), help: t("fundingDescription") }}
      nameOf={(record) => record.number} actionsFor={actionsFor} onOpen={(record) => { setErrorMessage(""); setDetail(record); }}
      row={(record) => ({ title: typeLabel(record.fundingType, t), status: standing(record), meta: [financeDate(record.operationDate, locale), record.financialAccount.name].join(" · "), description: [record.number, record.reference, waitingFor(record)].filter(Boolean).join(" · ") })} />

    <FinanceRecordDialog open={Boolean(detail)} locale={locale} title={detail?.number || ""} description={detail ? typeLabel(detail.fundingType, t) : undefined} busy={busy} error={errorMessage} onClose={closeDetail}
      actions={detail ? actionsFor(detail).filter((action) => action.id !== "open") : []} next={detail?.capabilities?.canApprove ? "APPROVE" : detail?.capabilities?.canConfirm ? "CONFIRM" : undefined}>
      {detail ? <>
        {standing(detail, true)}
        <FinanceRefusalNote locale={locale} refusal={detail.refusal} final />
        {waitingFor(detail) ? <p className="text-body text-dtsc-muted">{waitingFor(detail)}</p> : null}
        <RecordFacts facts={[
          { label: t("operationDate"), value: financeDate(detail.operationDate, locale) },
          { label: t("fundingAccount"), value: `${detail.financialAccount.code} · ${detail.financialAccount.name}` },
          ...(detail.reference ? [{ label: t("fundingReference"), value: detail.reference }] : []),
          ...(detail.cashSession ? [{ label: t("cashSession"), value: detail.cashSession.number }] : []),
          ...(detail.counterpartyLedgerAccount ? [{ label: t("counterpartAccount"), value: `${detail.counterpartyLedgerAccount.code} · ${locale === "en" ? detail.counterpartyLedgerAccount.nameEn : detail.counterpartyLedgerAccount.nameFr}` }] : []),
          ...(detail.approval ? [{ label: t("validator"), value: detail.approval.approverName }] : []),
          ...(detail.description ? [{ label: t("fundingDescriptionLabel"), value: detail.description }] : []),
        ]} />
      </> : null}
    </FinanceRecordDialog>

    <FinanceFormDialog open={creating} locale={locale} title={t("newFunding")} formId="finance-funding-form" submitLabel={t("createFunding")} disabled={!selectedAccount} busy={busy} error={errorMessage} onClose={() => { resetCreate(); setErrorMessage(""); onCreateClose(); }} onSubmit={createFunding}>
      <ProfessionalFormSection title={t("fundingDetails")} description={t("fundingNonRevenueNotice")}>
        <Field label={t("fundingType")} help={t("selectFundingType")}>
          <NativeSelect name="fundingType" value={fundingType} onChange={(value) => setFundingType(value as FundingOperationRecord["fundingType"])} required disabled={busy} items={[
            { id: "CAPITAL_CONTRIBUTION", label: t("capitalContribution") },
            { id: "SHAREHOLDER_ADVANCE", label: t("shareholderAdvance") },
            { id: "LOAN_DRAW", label: t("loanDraw") },
          ]} />
        </Field>
        <Field label={t("fundingAccount")} help={t("fundingAccountHelp")}>
          <FinanceReferenceSelect organizationId={organizationId} moduleCode="FINANCE_TREASURY" kind="financial-account" name="financialAccountId" label={t("fundingAccount")} locale={rawLocale} required disabled={busy} onOptionChange={setSelectedAccount} />
        </Field>
        {selectedAccount?.accountType === "CASH" ? <Field label={t("cashSession")} help={t("cashSessionHelp")}>
          <FinanceReferenceSelect
            organizationId={organizationId}
            moduleCode="FINANCE_TREASURY"
            kind="cash-session"
            name="cashSessionId"
            label={t("cashSession")}
            locale={rawLocale}
            parentId={selectedAccount.id}
            required
            disabled={busy}
            emptyLabel={t("cashSessionSelect")}
            emptyStateLabel={t("cashSessionEmpty")}
            autoSelectSingle
          />
        </Field> : null}
        {fundingType === "SHAREHOLDER_ADVANCE" ? <Field label={t("counterpartAccount")} help={t("counterpartAccountHelp")}>
          <FinanceReferenceSelect organizationId={organizationId} moduleCode="FINANCE_TREASURY" kind="funding-counterpart-account" name="counterpartyLedgerAccountId" label={t("counterpartAccount")} locale={rawLocale} required disabled={busy} />
        </Field> : null}
        <Field label={t("fundingAmount")}><Input name="amount" type="number" min="0.01" step="0.01" required disabled={busy} /></Field>
        <Field label={t("operationDate")}><Input name="operationDate" type="date" defaultValue={businessContext?.businessDate || ""} required disabled={busy} /></Field>
        <Field label={t("fundingReference")}><Input name="reference" maxLength={160} disabled={busy} /></Field>
        <Field label={t("fundingDescriptionLabel")}><textarea name="description" rows={4} maxLength={1000} disabled={busy} className={FINANCE_TEXTAREA} /></Field>
        <EnterpriseApproverSelect organizationId={organizationId} moduleCode="FINANCE_TREASURY" locale={rawLocale} label={t("validator")} disabled={busy} />
      </ProfessionalFormSection>
    </FinanceFormDialog>

    <FinanceDecisionDialog decision={decision} organizationId={organizationId} locale={locale} rawLocale={rawLocale} busy={busy} error={errorMessage} onClose={() => { setDecision(null); setErrorMessage(""); }} />
  </>;
}
