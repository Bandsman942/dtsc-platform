"use client";

import { useState, type FormEvent } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Field, NativeSelect } from "@/components/enterprise/core-v2/erp-v2-ui";
import { FINANCE_TEXTAREA, FinanceFormDialog } from "@/components/enterprise/professional/finance-register";
import { useHrSaver } from "@/components/enterprise/professional/hr-contracts-view";
import { hrText } from "@/components/enterprise/professional/hr-parts";
import { professionalErpEnumLabel, useProfessionalErpLocale } from "@/components/enterprise/professional/professional-erp-i18n";
import { ProfessionalError, ProfessionalFormSection, professionalMutation } from "@/components/enterprise/professional/professional-erp-ui";
import { approverChoices, clockTime, dayAndHour, DecisionNote, hourAt, LEAVE_TYPES, localToday, minuteOf, minutesText, PRESENCE_STATUSES, presenceLabel, weekday, type Clock, type Leave, type Presence, type Schedule, type Sheet, type SheetEntry, type TimeLookups } from "@/components/enterprise/professional/time-parts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Common = { onClose: () => void; onChanged: () => void };
const value = (data: FormData, name: string) => String(data.get(name) || "").trim();
const CHECK = "flex min-h-11 min-w-0 cursor-pointer items-center gap-3 text-body text-dtsc-ink";

function PersonField({ lookups, value: selected, onChange, disabled }: { lookups: TimeLookups; value: string; onChange: (id: string) => void; disabled?: boolean }) {
  const t = hrText(useProfessionalErpLocale());
  return <Field label={t("time.employee")} required help=""><NativeSelect name="employeeId" value={selected} onChange={onChange} required disabled={disabled || !lookups.employees.length}
    items={[{ id: "", label: t("hr.form.choosePerson") }, ...lookups.employees.map((entry) => ({ id: entry.id, label: `${entry.displayName} · ${entry.employeeNumber}` }))]} /></Field>;
}
/** What the form cannot do without, said before it is filled in. */
function Missing({ lookups, approver = true }: { lookups: Pick<TimeLookups, "employees" | "approvers">; approver?: boolean }) {
  const t = hrText(useProfessionalErpLocale());
  return <>{lookups.employees.length ? null : <ProfessionalError message={t("tm.noEmployee")} notify={false} />}{approver && !lookups.approvers.length ? <ProfessionalError message={t("tm.noApprover")} notify={false} /> : null}</>;
}

