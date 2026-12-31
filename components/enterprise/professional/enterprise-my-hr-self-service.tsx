"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Ban, CalendarPlus, ChevronRight, Download, Pencil, Play, Plus, Square, Undo2 } from "lucide-react";
import { useHrSaver } from "@/components/enterprise/professional/hr-contracts-view";
import { hrText, type HrApprover } from "@/components/enterprise/professional/hr-parts";
import { professionalErpDate, professionalErpEnumLabel, professionalErpMoney, useProfessionalErpLocale } from "@/components/enterprise/professional/professional-erp-i18n";
import { ProfessionalError, ProfessionalLoading, professionalMutation, professionalRequest } from "@/components/enterprise/professional/professional-erp-ui";
import { RegisterPager, RegisterStanding, replaceAddress } from "@/components/enterprise/professional/register-parts";
import { ClockCloseForm, LeaveForm, SheetForm, TimeActDialog, type TimeAct } from "@/components/enterprise/professional/time-forms";
import { clockLength, dayAndHour, dayRange, leaveLength, minutesText, NO_TIME_LOOKUPS, RequestStanding, type Clock, type Leave, type Sheet } from "@/components/enterprise/professional/time-parts";
import { TimeRecordDialog } from "@/components/enterprise/professional/time-views";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { BusinessList, BusinessListItem } from "@/components/workspace/business-list";
import type { BusinessContextAction } from "@/components/workspace/context-actions";
import { StatusBadge } from "@/components/workspace/status-badge";
import { clockIsForgotten } from "@/lib/enterprise/hr-payroll/work-clock";

type Payslip = {
  id: string; payslipNumber: string; generatedAt: string | null; currency: string; netAmount: string;
  payrollItem: { payrollRun: { payrollPeriod: { name: string; periodStart: string; periodEnd: string; payDate: string | null } } };
};
type Session = Omit<Clock, "employee">;
type Equipment = { id: string; assignedAt: string; expectedReturnAt: string | null; late: boolean; asset: { code: string; name: string; serialNumber: string | null } };
type Pagination = { page: number; pages: number; total: number };
type SelfData = {
  linked: boolean; payrollEnabled: boolean; timeEnabled: boolean; canClock: boolean; canSubmitReport: boolean; canRequestLeave: boolean;
  payslips: Payslip[]; timesheets: Sheet[]; equipment?: Equipment[]; clockSessions: Session[]; leaves: Leave[]; activeClockSession?: Session | null; namedLeave?: Leave | null; namedReport?: Sheet | null;
  payslipsPagination?: Pagination; reportsPagination?: Pagination; clockSessionsPagination?: Pagination; leavesPagination?: Pagination;
};
export type SelfHrRelatedModule = { code: "TIME_ATTENDANCE" | "HUMAN_RESOURCES" | "PAYROLL_OPERATIONS"; href: string; label: string };
type Pages = { page: number; reportPage: number; clockPage: number; leavePage: number };
type Named = { leave: string; report: string };

