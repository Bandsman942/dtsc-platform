"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Archive, Download, FileSpreadsheet, FileText, Plus, RotateCcw, Send, Star, X } from "lucide-react";
import { Field, NativeSelect } from "@/components/enterprise/core-v2/erp-v2-ui";
import type { FinanceExportColumn } from "@/components/enterprise/professional/finance-design2-controls";
import { FinanceRecordDialog, HeaderActionLabel } from "@/components/enterprise/professional/finance-register";
import { useHrSaver } from "@/components/enterprise/professional/hr-contracts-view";
import { HrRegister } from "@/components/enterprise/professional/hr-register";
import { professionalErpDate, useProfessionalErpLocale } from "@/components/enterprise/professional/professional-erp-i18n";
import { ProfessionalLoading, ProfessionalTabs, professionalMutation, professionalRequest } from "@/components/enterprise/professional/professional-erp-ui";
import { ProjectActDialog, type ProjectAct } from "@/components/enterprise/professional/project-acts";
import { RecordHistory, RecordWords } from "@/components/enterprise/professional/record-sections";
import { useAddress } from "@/components/enterprise/professional/register-parts";
import { ReportBody, ReportSource } from "@/components/enterprise/professional/report-body";
import { KeepFiltersForm, NewReportForm, openKinds, type Repeat } from "@/components/enterprise/professional/report-forms";
import { dayWords, failureWords, reportKindName, reportName, reportScope, ReportStanding, type PreparingReport, type ReportAnswers, type ReportDetail, type ReportOptions, type ReportRow } from "@/components/enterprise/professional/report-parts";
import { ReportSchedules } from "@/components/enterprise/professional/report-schedules";
import { FormerRecords, readerToday, useWorkSender, workHistory, workText, type Choice, type FormerRecord } from "@/components/enterprise/professional/work-parts";
import { ProfessionalReportView } from "@/components/reports/professional-report-view";
import { Button } from "@/components/ui/button";
import { useToastMessage } from "@/components/ui/use-toast-message";
import { BusinessList, BusinessListItem } from "@/components/workspace/business-list";
import { ContextActions, type BusinessContextAction } from "@/components/workspace/context-actions";
import { ModuleHeader, ModuleWorkspace } from "@/components/workspace/module-workspace";
import { StatusBadge } from "@/components/workspace/status-badge";
import { FilterChip } from "@/components/workspace/view-switch";
import { reportFigures } from "@/lib/enterprise/finance/report-figures";
import { isReportKind, REPORT_KINDS, SHOP_MONEY_REPORTS, type ReportAction, type ReportFailure } from "@/lib/enterprise/finance/report-rules";
import { buildEnterpriseProfessionalReport } from "@/lib/reporting/enterprise-professional-report";
import { downloadProfessionalCsv, downloadProfessionalXlsx } from "@/lib/reporting/professional-export";
import { downloadProfessionalPdfV2 } from "@/lib/reporting/professional-pdf-v2";

type Tab = "REPORTS" | "SCHEDULED";
type Extra = { all?: number; programmed?: number; preparing?: PreparingReport[]; today?: string; timezone?: string; canCreate?: boolean };
type Filters = { view: string; search: string; dateFrom: string; dateTo: string };
type KeptView = { id: string; name: string; reportType: string; visibility: string; userId: string; filtersJson: unknown };
type Asked = { kind: "new"; start?: ReportAnswers & { repeat?: Repeat }; failure?: ReportFailure | null } | { kind: "keep" };
const ICONS: Record<ReportAction, BusinessContextAction["icon"]> = { PDF: FileText, XLSX: FileSpreadsheet, CSV: Download, PUBLISH: Send, ARCHIVE: Archive };
const ID = /^[A-Za-z0-9_-]{1,191}$/;
const CHIPS = ["BUDGET_VS_ACTUAL", "EXPENSE_SUMMARY", "PROCUREMENT_SUMMARY"] as const;
const OTHER_KINDS = ["RETAIL_EXECUTIVE", "RETAIL_COGS_RECONCILIATION", "ENTERPRISE_ADMIN_OVERVIEW"];
/** A report is asked about every few seconds for five minutes. One that takes longer shows at the next refresh, or in the notices. */
const REPORT_GENERATION_POLL_MS = 3000;
const REPORT_GENERATION_MAX_POLLS = 100;
const NO_OPTIONS: ReportOptions = { departments: [], suppliers: [], budgets: [], currencies: [], categories: [] };
const NO_FILTERS: Filters = { view: "", search: "", dateFrom: "", dateTo: "" };
const word = (value: unknown) => typeof value === "string" ? value : "";

