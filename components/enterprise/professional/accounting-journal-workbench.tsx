"use client";

import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { CheckCircle2, Copy, Plus, SlidersHorizontal, Trash2 } from "lucide-react";
import { Field } from "@/components/enterprise/core-v2/erp-v2-ui";
import { FinanceAccountingReferenceSelect, type FinanceAccountingReferenceOption } from "@/components/enterprise/core-v2/finance-accounting-reference-select";
import { codeAndName, inputDate, type JournalEntry, type LedgerRow } from "@/components/enterprise/professional/accounting-shared";
import { safeFinanceError } from "@/components/enterprise/professional/finance-professional-ui";
import { ProfessionalError } from "@/components/enterprise/professional/professional-erp-ui";
import { useEnterpriseBusinessContext } from "@/components/enterprise/use-enterprise-business-context";
import { financeMutation } from "@/components/enterprise/professional/finance-professional-workspace-shared";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useToastMessage } from "@/components/ui/use-toast-message";
import { translateEnterpriseFinance, type EnterpriseFinanceKey } from "@/lib/i18n";

type JournalLineDraft = {
  key: string;
  ledgerAccountId: string;
  description: string;
  debit: string;
  credit: string;
  businessPartyId: string;
  projectId: string;
  departmentId: string;
  siteId: string;
  assetId: string;
  inventoryItemId: string;
  analyticReference: string;
  dimensionsOpen: boolean;
  /** What was chosen before the correction, by name: the selectors open on it. */
  chosen: Partial<Record<"ledgerAccountId" | Dimension, FinanceAccountingReferenceOption>>;
};
type Dimension = "businessPartyId" | "projectId" | "departmentId" | "siteId" | "assetId" | "inventoryItemId";
const DIMENSIONS: Dimension[] = ["businessPartyId", "projectId", "departmentId", "siteId", "assetId", "inventoryItemId"];

function freshLine(seed: number): JournalLineDraft {
  return {
    key: `${Date.now()}-${seed}-${Math.random().toString(36).slice(2, 8)}`,
    ledgerAccountId: "",
    description: "",
    debit: "",
    credit: "",
    businessPartyId: "",
    projectId: "",
    departmentId: "",
    siteId: "",
    assetId: "",
    inventoryItemId: "",
    analyticReference: "",
    dimensionsOpen: false,
    chosen: {},
  };
}

/** The line as it was typed: the amount of its own currency, on the side it stands. */
function savedLine(row: LedgerRow, seed: number, locale: "fr" | "en"): JournalLineDraft {
  const amount = String(row.transactionAmount ?? (Number(row.debit) > 0 ? row.debit : row.credit) ?? "");
  const line = freshLine(seed);
  const option = (id: string | null | undefined, label: string | undefined) => id && label ? { id, label } : undefined;
  return {
    ...line,
    ledgerAccountId: row.ledgerAccountId || "",
    description: row.description || "",
    debit: Number(row.debit) > 0 ? amount : "",
    credit: Number(row.debit) > 0 ? "" : amount,
    ...Object.fromEntries(DIMENSIONS.map((key) => [key, row[key] || ""])),
    analyticReference: row.analyticReference || "",
    dimensionsOpen: DIMENSIONS.some((key) => row[key]) || Boolean(row.analyticReference),
    chosen: { ledgerAccountId: option(row.ledgerAccountId, codeAndName(row.ledgerAccount, locale)), ...Object.fromEntries(DIMENSIONS.map((key) => [key, option(row[key], row.dimensionNames?.[key]?.[locale])])) },
  };
}

function decimal(value: string) {
  const normalized = value.trim().replace(",", ".");
  if (!normalized) return 0;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : 0;
}

function moneyText(value: number, currency: string, locale: "fr" | "en") {
  const figures = { minimumFractionDigits: 2, maximumFractionDigits: 2 };
  // A currency still being typed is not a currency yet.
  return new Intl.NumberFormat(locale === "fr" ? "fr-FR" : "en-US", /^[A-Z]{3}$/.test(currency) ? { ...figures, style: "currency", currency } : figures).format(value);
}

