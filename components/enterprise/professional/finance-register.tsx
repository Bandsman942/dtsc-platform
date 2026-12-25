"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { Coins } from "lucide-react";
import { Field } from "@/components/enterprise/core-v2/erp-v2-ui";
import { EnterpriseApproverSelect } from "@/components/enterprise/enterprise-approver-select";
import { ErpDesign2RegisterSection, ErpDesign2RegisterTools } from "@/components/enterprise/professional/erp-design2-register";
import { FinanceCriticalStepUpFields } from "@/components/enterprise/professional/finance-critical-step-up";
import type { FinanceExportColumn } from "@/components/enterprise/professional/finance-design2-controls";
import { financeDate, safeFinanceError, type FinanceLocale } from "@/components/enterprise/professional/finance-professional-ui";
import type { FinanceRecord } from "@/components/enterprise/professional/finance-professional-workspace-shared";
import { professionalErpT } from "@/components/enterprise/professional/professional-erp-i18n";
import { ProfessionalError, ProfessionalLoading, ProfessionalSearch } from "@/components/enterprise/professional/professional-erp-ui";
import { knownTotal, RecordFooter, RegisterPager, replaceAddress } from "@/components/enterprise/professional/register-parts";
import type { useOperationalFinanceCollection } from "@/components/enterprise/professional/use-operational-finance-collection";
import type { ActionMenuItem } from "@/components/ui/action-menu";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { useToastMessage } from "@/components/ui/use-toast-message";
import { BusinessList, BusinessListItem } from "@/components/workspace/business-list";
import { ContextActions, type BusinessContextAction } from "@/components/workspace/context-actions";
import { EmptyState } from "@/components/workspace/empty-state";
import { ModuleToolbar } from "@/components/workspace/module-workspace";
import { FilterChip } from "@/components/workspace/view-switch";
import { translateEnterpriseFinance } from "@/lib/i18n";

export const FINANCE_TEXTAREA = "min-h-24 w-full rounded-xl border border-dtsc-border bg-dtsc-surface p-3 text-base text-dtsc-ink disabled:opacity-60 md:text-sm";

/** The whole action from a tablet up, its first word on a phone so that the title stays readable, and only the icon on the narrowest screens. The button carries the whole action as its name. */
export function HeaderActionLabel({ label }: { label: string }) {
  return <><span className="max-sm:hidden">{label}</span><span aria-hidden="true" className="max-[374px]:hidden sm:hidden">{label.split(" ")[0]}</span></>;
}

/** Every write ends the same way: what was done, or why it could not be. The form stays open, as it was, on a failure. */
export function useFinanceSaver(locale: FinanceLocale) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  useToastMessage(message, "success");
  useToastMessage(error, "error");
  async function save<R>(write: () => Promise<R>, done: (result: R) => string | void, failure: string) {
    if (busy) return;
    setBusy(true); setMessage(""); setError("");
    try { setMessage(done(await write()) || ""); }
    catch (cause) { setError(safeFinanceError(cause, failure, locale)); }
    finally { setBusy(false); }
  }
  return { busy, error, setError, setMessage, save };
}

/** What a person has chosen to look at in one list. Any change goes back to its first page. */
export function useFinanceRegister(initialView = "") {
  const [state, setState] = useState({ view: initialView, search: "", from: "", to: "", page: 1, refreshKey: 0 });
  const change = (part: Partial<typeof state>) => setState((current) => ({ ...current, page: 1, ...part }));
  return {
    ...state,
    setPage: (page: number) => change({ page }),
    selectView: (view: string) => change({ view }),
    setSearch: (search: string) => change({ search }),
    setPeriod: (from: string, to: string) => change({ from, to }),
    /** Another list: nothing of the former one is left. */
    restart: (view = "") => change({ view, search: "", from: "", to: "" }),
    refresh: () => setState((current) => ({ ...current, refreshKey: current.refreshKey + 1 })),
  };
}
export type FinanceRegisterState = ReturnType<typeof useFinanceRegister>;

type RowProps = Omit<Parameters<typeof BusinessListItem>[0], "onOpen" | "openLabel" | "actions">;

