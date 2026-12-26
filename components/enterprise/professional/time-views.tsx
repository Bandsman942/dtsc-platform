"use client";

import { useState, type ReactNode } from "react";
import { FinanceRecordDialog } from "@/components/enterprise/professional/finance-register";
import { hrName, hrText, isAhead } from "@/components/enterprise/professional/hr-parts";
import { HrRegister } from "@/components/enterprise/professional/hr-register";
import { professionalErpDate, professionalErpEnumLabel, professionalHrCodeLabel, useProfessionalErpLocale } from "@/components/enterprise/professional/professional-erp-i18n";
import { RecordFacts, RegisterStanding } from "@/components/enterprise/professional/register-parts";
import { approverName, clockLength, ClockStanding, clockTime, dayAndHour, dayRange, DecisionNote, hourAt, leaveLength, minutesText, PRESENCE_STATUSES, presenceLabel, PresenceStanding, REQUEST_STATUSES, RequestStanding, weekday, type Clock, type Leave, type Presence, type Schedule, type Sheet, type TimeLookups } from "@/components/enterprise/professional/time-parts";
import { BusinessListItem } from "@/components/workspace/business-list";
import { ContextActions, type BusinessContextAction } from "@/components/workspace/context-actions";
import { StatusBadge } from "@/components/workspace/status-badge";
import { ViewSwitch } from "@/components/workspace/view-switch";

type View<T> = { organizationId: string; organizationName: string; refreshKey: number; onOpen: (record: T) => void; actionsFor: (record: T) => BusinessContextAction[] };
const more = (label: string, actions: BusinessContextAction[]) => actions.length ? <ContextActions label={label} actions={actions} /> : undefined;

export function LeaveView({ organizationId, organizationName, refreshKey, onOpen, actionsFor }: View<Leave>) {
  const locale = useProfessionalErpLocale();
  const t = hrText(locale);
  return <HrRegister<Leave> kind="leave" endpoint={`/api/enterprise/${organizationId}/leave-requests`} organizationId={organizationId} organizationName={organizationName} refreshKey={refreshKey}
    title={t("time.leaveSection")} searchLabel={t("tm.searchRequest")} scopes={[{ id: "TO_DECIDE", label: t("hr.view.toDecide") }, { id: "AWAY", label: t("tm.view.away") }]}
    statuses={REQUEST_STATUSES.map((id) => ({ id, label: professionalErpEnumLabel(locale, "timeStatus", id) }))} quick={["TO_DECIDE", "AWAY", "SUBMITTED"]}
    empty={{ title: t("time.noLeave"), description: t("tm.leave.none") }}
    item={(leave) => <BusinessListItem key={leave.id} title={leave.employee?.displayName || leave.reference} status={<RequestStanding record={leave} locale={locale} />}
      meta={`${dayRange(locale, leave.startDate, leave.endDate)} · ${leaveLength(leave, locale)}`} description={`${professionalErpEnumLabel(locale, "leaveType", leave.leaveType)} · ${leave.reference}`}
      onOpen={() => onOpen(leave)} openLabel={t("tm.openLeave", { name: leave.employee?.displayName || "" })} actions={more(t("tm.actionsFor", { name: leave.employee?.displayName || leave.reference }), actionsFor(leave))} />} />;
}

export function SheetView({ organizationId, organizationName, refreshKey, onOpen, actionsFor }: View<Sheet>) {
  const locale = useProfessionalErpLocale();
  const t = hrText(locale);
  return <HrRegister<Sheet> kind="timesheets" endpoint={`/api/enterprise/${organizationId}/timesheets`} organizationId={organizationId} organizationName={organizationName} refreshKey={refreshKey}
    title={t("time.timesheetSection")} searchLabel={t("tm.searchRequest")} scopes={[{ id: "TO_DECIDE", label: t("hr.view.toDecide") }]}
    statuses={REQUEST_STATUSES.map((id) => ({ id, label: professionalErpEnumLabel(locale, "timeStatus", id) }))} quick={["TO_DECIDE", "SUBMITTED", "REJECTED"]}
    empty={{ title: t("time.noTimesheet"), description: t("tm.sheet.none") }}
    item={(sheet) => <BusinessListItem key={sheet.id} title={sheet.employee?.displayName || sheet.reference} status={<RegisterStanding amount={minutesText(locale, sheet.totalDeclaredMinutes)}><RequestStanding record={sheet} locale={locale} /></RegisterStanding>}
      meta={dayRange(locale, sheet.periodStart, sheet.periodEnd)} description={[sheet.entries[0]?.serviceDescription, sheet.reference].filter(Boolean).join(" · ")}
      onOpen={() => onOpen(sheet)} openLabel={t("tm.openSheet", { name: sheet.employee?.displayName || "" })} actions={more(t("tm.actionsFor", { name: sheet.employee?.displayName || sheet.reference }), actionsFor(sheet))} />} />;
}