export function AccountingJournalWorkbench({
  open,
  organizationId,
  locale: rawLocale,
  entry = null,
  onClose,
  onCreated,
}: {
  open: boolean;
  organizationId: string;
  locale?: string | null;
  /** A draft or a refused entry, opened again by its author. */
  entry?: JournalEntry | null;
  onClose: () => void;
  onCreated?: (message: string) => void;
}) {
  const locale: "fr" | "en" = rawLocale === "en" ? "en" : "fr";
  const en = locale === "en";
  const t = (key: EnterpriseFinanceKey) => translateEnterpriseFinance(locale, key);
  const { context } = useEnterpriseBusinessContext(organizationId);
  const [journalId, setJournalId] = useState(entry?.journalId || "");
  const [fiscalPeriodId, setFiscalPeriodId] = useState(entry?.fiscalPeriodId || "");
  const [currencyCode, setCurrencyCode] = useState(entry?.lines?.find((line) => line.transactionCurrencyCode)?.transactionCurrencyCode || entry?.functionalCurrencyCode || "");
  const [accountingDate, setAccountingDate] = useState(inputDate(entry?.accountingDate));
  const [documentDate, setDocumentDate] = useState(inputDate(entry?.documentDate));
  const [reference, setReference] = useState(entry?.reference || "");
  const [description, setDescription] = useState(entry?.description || "");
  const [lines, setLines] = useState<JournalLineDraft[]>(() => entry?.lines?.length ? entry.lines.map((line, index) => savedLine(line, index, locale)) : [freshLine(1), freshLine(2)]);
  const [busy, setBusy] = useState(false);
  const [opened, setOpened] = useState({
    journal: entry?.journalId ? { id: entry.journalId, label: codeAndName(entry.journal, locale) } : null as FinanceAccountingReferenceOption | null,
    period: entry?.fiscalPeriodId ? { id: entry.fiscalPeriodId, label: entry.fiscalPeriod?.code || "" } : null as FinanceAccountingReferenceOption | null,
  });
  const [attempt, setAttempt] = useState(0);
  // The day of the company, not the one of a clock in another time zone.
  useEffect(() => { if (!accountingDate && context?.businessDate) setAccountingDate(context.businessDate); }, [accountingDate, context?.businessDate]);
  const [errorMessage, setErrorMessage] = useState("");
  useToastMessage(errorMessage, "error");

  const totals = useMemo(() => {
    const debit = lines.reduce((sum, line) => sum + decimal(line.debit), 0);
    const credit = lines.reduce((sum, line) => sum + decimal(line.credit), 0);
    return { debit, credit, difference: debit - credit, balanced: debit > 0 && Math.abs(debit - credit) < 0.000001 };
  }, [lines]);

  function updateLine(key: string, patch: Partial<JournalLineDraft>) {
    setLines((current) => current.map((line) => line.key === key ? { ...line, ...patch } : line));
  }

  function addLine() {
    setLines((current) => [...current, freshLine(current.length + 1)]);
  }

  function duplicateLine(line: JournalLineDraft) {
    setLines((current) => [...current, {
      ...freshLine(current.length + 1),
      description: line.description,
      debit: line.debit,
      credit: line.credit,
      analyticReference: line.analyticReference,
      dimensionsOpen: line.dimensionsOpen,
    }]);
  }

  function removeLine(key: string) {
    setLines((current) => current.length <= 2 ? current : current.filter((line) => line.key !== key));
  }

  function reset() {
    setJournalId("");
    setFiscalPeriodId("");
    setCurrencyCode("");
    setAccountingDate(context?.businessDate || "");
    setDocumentDate("");
    setReference("");
    setDescription("");
    setLines([freshLine(1), freshLine(2)]);
    setErrorMessage("");
    setOpened({ journal: null, period: null });
    setAttempt((value) => value + 1);
  }

  function close() {
    if (!busy) onClose();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage("");
    if (!journalId || !fiscalPeriodId || !currencyCode || !accountingDate || !description.trim()) {
      setErrorMessage(en ? "Complete the journal header before saving." : "Complétez l’en-tête de l’écriture avant l’enregistrement.");
      return;
    }
    if (lines.length < 2 || lines.some((line) => !line.ledgerAccountId || (decimal(line.debit) <= 0 && decimal(line.credit) <= 0) || (decimal(line.debit) > 0 && decimal(line.credit) > 0))) {
      setErrorMessage(en ? "Each line needs an account and exactly one positive debit or credit." : "Chaque ligne doit avoir un compte et exactement un débit ou un crédit positif.");
      return;
    }
    if (!totals.balanced) {
      setErrorMessage(en ? "The journal entry must be balanced before saving." : "L’écriture doit être équilibrée avant l’enregistrement.");
      return;
    }

    setBusy(true);
    try {
      await financeMutation(`/api/enterprise/${organizationId}/journal-entries`, {
        ...(entry ? { entryId: entry.id, revision: entry.revision } : { idempotencyKey: `${organizationId}:manual-entry:${Date.now()}:${Math.random().toString(36).slice(2, 10)}` }),
        journalId,
        fiscalPeriodId,
        accountingDate,
        documentDate: documentDate || undefined,
        reference: reference.trim() || undefined,
        description: description.trim(),
        lines: lines.map((line) => ({
          ledgerAccountId: line.ledgerAccountId,
          description: line.description.trim() || undefined,
          debit: line.debit || "0",
          credit: line.credit || "0",
          transactionCurrencyCode: currencyCode,
          transactionAmount: String(Math.max(decimal(line.debit), decimal(line.credit))),
          businessPartyId: line.businessPartyId || undefined,
          projectId: line.projectId || undefined,
          departmentId: line.departmentId || undefined,
          siteId: line.siteId || undefined,
          assetId: line.assetId || undefined,
          inventoryItemId: line.inventoryItemId || undefined,
          analyticReference: line.analyticReference.trim() || undefined,
        })),
      }, entry ? "PATCH" : "POST");
      reset();
      onCreated?.(t(entry ? "entryCorrected" : "entryDraftSaved"));
      onClose();
    } catch (error) {
      setErrorMessage(safeFinanceError(error, en ? "The journal entry could not be saved." : "L’écriture n’a pas pu être enregistrée.", locale));
    } finally {
      setBusy(false);
    }
  }

  const option = (line: JournalLineDraft, key: "ledgerAccountId" | Dimension) => line.chosen[key] || null;

  return (
    <Dialog
      open={open}
      onClose={close}
      presentation="editor"
      title={entry ? `${t("editEntry")} · ${entry.number || ""}` : t("newJournalEntry")}
      className="h-[96dvh] max-w-[min(1240px,calc(100vw-1rem))]"
    >
      <form key={attempt} onSubmit={submit} className="flex min-h-0 flex-1 flex-col" data-journal-workbench>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 sm:p-5">
          {errorMessage ? <div className="mb-4"><ProfessionalError message={errorMessage} notify={false} /></div> : null}
          <div className="grid min-w-0 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <LabeledField label={t("journal")} required><FinanceAccountingReferenceSelect organizationId={organizationId} moduleCode="FINANCE_ACCOUNTING" kind="journal" name="journalId" label={t("journal")} locale={locale} required disabled={busy} initialOption={opened.journal} onOptionChange={(next) => setJournalId(next?.id || "")} /></LabeledField>
            <LabeledField label={t("period")} required><FinanceAccountingReferenceSelect organizationId={organizationId} moduleCode="FINANCE_ACCOUNTING" kind="fiscal-period" name="fiscalPeriodId" label={t("period")} locale={locale} required disabled={busy} status="OPEN" initialOption={opened.period} onOptionChange={(next) => setFiscalPeriodId(next?.id || "")} /></LabeledField>
            <LabeledField label={t("currency")} required><FinanceAccountingReferenceSelect organizationId={organizationId} moduleCode="FINANCE_ACCOUNTING" kind="currency" name="currencyCode" label={t("currency")} locale={locale} required disabled={busy} initialOption={entry && currencyCode ? { id: currencyCode, label: currencyCode, currency: currencyCode } : null} onOptionChange={(next) => setCurrencyCode(next?.currency || next?.code || "")} /></LabeledField>
            <Field label={t("accountingDate")} required><Input type="date" value={accountingDate} onChange={(event) => setAccountingDate(event.target.value)} required disabled={busy} /></Field>
            <div className="sm:col-span-2"><Field label={t("entryNarrative")} required><Input value={description} onChange={(event) => setDescription(event.target.value)} maxLength={500} required disabled={busy} /></Field></div>
            <Field label={t("documentDate")}><Input type="date" value={documentDate} onChange={(event) => setDocumentDate(event.target.value)} disabled={busy} /></Field>
            <Field label={t("reference")}><Input value={reference} onChange={(event) => setReference(event.target.value)} maxLength={120} disabled={busy} /></Field>
          </div>

          <h3 className="mt-6 text-heading text-dtsc-ink">{t("postingLines")}</h3>
          <div className="mt-2 divide-y divide-dtsc-border border-y border-dtsc-border">
            {lines.map((line, index) => (
              <fieldset key={line.key} className="min-w-0 py-4" aria-label={`${t("lineNumber")} ${index + 1}`}>
                <div className="grid min-w-0 grid-cols-2 items-end gap-3 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1.2fr)_8.5rem_8.5rem_auto]">
                  <div className="col-span-2 min-w-0 lg:col-span-1"><FinanceAccountingReferenceSelect organizationId={organizationId} moduleCode="FINANCE_ACCOUNTING" kind="ledger-account" name={`lines.${index}.ledgerAccountId`} label={en ? `Account ${index + 1}` : `Compte ${index + 1}`} locale={locale} required directPosting disabled={busy} initialOption={option(line, "ledgerAccountId")} onOptionChange={(next) => updateLine(line.key, { ledgerAccountId: next?.id || "" })} /></div>
                  <div className="col-span-2 min-w-0 lg:col-span-1"><Field label={t("lineNarrative")}><Input value={line.description} onChange={(event) => updateLine(line.key, { description: event.target.value })} maxLength={500} disabled={busy} aria-label={en ? `Line ${index + 1} description` : `Libellé ligne ${index + 1}`} /></Field></div>
                  <Field label={t("debit")}><Input inputMode="decimal" value={line.debit} onChange={(event) => updateLine(line.key, { debit: event.target.value, ...(decimal(event.target.value) > 0 ? { credit: "" } : {}) })} disabled={busy} className="text-right tabular-nums" aria-label={`${t("debit")} ${index + 1}`} /></Field>
                  <Field label={t("credit")}><Input inputMode="decimal" value={line.credit} onChange={(event) => updateLine(line.key, { credit: event.target.value, ...(decimal(event.target.value) > 0 ? { debit: "" } : {}) })} disabled={busy} className="text-right tabular-nums" aria-label={`${t("credit")} ${index + 1}`} /></Field>
                  <div className="col-span-2 flex justify-end gap-1 lg:col-span-1">
                    <Button type="button" variant="ghost" size="icon" disabled={busy} className="h-11 w-11" onClick={() => updateLine(line.key, { dimensionsOpen: !line.dimensionsOpen })} aria-expanded={line.dimensionsOpen} aria-label={`${t("entryLineDetails")} ${index + 1}`} title={t("entryLineDetails")}><SlidersHorizontal className="h-4 w-4" aria-hidden="true" /></Button>
                    <Button type="button" variant="ghost" size="icon" disabled={busy} className="h-11 w-11" onClick={() => duplicateLine(line)} aria-label={en ? `Duplicate line ${index + 1}` : `Dupliquer la ligne ${index + 1}`}><Copy className="h-4 w-4" aria-hidden="true" /></Button>
                    <Button type="button" variant="ghost" size="icon" disabled={busy || lines.length <= 2} className="h-11 w-11" onClick={() => removeLine(line.key)} aria-label={en ? `Delete line ${index + 1}` : `Supprimer la ligne ${index + 1}`}><Trash2 className="h-4 w-4" aria-hidden="true" /></Button>
                  </div>
                </div>
                {line.dimensionsOpen ? (
                  <div className="mt-3 grid min-w-0 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    <LabeledField label={t("party")}><FinanceAccountingReferenceSelect organizationId={organizationId} moduleCode="FINANCE_ACCOUNTING" kind="business-party" name={`lines.${index}.businessPartyId`} label={t("party")} locale={locale} disabled={busy} initialOption={option(line, "businessPartyId")} onOptionChange={(next) => updateLine(line.key, { businessPartyId: next?.id || "" })} /></LabeledField>
                    <LabeledField label={t("project")}><FinanceAccountingReferenceSelect organizationId={organizationId} moduleCode="FINANCE_ACCOUNTING" kind="project" name={`lines.${index}.projectId`} label={t("project")} locale={locale} disabled={busy} initialOption={option(line, "projectId")} onOptionChange={(next) => updateLine(line.key, { projectId: next?.id || "" })} /></LabeledField>
                    <LabeledField label={t("departmentLabel")}><FinanceAccountingReferenceSelect organizationId={organizationId} moduleCode="FINANCE_ACCOUNTING" kind="department" name={`lines.${index}.departmentId`} label={t("departmentLabel")} locale={locale} disabled={busy} initialOption={option(line, "departmentId")} onOptionChange={(next) => updateLine(line.key, { departmentId: next?.id || "" })} /></LabeledField>
                    <LabeledField label={t("site")}><FinanceAccountingReferenceSelect organizationId={organizationId} moduleCode="FINANCE_ACCOUNTING" kind="site" name={`lines.${index}.siteId`} label={t("site")} locale={locale} disabled={busy} initialOption={option(line, "siteId")} onOptionChange={(next) => updateLine(line.key, { siteId: next?.id || "" })} /></LabeledField>
                    <LabeledField label={t("fixedAsset")}><FinanceAccountingReferenceSelect organizationId={organizationId} moduleCode="FINANCE_ACCOUNTING" kind="asset" name={`lines.${index}.assetId`} label={t("fixedAsset")} locale={locale} disabled={busy} initialOption={option(line, "assetId")} onOptionChange={(next) => updateLine(line.key, { assetId: next?.id || "" })} /></LabeledField>
                    <LabeledField label={t("stockItem")}><FinanceAccountingReferenceSelect organizationId={organizationId} moduleCode="FINANCE_ACCOUNTING" kind="inventory-item" name={`lines.${index}.inventoryItemId`} label={t("stockItem")} locale={locale} disabled={busy} initialOption={option(line, "inventoryItemId")} onOptionChange={(next) => updateLine(line.key, { inventoryItemId: next?.id || "" })} /></LabeledField>
                    <div className="sm:col-span-2 lg:col-span-3"><Field label={t("analyticReference")}><Input value={line.analyticReference} onChange={(event) => updateLine(line.key, { analyticReference: event.target.value })} maxLength={160} disabled={busy} /></Field></div>
                  </div>
                ) : null}
              </fieldset>
            ))}
          </div>
          <Button type="button" variant="outline" disabled={busy} onClick={addLine} className="mt-3"><Plus aria-hidden="true" />{t("addLine")}</Button>
        </div>

        <div className="grid shrink-0 gap-3 border-t border-dtsc-border bg-dtsc-surface px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:grid-cols-[1fr_auto] sm:items-center sm:px-5">
          <p role="status" className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1 text-body tabular-nums text-dtsc-ink">
            <span>{t("debit")} <strong>{moneyText(totals.debit, currencyCode, locale)}</strong></span>
            <span>{t("credit")} <strong>{moneyText(totals.credit, currencyCode, locale)}</strong></span>
            <span className={totals.balanced ? "inline-flex items-center gap-1 font-medium text-dtsc-success" : "font-medium text-dtsc-warning"}>{totals.balanced ? <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> : null}{totals.balanced ? t("entryBalanced") : `${t("variance")} ${moneyText(Math.abs(totals.difference), currencyCode, locale)}`}</span>
          </p>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" disabled={busy} onClick={close}>{t("cancel")}</Button>
            <Button type="submit" disabled={busy || !totals.balanced}>{busy ? t("processing") : t("save")}</Button>
          </div>
        </div>
      </form>
    </Dialog>
  );
}

/** A selector holds two controls, a search and a list: its name is not a `label`, which would point at the first one only. */
function LabeledField({ label, required = false, children }: { label: string; required?: boolean; children: ReactNode }) {
  return <div className="grid min-w-0 content-start gap-1.5"><span className="text-meta font-medium text-dtsc-ink">{label}{required ? <span aria-hidden="true" className="ml-1 text-dtsc-danger">*</span> : null}</span>{children}</div>;
}