/** What a person does for themselves: clock in, ask for leave, declare a day, read a payslip. In that order: the first is done every day. */
export function EnterpriseMyHrSelfService({ organizationId, relatedModules = [] }: { organizationId: string; relatedModules?: SelfHrRelatedModule[] }) {
  const locale = useProfessionalErpLocale();
  const t = hrText(locale);
  const [data, setData] = useState<SelfData | null>(null);
  const [error, setError] = useState("");
  const [pages, setPages] = useState<Pages>({ page: 1, reportPage: 1, clockPage: 1, leavePage: 1 });
  const [named] = useState<Named>(() => { const params = typeof window === "undefined" ? new URLSearchParams() : new URLSearchParams(window.location.search); return { leave: params.get("leave") || "", report: params.get("report") || "" }; });
  const [refreshKey, setRefreshKey] = useState(0);
  const [approvers, setApprovers] = useState<HrApprover[]>([]);
  const [leave, setLeave] = useState<Leave | null>(null);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [form, setForm] = useState<{ kind: "leave" } | { kind: "sheet"; resend?: Sheet } | { kind: "clock"; clock: Session } | null>(null);
  const [act, setAct] = useState<TimeAct | null>(null);
  const refresh = useCallback(() => setRefreshKey((value) => value + 1), []);
  const base = `/api/enterprise/${organizationId}/my-hr`;
  const routes = { leaves: `${base}/leaves`, sheets: `${base}/reports` };

  useEffect(() => {
    let active = true;
    const query = new URLSearchParams({ ...Object.fromEntries(Object.entries(pages).map(([key, value]) => [key, String(value)])), pageSize: "10", ...(named.leave ? { leave: named.leave } : {}), ...(named.report ? { report: named.report } : {}) });
    void professionalRequest<SelfData>(`${base}?${query}`)
      .then((body) => { if (active) { setData(body); setError(""); } })
      .catch((issue) => { if (active) setError(issue instanceof Error ? issue.message : hrText(locale)("my.unavailable")); });
    return () => { active = false; };
  }, [base, locale, named, pages, refreshKey]);
  // The record a notice names opens once; closing it clears the address.
  const [opened, setOpened] = useState(false);
  useEffect(() => {
    if (opened || !data) return;
    if (data.namedLeave) setLeave(data.namedLeave); else if (data.namedReport) setSheet(data.namedReport);
    // The section a notice names is only there once it has been read.
    else if (window.location.hash) document.getElementById(window.location.hash.slice(1))?.scrollIntoView();
    setOpened(true);
  }, [data, opened]);
  const closeRecord = () => { setLeave(null); setSheet(null); replaceAddress((params) => { params.delete("leave"); params.delete("report"); }); };

  const asks = Boolean(data?.canRequestLeave || data?.canSubmitReport);
  useEffect(() => {
    if (!asks) return;
    let active = true;
    void professionalRequest<{ approvers?: HrApprover[] }>(`${base}/approvers`).then((body) => { if (active) setApprovers(body.approvers || []); }).catch(() => { if (active) setApprovers([]); });
    return () => { active = false; };
  }, [asks, base]);

  if (!data) return error ? <ProfessionalError message={error} /> : <ProfessionalLoading />;
  if (!data.linked) return <p className="rounded-control bg-dtsc-warning-soft px-3 py-2 text-body text-dtsc-warning">{t("my.notLinked")}</p>;

  const turn = (key: keyof Pages) => (next: number) => setPages((current) => ({ ...current, [key]: next }));
  const leaveActions = (item: Leave): BusinessContextAction[] => item.canCancel ? [{ id: "cancel", label: t("tm.act.cancelLeave"), icon: Ban, destructive: true, onSelect: () => setAct({ kind: "CANCEL", leave: item }) }] : [];
  const sheetActions = (item: Sheet): BusinessContextAction[] => [
    ...(["REJECTED", "CANCELLED"].includes(item.status) ? [{ id: "resend", label: t("tm.sheet.correct"), icon: Pencil, onSelect: () => setForm({ kind: "sheet", resend: item }) }] : []),
    ...(item.status === "SUBMITTED" ? [{ id: "withdraw", label: t("tm.act.withdraw"), icon: Undo2, onSelect: () => setAct({ kind: "WITHDRAW", sheet: item }) }] : []),
  ];
  const lookups = { ...NO_TIME_LOOKUPS, approvers, canSubmit: true };
  const record = leave ? { kind: "leave" as const, item: { ...leave, employee: selfNamed(t("tm.myLeave")) } } : sheet ? { kind: "sheet" as const, item: { ...sheet, employee: selfNamed(t("tm.myDay")) } } : null;
  const recordActions = leave ? leaveActions(leave) : sheet ? sheetActions(sheet) : [];
  return <div className="grid min-w-0 gap-8">
    {error ? <ProfessionalError message={error} /> : null}
    {data.canClock ? <ClockPanel key={data.activeClockSession?.id || "idle"} endpoint={`${base}/clock`} clock={data.activeClockSession || null} onForgotten={(clock) => setForm({ kind: "clock", clock })} onChanged={refresh}>
      <SelfClocks sessions={data.clockSessions} pagination={data.clockSessionsPagination} onPage={turn("clockPage")} />
    </ClockPanel> : null}

    {data.canRequestLeave ? <SelfSection id="my-hr-leaves" title={t("my.leaves")} action={<Button variant="outline" onClick={() => setForm({ kind: "leave" })}><CalendarPlus aria-hidden="true" />{t("time.requestLeave")}</Button>} pagination={data.leavesPagination} onPage={turn("leavePage")} empty={data.leaves.length ? "" : t("my.noLeave")}>
      <BusinessList ariaLabel={t("my.leaves")}>{data.leaves.map((item) => <BusinessListItem key={item.id} title={dayRange(locale, item.startDate, item.endDate)} status={<RequestStanding record={item} locale={locale} />} meta={`${professionalErpEnumLabel(locale, "leaveType", item.leaveType)} · ${leaveLength(item, locale)}`}
        description={item.status === "REJECTED" ? t("tm.refusedShort", { reason: item.decisionComment || t("hr.noReasonGiven") }) : undefined} onOpen={() => setLeave(item)} openLabel={t("my.openLeave", { date: professionalErpDate(item.startDate, locale) })} />)}</BusinessList>
    </SelfSection> : null}

    {data.canSubmitReport ? <SelfSection id="my-hr-reports" title={t("my.days")} action={<Button variant="outline" onClick={() => setForm({ kind: "sheet" })}><Plus aria-hidden="true" />{t("my.declareDay")}</Button>} pagination={data.reportsPagination} onPage={turn("reportPage")} empty={data.timesheets.length ? "" : t("my.noDay")}>
      <BusinessList ariaLabel={t("my.days")}>{data.timesheets.map((item) => <BusinessListItem key={item.id} title={dayRange(locale, item.periodStart, item.periodEnd)} status={<RegisterStanding amount={minutesText(locale, item.totalDeclaredMinutes)}><RequestStanding record={item} locale={locale} /></RegisterStanding>} meta={item.entries[0]?.serviceDescription || item.reference}
        description={item.status === "REJECTED" ? t("tm.refusedShort", { reason: item.rejectionComment || t("hr.noReasonGiven") }) : undefined} onOpen={() => setSheet(item)} openLabel={t("my.openDay", { date: professionalErpDate(item.periodStart, locale) })} />)}</BusinessList>
    </SelfSection> : null}

    {data.payrollEnabled ? <SelfSection id="my-hr-payslips" title={t("my.payslips")} pagination={data.payslipsPagination} onPage={turn("page")} empty={data.payslips.length ? "" : t("my.noPayslip")}>
      <ul className="divide-y divide-dtsc-border border-y border-dtsc-border">{data.payslips.map((payslip) => { const period = payslip.payrollItem.payrollRun.payrollPeriod; return <li key={payslip.id} className="flex min-w-0 items-center justify-between gap-x-3 py-2">
        <div className="min-w-0"><p className="text-body font-semibold text-dtsc-ink [overflow-wrap:anywhere]">{period.name}</p><p className="text-meta text-dtsc-muted [overflow-wrap:anywhere]">{[payslip.payslipNumber, period.payDate ? t("pr.payOn", { date: professionalErpDate(period.payDate, locale) }) : ""].filter(Boolean).join(" · ")}</p></div>
        <span className="ml-auto flex shrink-0 items-center gap-1"><span className="text-body font-semibold tabular-nums text-dtsc-ink">{professionalErpMoney(payslip.netAmount, payslip.currency, locale)}</span>
          <a href={`${base}/payslips/${payslip.id}/pdf?lang=${locale}`} aria-label={t("my.download", { name: period.name })} title={t("my.download", { name: period.name })} className="grid size-11 place-items-center rounded-control text-dtsc-blue hover:bg-dtsc-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus"><Download className="size-5" aria-hidden="true" /></a></span>
      </li>; })}</ul>
      <p className="mt-2 text-meta text-dtsc-muted">{t("my.payslipHelp")}</p>
    </SelfSection> : null}

    {data.equipment?.length ? <SelfSection id="my-hr-equipment" title={t("my.equipment")} onPage={() => {}} empty="">
      <BusinessList ariaLabel={t("my.equipment")}>{data.equipment.map((item) => <BusinessListItem key={item.id} title={item.asset.name} status={item.late ? <StatusBadge tone="danger">{t("as.returnLate")}</StatusBadge> : undefined}
        meta={[t("my.equipmentSince", { date: professionalErpDate(item.assignedAt, locale) }), item.expectedReturnAt ? t("my.equipmentBack", { date: professionalErpDate(item.expectedReturnAt, locale) }) : ""].filter(Boolean).join(" · ")} description={[item.asset.code, item.asset.serialNumber].filter(Boolean).join(" · ")} />)}</BusinessList>
    </SelfSection> : null}

    {relatedModules.length ? <nav aria-label={t("my.related")} className="flex min-w-0 flex-wrap items-center gap-x-5 gap-y-1 text-meta text-dtsc-muted"><span>{t("my.related")}</span>{relatedModules.map((module) => <Link key={module.code} href={module.href} className="inline-flex min-h-11 items-center font-semibold text-dtsc-blue underline-offset-4 hover:underline">{module.label}</Link>)}</nav> : null}

    <TimeRecordDialog record={record} lookups={lookups} actions={recordActions} next={recordActions.some((action) => action.id === "resend") ? "resend" : undefined} onClose={closeRecord} />
    <TimeActDialog base={routes} act={act} personal onClose={() => setAct(null)} onChanged={refresh} />
    {form?.kind === "leave" ? <LeaveForm self endpoint={routes.leaves} lookups={lookups} onClose={() => setForm(null)} onChanged={refresh} /> : null}
    {form?.kind === "sheet" ? <SheetForm self endpoint={routes.sheets} lookups={lookups} resend={form.resend} onClose={() => setForm(null)} onChanged={refresh} /> : null}
    {form?.kind === "clock" ? <ClockCloseForm endpoint={`${base}/clock/${form.clock.id}/close`} clock={form.clock} onClose={() => setForm(null)} onChanged={refresh} /> : null}
  </div>;
}
/** The dialog names a person; here it is always the same one, so it names the record instead. */
const selfNamed = (displayName: string) => ({ id: "", employeeNumber: "", displayName });

