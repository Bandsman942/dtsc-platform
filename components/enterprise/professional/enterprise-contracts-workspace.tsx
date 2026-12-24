"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Archive, CheckCircle2, PauseCircle, Pencil, Plus, RefreshCcw, RotateCcw, Send, XCircle } from "lucide-react";
import { currencyChoices, Field, NativeSelect } from "@/components/enterprise/core-v2/erp-v2-ui";
import { commercialHotfixCopy } from "@/components/enterprise/professional/commercial-hotfix-copy";
import { CommercialDesign2Connections } from "@/components/enterprise/professional/commercial-design2-controls";
import { ErpDesign2RegisterSection, ErpDesign2RegisterTools } from "@/components/enterprise/professional/erp-design2-register";
import type { FinanceExportColumn } from "@/components/enterprise/professional/finance-design2-controls";
import { ProfessionalWorkflowComments } from "@/components/enterprise/professional/professional-workflow-comments";
import { ProfessionalError, ProfessionalFormSection, ProfessionalHelp, ProfessionalLoading, ProfessionalSearch, professionalMutation, useProfessionalCollection } from "@/components/enterprise/professional/professional-erp-ui";
import { professionalErpDate, professionalErpEnumLabel, professionalErpMoney, professionalErpT, type ProfessionalErpLocale, useProfessionalErpLocale } from "@/components/enterprise/professional/professional-erp-i18n";
import { knownTotal, RecordFacts, RecordFooter, RegisterPager, RegisterStanding, useAddressedRecord } from "@/components/enterprise/professional/register-parts";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useToastMessage } from "@/components/ui/use-toast-message";
import { BusinessList, BusinessListItem } from "@/components/workspace/business-list";
import { EmptyState } from "@/components/workspace/empty-state";
import { ContextActions, type BusinessContextAction } from "@/components/workspace/context-actions";
import { ModuleHeader, ModuleToolbar, ModuleWorkspace } from "@/components/workspace/module-workspace";
import { StatusBadge } from "@/components/workspace/status-badge";
import { FilterChip } from "@/components/workspace/view-switch";
import { CONTRACT_STATUSES } from "@/lib/enterprise/crm-sales/constants";
import { contractDeadline } from "@/lib/enterprise/crm-sales/deadlines";
import { NgoFundingSchedulePanel } from "@/components/enterprise/professional/ngo-funding-schedule-panel";
import { NGO_AGREEMENT_TYPES, isNgoAgreementType } from "@/lib/enterprise/sector-experience";
import type { EnterpriseModuleDefinition } from "@/lib/enterprise/module-registry";

type Party = { id: string; code: string; legalName: string; displayName: string | null; partyType: string; roles: Array<{ roleCode: string }> };
type Member = { id: string; label: string; email: string; role: string; positionTitle: string | null };
type Department = { id: string; labelFr: string; labelEn: string; departmentCode: string };
type Lookups = { members: Member[]; departments: Department[]; parties: Party[]; currencies: string[] };
type Approval = { id: string; status: string; approverUserId: string; requestedByUserId: string; requestedAt: string; decidedAt: string | null; decisionComment: string | null };
type ContractCapabilities = { isRequester: boolean; isApprover: boolean; canEdit: boolean; canSubmit: boolean; canDecide: boolean; canOperate: boolean; canComment: boolean };
type Contract = {
  id: string;
  reference: string;
  businessPartyId: string;
  businessParty: { id: string; code: string; legalName: string; displayName: string | null } | null;
  opportunityId: string | null;
  quoteId: string | null;
  contractType: string;
  title: string;
  description: string | null;
  status: string;
  ownerUserId: string | null;
  departmentId: string | null;
  startDate: string | null;
  endDate: string | null;
  indicativeAmount: string | number | null;
  currency: string | null;
  renewalMode: string | null;
  renewalNoticeDays: number | null;
  terms: string | null;
  terminationReason: string | null;
  revision: number;
  approval: Approval | null;
  capabilities: ContractCapabilities;
};

type ContractAction = "SUBMIT" | "APPROVE" | "REQUEST_CORRECTION" | "REJECT" | "ACTIVATE" | "SUSPEND" | "RENEW" | "TERMINATE" | "ARCHIVE";
type ActionTarget = { contract: Contract; action: ContractAction };