/** A Finance list in the page: search, the views in one tap with the number the server counted, then the lines. */
export function FinanceRegister<T extends FinanceRecord>({
  id, locale, organizationName, title, searchLabel, endpoint, columns, register, collection, query, extraReportFilters = [],
  quickViews, statuses, viewName, periodName, filters, onResetFilters, applied = [], menu = [], onAmounts, empty, above, table, row, nameOf, actionsFor, onOpen,
}: {
  id: string; locale: FinanceLocale; organizationName: string; title: string; searchLabel: string; endpoint: string; columns: FinanceExportColumn[];
  register: FinanceRegisterState; collection: ReturnType<typeof useOperationalFinanceCollection<T>>;
  /** The filters as they were sent to the server: the export asks for the same list. */
  query: Record<string, string | boolean | undefined>;
  extraReportFilters?: Array<{ label: string; value: string }>;
  quickViews: string[]; statuses: string[]; viewName: (view: string) => string;
  /** What the dates bear on. `null`: this list has no date to search on, and the filter is not drawn. */
  periodName: string | null;
  filters?: ReactNode; onResetFilters?: () => void; applied?: Array<{ key: string; label: string; onRemove: () => void }>;
  menu?: ActionMenuItem[]; onAmounts?: () => void;
  empty: { title: string; help: string };
  above?: ReactNode;
  /** The same lines in columns, for a screen wide enough to compare them. A phone always reads the list. */
  table?: (items: T[]) => ReactNode;
  row: (record: T) => RowProps; nameOf: (record: T) => string; actionsFor: (record: T) => BusinessContextAction[]; onOpen?: (record: T) => void;
}) {
  const t = (key: Parameters<typeof translateEnterpriseFinance>[1]) => translateEnterpriseFinance(locale, key);
  const { view, search, from, to } = register;
  const period = [from, to].filter(Boolean).map((value) => financeDate(value, locale)).filter((value, index, all) => all.indexOf(value) === index).join(" → ");
  /** Nothing to filter: the menu stands beside the search instead of taking a line of its own. */
  const bare = !quickViews.length && !statuses.length && !filters && periodName === null;
  const filtered = Boolean(search.trim() || view || from || to || applied.length);
  const sent = Object.fromEntries(Object.entries({ ...query, search: search.trim() }).filter(([, value]) => value).map(([key, value]) => [key, String(value)]));
  const searchField = <ProfessionalSearch value={search} onChange={register.setSearch} label={searchLabel} placeholder={searchLabel} />;
  const tools = <ErpDesign2RegisterTools locale={locale} organizationName={organizationName} title={title}
    subtitleFr="DTSC Platform · Comptabilité & conformité" subtitleEn="DTSC Platform · Accounting & compliance"
    endpoint={endpoint} columns={columns} filters={sent}
    reportFilters={[
      ...(search.trim() ? [{ label: professionalErpT(locale, "common.reportSearch"), value: search.trim() }] : []),
      ...(view ? [{ label: t(statuses.includes(view) ? "status" : "listView"), value: viewName(view) }] : []),
      ...(period ? [{ label: periodName || t("period"), value: period }] : []),
      ...extraReportFilters,
    ]}
    status={view} onStatusChange={register.selectView}
    statuses={statuses.length ? [{ id: "", label: t("allStatuses") }, ...statuses.map((value) => ({ id: value, label: viewName(value) }))] : undefined}
    dateFrom={from} dateTo={to} onDateChange={periodName === null ? undefined : register.setPeriod}
    folded={{
      applied: [
        ...(view && !quickViews.includes(view) ? [{ key: "status", label: viewName(view), onRemove: () => register.selectView("") }] : []),
        ...(period ? [{ key: "period", label: period, onRemove: () => register.setPeriod("", "") }] : []),
        ...applied,
      ],
      resultCount: collection.pagination.total, filters,
      onReset: () => { register.restart(); if (search) register.setSearch(search); onResetFilters?.(); },
      quick: quickViews.map((entry) => { const count = knownTotal(collection, collection.statusTotals[entry] ?? 0); return <FilterChip key={entry} active={view === entry} onSelect={() => register.selectView(view === entry ? "" : entry)}>{viewName(entry)}{count === undefined ? "" : ` · ${count}`}</FilterChip>; }),
      menu: [...menu, ...(onAmounts ? [{ key: "amounts", label: professionalErpT(locale, "sales.amounts"), icon: Coins, onSelect: onAmounts }] : [])],
    }} />;
  return <>
    {bare ? <div className="flex min-w-0 items-start gap-2"><div className="min-w-0 flex-1">{searchField}</div>{tools}</div>
      : <ModuleToolbar className="overflow-visible rounded-none border-0 bg-transparent p-0 sm:p-0" search={searchField} controls={tools} />}
    {above}
    <ErpDesign2RegisterSection id={id} hideHeading title={title}>
      {collection.error ? <ProfessionalError message={collection.error} /> : collection.loading ? <ProfessionalLoading />
        : !collection.items.length ? <EmptyState compact title={filtered ? professionalErpT(locale, "sales.noMatch") : empty.title} description={filtered ? professionalErpT(locale, "common.noMatchHelp") : empty.help} />
          : <>
          {table ? <div data-finance-table className="hidden min-w-0 lg:block">{table(collection.items)}</div> : null}
          <BusinessList ariaLabel={title} className={table ? "lg:hidden" : undefined}>{collection.items.map((record) => <BusinessListItem key={record.id} {...row(record)} onOpen={onOpen ? () => onOpen(record) : undefined} openLabel={`${t("openRecord")} ${nameOf(record)}`}
            actions={actionsFor(record).length ? <ContextActions label={`${t("recordActions")} ${nameOf(record)}`} actions={actionsFor(record)} /> : undefined} />)}</BusinessList>
        </>}
    </ErpDesign2RegisterSection>
    <RegisterPager page={collection.pagination.page} pageCount={collection.pagination.pageCount} onPage={register.setPage} />
  </>;
}