export function PresenceView({ organizationId, organizationName, refreshKey, lookups, clocks, onClocks, onOpen, actionsFor, onOpenClock, clockActions }: View<Presence> & {
  lookups: TimeLookups; clocks: boolean; onClocks: (next: boolean) => void; onOpenClock: (clock: Clock) => void; clockActions: (clock: Clock) => BusinessContextAction[];
}) {
  const locale = useProfessionalErpLocale();
  const t = hrText(locale);
  const [now] = useState(() => Date.now());
  // Two sources of the same day: what a manager saw, and what the person clocked. Only HR reads the second.
  const source = lookups.canAdminister ? <ViewSwitch label={t("tm.presence.source")} items={[{ label: t("tm.presence.recorded"), active: !clocks, onSelect: () => onClocks(false) }, { label: t("tm.presence.clocked"), active: clocks, onSelect: () => onClocks(true) }]} /> : null;
  if (clocks && lookups.canAdminister) return <>{source}<HrRegister<Clock> key="clocks" kind="clocks" endpoint={`/api/enterprise/${organizationId}/work-clock-sessions`} organizationId={organizationId} organizationName={organizationName} refreshKey={refreshKey}
    title={t("tm.clock.section")} searchLabel={t("tm.searchPerson")} statuses={[{ id: "FORGOTTEN", label: t("tm.clockForgotten") }, { id: "RUNNING", label: t("tm.clockRunning") }]} quick={["FORGOTTEN", "RUNNING"]}
    empty={{ title: t("tm.clock.none"), description: t("tm.clock.noneHelp") }}
    item={(clock) => <BusinessListItem key={clock.id} title={clock.employee.displayName} status={<ClockStanding clock={clock} locale={locale} now={now} />}
      meta={[dayAndHour(locale, clock.startedAt), clock.stoppedAt ? dayAndHour(locale, clock.stoppedAt) : t("tm.clockRunning")].join(" → ")} description={[clockLength(locale, clock), clock.workSummary].filter(Boolean).join(" · ") || undefined}
      onOpen={() => onOpenClock(clock)} openLabel={t("tm.openClock", { name: clock.employee.displayName })} actions={more(t("tm.actionsFor", { name: clock.employee.displayName }), clockActions(clock))} />} /></>;
  return <>{source}<HrRegister<Presence> key="seen" kind="attendance" endpoint={`/api/enterprise/${organizationId}/attendance`} organizationId={organizationId} organizationName={organizationName} refreshKey={refreshKey}
    title={t("tm.presence.section")} searchLabel={t("tm.searchPerson")} statuses={PRESENCE_STATUSES.map((id) => ({ id, label: presenceLabel(locale, id) }))} quick={["ABSENT", "LATE"]}
    empty={{ title: t("tm.presence.none"), description: t("tm.presence.noneHelp") }}
    item={(presence) => <BusinessListItem key={presence.id} title={presence.employee.displayName} status={<PresenceStanding presence={presence} locale={locale} />}
      meta={[professionalErpDate(presence.attendanceDate, locale), observed(presence, lookups)].filter(Boolean).join(" · ")} description={presence.notes || undefined}
      onOpen={() => onOpen(presence)} openLabel={t("tm.openPresence", { name: presence.employee.displayName })} actions={more(t("tm.actionsFor", { name: presence.employee.displayName }), actionsFor(presence))} />} /></>;
}
function observed(presence: Presence, lookups: TimeLookups) {
  if (!presence.observedStartAt || !presence.observedEndAt) return "";
  const zone = lookups.sites.find((site) => site.id === (presence.siteId || presence.employee.siteId))?.timezone;
  return `${hourAt(presence.observedStartAt, zone)} – ${hourAt(presence.observedEndAt, zone)}`;
}

