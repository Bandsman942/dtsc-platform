"use client";

import { useMemo, useState, type FormEvent } from "react";
import { Archive } from "lucide-react";
import { Field } from "@/components/enterprise/core-v2/erp-v2-ui";
import { ErpDesign2RegisterSection } from "@/components/enterprise/professional/erp-design2-register";
import { FINANCE_TEXTAREA, FinanceFormDialog } from "@/components/enterprise/professional/finance-register";
import { HrDesign2Tools } from "@/components/enterprise/professional/hr-design2-tools";
import { ContractStanding, contractPeriod, contractTypeLabel, hrName, hrText, isAhead, type HrContract, type HrLookups } from "@/components/enterprise/professional/hr-parts";
import { professionalErpDate, professionalErpEnumLabel, professionalErpT, useProfessionalErpLocale } from "@/components/enterprise/professional/professional-erp-i18n";
import { ProfessionalError, ProfessionalLoading, ProfessionalSearch, professionalMutation, useProfessionalCollection } from "@/components/enterprise/professional/professional-erp-ui";
import { knownTotal, RegisterPager } from "@/components/enterprise/professional/register-parts";
import { Input } from "@/components/ui/input";
import { useToastMessage } from "@/components/ui/use-toast-message";
import { BusinessList, BusinessListItem } from "@/components/workspace/business-list";
import { ContextActions, type BusinessContextAction } from "@/components/workspace/context-actions";
import { EmptyState } from "@/components/workspace/empty-state";
import { ModuleToolbar } from "@/components/workspace/module-workspace";
import { FilterChip } from "@/components/workspace/view-switch";
import { EMPLOYMENT_CONTRACT_LIFE } from "@/lib/enterprise/hr-payroll/employment-life";

/** What waits for someone, before the statuses. The first two are not statuses: the server knows who decides, and what ends soon. */
const SCOPES = ["TO_DECIDE", "ENDING"];
const QUICK_VIEWS = [...SCOPES, "ACTIVE", "DRAFT"];
const VIEW_LABELS: Record<string, Parameters<typeof professionalErpT>[1]> = { TO_DECIDE: "hr.view.toDecide", ENDING: "hr.view.ending", ACTIVE: "hr.view.active", DRAFT: "hr.view.drafts" };

