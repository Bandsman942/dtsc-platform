"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Ban, CalendarX2, CheckCircle2, Pencil, Plus, Undo2, XCircle } from "lucide-react";
import { HeaderActionLabel } from "@/components/enterprise/professional/finance-register";
import { hrText } from "@/components/enterprise/professional/hr-parts";
import { useProfessionalErpLocale } from "@/components/enterprise/professional/professional-erp-i18n";
import { ProfessionalError, ProfessionalHelp, ProfessionalTabs, professionalRequest } from "@/components/enterprise/professional/professional-erp-ui";
import { useAddress, useAddressedRecord } from "@/components/enterprise/professional/register-parts";
import { ClockCloseForm, LeaveForm, PresenceForm, ScheduleForm, SheetForm, TimeActDialog, type TimeAct } from "@/components/enterprise/professional/time-forms";
import { NO_TIME_LOOKUPS, type Clock, type Leave, type Presence, type Schedule, type Sheet, type TimeLookups } from "@/components/enterprise/professional/time-parts";
import { LeaveView, PresenceView, ScheduleView, SheetView, TimeRecordDialog, type TimeRecord } from "@/components/enterprise/professional/time-views";
import { Button } from "@/components/ui/button";
import { useToastMessage } from "@/components/ui/use-toast-message";
import type { BusinessContextAction } from "@/components/workspace/context-actions";
import { ModuleHeader, ModuleWorkspace } from "@/components/workspace/module-workspace";
import type { EnterpriseModuleDefinition } from "@/lib/enterprise/module-registry";

const TABS = ["LEAVE", "TIMESHEETS", "ATTENDANCE", "SCHEDULES"] as const;
type Tab = (typeof TABS)[number];
const MY_HR = "/enterprise-modules/my-hr";
type Form = { kind: "leave" } | { kind: "sheet"; resend?: Sheet } | { kind: "presence"; correcting?: Presence } | { kind: "schedule" } | { kind: "clock"; clock: Clock };