const CONTRACT_TYPES = ["SERVICE", "SALE", "PARTNERSHIP", "SUPPLY", "CONSULTING", "OTHER"] as const;
/** Not a status: the active contracts near their last day, or after it. */
const TO_RENEW = "TO_RENEW";
/** What waits for someone here, with its count on every contract that matches the other filters. */
const QUICK_STATUSES = ["PENDING_APPROVAL", TO_RENEW, "ACTIVE", "DRAFT"];
const QUICK_LABELS: Record<string, Parameters<typeof professionalErpT>[1]> = { PENDING_APPROVAL: "contracts.tabPending", [TO_RENEW]: "contracts.toRenew", ACTIVE: "contracts.tabActive", DRAFT: "contracts.tabDrafts" };
/** The next step of a contract: the only main action of its record. */
const NEXT_STEP: Record<string, ContractAction> = { DRAFT: "SUBMIT", PENDING_APPROVAL: "APPROVE", APPROVED: "ACTIVATE", SUSPENDED: "ACTIVATE", EXPIRED: "RENEW" };
/** An active contract asks for nothing, until its last day comes near. */
const nextStepOf = (contract: Contract) => contractDeadline(contract) ? "RENEW" : NEXT_STEP[contract.status];

function statusTone(status: string) {
  if (["ACTIVE", "APPROVED"].includes(status)) return "success" as const;
  if (["PENDING_APPROVAL", "SUSPENDED"].includes(status)) return "warning" as const;
  if (["TERMINATED", "EXPIRED", "CANCELLED"].includes(status)) return "danger" as const;
  return "neutral" as const;
}

function availableActions(contract: Contract, t: (key: Parameters<typeof professionalErpT>[1]) => string) {
  const actions: Array<{ id: "EDIT" | ContractAction; label: string; icon: typeof Send; destructive?: boolean }> = [];
  if (contract.status === "DRAFT" && contract.capabilities.canEdit) actions.push({ id: "EDIT", label: t("contracts.edit"), icon: Pencil });
  if (contract.status === "DRAFT" && contract.capabilities.canSubmit) actions.push({ id: "SUBMIT", label: t("contracts.submit"), icon: Send });
  if (contract.status === "PENDING_APPROVAL" && contract.capabilities.canDecide) {
    actions.push(
      { id: "APPROVE", label: t("contracts.approve"), icon: CheckCircle2 },
      { id: "REQUEST_CORRECTION", label: t("contracts.requestCorrection"), icon: RotateCcw },
      { id: "REJECT", label: t("contracts.reject"), icon: XCircle, destructive: true },
    );
  }
  if (!contract.capabilities.canOperate) return actions;
  if (contract.status === "APPROVED") actions.push({ id: "ACTIVATE", label: t("contracts.activate"), icon: CheckCircle2 });
  if (contract.status === "ACTIVE") actions.push({ id: "RENEW", label: t("contracts.renew"), icon: RefreshCcw }, { id: "SUSPEND", label: t("contracts.suspend"), icon: PauseCircle }, { id: "TERMINATE", label: t("contracts.terminate"), icon: XCircle, destructive: true });
  if (contract.status === "SUSPENDED") actions.push({ id: "ACTIVATE", label: t("contracts.reactivate"), icon: CheckCircle2 }, { id: "RENEW", label: t("contracts.renew"), icon: RefreshCcw }, { id: "TERMINATE", label: t("contracts.terminate"), icon: XCircle, destructive: true });
  if (contract.status === "EXPIRED") actions.push({ id: "RENEW", label: t("contracts.renew"), icon: RefreshCcw }, { id: "ARCHIVE", label: t("contracts.archive"), icon: Archive, destructive: true });
  if (["TERMINATED", "CANCELLED"].includes(contract.status)) actions.push({ id: "ARCHIVE", label: t("contracts.archive"), icon: Archive, destructive: true });
  return actions;
}