/** `endpoint`: where the request goes. From "My HR space" there is no person to choose: it is the one signed in. */
export function LeaveForm({ endpoint, lookups, self = false, onClose, onChanged }: Common & { endpoint: string; lookups: TimeLookups; self?: boolean }) {
  const locale = useProfessionalErpLocale();
  const t = hrText(locale);
  const { saving, error, setError, save } = useHrSaver(onChanged);
  const [person, setPerson] = useState(lookups.employees.length === 1 ? lookups.employees[0].id : "");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [partialDay, setPartialDay] = useState(false);
  const missing = !lookups.approvers.length || (!self && !lookups.employees.length);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const last = partialDay ? startDate : endDate;
    const [from, to] = [minuteOf(value(data, "partialStart")), minuteOf(value(data, "partialEnd"))];
    if (last < startDate) { setError(t("tm.leave.endBeforeStart")); return; }
    if (partialDay && to <= from) { setError(t("tm.endBeforeStart")); return; }
    void save(() => professionalMutation(endpoint, {
      ...(self ? {} : { employeeId: person }), leaveType: value(data, "leaveType"), startDate, endDate: last, partialDay,
      startMinute: partialDay ? from : null, endMinute: partialDay ? to : null, reason: value(data, "reason") || null, approverUserId: value(data, "approverUserId"),
    }), t("tm.leave.sent"), onClose);
  }
  return <FinanceFormDialog open locale={locale} title={t("time.requestLeave")} formId="hr-leave-form" submitLabel={t("tm.send")} busy={saving} error={error} disabled={missing} className="max-w-2xl" onClose={onClose} onSubmit={submit}>
    <Missing lookups={self ? { ...lookups, employees: [{ id: "", employeeNumber: "", displayName: "" }] } : lookups} />
    <ProfessionalFormSection title={t("tm.leave.when")}>
      {self ? null : <PersonField lookups={lookups} value={person} onChange={setPerson} />}
      <Field label={t("time.leaveType")} required help=""><NativeSelect name="leaveType" defaultValue="ANNUAL" required items={LEAVE_TYPES.map((id) => ({ id, label: professionalErpEnumLabel(locale, "leaveType", id) }))} /></Field>
      <Field label={t(partialDay ? "tm.day" : "tm.leave.first")} required help=""><Input name="startDate" type="date" value={startDate} onChange={(event) => { const next = event.target.value; setStartDate(next); if (!endDate || endDate < next) setEndDate(next); }} required /></Field>
      {partialDay ? null : <Field label={t("tm.leave.last")} required help=""><Input name="endDate" type="date" value={endDate} min={startDate || undefined} onChange={(event) => setEndDate(event.target.value)} required /></Field>}
      <label className={`${CHECK} sm:col-span-2`}><input type="checkbox" className="size-5 shrink-0" checked={partialDay} onChange={(event) => setPartialDay(event.target.checked)} /><span className="min-w-0">{t("tm.leave.partOfDay")}</span></label>
      {partialDay ? <><Field label={t("tm.from")} required help=""><Input name="partialStart" type="time" defaultValue="08:00" required /></Field><Field label={t("tm.to")} required help=""><Input name="partialEnd" type="time" defaultValue="12:00" required /></Field></> : null}
    </ProfessionalFormSection>
    <ProfessionalFormSection title={t("tm.decision")}>
      <Field label={t("time.approver")} required help=""><NativeSelect name="approverUserId" required disabled={!lookups.approvers.length} defaultValue={lookups.approvers.length === 1 ? lookups.approvers[0].userId : ""} items={approverChoices(lookups.approvers, locale)} /></Field>
      <Field label={t("tm.leave.reason")} help={t("tm.leave.reasonHelp")}><textarea name="reason" rows={3} maxLength={4000} className={FINANCE_TEXTAREA} /></Field>
    </ProfessionalFormSection>
  </FinanceFormDialog>;
}

type Line = { key: number; workDate: string; start: string; end: string; pause: string; hours: string; projectId: string; taskId: string; description: string; billable: boolean; kept?: SheetEntry };
const lineMinutes = (line: Line) => line.start && line.end ? minuteOf(line.end) - minuteOf(line.start) - Number(line.pause || 0) : Math.round(Number(line.hours || 0) * 60);
const instant = (day: string, time: string) => new Date(`${day}T${time}`).toISOString();
function lineOf(entry: SheetEntry, key: number): Line {
  return { key, workDate: entry.workDate.slice(0, 10), start: entry.startAt ? hourAt(entry.startAt) : "", end: entry.endAt ? hourAt(entry.endAt) : "", pause: entry.startAt ? String(entry.breakMinutes) : "0", hours: String(Math.round(entry.declaredMinutes / 15) / 4), projectId: entry.projectId || "", taskId: entry.taskId || "", description: entry.serviceDescription || "", billable: entry.billable, kept: entry };
}