/** The contracts of the company: the list first, each one opened from its line. */
export function HrContractsView({ organizationId, organizationName, lookups, refreshKey, onOpen, actionsFor }: {
  organizationId: string; organizationName: string; lookups: HrLookups; refreshKey: number;
  onOpen: (contract: HrContract) => void; actionsFor: (contract: HrContract) => BusinessContextAction[];
}) {
  const locale = useProfessionalErpLocale();
  const t = hrText(locale);
  const [view, setView] = useState("");
  const [archivedView, setArchivedView] = useState(false);
  const [search, setSearch] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [page, setPage] = useState(1);

  const params = useMemo(() => {
    const query = new URLSearchParams({ page: String(page), pageSize: "25" });
    if (SCOPES.includes(view)) query.set("scope", view); else if (view) query.set("status", view);
    if (archivedView) query.set("archived", "1");
    if (dateFrom) query.set("dateFrom", dateFrom);
    if (dateTo) query.set("dateTo", dateTo);
    if (search.trim()) query.set("search", search.trim());
    return query;
  }, [archivedView, dateFrom, dateTo, page, search, view]);
  const collection = useProfessionalCollection<HrContract, { statusTotals?: Record<string, number>; canArchiveRecords?: boolean }>({ endpoint: `/api/enterprise/${organizationId}/employment-contracts`, params, refreshKey });

  const viewLabel = (value: string) => VIEW_LABELS[value] ? t(VIEW_LABELS[value]) : professionalErpEnumLabel(locale, "employmentContractStatus", value);
  const select = (next: string) => { setView(next); setPage(1); };
  const showArchive = (next: boolean) => { setArchivedView(next); setView(""); setPage(1); };
  const setPeriod = (from: string, to: string) => { setDateFrom(from); setDateTo(to); setPage(1); };
  const period = [dateFrom, dateTo].filter(Boolean).map((value) => professionalErpDate(value, locale)).filter((value, index, all) => all.indexOf(value) === index).join(" → ");
  const filtered = Boolean(search.trim() || view || archivedView || period);
  const position = (contract: HrContract) => hrName(lookups.positions.find((item) => item.positionCode === contract.jobTitle), locale, t("people.positionToComplete"));
  const title = t("hr.contractsSection");

  return <>
    <ModuleToolbar className="overflow-visible rounded-none border-0 bg-transparent p-0 sm:p-0"
      search={<ProfessionalSearch value={search} onChange={(value) => { setSearch(value); setPage(1); }} label={t("hr.searchContracts")} placeholder={t("hr.searchContracts")} />}
      controls={<HrDesign2Tools kind="contracts" organizationId={organizationId} organizationName={organizationName} title={title} locale={locale}
        filters={params} status={view} onStatusChange={select} dateFrom={dateFrom} dateTo={dateTo} onDateChange={setPeriod}
        statuses={[{ id: "", label: t("common.allStatuses") }, ...SCOPES.map((id) => ({ id, label: viewLabel(id) })), ...EMPLOYMENT_CONTRACT_LIFE.map((id) => ({ id, label: professionalErpEnumLabel(locale, "employmentContractStatus", id) }))]}
        folded={{
          applied: [
            ...(archivedView ? [{ key: "archived", label: t("hr.archives"), onRemove: () => showArchive(false) }] : []),
            ...(view && !QUICK_VIEWS.includes(view) ? [{ key: "status", label: viewLabel(view), onRemove: () => select("") }] : []),
            ...(period ? [{ key: "period", label: period, onRemove: () => setPeriod("", "") }] : []),
          ],
          resultCount: collection.pagination.total,
          onReset: () => { showArchive(false); setPeriod("", ""); },
          // Nothing waits in the archives: only their own list is drawn.
          quick: archivedView ? undefined : QUICK_VIEWS.map((entry) => { const count = knownTotal(collection, collection.extra.statusTotals?.[entry] ?? 0); return <FilterChip key={entry} active={view === entry} onSelect={() => select(view === entry ? "" : entry)}>{viewLabel(entry)}{count === undefined ? "" : ` · ${count}`}</FilterChip>; }),
          menu: collection.extra.canArchiveRecords ? [{ key: "archives", label: t(archivedView ? "hr.currentContracts" : "hr.viewArchives"), icon: Archive, onSelect: () => showArchive(!archivedView) }] : [],
        }} />} />
    <ErpDesign2RegisterSection id="hr-contract-register" hideHeading title={title}>
      {collection.error ? <ProfessionalError message={collection.error} /> : collection.loading ? <ProfessionalLoading />
        : !collection.items.length ? <EmptyState compact title={filtered ? t("sales.noMatch") : t("hr.noContract")} description={filtered ? t("common.noMatchHelp") : t("hr.noContractDescription")} />
          : <BusinessList ariaLabel={title}>{collection.items.map((contract) => <BusinessListItem key={contract.id}
            title={contract.employee.displayName} status={<ContractStanding contract={contract} locale={locale} />}
            meta={`${position(contract)} · ${contractTypeLabel(contract.contractType, locale)}`} description={`${contractPeriod(contract, locale)} · ${contract.reference}`}
            onOpen={() => onOpen(contract)} openLabel={t("hr.openContract", { name: contract.employee.displayName })}
            actions={actionsFor(contract).length ? <ContextActions label={t("hr.contractActionsFor", { name: contract.employee.displayName })} actions={actionsFor(contract)} /> : undefined} />)}</BusinessList>}
    </ErpDesign2RegisterSection>
    <RegisterPager page={page} pageCount={collection.error ? 1 : collection.pagination.pageCount} onPage={setPage} />
  </>;
}