export function EnterpriseContractsWorkspace({ organizationId, organizationName, definition, sectorCode }: { organizationId: string; organizationName: string; definition: EnterpriseModuleDefinition; sectorCode?: string | null }) {
  const locale = useProfessionalErpLocale();
  const hotfix = commercialHotfixCopy(locale);
  const t = (key: Parameters<typeof professionalErpT>[1], values?: Record<string, string | number>) => professionalErpT(locale, key, values);
  const nonprofit = sectorCode === "NGO_ASBL";
  const title = t(nonprofit ? "contracts.ngoTitle" : "contracts.title");
  const [contractTypeFilter, setContractTypeFilter] = useState("");
  const [tab, setTab] = useState("ALL");
  const [search, setSearch] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [page, setPage] = useState(1);
  const [refreshKey, setRefreshKey] = useState(0);
  const [lookups, setLookups] = useState<Lookups>({ members: [], departments: [], parties: [], currencies: [] });
  const [createOpen, setCreateOpen] = useState(false);
  const [detail, setDetail] = useState<Contract | null>(null);
  const [edit, setEdit] = useState<Contract | null>(null);
  const [actionTarget, setActionTarget] = useState<ActionTarget | null>(null);
  const [message, setMessage] = useState("");
  const [actionError, setActionError] = useState("");
  const [success, setSuccess] = useState("");
  const [busy, setBusy] = useState(false);
  useToastMessage(success, "success");
  useToastMessage(message, "error");

  useEffect(() => {
    let active = true;
    void fetch(`/api/enterprise/${organizationId}/professional-lookups?module=CONTRACTS`, { cache: "no-store" }).then(async (response) => {
      const body = await response.json().catch(() => null) as (Lookups & { message?: string; error?: string }) | null;
      if (!response.ok || !body) throw new Error(body?.message || body?.error || t("common.selectorsUnavailable"));
      if (active) setLookups({ members: body.members || [], departments: body.departments || [], parties: body.parties || [], currencies: body.currencies || [] });
    }).catch((error) => { if (active) setMessage(error instanceof Error ? error.message : t("common.selectorsUnavailable")); });
    return () => { active = false; };
  }, [locale, organizationId, refreshKey]);

  const params = useMemo(() => {
    const value = new URLSearchParams({ page: String(page), pageSize: "50" });
    if (search.trim()) value.set("search", search.trim());
    if (tab === TO_RENEW) value.set("scope", TO_RENEW);
    else if (tab !== "ALL") value.set("status", tab);
    if (nonprofit && contractTypeFilter) value.set("contractType", contractTypeFilter);
    if (dateFrom) value.set("dateFrom", dateFrom);
    if (dateTo) value.set("dateTo", dateTo);
    return value;
  }, [page, search, tab, dateFrom, dateTo, nonprofit, contractTypeFilter]);
  const collection = useProfessionalCollection<Contract, { statusTotals?: Record<string, number> }>({ endpoint: `/api/enterprise/${organizationId}/contracts`, params, refreshKey });
  const currencies = lookups.currencies.length ? lookups.currencies.map((code) => ({ id: code, label: code })) : currencyChoices(locale);

  const forgetAddress = useAddressedRecord<Contract>({ param: "contract", entityType: "EnterpriseContract", endpoint: `/api/enterprise/${organizationId}/contracts`, onFound: setDetail, onMissing: () => setMessage(t("common.recordUnavailable")) });
  function closeDetail() { setDetail(null); forgetAddress(); }

  function clearFeedback() { setMessage(""); setActionError(""); setSuccess(""); }
  function openEdit(contract: Contract) { clearFeedback(); closeDetail(); setEdit(contract); }
  function openAction(contract: Contract, action: ContractAction) { clearFeedback(); closeDetail(); setActionTarget({ contract, action }); }

  function contractPayload(form: FormData) {
    return {
      businessPartyId: String(form.get("businessPartyId") || ""),
      contractType: String(form.get("contractType") || "SERVICE"),
      title: String(form.get("title") || ""),
      description: String(form.get("description") || "") || null,
      ownerUserId: String(form.get("ownerUserId") || "") || null,
      departmentId: String(form.get("departmentId") || "") || null,
      startDate: String(form.get("startDate") || "") || null,
      endDate: String(form.get("endDate") || "") || null,
      indicativeAmount: String(form.get("indicativeAmount") || "") || null,
      currency: String(form.get("currency") || "") || null,
      renewalMode: String(form.get("renewalMode") || "NONE"),
      renewalNoticeDays: String(form.get("renewalNoticeDays") || "") || null,
      terms: String(form.get("terms") || "") || null,
      approverUserId: String(form.get("approverUserId") || "") || null,
    };
  }

  async function createContract(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); clearFeedback(); const form = new FormData(event.currentTarget);
    const startDate = String(form.get("startDate") || ""); const endDate = String(form.get("endDate") || "");
    if (startDate && endDate && endDate < startDate) { setMessage(locale === "en" ? "The end date must be on or after the start date." : "La date de fin doit être postérieure ou égale à la date de début."); return; }
    setBusy(true);
    try {
      await professionalMutation(`/api/enterprise/${organizationId}/contracts`, contractPayload(form));
      setCreateOpen(false); setRefreshKey((value) => value + 1); setSuccess(hotfix.savedContract);
    } catch (error) { setMessage(error instanceof Error ? error.message : t("common.createFailed")); } finally { setBusy(false); }
  }

  async function updateContract(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!edit) return; clearFeedback(); const form = new FormData(event.currentTarget);
    const startDate = String(form.get("startDate") || ""); const endDate = String(form.get("endDate") || "");
    if (startDate && endDate && endDate < startDate) { setMessage(locale === "en" ? "The end date must be on or after the start date." : "La date de fin doit être postérieure ou égale à la date de début."); return; }
    setBusy(true);
    try {
      const payload = contractPayload(form);
      await professionalMutation(`/api/enterprise/${organizationId}/contracts`, { contractId: edit.id, revision: edit.revision, ...payload, approverUserId: undefined }, "PATCH");
      setEdit(null); setRefreshKey((value) => value + 1); setSuccess(hotfix.updatedContract);
    } catch (error) { setMessage(error instanceof Error ? error.message : t("common.updateFailed")); } finally { setBusy(false); }
  }

  async function transitionContract(payload: Record<string, unknown>) {
    if (!actionTarget) return;
    setActionError(""); setBusy(true);
    try {
      await professionalMutation(`/api/enterprise/${organizationId}/contracts/${actionTarget.contract.id}/transition`, { action: actionTarget.action, revision: actionTarget.contract.revision, ...payload });
      setActionTarget(null); setRefreshKey((value) => value + 1); setSuccess(hotfix.contractActionDone);
    } catch (error) { setActionError(error instanceof Error ? error.message : t("contracts.actionFailed")); } finally { setBusy(false); }
  }

  const statusLabel = (value: string) => value === TO_RENEW ? t("contracts.toRenew") : professionalErpEnumLabel(locale, "status", value);
  const selected = tab === "ALL" ? "" : tab;
  const selectStatus = (next: string) => { setTab(next || "ALL"); setPage(1); };
  const typeLabel = (value: string) => professionalErpEnumLabel(locale, "contractType", value);
  const partyName = (contract: Contract) => contract.businessParty?.displayName || contract.businessParty?.legalName || t("contracts.partyToReview");
  const contractActions = (contract: Contract): BusinessContextAction[] => availableActions(contract, (key) => t(key)).map((action) => ({ id: action.id, label: action.label, icon: action.icon, destructive: action.destructive, onSelect: () => action.id === "EDIT" ? openEdit(contract) : openAction(contract, action.id) }));
  const period = (contract: Contract) => contract.startDate && contract.endDate ? t("contracts.fromTo", { start: professionalErpDate(contract.startDate, locale), end: professionalErpDate(contract.endDate, locale) })
    : contract.endDate ? t("contracts.until", { end: professionalErpDate(contract.endDate, locale) }) : contract.startDate ? t("contracts.since", { start: professionalErpDate(contract.startDate, locale) }) : t("contracts.noPeriod");
  /** How much, where it stands, and what waits for this person. */
  const standing = (contract: Contract, inRecord = false) => {
    const deadline = contractDeadline(contract);
    return <RegisterStanding inRecord={inRecord} amount={contract.indicativeAmount === null ? undefined : professionalErpMoney(contract.indicativeAmount, contract.currency, locale)}>
      <StatusBadge tone={statusTone(contract.status)}>{statusLabel(contract.status)}</StatusBadge>
      {contract.capabilities.canDecide ? <StatusBadge tone="warning">{t("contracts.decisionRequired")}</StatusBadge> : null}
      {deadline ? <StatusBadge tone={deadline === "OVER" ? "danger" : "warning"}>{t(deadline === "OVER" ? "contracts.endOver" : "contracts.endSoon")}</StatusBadge> : null}
    </RegisterStanding>;
  };
  const periodLabel = [dateFrom, dateTo].filter(Boolean).map((value) => professionalErpDate(value, locale)).filter((value, index, all) => all.indexOf(value) === index).join(" → ");
  const applied = [
    ...(selected && !QUICK_STATUSES.includes(selected) ? [{ key: "status", label: statusLabel(selected), onRemove: () => selectStatus("") }] : []),
    ...(nonprofit && contractTypeFilter ? [{ key: "type", label: typeLabel(contractTypeFilter), onRemove: () => { setContractTypeFilter(""); setPage(1); } }] : []),
    ...(periodLabel ? [{ key: "period", label: periodLabel, onRemove: () => { setDateFrom(""); setDateTo(""); setPage(1); } }] : []),
  ];
  const filtered = Boolean(search.trim() || selected || dateFrom || dateTo || (nonprofit && contractTypeFilter));

  const exportFilters = { search, status: selected === TO_RENEW ? "" : selected, ...(selected === TO_RENEW ? { scope: TO_RENEW } : {}), dateFrom, dateTo, ...(nonprofit ? { contractType: contractTypeFilter } : {}) };
  const exportColumns: FinanceExportColumn[] = [
    { key: "reference", labelFr: "Référence", labelEn: "Reference", get: row => String(row.reference || "") },
    { key: "title", labelFr: "Intitulé", labelEn: "Title", get: row => String(row.title || "") },
    { key: "party", labelFr: "Contrepartie", labelEn: "Counterparty", get: row => {
      const p = row.businessParty as { displayName?: string | null; legalName?: string } | null;
      return p?.displayName || p?.legalName || "";
    } },
    { key: "type", labelFr: "Type de contrat", labelEn: "Contract type", get: row => professionalErpEnumLabel(locale, "contractType", String(row.contractType || "")) },
    { key: "status", labelFr: "Statut", labelEn: "Status", get: row => professionalErpEnumLabel(locale, "status", String(row.status || "")) },
    { key: "amount", labelFr: "Valeur indicative", labelEn: "Indicative amount", get: row => Number(row.indicativeAmount || 0) },
    { key: "currency", labelFr: "Devise", labelEn: "Currency", get: row => String(row.currency || "") },
    { key: "start", labelFr: "Début", labelEn: "Start", get: row => String(row.startDate || "").slice(0, 10) },
    { key: "end", labelFr: "Échéance", labelEn: "End", get: row => String(row.endDate || "").slice(0, 10) },
    { key: "revision", labelFr: "Version", labelEn: "Revision", get: row => Number(row.revision || 0) },
  ];
  return <ModuleWorkspace density="compact">
    <ModuleHeader compact title={title} primaryAction={collection.canWrite ? <Button className="min-w-11" onClick={() => { clearFeedback(); setCreateOpen(true); }}><Plus aria-hidden="true" /><span className="max-[374px]:sr-only">{t("contracts.new")}</span></Button> : undefined} />
    <ModuleToolbar className="overflow-visible rounded-none border-0 bg-transparent p-0 sm:p-0"
      search={<ProfessionalSearch value={search} onChange={(value) => { setSearch(value); setPage(1); }} placeholder={t("contracts.search")} />}
      controls={<ErpDesign2RegisterTools locale={locale} organizationName={organizationName} title={title}
        subtitleFr="DTSC Platform · Gestion commerciale & traçabilité" subtitleEn="DTSC Platform · Business operations & traceability"
        endpoint={`/api/enterprise/${organizationId}/contracts`} filters={exportFilters} columns={exportColumns}
        reportFilters={[
          ...(search.trim() ? [{ label: t("common.reportSearch"), value: search.trim() }] : []),
          ...(selected ? [{ label: t("customers.status"), value: statusLabel(selected) }] : []),
          ...(nonprofit && contractTypeFilter ? [{ label: t("contracts.type"), value: typeLabel(contractTypeFilter) }] : []),
          ...(periodLabel ? [{ label: t("common.reportPeriod"), value: periodLabel }] : []),
        ]}
        dateFrom={dateFrom} dateTo={dateTo} onDateChange={(from, to) => { setDateFrom(from); setDateTo(to); setPage(1); }}
        status={selected} onStatusChange={selectStatus}
        statuses={[{ id: "", label: t("common.allStatuses") }, { id: TO_RENEW, label: statusLabel(TO_RENEW) }, ...CONTRACT_STATUSES.map((id) => ({ id, label: statusLabel(id) }))]}
        folded={{
          applied, onReset: () => { setTab("ALL"); setContractTypeFilter(""); setDateFrom(""); setDateTo(""); setPage(1); }, resultCount: collection.pagination.total,
          quick: QUICK_STATUSES.map((status) => { const count = knownTotal(collection, collection.extra.statusTotals?.[status] ?? 0); return <FilterChip key={status} active={selected === status} onSelect={() => selectStatus(selected === status ? "" : status)}>{t(QUICK_LABELS[status])}{count === undefined ? "" : ` · ${count}`}</FilterChip>; }),
          filters: nonprofit ? <Field label={t("contracts.type")}><NativeSelect value={contractTypeFilter} onChange={(value) => { setContractTypeFilter(value); setPage(1); }} items={[{ id: "", label: t("contracts.allTypes") }, ...[...NGO_AGREEMENT_TYPES, ...CONTRACT_TYPES].map((type) => ({ id: type, label: typeLabel(type) }))]} /></Field> : undefined,
        }} />} />
    {message && !createOpen && !edit ? <ProfessionalError message={message} /> : null}
    <ErpDesign2RegisterSection id="contract-register" hideHeading title={title}>
      {collection.error ? <ProfessionalError message={collection.error} /> : collection.loading ? <ProfessionalLoading /> : collection.items.length ? <BusinessList ariaLabel={t("contracts.listAria")}>{collection.items.map((contract) => <BusinessListItem key={contract.id}
        title={contract.title} status={standing(contract)} meta={`${partyName(contract)} · ${contract.reference}`} description={`${typeLabel(contract.contractType)} · ${period(contract)}`}
        onOpen={() => setDetail(contract)} openLabel={t("contracts.open", { name: contract.title })}
        actions={contractActions(contract).length ? <ContextActions label={t("contracts.actions")} actions={contractActions(contract)} /> : undefined} />)}</BusinessList>
        : <EmptyState compact title={filtered ? t("contracts.noMatch") : t("contracts.emptyTitle")} description={filtered ? t("common.noMatchHelp") : t("contracts.emptyDescription")} />}
    </ErpDesign2RegisterSection>
    <RegisterPager page={page} pageCount={collection.error ? 1 : collection.pagination.pageCount} onPage={setPage} />
    <p className="text-meta text-dtsc-muted">{nonprofit ? t("contracts.ngoDescription") : locale === "en" ? definition.descriptionEn : definition.descriptionFr}</p>
    <CommercialDesign2Connections locale={locale} items={[{ module: "CRM_CUSTOMERS", labelFr: "Clients et tiers", labelEn: "Customers and parties" }, { module: "CRM_PIPELINE", labelFr: "Prospects et opportunités", labelEn: "Prospects and opportunities" }, { module: "SALES_QUOTES_ORDERS", labelFr: "Devis et commandes", labelEn: "Quotes and orders" }, { module: "DOCUMENTS", labelFr: "Documents privés", labelEn: "Private documents" }]} />
    <ProfessionalHelp moduleCode="CONTRACTS" />

    <ContractFormDialog open={createOpen} onClose={() => { if (!busy) setCreateOpen(false); }} title={t("contracts.new")} formId="contract-create-form" onSubmit={createContract} lookups={lookups} currencies={currencies} message={message} busy={busy} locale={locale} nonprofit={nonprofit} />
    <ContractFormDialog open={Boolean(edit)} onClose={() => { if (!busy) setEdit(null); }} title={t("contracts.edit")} formId="contract-edit-form" onSubmit={updateContract} lookups={lookups} currencies={currencies} message={message} busy={busy} contract={edit} hideApprover locale={locale} nonprofit={nonprofit} />

    <Dialog open={Boolean(detail)} onClose={closeDetail} title={detail?.title || t("contracts.fallback")} description={detail ? `${partyName(detail)} · ${detail.reference}` : undefined} className="max-w-3xl"
      footer={detail && contractActions(detail).length ? <RecordFooter label={t("contracts.actions")} actions={contractActions(detail)} next={nextStepOf(detail)} onClose={closeDetail} /> : undefined}>
      {detail ? <div className="grid min-w-0 gap-6">
        {standing(detail, true)}
        <RecordFacts facts={[
          { label: t("contracts.type"), value: typeLabel(detail.contractType) },
          { label: t("contracts.period"), value: period(detail) },
          { label: t("contracts.renewal"), value: `${professionalErpEnumLabel(locale, "renewalMode", detail.renewalMode || "NONE")}${detail.renewalNoticeDays !== null ? ` · ${t("contracts.notice", { days: detail.renewalNoticeDays })}` : ""}` },
          { label: t("contracts.approval"), value: detail.approval ? professionalErpEnumLabel(locale, "approvalStatus", detail.approval.status) : t("contracts.notRequested") },
          { label: t("contracts.revision"), value: t("contracts.version", { revision: detail.revision }) },
        ]} />
        {detail.terminationReason ? <section className="min-w-0"><h3 className="text-heading text-dtsc-ink">{hotfix.contractTerminationInfo}</h3><p className="mt-1 whitespace-pre-wrap text-body text-dtsc-ink [overflow-wrap:anywhere]">{detail.terminationReason}</p></section> : null}
        {detail.description ? <section className="min-w-0"><h3 className="text-heading text-dtsc-ink">{t("contracts.summary")}</h3><p className="mt-1 whitespace-pre-wrap text-body text-dtsc-ink [overflow-wrap:anywhere]">{detail.description}</p></section> : null}
        {detail.terms ? <section className="min-w-0"><h3 className="text-heading text-dtsc-ink">{t("contracts.terms")}</h3><p className="mt-1 whitespace-pre-wrap text-body text-dtsc-ink [overflow-wrap:anywhere]">{detail.terms}</p></section> : null}
        <section className="min-w-0"><h3 className="text-heading text-dtsc-ink">{t("contracts.documents")}</h3><p className="mt-1 text-meta text-dtsc-muted">{t("contracts.documentsDescription")}</p><Link className="inline-flex min-h-11 items-center font-semibold text-dtsc-blue underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus" href={`/enterprise-modules/DOCUMENTS?sourceEntityType=EnterpriseContract&sourceEntityId=${encodeURIComponent(detail.id)}&sourceReference=${encodeURIComponent(detail.reference)}&action=upload`}>{t("contracts.documentsAction")}</Link></section>
        {nonprofit && ["NGO_GRANT_AGREEMENT", "NGO_DONATION_AGREEMENT"].includes(detail.contractType) ? <NgoFundingSchedulePanel key={detail.id} organizationId={organizationId} contractId={detail.id} locale={locale} onContractChanged={() => { closeDetail(); setRefreshKey(value => value + 1); }} /> : null}
        {detail.capabilities.canComment ? <ProfessionalWorkflowComments endpoint={`/api/enterprise/${organizationId}/contracts/${detail.id}/comments`} /> : null}
      </div> : null}
    </Dialog>

    <Dialog open={Boolean(actionTarget)} onClose={() => { if (!busy) setActionTarget(null); }} title={actionTarget?.action === "ARCHIVE" ? hotfix.confirmArchiveTitle : actionTitle(locale, actionTarget?.action)} description={actionTarget?.action === "ARCHIVE" ? hotfix.confirmArchiveHelp : undefined} className="max-w-xl">{actionTarget ? <ActionForm target={actionTarget} members={lookups.members} error={actionError} busy={busy} onCancel={() => setActionTarget(null)} onSubmit={(payload) => void transitionContract(payload)} locale={locale} /> : null}</Dialog>
  </ModuleWorkspace>;
}