/** The hours of a day or of several, line by line. `resend`: a refused or withdrawn sheet, corrected in its own record. */
export function SheetForm({ endpoint, lookups, self = false, resend, onClose, onChanged }: Common & { endpoint: string; lookups: TimeLookups; self?: boolean; resend?: Sheet }) {
  const locale = useProfessionalErpLocale();
  const t = hrText(locale);
  const { saving, error, setError, save } = useHrSaver(onChanged);
  const [today] = useState(() => localToday());
  const [person, setPerson] = useState(resend?.employeeId || (lookups.employees.length === 1 ? lookups.employees[0].id : ""));
  const [lines, setLines] = useState<Line[]>(() => resend?.entries.length ? resend.entries.map(lineOf) : [{ key: 0, workDate: today, start: "08:00", end: "17:00", pause: "60", hours: "", projectId: "", taskId: "", description: "", billable: false }]);
  const change = (key: number, next: Partial<Line>) => setLines((current) => current.map((line) => line.key === key ? { ...line, ...next } : line));
  const add = () => setLines((current) => { const last = current[current.length - 1]; return [...current, { ...last, key: Math.max(...current.map((line) => line.key)) + 1, description: "", kept: undefined }]; });
  const total = lines.reduce((sum, line) => sum + Math.max(0, lineMinutes(line)), 0);
  const missing = !lookups.approvers.length || (!self && !resend && !lookups.employees.length);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    if (lines.some((line) => Boolean(line.start) !== Boolean(line.end))) { setError(t("tm.sheet.bothTimes")); return; }
    if (lines.some((line) => lineMinutes(line) <= 0 || lineMinutes(line) > 1440)) { setError(t("tm.sheet.badLength")); return; }
    const days = lines.map((line) => line.workDate).sort();
    // The sheet of a period keeps it, so that a corrected one takes the place of the former.
    const [periodStart, periodEnd] = resend ? [resend.periodStart.slice(0, 10), resend.periodEnd.slice(0, 10)] : [days[0], days[days.length - 1]];
    if (resend && (days[0] < periodStart || days[days.length - 1] > periodEnd)) { setError(t("tm.sheet.outside")); return; }
    void save(() => professionalMutation(endpoint, {
      ...(self ? {} : { employeeId: person }), periodStart, periodEnd, approverUserId: value(data, "approverUserId"),
      entries: lines.map((line) => ({
        workDate: line.workDate, declaredMinutes: lineMinutes(line), breakMinutes: line.start ? Number(line.pause || 0) : 0,
        startAt: line.start ? instant(line.workDate, line.start) : null, endAt: line.end ? instant(line.workDate, line.end) : null,
        projectId: line.projectId || null, taskId: line.taskId || null, serviceDescription: line.description.trim(), billable: line.billable,
        // What another screen attached to the line, and this one does not show, is sent back as it was.
        notes: line.kept?.notes || null, contractId: line.kept?.contractId || null, businessPartyId: line.kept?.businessPartyId || null, catalogItemId: line.kept?.catalogItemId || null,
        ...(line.kept && line.kept.projectId === (line.projectId || null) ? { milestoneId: line.kept.milestoneId || null, deliverableId: line.kept.deliverableId || null } : {}),
      })),
    }), t(resend ? "tm.sheet.resent" : "tm.sheet.sent"), onClose);
  }
  return <FinanceFormDialog open locale={locale} title={t(resend ? "tm.sheet.correct" : "time.declareTime")} formId="hr-timesheet-form" submitLabel={t(resend ? "tm.sheet.resend" : "tm.send")} busy={saving} error={error} disabled={missing} className="max-w-3xl" onClose={onClose} onSubmit={submit}>
    <Missing lookups={self || resend ? { ...lookups, employees: [{ id: "", employeeNumber: "", displayName: "" }] } : lookups} />
    {resend ? <DecisionNote status={resend.status} reason={resend.rejectionComment} locale={locale} /> : null}
    <ProfessionalFormSection title={t("tm.decision")}>
      {self || resend ? null : <PersonField lookups={lookups} value={person} onChange={setPerson} />}
      <Field label={t("time.approver")} required help=""><NativeSelect name="approverUserId" required disabled={!lookups.approvers.length} defaultValue={lookups.approvers.some((entry) => entry.userId === resend?.approverUserId) ? resend?.approverUserId || "" : lookups.approvers.length === 1 ? lookups.approvers[0].userId : ""} items={approverChoices(lookups.approvers, locale)} /></Field>
    </ProfessionalFormSection>
    {lines.map((line, index) => <ProfessionalFormSection key={line.key} title={lines.length === 1 ? t("tm.sheet.work") : t("tm.sheet.line", { index: index + 1 })}>
      <Field label={t("time.workDate")} required help=""><Input type="date" name={index ? undefined : "workDate"} value={line.workDate} max={today} min={resend?.periodStart.slice(0, 10)} onChange={(event) => change(line.key, { workDate: event.target.value })} required /></Field>
      <Field label={t("tm.sheet.length")} required={!line.start} help={line.start ? undefined : t("tm.sheet.lengthHelp")}><Input type="number" inputMode="decimal" min="0.25" max="24" step="0.25" name={index ? undefined : "hours"} value={line.start && line.end ? String(Math.max(0, lineMinutes(line)) / 60) : line.hours} readOnly={Boolean(line.start && line.end)} onChange={(event) => change(line.key, { hours: event.target.value })} required={!line.start} /></Field>
      <Field label={t("tm.from")} help=""><Input type="time" name={index ? undefined : "startTime"} value={line.start} onChange={(event) => change(line.key, { start: event.target.value })} /></Field>
      <Field label={t("tm.to")} help=""><Input type="time" name={index ? undefined : "endTime"} value={line.end} onChange={(event) => change(line.key, { end: event.target.value })} /></Field>
      <Field label={t("time.breakMinutes")} help=""><Input type="number" inputMode="numeric" min="0" max="1439" value={line.pause} disabled={!line.start} onChange={(event) => change(line.key, { pause: event.target.value })} /></Field>
      <Field label={t("tm.sheet.description")} required help=""><Input name={index ? undefined : "description"} value={line.description} maxLength={1000} onChange={(event) => change(line.key, { description: event.target.value })} required /></Field>
      {lookups.projects.length ? <Field label={t("time.project")} help=""><NativeSelect value={line.projectId} onChange={(projectId) => change(line.key, { projectId })} items={[{ id: "", label: t("time.outsideProject") }, ...lookups.projects.map((entry) => ({ id: entry.id, label: `${entry.reference} · ${entry.name}` }))]} /></Field> : null}
      {lookups.tasks.length ? <Field label={t("tm.task")} help=""><NativeSelect value={line.taskId} onChange={(taskId) => change(line.key, { taskId })} items={[{ id: "", label: t("tm.noTask") }, ...lookups.tasks.map((entry) => ({ id: entry.id, label: entry.title }))]} /></Field> : null}
      <label className={CHECK}><input type="checkbox" className="size-5 shrink-0" checked={line.billable} onChange={(event) => change(line.key, { billable: event.target.checked })} /><span className="min-w-0">{t("time.billableHelp")}</span></label>
      {lines.length > 1 ? <Button type="button" variant="outline" className="w-fit" onClick={() => setLines((current) => current.filter((entry) => entry.key !== line.key))}><Trash2 aria-hidden="true" />{t("tm.sheet.removeLine")}</Button> : null}
    </ProfessionalFormSection>)}
    <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
      <Button type="button" variant="outline" disabled={lines.length >= 100} onClick={add}><Plus aria-hidden="true" />{t("tm.sheet.addLine")}</Button>
      <p className="text-body font-semibold tabular-nums text-dtsc-ink" aria-live="polite">{t("tm.sheet.total", { value: minutesText(locale, total) })}</p>
    </div>
  </FinanceFormDialog>;
}