/** Why a record came back, at its top as long as its author holds it. */
export function FinanceRefusalNote({ locale, refusal, final = false }: { locale: FinanceLocale; refusal?: { reason: string } | null; final?: boolean }) {
  if (!refusal) return null;
  return <div data-finance-refusal className={`rounded-control px-3 py-2 text-body ${final ? "bg-dtsc-danger-soft text-dtsc-danger" : "bg-dtsc-warning-soft text-dtsc-warning"}`}>
    <p className="font-semibold">{translateEnterpriseFinance(locale, final ? "refusedBecause" : "returnedBecause")}</p>
    <p className="mt-0.5 whitespace-pre-wrap break-words">{refusal.reason}</p>
  </div>;
}

/** One record: its state, its facts, and a single next step always in sight. */
export function FinanceRecordDialog({ open, locale, title, description, actions, next, busy, error, onClose, wide = false, children }: {
  open: boolean; locale: FinanceLocale; title: string; description?: string; actions: BusinessContextAction[]; next?: string; busy: boolean; error: string; onClose: () => void; wide?: boolean; children: ReactNode;
}) {
  const label = translateEnterpriseFinance(locale, "recordActions");
  // Every dialog opens in the place of the record, the next step included.
  const steps = actions.map((action) => action.id === next ? { ...action, onSelect: () => { onClose(); action.onSelect(); } } : action);
  return <Dialog open={open} onClose={() => { if (!busy) onClose(); }} title={title} description={description} className={wide ? "max-w-4xl" : "max-w-3xl"}
    footer={open && actions.length ? <RecordFooter label={label} actions={steps} next={next} busy={busy} onClose={onClose} /> : undefined}>
    {open ? <div role="group" aria-label={translateEnterpriseFinance(locale, "financeDetails")} tabIndex={0} data-finance-record className="grid min-w-0 gap-5 rounded-control focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus">
      {error ? <ProfessionalError message={error} notify={false} /> : null}
      {children}
    </div> : null}
  </Dialog>;
}

/** A form of its own size, with its buttons always in sight. */
export function FinanceFormDialog({ open, locale, title, formId, submitLabel, busy, error, disabled = false, destructive = false, className = "max-w-4xl", editor = true, onClose, onSubmit, children }: {
  open: boolean; locale: FinanceLocale; title: string; formId: string; submitLabel: string; busy: boolean; error: string; disabled?: boolean; destructive?: boolean; className?: string; editor?: boolean;
  onClose: () => void; onSubmit: (event: FormEvent<HTMLFormElement>) => void; children: ReactNode;
}) {
  const t = (key: "cancel" | "processing") => translateEnterpriseFinance(locale, key);
  return <Dialog open={open} onClose={() => { if (!busy) onClose(); }} title={title} presentation={editor ? "editor" : undefined} className={className}
    footer={<><Button type="button" variant="outline" disabled={busy} onClick={onClose}>{t("cancel")}</Button><Button type="submit" form={formId} variant={destructive ? "destructive" : "default"} disabled={busy || disabled}>{busy ? t("processing") : submitLabel}</Button></>}>
    {open ? <form id={formId} onSubmit={onSubmit} className={`grid min-w-0 grid-cols-[minmax(0,1fr)] gap-6${editor ? " p-4 sm:p-5" : ""}`} data-dtsc-guided-form={formId}>
      {error ? <ProfessionalError message={error} notify={false} /> : null}
      {children}
    </form> : null}
  </Dialog>;
}