function SelfSection({ id, title, action, pagination, onPage, empty, children }: { id: string; title: string; action?: ReactNode; pagination?: Pagination; onPage: (page: number) => void; empty: string; children: ReactNode }) {
  return <section id={id} aria-label={title} className="grid min-w-0 scroll-mt-24 gap-2">
    <div className="flex min-w-0 flex-wrap items-center justify-between gap-2"><h2 className="text-heading text-dtsc-ink">{title}</h2>{action}</div>
    {empty ? <p className="text-body text-dtsc-muted">{empty}</p> : children}
    <RegisterPager page={pagination?.page || 1} pageCount={pagination?.pages || 1} onPage={onPage} />
  </section>;
}

/** The clock of the day: one state and one button. A clock left running since yesterday says so, and asks when the person left. */
function ClockPanel({ endpoint, clock, onForgotten, onChanged, children }: { endpoint: string; clock: Session | null; onForgotten: (clock: Session) => void; onChanged: () => void; children: ReactNode }) {
  const locale = useProfessionalErpLocale();
  const t = hrText(locale);
  const { saving, save } = useHrSaver(onChanged);
  const [now] = useState(() => Date.now());
  const [workSummary, setWorkSummary] = useState("");
  const forgotten = clock ? clockIsForgotten(clock, now) : false;
  const send = (action: "START" | "STOP") => void save(() => professionalMutation(endpoint, { action, workSummary: action === "STOP" ? workSummary.trim() || null : null }), t(action === "START" ? "my.clockStarted" : "my.clockStopped"), () => setWorkSummary(""));
  return <section id="my-hr-clock" aria-label={t("my.clock")} className="grid min-w-0 scroll-mt-24 gap-3 rounded-group border border-dtsc-border bg-dtsc-surface p-4">
    <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
      <div className="min-w-0"><h2 className="text-heading text-dtsc-ink">{t("my.clock")}</h2><p className="text-meta text-dtsc-muted">{clock ? t("tm.clock.startedAt", { value: dayAndHour(locale, clock.startedAt) }) : t("my.clockIdle")}</p></div>
      {!clock ? <Button disabled={saving} onClick={() => send("START")}><Play aria-hidden="true" />{t("my.clockStart")}</Button>
        : forgotten ? <Button disabled={saving} onClick={() => onForgotten(clock)}><Pencil aria-hidden="true" />{t("my.clockForgot")}</Button>
          : <Button disabled={saving} onClick={() => send("STOP")}><Square aria-hidden="true" />{t("my.clockStop")}</Button>}
    </div>
    {forgotten ? <p className="rounded-control bg-dtsc-warning-soft px-3 py-2 text-body text-dtsc-warning">{t("my.clockForgottenHelp")}</p>
      : clock ? <Input value={workSummary} onChange={(event) => setWorkSummary(event.target.value)} aria-label={t("my.clockSummary")} placeholder={t("my.clockSummary")} maxLength={2000} /> : null}
    {children}
  </section>;
}