/** What was seen, or its correction: the person and the day of a presence do not change. */
export function PresenceForm({ organizationId, lookups, correcting, onClose, onChanged }: Common & { organizationId: string; lookups: TimeLookups; correcting?: Presence }) {
  const locale = useProfessionalErpLocale();
  const t = hrText(locale);
  const { saving, error, setError, save } = useHrSaver(onChanged);
  const [today] = useState(() => localToday());
  const [person, setPerson] = useState(correcting?.employeeId || "");
  const [siteId, setSiteId] = useState(correcting ? correcting.siteId || correcting.employee.siteId || "" : "");
  const [status, setStatus] = useState(correcting?.status || "PRESENT");
  const zone = lookups.sites.find((site) => site.id === siteId)?.timezone;
  const formerZone = lookups.sites.find((site) => site.id === (correcting?.siteId || correcting?.employee.siteId))?.timezone;
  const endpoint = `/api/enterprise/${organizationId}/attendance`;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const [from, to] = [value(data, "observedStart"), value(data, "observedEnd")];
    if (Boolean(from) !== Boolean(to)) { setError(t("tm.presence.bothTimes")); return; }
    if (from && minuteOf(to) <= minuteOf(from)) { setError(t("tm.endBeforeStart")); return; }
    if (from && !zone) { setError(t("tm.presence.noZone")); return; }
    const seen = { status, siteId: siteId || null, notes: value(data, "notes") || null, observedStartMinute: from ? minuteOf(from) : null, observedEndMinute: from ? minuteOf(to) : null };
    void save(() => correcting
      ? professionalMutation(`${endpoint}/${correcting.id}/correct`, { ...seen, revision: correcting.revision, reason: value(data, "reason") })
      : professionalMutation(endpoint, { ...seen, employeeId: person, attendanceDate: value(data, "attendanceDate"), source: "MANUAL" }),
      t(correcting ? "tm.presence.corrected" : "tm.presence.saved"), onClose);
  }
  return <FinanceFormDialog open locale={locale} title={t(correcting ? "tm.presence.correct" : "tm.presence.add")} formId="hr-attendance-form" submitLabel={t("tm.save")} busy={saving} error={error} disabled={!correcting && !lookups.employees.length} className="max-w-2xl" onClose={onClose} onSubmit={submit}>
    {correcting ? <p className="text-body font-semibold text-dtsc-ink [overflow-wrap:anywhere]">{correcting.employee.displayName} · {correcting.attendanceDate.slice(0, 10).split("-").reverse().join("/")}</p> : <Missing lookups={lookups} approver={false} />}
    <ProfessionalFormSection title={t("tm.presence.seen")}>
      {correcting ? null : <PersonField lookups={lookups} value={person} onChange={(id) => { setPerson(id); setSiteId(lookups.employees.find((entry) => entry.id === id)?.siteId || ""); }} />}
      {correcting ? null : <Field label={t("tm.day")} required help=""><Input name="attendanceDate" type="date" defaultValue={today} max={today} required /></Field>}
      <Field label={t("tm.presence.status")} required help=""><NativeSelect name="status" value={status} onChange={setStatus} required items={PRESENCE_STATUSES.map((id) => ({ id, label: presenceLabel(locale, id) }))} /></Field>
      <Field label={t("hr.site")} help={status === "ABSENT" ? undefined : zone ? t("tm.presence.zone", { zone }) : t("tm.presence.zoneHelp")}><NativeSelect name="siteId" value={siteId} onChange={setSiteId} items={[{ id: "", label: t("hr.form.noSite") }, ...lookups.sites.map((site) => ({ id: site.id, label: `${site.code} · ${site.name}` }))]} /></Field>
      {status === "ABSENT" ? null : <>
        <Field label={t("tm.presence.in")} help=""><Input name="observedStart" type="time" defaultValue={correcting?.observedStartAt ? hourAt(correcting.observedStartAt, formerZone) : ""} /></Field>
        <Field label={t("tm.presence.out")} help=""><Input name="observedEnd" type="time" defaultValue={correcting?.observedEndAt ? hourAt(correcting.observedEndAt, formerZone) : ""} /></Field>
      </>}
      <Field label={t("time.notes")} help=""><textarea name="notes" rows={2} maxLength={2000} defaultValue={correcting?.notes || ""} className={FINANCE_TEXTAREA} /></Field>
      {correcting ? <Field label={t("tm.correctionReason")} required help={t("tm.correctionHelp")}><textarea name="reason" rows={2} required minLength={3} maxLength={1000} className={FINANCE_TEXTAREA} /></Field> : null}
    </ProfessionalFormSection>
  </FinanceFormDialog>;
}

