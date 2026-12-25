"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { Field } from "@/components/enterprise/core-v2/erp-v2-ui";
import { FinanceAccountingReferenceSelect, type FinanceAccountingReferenceOption } from "@/components/enterprise/core-v2/finance-accounting-reference-select";
import type { ConfigKind } from "@/components/enterprise/professional/accounting-registers";
import { CONFIG_ENDPOINTS } from "@/components/enterprise/professional/accounting-registers";
import { inputDate, rawText, rowObject, rowText, type AccountingRow } from "@/components/enterprise/professional/accounting-shared";
import { FinanceDecisionDialog, FinanceFormDialog } from "@/components/enterprise/professional/finance-register";
import { financeEnumLabel, safeFinanceError, type FinanceLocale } from "@/components/enterprise/professional/finance-professional-ui";
import { financeMutation } from "@/components/enterprise/professional/finance-professional-workspace-shared";
import { Input } from "@/components/ui/input";

const ACCOUNT_TYPES = ["ASSET", "LIABILITY", "EQUITY", "REVENUE", "EXPENSE", "OTHER_INCOME", "OTHER_EXPENSE"] as const;
const JOURNAL_TYPES = ["GENERAL", "SALES", "PURCHASES", "BANK", "CASH", "MOBILE_MONEY", "PAYROLL", "INVENTORY", "ASSETS", "ADJUSTMENT", "OPENING"] as const;
const SELECT = "h-11 w-full min-w-0 rounded-xl border border-dtsc-border bg-dtsc-surface px-3 text-base text-dtsc-ink disabled:opacity-60 md:text-sm";

export type ConfigTarget = { kind: ConfigKind; record: AccountingRow | null };
type Props = { organizationId: string; locale: FinanceLocale; target: ConfigTarget; onClose: () => void; onSaved: (message: string) => void };