/** Writes with one ending: what was done, or why it could not be, with the form still open. */
export function useHrSaver(onChanged: () => void) {
  const locale = useProfessionalErpLocale();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  useToastMessage(notice, "success");
  useToastMessage(error, "error");
  async function save(write: () => Promise<unknown>, done: string, finish: () => void) {
    if (saving) return false;
    setSaving(true); setError(""); setNotice("");
    try { await write(); finish(); setNotice(done); onChanged(); return true; }
    catch (issue) { setError(issue instanceof Error ? issue.message : hrText(locale)("hr.actionFailed")); return false; }
    finally { setSaving(false); }
  }
  return { saving, error, setError, save };
}

export type ContractAct =
  | { kind: "APPROVE" | "REJECT"; contract: HrContract }
  | { kind: "ARCHIVE" | "RESTORE"; contract: HrContract };

/** A decision or a filing on one contract, told before it is taken. */
export function ContractActDialog({ organizationId, act, onClose, onChanged }: { organizationId: string; act: ContractAct | null; onClose: () => void; onChanged: () => void }) {
  const locale = useProfessionalErpLocale();
  const t = hrText(locale);
  const { saving, error, setError, save } = useHrSaver(onChanged);
  const close = () => { setError(""); onClose(); };
  const kind = act?.kind || "APPROVE";
  const wording = {
    APPROVE: { title: t("hr.approveTitle"), help: t(act && isAhead(act.contract.startDate) ? "hr.approveAheadHelp" : "hr.approveHelp"), submit: t("hr.approveSubmit"), done: t("hr.contractApproved") },
    REJECT: { title: t("hr.rejectTitle"), help: t("hr.rejectHelp"), submit: t("hr.rejectSubmit"), done: t("hr.contractReturned") },
    ARCHIVE: { title: t("hr.archiveTitle"), help: t("hr.archiveHelp"), submit: t("hr.archiveSubmit"), done: t("hr.contractArchived") },
    RESTORE: { title: t("hr.restoreTitle"), help: t("hr.restoreHelp"), submit: t("hr.restoreSubmit"), done: t("hr.contractRestored") },
  }[kind];

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!act) return;
    const { contract } = act;
    const reason = String(new FormData(event.currentTarget).get("reason") || "").trim();
    const endpoint = `/api/enterprise/${organizationId}/employment-contracts/${contract.id}`;
    void save(() => kind === "ARCHIVE" || kind === "RESTORE"
      ? professionalMutation(kind === "RESTORE" ? `${endpoint}/restore` : endpoint, { revision: contract.revision, ...(kind === "ARCHIVE" ? { reason } : {}) }, kind === "ARCHIVE" ? "DELETE" : "POST")
      : professionalMutation(`${endpoint}/decision`, { decision: kind, revision: contract.revision, comment: reason || "Contrat contrôlé" }), wording.done, close);
  }

  return <FinanceFormDialog open={Boolean(act)} locale={locale} title={wording.title} formId="hr-contract-act" submitLabel={wording.submit} destructive={kind === "REJECT"} busy={saving} error={error} editor={false} className="max-w-xl" onClose={close} onSubmit={submit}>
    {act ? <>
      <p className="text-body font-semibold text-dtsc-ink [overflow-wrap:anywhere]">{act.contract.employee.displayName} · {act.contract.reference}</p>
      <p className="text-meta text-dtsc-muted">{wording.help}</p>
      {kind === "RESTORE" ? null : <Field label={t(kind === "APPROVE" ? "hr.commentOptional" : "hr.reason")} required={kind !== "APPROVE"}>
        <textarea name="reason" rows={3} required={kind !== "APPROVE"} minLength={kind === "APPROVE" ? undefined : 3} maxLength={500} disabled={saving} className={FINANCE_TEXTAREA} />
      </Field>}
    </> : null}
  </FinanceFormDialog>;
}

export type LeavingPerson = { id: string; name: string; revision: number; directReports?: number };
/** `contract`: the one to end. Without it, only a departure is recorded. */
export type EndTarget = { person: LeavingPerson; contract: HrContract | null; departure: boolean };