/** The expected hours of one or several days of the week, or of one day. */
export function ScheduleForm({ organizationId, lookups, onClose, onChanged }: Common & { organizationId: string; lookups: TimeLookups }) {
  const locale = useProfessionalErpLocale();
  const t = hrText(locale);
  const { saving, error, setError, save } = useHrSaver(onChanged);
  const [today] = useState(() => localToday());
  const [person, setPerson] = useState("");
  const [weekly, setWeekly] = useState(true);
  const [days, setDays] = useState([1, 2, 3, 4, 5]);
  const zone = lookups.sites.find((site) => site.id === lookups.employees.find((entry) => entry.id === person)?.siteId)?.timezone || "";

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const [startMinute, endMinute] = [minuteOf(value(data, "startTime")), minuteOf(value(data, "endTime"))];
    if (!zone) { setError(t("tm.schedule.noZone")); return; }
    if (endMinute <= startMinute) { setError(t("tm.endBeforeStart")); return; }
    if (weekly && !days.length) { setError(t("tm.schedule.noDay")); return; }
    const scheduleDate = value(data, "scheduleDate");
    const common = { employeeId: person, scheduleType: weekly ? "WEEKLY" : "DATE", startMinute, endMinute, breakMinutes: Number(value(data, "breakMinutes") || 0), timezone: zone,
      effectiveFrom: weekly ? value(data, "effectiveFrom") : scheduleDate, effectiveUntil: weekly ? value(data, "effectiveUntil") || null : scheduleDate };
    void save(async () => {
      const endpoint = `/api/enterprise/${organizationId}/work-schedules`;
      if (!weekly) return professionalMutation(endpoint, { ...common, dayOfWeek: null, scheduleDate });
      // One record a day. A day that is saved leaves the choice, so that a refusal on the next one never writes it twice.
      for (const day of [...days].sort()) { await professionalMutation(endpoint, { ...common, dayOfWeek: day, scheduleDate: null }); setDays((current) => current.filter((entry) => entry !== day)); }
    }, t("tm.schedule.saved"), onClose).then((ok) => { if (!ok) onChanged(); });
  }
  return <FinanceFormDialog open locale={locale} title={t("tm.schedule.add")} formId="hr-schedule-form" submitLabel={t("tm.save")} busy={saving} error={error} disabled={!lookups.employees.length} className="max-w-2xl" onClose={onClose} onSubmit={submit}>
    <Missing lookups={lookups} approver={false} />
    <ProfessionalFormSection title={t("tm.schedule.who")}>
      <PersonField lookups={lookups} value={person} onChange={setPerson} />
      <Field label={t("tm.schedule.repeat")} required help={person ? zone ? t("tm.presence.zone", { zone }) : t("tm.schedule.noZone") : ""}><NativeSelect value={weekly ? "WEEKLY" : "DATE"} onChange={(next) => setWeekly(next === "WEEKLY")} required items={[{ id: "WEEKLY", label: t("tm.schedule.weekly") }, { id: "DATE", label: t("tm.schedule.oneDay") }]} /></Field>
      {weekly ? <fieldset className="min-w-0 sm:col-span-2"><legend className="text-meta font-semibold text-dtsc-ink">{t("tm.schedule.days")}</legend><div className="mt-1 flex flex-wrap gap-x-4">{[1, 2, 3, 4, 5, 6, 7].map((day) => <label key={day} className={CHECK}><input type="checkbox" className="size-5 shrink-0" checked={days.includes(day)} onChange={(event) => setDays((current) => event.target.checked ? [...current, day] : current.filter((entry) => entry !== day))} />{weekday(locale, day)}</label>)}</div></fieldset>
        : <Field label={t("tm.day")} required help=""><Input name="scheduleDate" type="date" required /></Field>}
    </ProfessionalFormSection>
    <ProfessionalFormSection title={t("tm.schedule.hours")}>
      <Field label={t("tm.from")} required help=""><Input name="startTime" type="time" defaultValue="08:00" required /></Field>
      <Field label={t("tm.to")} required help=""><Input name="endTime" type="time" defaultValue="17:00" required /></Field>
      <Field label={t("time.breakMinutes")} help=""><Input name="breakMinutes" type="number" inputMode="numeric" min="0" max="1439" defaultValue="60" /></Field>
      {weekly ? <><Field label={t("tm.schedule.since")} required help=""><Input name="effectiveFrom" type="date" defaultValue={today} required /></Field><Field label={t("tm.schedule.until")} help=""><Input name="effectiveUntil" type="date" /></Field></> : null}
    </ProfessionalFormSection>
  </FinanceFormDialog>;
}