function SelfClocks({ sessions, pagination, onPage }: { sessions: Session[]; pagination?: Pagination; onPage: (page: number) => void }) {
  const locale = useProfessionalErpLocale();
  const t = hrText(locale);
  if (!sessions.length) return null;
  return <details className="group min-w-0">
    <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-control text-body font-semibold text-dtsc-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus [&::-webkit-details-marker]:hidden"><ChevronRight className="size-4 shrink-0 transition-transform group-open:rotate-90" aria-hidden="true" />{t("my.clockHistory")}</summary>
    <ul className="divide-y divide-dtsc-border">{sessions.map((entry) => <li key={entry.id} className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2">
      <div className="min-w-0"><p className="text-body text-dtsc-ink">{dayAndHour(locale, entry.startedAt)}{entry.stoppedAt ? ` → ${dayAndHour(locale, entry.stoppedAt)}` : ""}</p>{entry.workSummary ? <p className="text-meta text-dtsc-muted [overflow-wrap:anywhere]">{entry.workSummary}</p> : null}</div>
      {entry.stoppedAt ? <span className="text-body tabular-nums text-dtsc-ink">{clockLength(locale, entry)}</span> : <StatusBadge tone="info">{t("tm.clockRunning")}</StatusBadge>}
    </li>)}</ul>
    <RegisterPager page={pagination?.page || 1} pageCount={pagination?.pages || 1} onPage={onPage} />
  </details>;
}