/** One element of the accounting setup. Mounted for one element: nothing of another one is left in the form. */
export function AccountingConfigForm({ organizationId, locale, target: configForm, onClose, onSaved }: Props) {
  const en = locale === "en";
  const rawLocale = locale;
  const openedChart = rowObject(configForm.record, "chart");
  const openedAccount = rowObject(configForm.record, "ledgerAccount");
  const [selectedRuleChartId, setSelectedRuleChartId] = useState(configForm.kind === "rules" ? rawText(rowObject(openedAccount, "chart")?.id) : "");
  const [claimRule, setClaimRule] = useState(false);
  const [selectedAccountChart, setSelectedAccountChart] = useState<FinanceAccountingReferenceOption | null>(openedChart ? { id: rawText(openedChart.id), code: rawText(openedChart.code), templateCode: rawText(openedChart.templateCode) || null, label: rawText(openedChart.code) } : null);
  const [busy, setBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  async function createConfig(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const kind = configForm.kind;
    const current = configForm.record || null;
    const form = new FormData(event.currentTarget);
    const base = `/api/enterprise/${organizationId}`;
    const revision = Number(current?.revision || 0);
    setBusy(true);
    setErrorMessage("");
    try {
      if (kind === "charts") {
        const payload = { code: String(form.get("code") || ""), nameFr: String(form.get("nameFr") || ""), nameEn: String(form.get("nameEn") || ""), ...(current ? { revision } : {}) };
        await financeMutation(current ? `${base}/charts-of-accounts/${current.id}` : `${base}/charts-of-accounts`, payload, current ? "PATCH" : "POST");
      }
      if (kind === "accounts") {
        const payload = current
          ? { nameFr: String(form.get("nameFr") || ""), nameEn: String(form.get("nameEn") || ""), accountType: form.get("accountType") ? String(form.get("accountType")) : undefined, currencyCode: String(form.get("currencyCode") || "") || undefined, allowDirectPosting: form.get("allowDirectPosting") === "on", revision }
          : { chartId: String(form.get("chartId") || ""), parentId: String(form.get("parentId") || "") || undefined, code: String(form.get("code") || ""), nameFr: String(form.get("nameFr") || ""), nameEn: String(form.get("nameEn") || ""), accountType: form.get("accountType") ? String(form.get("accountType")) : undefined, currencyCode: String(form.get("currencyCode") || "") || undefined, allowDirectPosting: form.get("allowDirectPosting") === "on", isControlAccount: false, isSystemAccount: false };
        await financeMutation(current ? `${base}/ledger-accounts/${current.id}` : `${base}/ledger-accounts`, payload, current ? "PATCH" : "POST");
      }
      if (kind === "years") {
        const payload = { code: String(form.get("code") || ""), label: String(form.get("label") || "") || undefined, startDate: String(form.get("startDate") || ""), endDate: String(form.get("endDate") || ""), ...(current ? { revision } : {}) };
        await financeMutation(current ? `${base}/fiscal-years/${current.id}` : `${base}/fiscal-years`, payload, current ? "PATCH" : "POST");
      }
      if (kind === "periods") {
        const payload = { fiscalYearId: String(form.get("fiscalYearId") || ""), code: String(form.get("code") || ""), label: String(form.get("label") || "") || undefined, startDate: String(form.get("startDate") || ""), endDate: String(form.get("endDate") || ""), ...(current ? { revision } : {}) };
        await financeMutation(current ? `${base}/fiscal-periods/${current.id}` : `${base}/fiscal-periods`, payload, current ? "PATCH" : "POST");
      }
      if (kind === "journals") {
        const payload = { code: String(form.get("code") || ""), nameFr: String(form.get("nameFr") || ""), nameEn: String(form.get("nameEn") || ""), journalType: String(form.get("journalType") || "GENERAL"), sequencePrefix: String(form.get("sequencePrefix") || "") || undefined, requiresApproval: form.get("requiresApproval") === "on", ...(current ? { isActive: form.get("isActive") === "on", revision } : {}) };
        await financeMutation(current ? `${base}/journals/${current.id}` : `${base}/journals`, payload, current ? "PATCH" : "POST");
      }
      if (kind === "rules") {
        const payload = current
          ? { ledgerAccountId: String(form.get("ledgerAccountId") || ""), effectiveFrom: String(form.get("effectiveFrom") || "") || undefined, effectiveTo: String(form.get("effectiveTo") || "") || null, isActive: form.get("isActive") === "on", revision }
          : { mappingKey: String(form.get("mappingKey") || ""), ledgerAccountId: String(form.get("ledgerAccountId") || ""), effectiveFrom: String(form.get("effectiveFrom") || "") || undefined };
        await financeMutation(current ? `${base}/account-mappings/${current.id}` : `${base}/account-mappings`, payload, current ? "PATCH" : "POST");
      }
      onClose();
      onSaved(current ? (en ? "Accounting configuration updated." : "Configuration comptable mise à jour.") : (en ? "Accounting configuration saved." : "Configuration comptable enregistrée."));
    } catch (error) {
      setErrorMessage(safeFinanceError(error, en ? "Configuration could not be saved." : "La configuration n’a pas pu être enregistrée.", locale));
    } finally {
      setBusy(false);
    }
  }

  return <FinanceFormDialog open locale={locale} title={configFormTitle(configForm.kind, en, Boolean(configForm.record))} formId="accounting-setup-form" submitLabel={en ? "Save" : "Enregistrer"} busy={busy} error={errorMessage}
    disabled={configForm.kind === "rules" && !selectedRuleChartId} className="max-w-3xl" onClose={onClose} onSubmit={(event) => void createConfig(event)}>
      {configForm.kind === "accounts" && !configForm.record ? <FormReferenceField label={en ? "Chart of accounts" : "Plan comptable"} help={en ? "Choose the active chart owned by this company." : "Choisissez le plan comptable actif appartenant à cette entreprise."}><FinanceAccountingReferenceSelect organizationId={organizationId} moduleCode="FINANCE_ACCOUNTING" kind="chart" name="chartId" label={en ? "Chart of accounts" : "Plan comptable"} locale={rawLocale} required disabled={busy} configurableOnly onOptionChange={setSelectedAccountChart} /></FormReferenceField> : null}
      {configForm.kind === "accounts" && configForm.record ? <FormReadonlyFact label={en ? "Chart of accounts" : "Plan comptable"} value={(() => { const chart = rowObject(configForm.record, "chart"); return chart ? `${rawText(chart.code)} · ${locale === "en" ? rawText(chart.nameEn) || rawText(chart.nameFr) : rawText(chart.nameFr) || rawText(chart.nameEn)}` : "—"; })()} /> : null}

      {configForm.kind === "periods" ? <FormReferenceField label={en ? "Fiscal year" : "Exercice"} help={en ? "Choose the fiscal year that owns this period." : "Choisissez l’exercice auquel cette période est rattachée."}><FinanceAccountingReferenceSelect
        organizationId={organizationId}
        moduleCode="FINANCE_ACCOUNTING"
        kind="fiscal-year"
        name="fiscalYearId"
        label={en ? "Fiscal year" : "Exercice"}
        locale={rawLocale}
        required
        disabled={busy}
        initialOption={configForm.record ? (() => { const year = rowObject(configForm.record, "fiscalYear"); const id = rawText(year?.id || configForm.record?.fiscalYearId); return id ? { id, code: rawText(year?.code), status: rawText(year?.status), label: [rawText(year?.code), rawText(year?.label)].filter(Boolean).join(" · ") || id } : null; })() : null}
      /></FormReferenceField> : null}

      {configForm.kind === "rules" && !configForm.record ? <label className="flex min-h-11 items-center gap-3 text-body text-dtsc-ink"><input type="checkbox" checked={claimRule} disabled={busy} onChange={(event) => { setClaimRule(event.target.checked); setSelectedRuleChartId(""); }} />{en ? "Configure supplier return claims" : "Configurer les créances sur fournisseurs — retours"}</label> : null}
      {configForm.kind === "rules" && !configForm.record && claimRule ? <><input type="hidden" name="mappingKey" value="SUPPLIER_RETURN_CLAIMS" /><p className="text-meta text-dtsc-muted">{en ? "Create an unused custom child account of 409 (supplier debit balances) in the active SYSCOHADA plan first. Linking it reserves it for this workflow permanently and blocks manual entries. The published template remains unchanged." : "Créez d’abord un sous-compte personnalisé inutilisé du 409 (fournisseurs débiteurs) dans le plan SYSCOHADA actif. La liaison le réserve durablement à ce circuit et interdit les écritures manuelles. Le modèle publié reste inchangé."}</p><FormReferenceField label={en ? "Active SYSCOHADA chart" : "Plan SYSCOHADA actif"} help={en ? "Select the active chart of this company." : "Sélectionnez le plan actif de cette entreprise."}><FinanceAccountingReferenceSelect key="claim-chart" organizationId={organizationId} moduleCode="FINANCE_ACCOUNTING" kind="chart" name="ruleChartId" label={en ? "Active chart" : "Plan actif"} locale={rawLocale} required disabled={busy} status="ACTIVE" onOptionChange={(option) => setSelectedRuleChartId(option?.id || "")} /></FormReferenceField></> : null}
      {configForm.kind === "rules" && !configForm.record && !claimRule ? <FormReferenceField label={en ? "Custom chart" : "Plan personnalisé"} help={en ? "Manual rules are available only for custom charts. Published accounting models are never changed." : "Les règles manuelles sont disponibles uniquement pour les plans personnalisés. Les modèles comptables publiés ne sont jamais modifiés."}><FinanceAccountingReferenceSelect organizationId={organizationId} moduleCode="FINANCE_ACCOUNTING" kind="chart" name="ruleChartId" label={en ? "Custom chart" : "Plan personnalisé"} locale={rawLocale} required disabled={busy} customOnly configurableOnly onOptionChange={(option) => setSelectedRuleChartId(option?.id || "")} /></FormReferenceField> : null}
      {configForm.kind === "rules" && configForm.record ? <FormReadonlyFact label={en ? "Custom chart" : "Plan personnalisé"} value={(() => { const account = rowObject(configForm.record, "ledgerAccount"); const chart = account && typeof account.chart === "object" ? account.chart as Record<string, unknown> : null; return chart ? `${rawText(chart.code)} · ${locale === "en" ? rawText(chart.nameEn) || rawText(chart.nameFr) : rawText(chart.nameFr) || rawText(chart.nameEn)}` : "—"; })()} /> : null}
      {configForm.kind === "rules" && !configForm.record && !claimRule ? <FormReferenceField label={en ? "Accounting rule" : "Règle comptable"} help={en ? "Choose the operation this rule posts. The account below must be of the right kind." : "Choisissez l’opération que cette règle comptabilise. Le compte ci-dessous doit être de la bonne nature."}><FinanceAccountingReferenceSelect organizationId={organizationId} moduleCode="FINANCE_ACCOUNTING" kind="semantic-account" name="mappingKey" label={en ? "Accounting rule" : "Règle comptable"} locale={rawLocale} required disabled={busy} /></FormReferenceField> : null}
      {configForm.kind === "rules" && configForm.record ? <FormReadonlyFact label={en ? "Accounting rule" : "Règle comptable"} value={locale === "en" ? rowText(configForm.record, "semanticLabelEn") || rowText(configForm.record, "mappingKey") : rowText(configForm.record, "semanticLabelFr") || rowText(configForm.record, "mappingKey")} /> : null}
      {configForm.kind === "rules" ? <FormReferenceField label={en ? "Target ledger account" : "Compte comptable cible"} help={en ? "Choose an active account of this chart, of the kind the operation expects." : "Choisissez un compte actif de ce plan, de la nature attendue par l’opération."}><FinanceAccountingReferenceSelect
        organizationId={organizationId}
        moduleCode="FINANCE_ACCOUNTING"
        kind="ledger-account"
        name="ledgerAccountId"
        label={en ? "Target ledger account" : "Compte comptable cible"}
        locale={rawLocale}
        required
        disabled={busy || !selectedRuleChartId}
        accountType={claimRule && !configForm.record ? "ASSET" : undefined}
        parentId={selectedRuleChartId || undefined}
        initialOption={configForm.record ? (() => { const account = rowObject(configForm.record, "ledgerAccount"); const id = rawText(account?.id || configForm.record?.ledgerAccountId); return id ? { id, code: rawText(account?.code), accountType: rawText(account?.accountType), chartId: rawText(account?.chartId), currency: rawText(account?.currencyCode), label: `${rawText(account?.code)} · ${locale === "en" ? rawText(account?.nameEn) || rawText(account?.nameFr) : rawText(account?.nameFr) || rawText(account?.nameEn)}` } : null; })() : null}
        emptyLabel={!selectedRuleChartId ? (en ? "Choose a custom chart first" : "Choisissez d’abord un plan personnalisé") : undefined}
      /></FormReferenceField> : null}

      {configForm.kind && configForm.kind !== "rules" ? <Field label={en ? "Code" : "Code"} help={configCodeHelp(configForm.kind, en)}><Input name="code" defaultValue={configForm.record ? rowText(configForm.record, "code") : ""} required maxLength={40} readOnly={Boolean(configForm.record && (configForm.kind === "charts" || configForm.kind === "accounts"))} disabled={busy} /></Field> : null}
      {configForm.kind === "charts" || configForm.kind === "accounts" || configForm.kind === "journals" ? <><Field label={en ? "French label" : "Libellé français"} help={en ? "Business label shown in the French interface." : "Libellé métier affiché dans l’interface française."}><Input name="nameFr" defaultValue={configForm.record ? rowText(configForm.record, "nameFr") : ""} required maxLength={180} disabled={busy} /></Field><Field label={en ? "English label" : "Libellé anglais"} help={en ? "Business label shown in the English interface." : "Libellé métier affiché dans l’interface anglaise."}><Input name="nameEn" defaultValue={configForm.record ? rowText(configForm.record, "nameEn") : ""} required maxLength={180} disabled={busy} /></Field></> : null}
      {configForm.kind === "years" || configForm.kind === "periods" ? <Field label={en ? "Label" : "Libellé"} help={en ? "Free-text business label used to identify this accounting interval." : "Libellé métier libre utilisé pour identifier cet intervalle comptable."}><Input name="label" defaultValue={configForm.record ? rowText(configForm.record, "label") : ""} required maxLength={160} disabled={busy} /></Field> : null}
      {configForm.kind === "years" || configForm.kind === "periods" ? <div className="grid min-w-0 gap-4 sm:grid-cols-2"><Field label={en ? "Start date" : "Date de début"} help={configForm.kind === "years" ? (en ? "First day of the fiscal year." : "Premier jour de l’exercice comptable.") : (en ? "First day included in the accounting period." : "Premier jour inclus dans la période comptable.")}><Input name="startDate" type="date" defaultValue={configForm.record ? inputDate(configForm.record.startDate) : ""} required disabled={busy} /></Field><Field label={en ? "End date" : "Date de fin"} help={configForm.kind === "years" ? (en ? "Last day of the fiscal year." : "Dernier jour de l’exercice comptable.") : (en ? "Last day included in the accounting period." : "Dernier jour inclus dans la période comptable.")}><Input name="endDate" type="date" defaultValue={configForm.record ? inputDate(configForm.record.endDate) : ""} required disabled={busy} /></Field></div> : null}

      {configForm.kind === "accounts" && !configForm.record && selectedAccountChart?.templateCode ? <><FormReferenceField label={en ? "Parent account" : "Compte parent"} help={en ? "A chart built on a published model only takes sub-accounts. The type comes from the parent account." : "Un plan issu d’un modèle publié n’accepte que des sous-comptes. Le type vient du compte parent."}><FinanceAccountingReferenceSelect organizationId={organizationId} moduleCode="FINANCE_ACCOUNTING" kind="ledger-account" name="parentId" label={en ? "Parent account" : "Compte parent"} locale={rawLocale} required disabled={busy} parentId={selectedAccountChart.id} /></FormReferenceField></> : null}
      {configForm.kind === "accounts" && (Boolean(configForm.record) || !selectedAccountChart?.templateCode) ? <><Field label={en ? "Account type" : "Type de compte"} help={en ? "Controls the accounting nature and compatible postings. Structural changes are blocked once the account is in use." : "Détermine la nature comptable et les comptabilisations compatibles. Les changements structurels sont bloqués dès que le compte est utilisé."}><select name="accountType" defaultValue={configForm.record ? rowText(configForm.record, "accountType") || "ASSET" : "ASSET"} className={SELECT} disabled={busy}>{ACCOUNT_TYPES.map((value) => <option key={value} value={value}>{financeEnumLabel(value, locale)}</option>)}</select></Field><FormReferenceField required={false} label={en ? "Account currency (optional)" : "Devise du compte (facultatif)"} help={en ? "Leave empty to use the accounting functional currency." : "Laissez vide pour utiliser la devise fonctionnelle de la comptabilité."}><FinanceAccountingReferenceSelect organizationId={organizationId} moduleCode="FINANCE_ACCOUNTING" kind="currency" name="currencyCode" label={en ? "Account currency (optional)" : "Devise du compte (facultatif)"} locale={rawLocale} disabled={busy} initialOption={configForm.record && rowText(configForm.record, "currencyCode") ? { id: rowText(configForm.record, "currencyCode"), code: rowText(configForm.record, "currencyCode"), currency: rowText(configForm.record, "currencyCode"), label: rowText(configForm.record, "currencyCode") } : null} /></FormReferenceField><label className="flex min-h-11 items-center gap-3 text-body text-dtsc-ink"><input type="checkbox" name="allowDirectPosting" defaultChecked={configForm.record ? configForm.record.allowDirectPosting === true : true} disabled={busy} />{en ? "Allow direct manual posting" : "Autoriser la saisie manuelle directe"}</label></> : null}

      {configForm.kind === "journals" ? <><Field label={en ? "Journal type" : "Type de journal"} help={en ? "Choose the operational family used by this journal." : "Choisissez la famille opérationnelle utilisée par ce journal."}><select name="journalType" defaultValue={configForm.record ? rowText(configForm.record, "journalType") || "GENERAL" : "GENERAL"} className={SELECT} disabled={busy}>{JOURNAL_TYPES.map((value) => <option key={value} value={value}>{financeEnumLabel(value, locale)}</option>)}</select></Field><Field label={en ? "Sequence prefix" : "Préfixe de séquence"} help={en ? "Optional readable prefix used by the journal numbering sequence." : "Préfixe lisible facultatif utilisé par la séquence de numérotation du journal."}><Input name="sequencePrefix" defaultValue={configForm.record ? rowText(configForm.record, "sequencePrefix") : ""} maxLength={20} disabled={busy} /></Field><label className="flex min-h-11 items-center gap-3 text-body text-dtsc-ink"><input type="checkbox" name="requiresApproval" defaultChecked={configForm.record ? configForm.record.requiresApproval === true : false} disabled={busy} />{en ? "Require independent approval" : "Exiger une validation indépendante"}</label>{configForm.record ? <label className="flex min-h-11 items-center gap-3 text-body text-dtsc-ink"><input type="checkbox" name="isActive" defaultChecked={configForm.record.isActive !== false} disabled={busy} />{en ? "Journal active" : "Journal actif"}</label> : null}</> : null}

      {configForm.kind === "rules" && (!claimRule || Boolean(configForm.record)) ? <div className="grid min-w-0 gap-4 sm:grid-cols-2"><Field label={en ? "Effective from (optional)" : "Effective à partir du (facultatif)"} help={en ? "Leave empty if the rule has always applied." : "Laissez vide si la règle n’a pas de borne de date minimale."}><Input name="effectiveFrom" type="date" defaultValue={configForm.record ? inputDate(configForm.record.effectiveFrom) : ""} disabled={busy} /></Field>{configForm.record ? <Field label={en ? "Effective until (optional)" : "Effective jusqu’au (facultatif)"} help={en ? "Use an end date to stop this rule while preserving history." : "Utilisez une date de fin pour arrêter cette règle tout en conservant l’historique."}><Input name="effectiveTo" type="date" defaultValue={inputDate(configForm.record.effectiveTo)} disabled={busy} /></Field> : null}</div> : null}
      {configForm.kind === "rules" && configForm.record ? <label className="flex min-h-11 items-center gap-3 text-body text-dtsc-ink"><input type="checkbox" name="isActive" defaultChecked={configForm.record.isActive !== false} disabled={busy} />{en ? "Rule active" : "Règle active"}</label> : null}
  </FinanceFormDialog>;
}

/** Removing an element: used ones are deactivated, so that the books keep their history. */
export function AccountingConfigRemoval({ organizationId, locale, target, onClose, onSaved }: Omit<Props, "target"> & { target: ConfigTarget | null }) {
  const en = locale === "en";
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const deactivates = target?.kind === "accounts" || target?.kind === "rules";
  const verb = deactivates ? (en ? "Deactivate" : "Désactiver") : (en ? "Delete" : "Supprimer");
  return <FinanceDecisionDialog organizationId={organizationId} locale={locale} busy={busy} error={error} onClose={() => { if (!busy) { setError(""); onClose(); } }} decision={target?.record ? {
    title: `${verb} · ${rowText(target.record, "code") || rowText(target.record, en ? "semanticLabelEn" : "semanticLabelFr")}`, confirmLabel: verb, destructive: true,
    consequence: deactivates ? (en ? "It is no longer proposed. The entries already posted keep it." : "Il n’est plus proposé. Les écritures déjà passées le gardent.") : (en ? "Only an element that was never used can be deleted." : "Seul un élément qui n’a jamais servi peut être supprimé."),
    submit: async () => {
      setBusy(true); setError("");
      try {
        await financeMutation(`/api/enterprise/${organizationId}/${CONFIG_ENDPOINTS[target.kind]}/${target.record?.id}`, { revision: Number(target.record?.revision || 0) }, "DELETE");
        onClose(); onSaved(deactivates ? (en ? "Deactivated." : "Élément désactivé.") : (en ? "Deleted." : "Élément supprimé."));
      } catch (failure) { setError(safeFinanceError(failure, en ? "It could not be removed." : "Cet élément n’a pas pu être retiré.", locale)); }
      finally { setBusy(false); }
    },
  } : null} />;
}

function configFormTitle(kind: ConfigKind, en: boolean, editing = false) {
  const verb = editing ? (en ? "Edit" : "Modifier") : (en ? "Create" : "Créer");
  if (kind === "charts") return `${verb} ${en ? "chart of accounts" : "un plan comptable"}`;
  if (kind === "accounts") return `${verb} ${en ? "ledger account" : "un compte comptable"}`;
  if (kind === "years") return `${verb} ${en ? "fiscal year" : "un exercice comptable"}`;
  if (kind === "periods") return `${verb} ${en ? "accounting period" : "une période comptable"}`;
  if (kind === "rules") return editing ? (en ? "Edit custom accounting rule" : "Modifier la règle comptable personnalisée") : (en ? "Create custom accounting rule" : "Créer une règle comptable personnalisée");
  return `${verb} ${en ? "journal" : "un journal"}`;
}

function configCodeHelp(kind: ConfigKind, en: boolean) {
  if (kind === "rules") return "";
  if (kind === "years") return en ? "Readable fiscal-year code, for example 2026." : "Code lisible de l’exercice, par exemple 2026.";
  if (kind === "periods") return en ? "Readable period code, for example 2026-01." : "Code lisible de la période, par exemple 2026-01.";
  if (kind === "journals") return en ? "Stable journal code, for example BANK or SALES." : "Code stable du journal, par exemple BANQUE ou VENTES.";
  if (kind === "accounts") return en ? "Account number defined by the selected chart." : "Numéro du compte défini dans le plan comptable sélectionné.";
  return en ? "Stable code used to identify this chart." : "Code stable utilisé pour identifier ce plan comptable.";
}

function FormReadonlyFact({ label, value }: { label: string; value: string }) {
  return <div className="min-w-0"><p className="text-meta text-dtsc-muted">{label}</p><p className="mt-0.5 break-words text-body text-dtsc-ink">{value || "—"}</p></div>;
}

function FormReferenceField({ label, help, children, required = true }: { label: string; help: string; children: ReactNode; required?: boolean }) {
  return <div className="grid min-w-0 gap-1.5"><span className="text-meta font-medium text-dtsc-ink">{label}{required ? <span aria-hidden="true" className="ml-1 text-dtsc-danger">*</span> : null}</span>{children}<p className="break-words text-meta text-dtsc-muted">{help}</p></div>;
}