/** An instant as the fields of this device write it. */
const localInstant = (at: Date) => `${localToday(at)}T${String(at.getHours()).padStart(2, "0")}:${String(at.getMinutes()).padStart(2, "0")}`;

/** A clock nobody stopped. From "My HR space" the person writes the end; elsewhere HR does. */
export function ClockCloseForm({ endpoint, clock, onClose, onChanged }: Common & { endpoint: string; clock: Omit<Clock, "employee"> & { employee?: Clock["employee"] } }) {
  const locale = useProfessionalErpLocale();
  const t = hrText(locale);
  const { saving, error, save } = useHrSaver(onChanged);
  const [now] = useState(() => new Date());
  return <FinanceFormDialog open locale={locale} title={t("tm.clock.closeTitle")} formId="hr-clock-close" submitLabel={t("tm.clock.close")} busy={saving} error={error} editor={false} className="max-w-xl" onClose={onClose} onSubmit={(event) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    void save(() => professionalMutation(endpoint, { revision: clock.revision, stoppedAt: new Date(value(data, "stoppedAt")).toISOString(), reason: value(data, "reason") }), t("tm.clock.closed"), onClose);
  }}>
    <p className="text-body font-semibold text-dtsc-ink [overflow-wrap:anywhere]">{clock.employee ? `${clock.employee.displayName} · ` : ""}{t("tm.clock.startedAt", { value: dayAndHour(locale, clock.startedAt) })}</p>
    <Field label={t("tm.clock.realEnd")} required help={t("tm.clock.realEndHelp")}><Input name="stoppedAt" type="datetime-local" min={localInstant(new Date(clock.startedAt))} max={localInstant(now)} required /></Field>
    <Field label={t("hr.reason")} required help=""><textarea name="reason" rows={2} required minLength={3} maxLength={1000} placeholder={t("tm.clock.reasonExample")} className={FINANCE_TEXTAREA} /></Field>
  </FinanceFormDialog>;
}