/** The end of a contract, a last day still to come, or a departure: one form, which says what will happen before it does. */
export function EmploymentEndDialog({ organizationId, target, onClose, onChanged }: { organizationId: string; target: EndTarget | null; onClose: () => void; onChanged: () => void }) {
  return target ? <EndForm key={`${target.person.id}:${target.contract?.id || ""}`} organizationId={organizationId} target={target} onClose={onClose} onChanged={onChanged} /> : null;
}

function EndForm({ organizationId, target, onClose, onChanged }: { organizationId: string; target: EndTarget; onClose: () => void; onChanged: () => void }) {
  const locale = useProfessionalErpLocale();
  const t = hrText(locale);
  const { person, contract } = target;
  const { saving, error, save } = useHrSaver(onChanged);
  const [now] = useState(() => new Date());
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const [lastDay, setLastDay] = useState(contract?.endDate && !isAhead(contract.endDate, now) ? contract.endDate.slice(0, 10) : today);
  const [leaves, setLeaves] = useState(target.departure);
  const ahead = isAhead(lastDay, now);
  const departure = !contract || (leaves && !ahead);
  const label = t(departure ? "hr.end.recordDeparture" : ahead ? "hr.end.setLastDay" : "hr.end.endContract");

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const reason = String(new FormData(event.currentTarget).get("reason") || "").trim();
    void save(() => contract
      ? professionalMutation(`/api/enterprise/${organizationId}/employment-contracts/${contract.id}`, { revision: contract.revision, endDate: lastDay, reason, departure })
      : professionalMutation(`/api/enterprise/${organizationId}/employees/${person.id}`, { action: "DEPART", revision: person.revision, date: lastDay, reason }),
      t(departure ? "hr.end.departureDone" : ahead ? "hr.end.lastDayDone" : "hr.end.contractDone"), onClose);
  }

  return <FinanceFormDialog open locale={locale} title={t(!contract || target.departure ? "hr.end.departureTitle" : "hr.end.contractTitle")} formId="hr-employment-end" submitLabel={label} destructive={!ahead} busy={saving} error={error} disabled={!contract && ahead} editor={false} className="max-w-xl" onClose={onClose} onSubmit={submit}>
    <p className="text-body font-semibold text-dtsc-ink [overflow-wrap:anywhere]">{contract ? `${person.name} · ${contract.reference}` : person.name}</p>
    <Field label={t("hr.end.lastDay")} required><Input name="lastDay" type="date" value={lastDay} min={contract && !isAhead(contract.startDate, now) ? contract.startDate.slice(0, 10) : undefined} max={contract ? undefined : today} onChange={(event) => setLastDay(event.target.value)} required disabled={saving} /></Field>
    <Field label={t("hr.reason")} required><textarea name="reason" rows={2} required minLength={3} maxLength={500} disabled={saving} placeholder={t("hr.end.reasonExamples")} className={FINANCE_TEXTAREA} /></Field>
    {contract && !ahead ? <label className="flex min-h-11 min-w-0 cursor-pointer items-start gap-3 text-body text-dtsc-ink"><input type="checkbox" className="mt-1 size-5 shrink-0" checked={leaves} disabled={saving} onChange={(event) => setLeaves(event.target.checked)} /><span className="min-w-0">{t("hr.end.leavesCompany")}</span></label> : null}
    <div data-hr-end-effects className="grid gap-1 rounded-control bg-dtsc-soft px-3 py-2 text-meta text-dtsc-ink" aria-live="polite">
      <p>{t(departure ? "hr.end.departureEffect" : ahead ? "hr.end.lastDayEffect" : "hr.end.contractEffect")}</p>
      {departure ? <p>{t("hr.end.accessReminder")}</p> : null}
      {departure && person.directReports ? <p>{t(person.directReports === 1 ? "hr.end.oneReport" : "hr.end.reports", { count: person.directReports })}</p> : null}
    </div>
  </FinanceFormDialog>;
}