export type FinanceDecision = {
  title: string; description?: string; confirmLabel: string; destructive?: boolean;
  /** What will happen, in one sentence. */
  consequence?: string;
  reason?: "required" | "optional"; reasonMin?: number; reasonMax?: number;
  /** The module whose approvers are proposed. */
  approver?: Parameters<typeof EnterpriseApproverSelect>[0]["moduleCode"]; approverLabel?: string;
  /** Asks for the password again before the decision. */
  stepUp?: string;
  /** What the decision needs besides its reason. */
  fields?: ReactNode;
  submit: (form: FormData) => Promise<void>;
};

/** One decision, told before it is taken. */
export function FinanceDecisionDialog({ decision, organizationId, locale, rawLocale, busy, error, onClose }: { decision: FinanceDecision | null; organizationId: string; locale: FinanceLocale; rawLocale?: string | null; busy: boolean; error: string; onClose: () => void }) {
  const t = (key: Parameters<typeof translateEnterpriseFinance>[1]) => translateEnterpriseFinance(locale, key);
  return <FinanceFormDialog open={Boolean(decision)} locale={locale} title={decision?.title || ""} formId="finance-decision" submitLabel={decision?.confirmLabel || ""} destructive={decision?.destructive} busy={busy} error={error} editor={false} className="max-w-xl" onClose={onClose}
    onSubmit={(event) => { event.preventDefault(); if (decision && !busy) void decision.submit(new FormData(event.currentTarget)); }}>
    {decision ? <>
      {decision.description ? <p className="text-body font-semibold tabular-nums text-dtsc-ink">{decision.description}</p> : null}
      {decision.consequence ? <p className="text-meta text-dtsc-muted">{decision.consequence}</p> : null}
      {decision.approver ? <EnterpriseApproverSelect organizationId={organizationId} moduleCode={decision.approver} locale={rawLocale} label={decision.approverLabel || t("approverField")} disabled={busy} /> : null}
      {decision.fields}
      {decision.reason ? <Field label={t(decision.reason === "required" ? "reason" : "decisionReasonComment")}>
        <textarea name="reason" rows={3} minLength={decision.reason === "required" ? decision.reasonMin || 4 : undefined} maxLength={decision.reasonMax || 1000} required={decision.reason === "required"} disabled={busy} className={FINANCE_TEXTAREA} />
        <p className="mt-2 text-meta text-dtsc-muted">{t(decision.reason !== "required" ? "decisionCommentOptionalHint" : (decision.reasonMin || 4) > 4 ? "reasonEightMinimumHint" : "rejectionReasonMinimumHint")}</p>
      </Field> : null}
      {decision.stepUp ? <FinanceCriticalStepUpFields action={decision.stepUp} locale={rawLocale} /> : null}
    </> : null}
  </FinanceFormDialog>;
}

/**
 * A notification, a decision or another module names one record in the address. It opens with the rights of its list.
 * Closing it clears the address, so that a refresh does not open it again. `soleKind`: the module holds one kind of
 * record, so a `recordId` alone is enough to know which list it stands in.
 */
export function useFinanceLink<T>({ params, entityType, soleKind = false, load, onFound, onMissing }: { params: string[]; entityType: string; soleKind?: boolean; load: (id: string) => Promise<T | null>; onFound: (record: T) => void; onMissing: (error?: unknown) => void }) {
  const address = useSearchParams();
  const kind = address.get("entityType");
  const id = params.map((name) => address.get(name)).find(Boolean) || ((!kind && soleKind) || kind === entityType ? address.get("recordId") : "") || "";
  const handlers = useRef({ load, onFound, onMissing });
  useEffect(() => { handlers.current = { load, onFound, onMissing }; });
  useEffect(() => {
    if (!id) return;
    let active = true;
    handlers.current.load(id)
      .then((record) => { if (!active) return; if (record) handlers.current.onFound(record); else handlers.current.onMissing(); })
      .catch((error) => { if (active) handlers.current.onMissing(error); });
    return () => { active = false; };
  }, [id]);
  return () => { if (id) replaceAddress((search) => [...params, "recordId", "entityType"].forEach((name) => search.delete(name))); };
}