export type TimeAct =
  | { kind: "APPROVE" | "REJECT"; leave?: Leave; sheet?: Sheet }
  | { kind: "CANCEL"; leave: Leave }
  | { kind: "WITHDRAW"; sheet: Sheet }
  | { kind: "END"; schedule: Schedule };

/** One decision on one request, or the end of one: what it does is said before it is done. */
export function TimeActDialog({ base, act, personal = false, onClose, onChanged }: Common & { /** Where the routes of leave and sheets start. */ base: { leaves: string; sheets: string; schedules?: string }; act: TimeAct | null; personal?: boolean }) {
  const locale = useProfessionalErpLocale();
  const t = hrText(locale);
  const { saving, error, setError, save } = useHrSaver(onChanged);
  const close = () => { setError(""); onClose(); };
  const kind = act?.kind || "APPROVE";
  const record = act ? "schedule" in act ? null : "leave" in act && act.leave ? act.leave : "sheet" in act ? act.sheet : null : null;
  const person = record?.employee?.displayName || (act && "schedule" in act ? act.schedule.employee.displayName : "");
  const approvedLeave = kind === "CANCEL" && record?.status === "APPROVED";
  const wording = {
    APPROVE: { title: t(act && "leave" in act && act.leave ? "tm.act.approveLeave" : "tm.act.approveSheet"), help: t(act && "leave" in act && act.leave ? "tm.act.approveLeaveHelp" : "tm.act.approveSheetHelp"), submit: t("people.approve"), done: t("tm.act.approved") },
    REJECT: { title: t(act && "leave" in act && act.leave ? "tm.act.rejectLeave" : "tm.act.rejectSheet"), help: t("tm.act.rejectHelp"), submit: t("people.refuse"), done: t("tm.act.rejected") },
    CANCEL: { title: t("tm.act.cancelLeave"), help: t(approvedLeave ? personal ? "tm.act.cancelApprovedOwnHelp" : "tm.act.cancelApprovedHelp" : "tm.act.cancelHelp"), submit: t("tm.act.cancelLeave"), done: t("tm.act.leaveCancelled") },
    WITHDRAW: { title: t("tm.act.withdraw"), help: t("tm.act.withdrawHelp"), submit: t("tm.act.withdraw"), done: t("tm.act.withdrawn") },
    END: { title: t("tm.schedule.end"), help: t("tm.schedule.endHelp"), submit: t("tm.schedule.end"), done: t("tm.schedule.ended") },
  }[kind];

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!act) return;
    const data = new FormData(event.currentTarget);
    const reason = value(data, "reason");
    void save(() => act.kind === "END" ? professionalMutation(`${base.schedules}/${act.schedule.id}/end`, { revision: act.schedule.revision, effectiveUntil: value(data, "effectiveUntil"), reason })
      : act.kind === "CANCEL" ? professionalMutation(`${base.leaves}/${act.leave.id}/cancel`, { revision: act.leave.revision, reason })
        : act.kind === "WITHDRAW" ? professionalMutation(`${base.sheets}/${act.sheet.id}/withdraw`, { revision: act.sheet.revision })
          : professionalMutation(act.leave ? `${base.leaves}/${act.leave.id}/decision` : `${base.sheets}/${act.sheet?.id}/decision`, { decision: act.kind, revision: (act.leave || act.sheet)?.revision, comment: reason || null }), wording.done, close);
  }
  const needsReason = kind !== "APPROVE";
  return <FinanceFormDialog open={Boolean(act)} locale={locale} title={wording.title} formId="hr-time-act" submitLabel={wording.submit} destructive={kind === "REJECT" || kind === "CANCEL"} busy={saving} error={error} editor={false} className="max-w-xl" onClose={close} onSubmit={submit}>
    {act ? <>
      <p className="text-body font-semibold text-dtsc-ink [overflow-wrap:anywhere]">{[person, record?.reference, act.kind === "END" ? `${clockTime(act.schedule.startMinute)} – ${clockTime(act.schedule.endMinute)}` : ""].filter(Boolean).join(" · ")}</p>
      <p className="text-meta text-dtsc-muted">{wording.help}</p>
      {act.kind === "END" ? <Field label={t("tm.schedule.lastDay")} required help=""><Input name="effectiveUntil" type="date" min={act.schedule.effectiveFrom.slice(0, 10)} defaultValue={localToday() < act.schedule.effectiveFrom.slice(0, 10) ? act.schedule.effectiveFrom.slice(0, 10) : localToday()} required /></Field> : null}
      {kind === "WITHDRAW" ? null : <Field label={t(needsReason ? "hr.reason" : "hr.commentOptional")} required={needsReason} help=""><textarea name="reason" rows={3} required={needsReason} minLength={needsReason ? 3 : undefined} maxLength={1000} disabled={saving} className={FINANCE_TEXTAREA} /></Field>}
    </> : null}
  </FinanceFormDialog>;
}