export function ScheduleView({ organizationId, organizationName, refreshKey, onOpen, actionsFor }: View<Schedule>) {
  const locale = useProfessionalErpLocale();
  const t = hrText(locale);
  return <HrRegister<Schedule> kind="schedules" endpoint={`/api/enterprise/${organizationId}/work-schedules`} organizationId={organizationId} organizationName={organizationName} refreshKey={refreshKey}
    title={t("tm.schedule.section")} searchLabel={t("tm.searchPerson")} statuses={[{ id: "ACTIVE", label: t("tm.schedule.active") }, { id: "ENDED", label: t("tm.schedule.over") }]} quick={["ACTIVE", "ENDED"]}
    empty={{ title: t("tm.schedule.none"), description: t("tm.schedule.noneHelp") }}
    item={(schedule) => <BusinessListItem key={schedule.id} title={schedule.employee.displayName} status={<ScheduleStanding schedule={schedule} />}
      meta={`${scheduleDay(schedule, locale)} · ${clockTime(schedule.startMinute)} – ${clockTime(schedule.endMinute)}`} description={scheduleSpan(schedule, locale)}
      onOpen={() => onOpen(schedule)} openLabel={t("tm.openSchedule", { name: schedule.employee.displayName })} actions={more(t("tm.actionsFor", { name: schedule.employee.displayName }), actionsFor(schedule))} />} />;
}
type Locale = ReturnType<typeof useProfessionalErpLocale>;
const scheduleDay = (schedule: Schedule, locale: Locale) => schedule.scheduleType === "WEEKLY" ? weekday(locale, schedule.dayOfWeek || 1) : professionalErpDate(schedule.scheduleDate, locale);
const scheduleSpan = (schedule: Schedule, locale: Locale) => schedule.effectiveUntil ? dayRange(locale, schedule.effectiveFrom, schedule.effectiveUntil) : hrText(locale)("contracts.since", { start: professionalErpDate(schedule.effectiveFrom, locale) });
function ScheduleStanding({ schedule, inRecord }: { schedule: Schedule; inRecord?: boolean }) {
  const locale = useProfessionalErpLocale();
  const t = hrText(locale);
  const active = schedule.status === "ACTIVE";
  return <RegisterStanding inRecord={inRecord}><StatusBadge tone={active ? "success" : "neutral"}>{t(active ? "tm.schedule.active" : "tm.schedule.over")}</StatusBadge>{active && isAhead(schedule.effectiveFrom) ? <StatusBadge tone="info">{t("hr.startsOn", { date: professionalErpDate(schedule.effectiveFrom, locale) })}</StatusBadge> : null}</RegisterStanding>;
}

export type TimeRecord = { kind: "leave"; item: Leave } | { kind: "sheet"; item: Sheet } | { kind: "presence"; item: Presence } | { kind: "clock"; item: Clock } | { kind: "schedule"; item: Schedule };