/** The reports of the company that this person may read, and the ones that are made by themselves. */
export function EnterpriseReportsWorkspace({ organizationId, organizationName, organizationLogoUrl, title, members, canCreate, canManage, legacyRecords = [], footer }: { organizationId: string; organizationName: string; organizationLogoUrl?: string | null; title: string; members: Choice[]; canCreate: boolean; canManage: boolean; legacyRecords?: FormerRecord[]; footer?: ReactNode }) {
  const locale = useProfessionalErpLocale();
  const t = workText(locale);
  const endpoint = `/api/enterprise/${organizationId}/reports`;
  const [address, changeAddress] = useAddress();
  const tab: Tab = canManage && address.get("tab") === "SCHEDULED" ? "SCHEDULED" : "REPORTS";
  const [refreshKey, setRefreshKey] = useState(0);
  const [read, setRead] = useState<Extra>({});
  const [preparing, setPreparing] = useState<PreparingReport[]>([]);
  const [options, setOptions] = useState<ReportOptions | null>(null);
  const [views, setViews] = useState<KeptView[]>([]);
  const [viewId, setViewId] = useState("");
  const [start, setStart] = useState<Filters>(NO_FILTERS);
  const [type, setType] = useState("");
  const [creator, setCreator] = useState("");
  const filters = useRef<Filters>(NO_FILTERS);
  const [opened, setOpened] = useState<{ id: string; name: string } | null>(null);
  const [detail, setDetail] = useState<ReportDetail | null>(null);
  const [recordError, setRecordError] = useState("");
  const [asked, setAsked] = useState<Asked | null>(null);
  const [act, setAct] = useState<ProjectAct | null>(null);
  const [message, setMessage] = useState("");
  const [notice, setNotice] = useState("");
  const request = useRef(0);
  useToastMessage(message, "error");
  useToastMessage(notice, "success");
  const today = read.today || readerToday(), timeZone = read.timezone || "Africa/Kinshasa";

  const open = useCallback(async (id: string, name = "", keep = false) => {
    const mine = ++request.current;
    setOpened({ id, name });
    if (!keep) setDetail(null);
    setRecordError("");
    try {
      const body = await professionalRequest<ReportDetail>(`${endpoint}/${encodeURIComponent(id)}`);
      if (mine === request.current) setDetail(body);
      return true;
    } catch { if (mine === request.current) setRecordError(workText(locale)("unavailable")); return false; }
  }, [endpoint, locale]);
  const refresh = useCallback(() => setRefreshKey((value) => value + 1), []);
  const changed = useCallback(() => { refresh(); setOpened((current) => { if (current) void open(current.id, current.name, true); return current; }); }, [open, refresh]);
  const { saving, error: stepError, setError, save } = useHrSaver(changed);
  const send = useWorkSender({ endpoint, locale, revisionOf: (body) => (body.report as ReportRow | undefined)?.revision, onStale: changed });

  const readOptions = useCallback(() => professionalRequest<ReportOptions>(`${endpoint}/options`).then((body) => { setOptions(body); return body; }), [endpoint]);
  useEffect(() => {
    let active = true;
    void readOptions().catch(() => undefined);
    void professionalRequest<{ views: KeptView[] }>(`${endpoint}/views`).then((body) => { if (active) setViews(body.views); }).catch(() => undefined);
    return () => { active = false; };
  }, [endpoint, readOptions]);

  // A report is made while its author does something else: the list says when it is there, on any device.
  const waiting = preparing.some((item) => !item.failed);
  useEffect(() => {
    if (!waiting) return;
    let active = true;
    let polls = 0;
    const timer = setInterval(() => {
      if (document.hidden) return;
      if (++polls > REPORT_GENERATION_MAX_POLLS) { clearInterval(timer); return; }
      void professionalRequest<{ preparing: PreparingReport[] }>(`${endpoint}?part=preparing`).then(({ preparing: now }) => {
        if (!active) return;
        setPreparing((before) => {
          const pending = (items: PreparingReport[]) => items.filter((item) => !item.failed).map((item) => item.id);
          const ready = pending(before).filter((id) => !now.some((item) => item.id === id));
          if (ready.length) { refresh(); setNotice(""); setNotice(workText(locale)("rp.ready")); }
          return now;
        });
      }).catch(() => undefined);
    }, REPORT_GENERATION_POLL_MS);
    return () => { active = false; clearInterval(timer); };
  }, [endpoint, locale, refresh, waiting]);
  const onRead = useCallback((extra: Partial<Extra>) => { if (extra.preparing) { setPreparing(extra.preparing); setRead(extra); } }, []);
  const onSchedules = useCallback((count: number) => setRead((current) => current.programmed === count ? current : { ...current, programmed: count }), []);
  const onFilters = useCallback((now: Filters) => { filters.current = now; }, []);

  // A notification or another module names one report in the address.
  const linked = address.get("report") || (address.get("entityType") === "EnterpriseReport" ? address.get("recordId") : "") || "";
  useEffect(() => { if (ID.test(linked)) void open(linked).then((found) => { if (!found) { setOpened(null); setMessage(""); setMessage(workText(locale)("unavailable")); } }); }, [linked, locale, open]);
  const close = () => { request.current++; setOpened(null); setDetail(null); setError(""); if (linked) changeAddress((params) => ["report", "recordId", "entityType"].forEach((name) => params.delete(name))); };
  // A step taken from the foot of a record closes it first. It is put back under the dialog that follows.
  const over = (then: () => void) => () => { const current = opened, record = detail; then(); setOpened(current); setDetail(record); };

  /** The files are made from the report as it was kept: they say what the screen says. */
  const modelOf = (report: ReportDetail) => buildEnterpriseProfessionalReport({
    locale, organizationName, reference: report.report.reference, title: reportName(locale, report.report), reportType: report.report.reportType, reportTypeLabel: reportKindName(locale, report.report.reportType), generatedAt: report.report.generatedAt,
    generatedByLabel: report.generatedByLabel, periodStart: report.report.periodFrom, periodEnd: report.report.periodTo, currency: report.report.currency, snapshot: report.report.snapshotJson, filters: report.report.filtersJson,
    filterLabels: { departmentId: (locale === "en" && report.filterReferences.department?.labelEn) || report.filterReferences.department?.labelFr || "", supplierId: report.filterReferences.supplier?.label || "", budgetId: report.filterReferences.budget?.label || "" },
  });
  const download = (item: ReportRow, format: "PDF" | "XLSX" | "CSV") => over(() => void save(async () => {
    const report = detail?.report.id === item.id ? detail : await professionalRequest<ReportDetail>(`${endpoint}/${encodeURIComponent(item.id)}`).catch(() => { throw new Error(t("unavailable")); });
    const model = modelOf(report);
    await ({ PDF: downloadProfessionalPdfV2, XLSX: downloadProfessionalXlsx, CSV: downloadProfessionalCsv })[format](model);
  }, t("rp.downloaded"), () => {}));
  const decide = (item: ReportRow, action: "PUBLISH" | "ARCHIVE") => over(() => setAct({
    about: `${reportName(locale, item)} · ${reportScope(locale, item)}`, title: t(`rp.act.${action}`), consequence: t(action === "PUBLISH" && SHOP_MONEY_REPORTS.includes(item.reportType) ? "rp.told.PUBLISH_LIMITED" : `rp.told.${action}`), confirmLabel: t(`rp.act.${action}`), destructive: action === "ARCHIVE", done: t(`rp.done.${action}`),
    write: async () => { await send(item, "/actions", { action }); if (action === "ARCHIVE") close(); },
  }));
  const actionsOf = (item: ReportRow): BusinessContextAction[] => item.actions.map((action) => ({
    id: action, label: t(`rp.act.${action}`), icon: ICONS[action], destructive: action === "ARCHIVE", disabled: saving, onSelect: action === "PUBLISH" || action === "ARCHIVE" ? decide(item, action) : download(item, action),
  }));

  const kinds = openKinds(options);
  const ask = (next: Extract<Asked, { kind: "new" }>) => { const show = () => setAsked(next); if (options) show(); else void readOptions().then(show).catch(() => { setMessage(""); setMessage(t("rp.notRead")); }); };
  const apply = (id: string) => {
    const kept = views.find((entry) => entry.id === id);
    const saved = kept?.filtersJson && typeof kept.filtersJson === "object" ? kept.filtersJson as Record<string, unknown> : {};
    setViewId(kept ? id : ""); setType(kept ? word(saved.type) : ""); setCreator(kept ? word(saved.creator) : "");
    setStart(kept ? { view: word(saved.status), search: word(saved.search), dateFrom: word(saved.dateFrom), dateTo: word(saved.dateTo) } : NO_FILTERS);
  };
  const applied = views.find((entry) => entry.id === viewId);
  const readViews = () => void professionalRequest<{ views: KeptView[] }>(`${endpoint}/views`).then((body) => setViews(body.views)).catch(() => undefined);
  const columns = useMemo<FinanceExportColumn[]>(() => { const say = workText(locale); return [
    { key: "title", labelFr: "Titre", labelEn: "Title", get: (row) => reportName(locale, row as unknown as ReportRow) }, { key: "kind", labelFr: "Rapport", labelEn: "Report", get: (row) => reportKindName(locale, String(row.reportType || "")) },
    { key: "period", labelFr: "Période", labelEn: "Period", get: (row) => reportScope(locale, { ...(row as unknown as ReportRow), currency: null }) }, { key: "currency", labelFr: "Devise", labelEn: "Currency", get: (row) => String(row.currency || "") },
    { key: "status", labelFr: "État", labelEn: "Status", get: (row) => say(row.archivedAt ? "rp.filed" : row.status === "PUBLISHED" ? "rp.published" : "rp.unpublished") },
    { key: "author", labelFr: "Préparé par", labelEn: "Prepared by", get: (row) => String(row.generatedByName || "") }, { key: "date", labelFr: "Préparé le", labelEn: "Prepared on", get: (row) => row.generatedAt ? professionalErpDate(String(row.generatedAt), locale) : "" }, { key: "reference", labelFr: "Référence", labelEn: "Reference", get: (row) => String(row.reference || "") },
  ]; }, [locale]);
  const mayCreate = canCreate && (!options || kinds.length > 0);
  const figures = detail ? reportFigures(detail.report.snapshotJson) : null;
  const nameOf = (item: Pick<ReportRow, "title" | "reportType">) => reportName(locale, item);

  return <ModuleWorkspace density="compact">
    <ModuleHeader compact title={title} primaryAction={mayCreate ? <Button className="min-w-11" aria-label={t("rp.new")} onClick={() => ask({ kind: "new", start: tab === "SCHEDULED" ? { repeat: "MONTHLY" } : undefined })}><Plus aria-hidden="true" /><HeaderActionLabel label={t("rp.new")} /></Button> : undefined} />
    {canManage ? <ProfessionalTabs value={tab} onChange={(id) => changeAddress((search) => { if (id === "REPORTS") search.delete("tab"); else search.set("tab", id); })} label={t("views")}
      items={[{ id: "REPORTS" as const, label: t("rp.reports"), count: read.all }, { id: "SCHEDULED" as const, label: t("rp.programmed"), count: read.programmed }]} /> : null}
    {tab === "SCHEDULED" ? <ReportSchedules endpoint={endpoint} organizationId={organizationId} refreshKey={refreshKey} onRead={onSchedules} onOpenReport={(id) => void open(id)} />
      : <HrRegister<ReportRow, Extra> key={viewId || "list"} kind={{ id: "reports", columns }} endpoint={endpoint} organizationId={organizationId} organizationName={organizationName} refreshKey={refreshKey} title={t("rp.reports")} searchLabel={t("rp.search")}
        onRead={onRead} start={start} onFilters={onFilters} quick={[]} statuses={[{ id: "PUBLISHED", label: t("rp.published") }, { id: "GENERATED", label: t("rp.unpublished") }]} scopes={canManage ? [{ id: "ARCHIVED", label: t("rp.filed") }] : []}
        menu={[{ id: "keep", label: t("rp.keep"), icon: Star, onSelect: () => setAsked({ kind: "keep" }) }, ...(applied ? [{ id: "forget", label: t("rp.forget", { name: applied.name }), icon: X, onSelect: () => void save(() => professionalMutation(`${endpoint}/views/${applied.id}`, {}, "DELETE"), t("rp.forgotten"), () => { apply(""); readViews(); }) }] : [])]}
        narrowed={{
          params: { type, creator },
          chips: CHIPS.map((id) => <FilterChip key={id} active={type === id} onSelect={() => setType(type === id ? "" : id)}>{t(`rp.chip.${id}`)}</FilterChip>),
          applied: [...(type && !(CHIPS as readonly string[]).includes(type) ? [{ key: "type", label: reportKindName(locale, type), onRemove: () => setType("") }] : []), ...(creator ? [{ key: "creator", label: members.find((entry) => entry.id === creator)?.label || t("rp.someone"), onRemove: () => setCreator("") }] : [])],
          fields: <>
            {views.length ? <Field label={t("rp.keptFilters")} help=""><NativeSelect value={viewId} onChange={apply} items={[{ id: "", label: t("rp.noneKept") }, ...views.map((entry) => ({ id: entry.id, label: entry.name }))]} /></Field> : null}
            <Field label={t("rp.which")} help=""><NativeSelect value={type} onChange={setType} items={[{ id: "", label: t("rp.allKinds") }, ...[...REPORT_KINDS, ...OTHER_KINDS].map((id) => ({ id, label: reportKindName(locale, id) }))]} /></Field>
            {canManage ? <Field label={t("rp.preparedBy")} help=""><NativeSelect value={creator} onChange={setCreator} items={[{ id: "", label: t("everyone") }, ...members]} /></Field> : null}
          </>,
        }}
        before={preparing.length ? <BusinessList ariaLabel={t("rp.beingMade")}>{preparing.map((item) => <BusinessListItem key={item.id} title={nameOf(item)} status={<StatusBadge tone={item.failed ? "danger" : "info"}>{t(item.failed ? "rp.notMade" : "rp.preparing")}</StatusBadge>}
          meta={reportScope(locale, item)} description={item.failed ? failureWords(locale, item.failure) : t("rp.soon")}
          actions={item.failed && mayCreate ? <Button type="button" variant="outline" onClick={() => ask({ kind: "new", start: item.input || { reportType: item.reportType }, failure: item.failure })}><RotateCcw aria-hidden="true" />{t("rp.askAgain")}</Button> : undefined} />)}</BusinessList> : null}
        empty={{ title: t("rp.none"), description: t(mayCreate ? "rp.noneHelp" : "rp.noneRead") }}
        item={(item) => <BusinessListItem key={item.id} title={nameOf(item)} status={<ReportStanding report={item} locale={locale} />} meta={reportScope(locale, item)} description={[item.generatedByName, dayWords(locale, item.generatedAt, today, timeZone)].filter(Boolean).join(" · ")}
          onOpen={() => void open(item.id, nameOf(item))} openLabel={t("open", { name: nameOf(item) })} actions={<ContextActions label={t("actionsFor", { name: nameOf(item) })} actions={actionsOf(item)} />} />} />}
    <FormerRecords records={legacyRecords} locale={locale} />
    {footer}

    <FinanceRecordDialog open={Boolean(opened) && !asked && !act} wide locale={locale} title={detail ? nameOf(detail.report) : opened?.name || t("rp.one")} description={detail ? [nameOf(detail.report) === reportKindName(locale, detail.report.reportType) ? "" : reportKindName(locale, detail.report.reportType), reportScope(locale, detail.report)].filter(Boolean).join(" · ") : undefined}
      actions={detail ? actionsOf(detail.report) : []} next="PDF" busy={saving} error={recordError || stepError} onClose={close}>
      {!detail ? recordError ? null : <ProfessionalLoading /> : <>
        <ReportStanding report={detail.report} locale={locale} inRecord />
        {figures && isReportKind(detail.report.reportType) ? <ReportBody key={detail.report.id} detail={detail} figures={figures} timeZone={timeZone} /> : <><ProfessionalReportView model={modelOf(detail)} locale={locale} logoUrl={organizationLogoUrl} showExports={false} /><ReportSource detail={detail} timeZone={timeZone} /></>}
        {detail.report.description ? <RecordWords title={t("description")}>{detail.report.description}</RecordWords> : null}
        <RecordHistory key={`${detail.report.id}:${detail.report.revision}`} endpoint={`${endpoint}/${detail.report.id}?part=history`} {...workHistory(locale)} />
      </>}
    </FinanceRecordDialog>
    <ProjectActDialog organizationId={organizationId} act={act} onClose={() => setAct(null)} onChanged={changed} />
    {asked?.kind === "new" && kinds.length ? <NewReportForm endpoint={endpoint} options={options || NO_OPTIONS} today={today} timeZone={timeZone} canRepeat={canManage} emailReady={Boolean(options?.emailReady)} start={asked.start} failure={asked.failure} onClose={() => setAsked(null)} onChanged={refresh} /> : null}
    {asked?.kind === "keep" ? <KeepFiltersForm endpoint={endpoint} kind={type} filters={Object.fromEntries(Object.entries({ type, creator, status: filters.current.view, search: filters.current.search, dateFrom: filters.current.dateFrom, dateTo: filters.current.dateTo }).filter(([, value]) => value))} canShare={canManage} onClose={() => setAsked(null)} onChanged={readViews} /> : null}
  </ModuleWorkspace>;
}