function actionTitle(locale: ProfessionalErpLocale, action?: ContractAction) {
  const map: Partial<Record<ContractAction, Parameters<typeof professionalErpT>[1]>> = { SUBMIT: "contracts.actionSubmitTitle", APPROVE: "contracts.actionApproveTitle", REQUEST_CORRECTION: "contracts.actionCorrectionTitle", REJECT: "contracts.actionRejectTitle", SUSPEND: "contracts.actionSuspendTitle", RENEW: "contracts.actionRenewTitle", TERMINATE: "contracts.actionTerminateTitle" };
  return map[action || "ACTIVATE"] ? professionalErpT(locale, map[action || "ACTIVATE"]!) : professionalErpT(locale, "contracts.actionFallback");
}

function ActionForm({ target, members, error, busy, onCancel, onSubmit, locale }: { target: ActionTarget; members: Member[]; error: string; busy: boolean; onCancel: () => void; onSubmit: (payload: Record<string, unknown>) => void; locale: ProfessionalErpLocale }) {
  const t = (key: Parameters<typeof professionalErpT>[1]) => professionalErpT(locale, key);
  const hotfix = commercialHotfixCopy(locale);
  const needsReason = ["REQUEST_CORRECTION", "REJECT", "SUSPEND", "TERMINATE"].includes(target.action);
  return <form onSubmit={(event) => { event.preventDefault(); const form = new FormData(event.currentTarget); onSubmit({ approverUserId: String(form.get("approverUserId") || "") || null, reason: String(form.get("reason") || "") || null, renewedEndDate: String(form.get("renewedEndDate") || "") || null }); }} className="grid gap-4">{error ? <><ProfessionalError message={error} /><p className="text-sm text-dtsc-muted">{hotfix.actionErrorHelp}</p></> : null}{target.action === "SUBMIT" ? <Field label={t("contracts.validator")} required><NativeSelect name="approverUserId" required items={[{ id: "", label: t("contracts.selectValidator") }, ...members.map((member) => ({ id: member.id, label: `${member.label} · ${member.positionTitle || member.role}` }))]} /></Field> : null}{needsReason ? <Field label={target.action === "REQUEST_CORRECTION" ? t("contracts.requestedCorrections") : t("contracts.decisionReason")} required><textarea name="reason" required className="min-h-28 w-full rounded-xl border border-dtsc-border bg-dtsc-surface p-3 text-base" placeholder={target.action === "REQUEST_CORRECTION" ? t("contracts.correctionPlaceholder") : t("contracts.reasonPlaceholder")} /></Field> : null}{target.action === "APPROVE" ? <Field label={t("contracts.optionalComment")}><textarea name="reason" className="min-h-24 w-full rounded-xl border border-dtsc-border bg-dtsc-surface p-3 text-base" /></Field> : null}{target.action === "RENEW" ? <Field label={t("contracts.newEndDate")} required><Input name="renewedEndDate" type="date" required /></Field> : null}<div className="flex justify-end gap-2"><Button type="button" variant="outline" disabled={busy} onClick={onCancel}>{t("common.cancel")}</Button><Button type="submit" disabled={busy} variant={target.action === "REJECT" || target.action === "TERMINATE" || target.action === "ARCHIVE" ? "destructive" : "default"}>{busy ? t("common.saving") : t("common.confirm")}</Button></div></form>;
}