/** One record of the module, whatever its kind: where it stands, its facts, and its next step always in sight. */
export function TimeRecordDialog({ record, lookups, actions, next, onClose }: { record: TimeRecord | null; lookups: TimeLookups; actions: BusinessContextAction[]; next?: string; onClose: () => void }) {
  const locale = useProfessionalErpLocale();
  const t = hrText(locale);
  const [now] = useState(() => Date.now());
  const waiting = (userId: string | null | undefined, status: string) => { const name = status === "SUBMITTED" ? approverName(lookups.approvers, userId) : ""; return name ? [{ label: t("time.approver"), value: name }] : []; };
  let description = "";
  let body: ReactNode = null;
  if (record?.kind === "leave") {
    const leave = record.item;
    description = leave.reference;
    body = <><RequestStanding record={leave} locale={locale} inRecord /><DecisionNote status={leave.status} reason={leave.decisionComment} locale={locale} />
      <RecordFacts facts={[{ label: t("contracts.period"), value: dayRange(locale, leave.startDate, leave.endDate) }, { label: t("tm.length"), value: leaveLength(leave, locale) }, { label: t("time.leaveType"), value: professionalErpEnumLabel(locale, "leaveType", leave.leaveType) }, ...waiting(leave.approverUserId, leave.status), ...(leave.reason ? [{ label: t("tm.leave.reason"), value: leave.reason }] : []), ...(leave.status === "APPROVED" && leave.decisionComment ? [{ label: t("tm.approverComment"), value: leave.decisionComment }] : [])]} /></>;
  } else if (record?.kind === "sheet") {
    const sheet = record.item;
    description = sheet.reference;
    body = <><RequestStanding record={sheet} locale={locale} inRecord /><DecisionNote status={sheet.status} reason={sheet.rejectionComment} locale={locale} />
      <RecordFacts facts={[{ label: t("contracts.period"), value: dayRange(locale, sheet.periodStart, sheet.periodEnd) }, { label: t("tm.sheet.declared"), value: minutesText(locale, sheet.totalDeclaredMinutes) }, ...waiting(sheet.approverUserId, sheet.status)]} />
      <SheetLines sheet={sheet} lookups={lookups} /></>;
  } else if (record?.kind === "presence") {
    const presence = record.item;
    description = professionalErpDate(presence.attendanceDate, locale);
    body = <><PresenceStanding presence={presence} locale={locale} inRecord />
      <RecordFacts facts={[{ label: t("tm.presence.hours"), value: observed(presence, lookups) || t("people.notProvided") }, { label: t("hr.site"), value: hrName(lookups.sites.find((site) => site.id === presence.siteId), locale, t("people.notProvided")) }, { label: t("hr.source.label"), value: professionalHrCodeLabel(locale, "attendanceSource", presence.source) }, ...(presence.notes ? [{ label: t("time.notes"), value: presence.notes }] : [])]} /></>;
  } else if (record?.kind === "clock") {
    const clock = record.item;
    body = <><ClockStanding clock={clock} locale={locale} now={now} />
      <RecordFacts facts={[{ label: t("tm.clock.start"), value: dayAndHour(locale, clock.startedAt) }, { label: t("tm.clock.end"), value: clock.stoppedAt ? dayAndHour(locale, clock.stoppedAt) : t("tm.clockRunning") }, ...(clock.stoppedAt ? [{ label: t("tm.length"), value: clockLength(locale, clock) }] : []), ...(clock.workSummary ? [{ label: t("tm.sheet.description"), value: clock.workSummary }] : [])]} /></>;
  } else if (record) {
    const schedule = record.item;
    body = <><ScheduleStanding schedule={schedule} inRecord />
      <RecordFacts facts={[{ label: t("tm.day"), value: scheduleDay(schedule, locale) }, { label: t("tm.schedule.hours"), value: `${clockTime(schedule.startMinute)} – ${clockTime(schedule.endMinute)}` }, { label: t("time.breakMinutes"), value: schedule.breakMinutes }, { label: t("contracts.period"), value: scheduleSpan(schedule, locale) }, { label: t("tm.zone"), value: schedule.timezone }]} /></>;
  }
  return <FinanceRecordDialog open={Boolean(record)} locale={locale} title={record?.item.employee?.displayName || ""} description={description || undefined} actions={actions} next={next} busy={false} error="" onClose={onClose}>{body}</FinanceRecordDialog>;
}

export function SheetLines({ sheet, lookups }: { sheet: Sheet; lookups?: TimeLookups }) {
  const locale = useProfessionalErpLocale();
  const t = hrText(locale);
  return <section className="min-w-0"><h3 className="text-heading text-dtsc-ink">{t("tm.sheet.work")}</h3>
    <ul className="mt-1 divide-y divide-dtsc-border">{sheet.entries.map((entry, index) => {
      const project = lookups?.projects.find((item) => item.id === entry.projectId);
      const task = lookups?.tasks.find((item) => item.id === entry.taskId);
      return <li key={index} className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2">
        <div className="min-w-0"><p className="text-body text-dtsc-ink [overflow-wrap:anywhere]">{entry.serviceDescription || t("people.notProvided")}</p>
          <p className="text-meta text-dtsc-muted [overflow-wrap:anywhere]">{[professionalErpDate(entry.workDate, locale), entry.startAt && entry.endAt ? `${hourAt(entry.startAt)} – ${hourAt(entry.endAt)}` : "", project?.name, task?.title, entry.billable ? t("time.billableYes") : "", entry.notes].filter(Boolean).join(" · ")}</p></div>
        <span className="text-body font-semibold tabular-nums text-dtsc-ink">{minutesText(locale, entry.declaredMinutes)}</span>
      </li>;
    })}</ul></section>;
}