/** Leave, timesheets, attendance and schedules: four views of one module, one list read at a time and one dialog at a time. */
export function EnterpriseTimeAttendanceWorkspace({ organizationId, organizationName, definition }: { organizationId: string; organizationName: string; definition: EnterpriseModuleDefinition }) {
  const locale = useProfessionalErpLocale();
  const t = hrText(locale);
  const router = useRouter();
  const [address, changeAddress] = useAddress();
  const asked = address.get("tab");
  const tab: Tab = TABS.includes(asked as Tab) ? asked as Tab : "LEAVE";
  const [refreshKey, setRefreshKey] = useState(0);
  const [lookups, setLookups] = useState<TimeLookups>(NO_TIME_LOOKUPS);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [record, setRecord] = useState<TimeRecord | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [act, setAct] = useState<TimeAct | null>(null);
  useToastMessage(message, "error");
  const refresh = useCallback(() => setRefreshKey((value) => value + 1), []);
  const base = `/api/enterprise/${organizationId}`;
  const routes = { leaves: `${base}/leave-requests`, sheets: `${base}/timesheets`, schedules: `${base}/work-schedules` };

  useEffect(() => {
    let active = true;
    void professionalRequest<Partial<TimeLookups>>(`${base}/hr-payroll-lookups?module=TIME_ATTENDANCE`)
      .then((body) => { if (active) { setLookups({ ...NO_TIME_LOOKUPS, ...body }); setError(""); } })
      .catch((issue) => { if (active) setError(issue instanceof Error ? issue.message : hrText(locale)("time.selectorsUnavailable")); });
    return () => { active = false; };
  }, [base, locale, refreshKey]);
  // The personal space used to be a tab of this module. Its links keep working.
  useEffect(() => { if (asked === "SELF_SERVICE") router.replace(MY_HR); }, [asked, router]);
  // #878: a legacy sector activity sends here to declare real time worked, once the server has said this person can.
  const declares = address.get("activityAction") === "DECLARE_TIME_WORKED";
  useEffect(() => {
    if (!declares || !lookups.canSubmit) return;
    changeAddress((params) => { params.delete("activityAction"); params.set("tab", "TIMESHEETS"); });
    setForm({ kind: "sheet" });
  }, [changeAddress, declares, lookups.canSubmit]);

  const unavailable = () => { setMessage(""); setMessage(t("common.recordUnavailable")); };
  const show = (next: TimeRecord, view: Tab) => { setRecord(next); if (tab !== view) changeAddress((params) => params.set("tab", view)); };
  const forgetLeave = useAddressedRecord<Leave>({ param: "leave", entityType: "EnterpriseLeaveRequest", endpoint: routes.leaves, onMissing: unavailable, onFound: (item) => show({ kind: "leave", item }, "LEAVE") });
  const forgetSheet = useAddressedRecord<Sheet>({ param: "timesheet", entityType: "EnterpriseTimesheet", endpoint: routes.sheets, onMissing: unavailable, onFound: (item) => show({ kind: "sheet", item }, "TIMESHEETS") });
  const closeRecord = () => { setRecord(null); forgetLeave(); forgetSheet(); };
  const openTab = (next: Tab) => changeAddress((params) => { ["leave", "timesheet", "recordId", "entityType", "source"].forEach((name) => params.delete(name)); if (next === "LEAVE") params.delete("tab"); else params.set("tab", next); });

  const decide = (target: { leave: Leave } | { sheet: Sheet }): BusinessContextAction[] => [
    { id: "approve", label: t("people.approve"), icon: CheckCircle2, onSelect: () => setAct({ kind: "APPROVE", ...target }) },
    { id: "reject", label: t("people.refuse"), icon: XCircle, destructive: true, onSelect: () => setAct({ kind: "REJECT", ...target }) },
  ];
  const leaveActions = (leave: Leave): BusinessContextAction[] => [
    ...(leave.canDecide ? decide({ leave }) : []),
    ...(leave.canCancel ? [{ id: "cancel", label: t("tm.act.cancelLeave"), icon: Ban, destructive: true, onSelect: () => setAct({ kind: "CANCEL", leave }) }] : []),
  ];
  const sheetActions = (sheet: Sheet): BusinessContextAction[] => [
    ...(sheet.canDecide ? decide({ sheet }) : []),
    ...(sheet.canResend ? [{ id: "resend", label: t("tm.sheet.correct"), icon: Pencil, onSelect: () => setForm({ kind: "sheet", resend: sheet }) }] : []),
    ...(sheet.canWithdraw ? [{ id: "withdraw", label: t("tm.act.withdraw"), icon: Undo2, onSelect: () => setAct({ kind: "WITHDRAW", sheet }) }] : []),
  ];
  const presenceActions = (presence: Presence): BusinessContextAction[] => presence.canCorrect ? [{ id: "correct", label: t("tm.presence.correct"), icon: Pencil, onSelect: () => setForm({ kind: "presence", correcting: presence }) }] : [];
  const clockActions = (clock: Clock): BusinessContextAction[] => clock.stoppedAt ? [] : [{ id: "close", label: t("tm.clock.close"), icon: CalendarX2, onSelect: () => setForm({ kind: "clock", clock }) }];
  const scheduleActions = (schedule: Schedule): BusinessContextAction[] => lookups.canWrite && schedule.status === "ACTIVE" ? [{ id: "end", label: t("tm.schedule.end"), icon: CalendarX2, onSelect: () => setAct({ kind: "END", schedule }) }] : [];
  const recordActions = !record ? [] : record.kind === "leave" ? leaveActions(record.item) : record.kind === "sheet" ? sheetActions(record.item) : record.kind === "presence" ? presenceActions(record.item) : record.kind === "clock" ? clockActions(record.item) : scheduleActions(record.item);
  const next = ["approve", "resend"].find((id) => recordActions.some((action) => action.id === id));

  const clocks = address.get("source") === "CLOCKS";
  const primary = tab === "LEAVE" ? lookups.canSubmit && { label: t("time.requestLeave"), start: () => setForm({ kind: "leave" }) }
    : tab === "TIMESHEETS" ? lookups.canSubmit && { label: t("time.declareTime"), start: () => setForm({ kind: "sheet" }) }
      : tab === "ATTENDANCE" ? lookups.canWrite && !clocks && { label: t("tm.presence.add"), start: () => setForm({ kind: "presence" }) }
        : lookups.canWrite && { label: t("tm.schedule.add"), start: () => setForm({ kind: "schedule" }) };
  const view = { organizationId, organizationName, refreshKey };
  const close = () => setForm(null);
  return <ModuleWorkspace density="compact">
    <ModuleHeader compact title={locale === "en" ? definition.labelEn : definition.labelFr} primaryAction={primary ? <Button className="min-w-11" aria-label={primary.label} onClick={primary.start}><Plus aria-hidden="true" /><HeaderActionLabel label={primary.label} /></Button> : undefined} />
    <ProfessionalTabs value={tab} onChange={openTab} items={[{ id: "LEAVE", label: t("time.leavesTab") }, { id: "TIMESHEETS", label: t("time.timesheetsTab") }, { id: "ATTENDANCE", label: t("tm.presenceTab") }, { id: "SCHEDULES", label: t("tm.schedulesTab") }]} label={t("tm.views")} />
    {error ? <ProfessionalError message={error} /> : null}
    {tab === "LEAVE" ? <LeaveView {...view} onOpen={(item) => setRecord({ kind: "leave", item })} actionsFor={leaveActions} /> : null}
    {tab === "TIMESHEETS" ? <SheetView {...view} onOpen={(item) => setRecord({ kind: "sheet", item })} actionsFor={sheetActions} /> : null}
    {tab === "ATTENDANCE" ? <PresenceView {...view} lookups={lookups} clocks={clocks} onClocks={(on) => changeAddress((params) => { if (on) params.set("source", "CLOCKS"); else params.delete("source"); })} onOpen={(item) => setRecord({ kind: "presence", item })} actionsFor={presenceActions} onOpenClock={(item) => setRecord({ kind: "clock", item })} clockActions={clockActions} /> : null}
    {tab === "SCHEDULES" ? <ScheduleView {...view} onOpen={(item) => setRecord({ kind: "schedule", item })} actionsFor={scheduleActions} /> : null}
    <p className="text-meta text-dtsc-muted">{t("tm.myHrHint")} <Link href={MY_HR} className="font-semibold text-dtsc-blue underline-offset-4 hover:underline">{t("tm.myHr")}</Link></p>
    <ProfessionalHelp moduleCode="TIME_ATTENDANCE" />

    <TimeRecordDialog record={record} lookups={lookups} actions={recordActions} next={next} onClose={closeRecord} />
    <TimeActDialog base={routes} act={act} onClose={() => setAct(null)} onChanged={refresh} />
    {form?.kind === "leave" ? <LeaveForm endpoint={routes.leaves} lookups={lookups} onClose={close} onChanged={refresh} /> : null}
    {form?.kind === "sheet" ? <SheetForm endpoint={routes.sheets} lookups={lookups} resend={form.resend} onClose={close} onChanged={refresh} /> : null}
    {form?.kind === "presence" ? <PresenceForm organizationId={organizationId} lookups={lookups} correcting={form.correcting} onClose={close} onChanged={refresh} /> : null}
    {form?.kind === "schedule" ? <ScheduleForm organizationId={organizationId} lookups={lookups} onClose={close} onChanged={refresh} /> : null}
    {form?.kind === "clock" ? <ClockCloseForm endpoint={`${base}/work-clock-sessions/${form.clock.id}/close`} clock={form.clock} onClose={close} onChanged={refresh} /> : null}
  </ModuleWorkspace>;
}