function ContractFormDialog({ open, onClose, title, formId, onSubmit, lookups, currencies, message, busy, contract, hideApprover = false, locale, nonprofit = false }: { open: boolean; onClose: () => void; title: string; formId: string; onSubmit: (event: FormEvent<HTMLFormElement>) => void; lookups: Lookups; currencies: Array<{ id: string; label: string }>; message: string; busy: boolean; contract?: Contract | null; hideApprover?: boolean; locale: ProfessionalErpLocale; nonprofit?: boolean }) {
  const t = (key: Parameters<typeof professionalErpT>[1]) => professionalErpT(locale, key);
  const hotfix = commercialHotfixCopy(locale);
  return <Dialog open={open} onClose={onClose} title={title} className="h-[94dvh] max-w-4xl" presentation="editor" footer={<><Button variant="outline" disabled={busy} onClick={onClose}>{t("common.cancel")}</Button><Button type="submit" form={formId} disabled={busy}>{busy ? t("common.saving") : t("common.save")}</Button></>}><form id={formId} onSubmit={onSubmit} className="grid gap-6 p-4 sm:p-5">{message ? <ProfessionalError message={message} /> : null}{nonprofit ? <p className="text-sm text-dtsc-muted">{t("contracts.ngoFormHelp")}</p> : null}<ProfessionalFormSection title={t("contracts.identification")}><Field label={t("contracts.partyField")} required><NativeSelect name="businessPartyId" required defaultValue={contract?.businessPartyId || ""} items={[{ id: "", label: t("contracts.selectParty") }, ...lookups.parties.map((party) => ({ id: party.id, label: `${party.displayName || party.legalName} · ${party.code}` }))]} /></Field><Field label={t("contracts.type")} required><NativeSelect name="contractType" required defaultValue={contract?.contractType || (nonprofit ? NGO_AGREEMENT_TYPES[0] : "SERVICE")} items={(nonprofit ? (contract ? isNgoAgreementType(contract.contractType) ? NGO_AGREEMENT_TYPES : CONTRACT_TYPES : [...NGO_AGREEMENT_TYPES, ...CONTRACT_TYPES]) : CONTRACT_TYPES).map((type) => ({ id: type, label: professionalErpEnumLabel(locale, "contractType", type) }))} /></Field><Field label={t("contracts.titleField")} required><Input name="title" required defaultValue={contract?.title || ""} /></Field><Field label={t("contracts.owner")}><NativeSelect name="ownerUserId" defaultValue={contract?.ownerUserId || ""} items={[{ id: "", label: t("common.myself") }, ...lookups.members.map((member) => ({ id: member.id, label: `${member.label} · ${member.positionTitle || member.role}` }))]} /></Field><Field label={t("contracts.department")}><NativeSelect name="departmentId" defaultValue={contract?.departmentId || ""} items={[{ id: "", label: t("common.none") }, ...lookups.departments.map((department) => ({ id: department.id, label: locale === "en" ? department.labelEn : department.labelFr }))]} /></Field>{!hideApprover ? <Field label={t("contracts.initialApprover")}><NativeSelect name="approverUserId" items={[{ id: "", label: t("contracts.saveDraft") }, ...lookups.members.map((member) => ({ id: member.id, label: `${member.label} · ${member.positionTitle || member.role}` }))]} /></Field> : null}</ProfessionalFormSection><ProfessionalFormSection title={t("contracts.periodValueRenewal")}><Field label={t("contracts.startDate")}><Input name="startDate" type="date" defaultValue={contract?.startDate?.slice(0, 10) || ""} /></Field><Field label={t("contracts.endDate")}><Input name="endDate" type="date" defaultValue={contract?.endDate?.slice(0, 10) || ""} /></Field><Field label={t("contracts.amount")}><Input name="indicativeAmount" type="number" min="0" step="0.01" defaultValue={contract?.indicativeAmount != null ? String(contract.indicativeAmount) : ""} /></Field><Field label={t("contracts.currency")} help={hotfix.currencyConfigurationHelp}><NativeSelect name="currency" defaultValue={contract?.currency || currencies[0]?.id || ""} items={currencies} /></Field><Field label={t("contracts.renewal")}><NativeSelect name="renewalMode" defaultValue={contract?.renewalMode || "NONE"} items={["NONE", "MANUAL", "AUTOMATIC"].map((mode) => ({ id: mode, label: professionalErpEnumLabel(locale, "renewalMode", mode) }))} /></Field><Field label={t("contracts.noticeDays")}><Input name="renewalNoticeDays" type="number" min="0" max="3650" defaultValue={contract?.renewalNoticeDays ?? ""} /></Field></ProfessionalFormSection><ProfessionalFormSection title={t("contracts.content")}><Field label={t("contracts.description")}><textarea name="description" defaultValue={contract?.description || ""} className="min-h-28 w-full rounded-xl border border-dtsc-border bg-dtsc-surface p-3 text-base" /></Field><Field label={t("contracts.terms")}><textarea name="terms" defaultValue={contract?.terms || ""} className="min-h-40 w-full rounded-xl border border-dtsc-border bg-dtsc-surface p-3 text-base" /></Field></ProfessionalFormSection></form></Dialog>;
}
