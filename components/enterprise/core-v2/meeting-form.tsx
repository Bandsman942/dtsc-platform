"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, NativeSelect, type EnterpriseChoice } from "@/components/enterprise/core-v2/erp-v2-ui";
import { enterpriseCoreT } from "@/lib/enterprise-core-i18n";
import { MeetingPlanningPanel } from "@/components/enterprise/core-v2/meeting-planning-panel";
import { FINANCE_TEXTAREA, FinanceFormDialog } from "@/components/enterprise/professional/finance-register";
import { meetingLocationModeLabel, roleLabel } from "@/components/enterprise/professional/meeting-parts";
import { useProfessionalErpLocale } from "@/components/enterprise/professional/professional-erp-i18n";
import { readerToday, workText } from "@/components/enterprise/professional/work-parts";
import { MEETING_LOCATION_MODES, MEETING_PARTICIPANT_ROLES } from "@/lib/enterprise/core-v2/constants";
import { MEETING_CONFERENCE_MODES, nativeMeetingCallType } from "@/lib/enterprise/core-v2/meeting-conference";

export type MeetingFormValue = { newGroupName?: string; recurrenceFrequency?: string; recurrenceInterval?: number; recurrenceCount?: number | null; reminderMinutes?: number; title?: string; agenda?: string | null; startAt?: string | null; endAt?: string | null; locationMode?: string; conferenceMode?: string | null; physicalLocation?: string | null; meetingLink?: string | null; departmentId?: string | null; participantIds?: string[]; participantRoles?: Record<string, string>; participantNames?: Record<string, string | null> };

const GRID = "grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4 md:grid-cols-2";
const WIDE = "min-w-0 md:col-span-2";
const DURATIONS = [15, 30, 45, 60, 90, 120, 180, 240, 480];
const durationWords = (minutes: number) => { const hours = Math.floor(minutes / 60), rest = minutes % 60; return !hours ? `${rest} min` : rest ? `${hours} h ${rest}` : `${hours} h`; };
const pad = (value: number) => String(value).padStart(2, "0");
const localDay = (date: Date) => readerToday(date);
const localTime = (date: Date) => `${pad(date.getHours())}:${pad(date.getMinutes())}`;
const localInput = (date: Date) => Number.isFinite(date.getTime()) ? `${localDay(date)}T${localTime(date)}` : "";
/** The next half hour: most meetings begin on one. */
function nextHalfHour() { const date = new Date(); date.setMinutes(date.getMinutes() < 30 ? 30 : 60, 0, 0); return date; }

/** When it takes place, as people say it: a day, an hour, and how long. What is sent stays a beginning and an end. */
function useSlot(value: MeetingFormValue | undefined, creating: boolean) {
  const start = value?.startAt ? new Date(value.startAt) : creating && !value?.title ? nextHalfHour() : null;
  const end = value?.endAt ? new Date(value.endAt) : null;
  const length = start && end ? Math.round((end.getTime() - start.getTime()) / 60_000) : 60;
  const [day, setDay] = useState(start ? localDay(start) : "");
  const [time, setTime] = useState(start ? localTime(start) : "");
  const [duration, setDuration] = useState(DURATIONS.includes(length) ? String(length) : "other");
  const [otherEnd, setOtherEnd] = useState(end ? localInput(end) : "");
  const startAt = day && time ? `${day}T${time}` : "";
  const endAt = duration === "other" ? otherEnd : startAt ? localInput(new Date(new Date(startAt).getTime() + Number(duration) * 60_000)) : "";
  return {
    day, setDay, time, setTime, duration, otherEnd, setOtherEnd, startAt, endAt,
    setDuration: (next: string) => { if (next === "other" && endAt) setOtherEnd(endAt); setDuration(next); },
    now: () => { const date = new Date(); setDay(localDay(date)); setTime(localTime(date)); },
  };
}

/** One meeting, planned in six answers. The rest has a sensible value and waits behind "More options". */
export function EnterpriseMeetingForm({ title, members, departments, value, onSubmit, onClose, organizationId, initialGroupId, duplicate = false, onSaveDraft, onDiscardDraft, canChangeGroup = false, submitting = false, error = "", currentUserId = "" }: {
  title: string; members: EnterpriseChoice[]; departments: EnterpriseChoice[]; value?: MeetingFormValue; canChangeGroup?: boolean; onSubmit: (event: FormEvent<HTMLFormElement>) => void; onClose: () => void; organizationId: string; initialGroupId?: string | null;
  duplicate?: boolean; onSaveDraft?: (form: FormData) => void; onDiscardDraft?: () => void; submitting?: boolean; error?: string; currentUserId?: string;
}) {
  const locale = useProfessionalErpLocale();
  const t = workText(locale);
  const creating = !value || duplicate;
  const slot = useSlot(value, creating);
  const [name, setName] = useState(value?.title || "");
  const [selected, setSelected] = useState(() => value?.participantIds || []);
  const [participantSearch, setParticipantSearch] = useState("");
  const [locationMode, setLocationMode] = useState(value?.locationMode || "ONLINE");
  const [conferenceMode, setConferenceMode] = useState(value?.conferenceMode || "EXTERNAL");
  const [mediaAvailable, setMediaAvailable] = useState<boolean | null>(null);
  const [options, setOptions] = useState(Boolean(initialGroupId));
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const controller = new AbortController();
    setMediaAvailable(null);
    void fetch(`/api/enterprise/${encodeURIComponent(organizationId)}/meetings?conferenceAvailability=1`, { cache: "no-store", signal: controller.signal })
      .then(async (response) => { if (!response.ok) throw Error("UNAVAILABLE"); const read = await response.json(); if (!controller.signal.aborted) setMediaAvailable(read.available === true); })
      .catch(() => { if (!controller.signal.aborted) setMediaAvailable(false); });
    return () => controller.abort();
  }, [organizationId]);
  const [groupMode, setGroupMode] = useState(!creating ? "keep" : initialGroupId ? "existing" : "new");
  const [groupName, setGroupName] = useState(value?.newGroupName || "");
  const [recurrenceFrequency, setRecurrenceFrequency] = useState(value?.recurrenceFrequency || "");
  const [recurrenceInterval, setRecurrenceInterval] = useState(String(value?.recurrenceInterval || 1));
  const [recurrenceCount, setRecurrenceCount] = useState(String(value?.recurrenceCount || 2));
  const [groups, setGroups] = useState<EnterpriseChoice[]>([]);
  const [groupSearch, setGroupSearch] = useState("");
  const [groupId, setGroupId] = useState(initialGroupId || "");
  const [requestedGroupId, setRequestedGroupId] = useState(initialGroupId || "");
  const [groupLoading, setGroupLoading] = useState(false);
  const [groupError, setGroupError] = useState(false);
  useEffect(() => {
    if ((!creating && !canChangeGroup) || groupMode !== "existing") return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setGroupLoading(true);
      setGroupError(false);
      const query = new URLSearchParams({ groupOptions: "1", groupSearch });
      if (requestedGroupId) query.set("selectedGroupId", requestedGroupId);
      void fetch(`/api/enterprise/${encodeURIComponent(organizationId)}/meetings?${query}`, { cache: "no-store", signal: controller.signal })
        .then(async (response) => {
          if (!response.ok) throw new Error("GROUPS_UNAVAILABLE");
          const read = await response.json() as { groups: Array<{ id: string; name: string }> };
          if (!controller.signal.aborted) setGroups(read.groups.map((group) => ({ id: group.id, label: group.name })));
        }).catch(() => { if (!controller.signal.aborted) { setGroups([]); setGroupError(true); } })
        .finally(() => { if (!controller.signal.aborted) setGroupLoading(false); });
    }, 250);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [organizationId, creating, canChangeGroup, groupMode, groupSearch, requestedGroupId]);

  const needsPhysicalLocation = locationMode === "PHYSICAL" || locationMode === "HYBRID";
  const nativeSelected = Boolean(nativeMeetingCallType(conferenceMode));
  const needsMeetingLink = (locationMode === "ONLINE" || locationMode === "HYBRID") && !nativeSelected;
  // A historical selection remains visible and editable without silently changing its type.
  const preservingNative = !creating && value?.conferenceMode === conferenceMode;
  const nativeBlocked = locationMode !== "PHYSICAL" && nativeSelected && mediaAvailable !== true && !preservingNative;
  const conferenceChoices = MEETING_CONFERENCE_MODES.filter((id) => id === "EXTERNAL" || mediaAvailable === true || id === conferenceMode);
  const choosesGroup = creating || canChangeGroup;
  const groupMissing = choosesGroup && groupMode === "existing" && (groupLoading || groupError || !groups.some((group) => group.id === groupId));
  // A meeting has its group: unless another is chosen, a new one is named after it.
  const newGroupName = (groupName.trim() || name.trim()).slice(0, 120);
  const nameOf = (id: string) => members.find((member) => member.id === id)?.label || value?.participantNames?.[id] || enterpriseCoreT(locale, "meetings.attendance.unknownMember");
  const wanted = participantSearch.trim().toLocaleLowerCase();
  const free = members.filter((member) => !selected.includes(member.id) && member.id !== currentUserId && (!wanted || member.label.toLocaleLowerCase().includes(wanted)));
  const proposed = free.slice(0, 5);
  const form = () => body.current?.closest("form");

  return <FinanceFormDialog open locale={locale} title={title} formId="enterprise-meeting" submitLabel={t(creating ? "mt.plan" : "save")} busy={submitting} error={error} disabled={nativeBlocked || groupMissing} className="max-w-2xl" onClose={onClose}
    onSubmit={(event) => { if (nativeBlocked || groupMissing) { event.preventDefault(); return; } onSubmit(event); }}>
    <div ref={body} className={GRID}>
      <div className={WIDE}><Field label={t("title")} help=""><Input name="title" required minLength={3} maxLength={180} value={name} onChange={(event) => setName(event.target.value)} autoComplete="off" /></Field></div>
      <Field label={t("mt.day")} help=""><Input type="date" required value={slot.day} onChange={(event) => slot.setDay(event.target.value)} /></Field>
      <div className="grid min-w-0 grid-cols-2 gap-3">
        <Field label={t("mt.start")} help=""><Input type="time" required value={slot.time} onChange={(event) => slot.setTime(event.target.value)} /></Field>
        <Field label={t("mt.duration")} help=""><NativeSelect required value={slot.duration} onChange={slot.setDuration} items={[...DURATIONS.map((minutes) => ({ id: String(minutes), label: durationWords(minutes) })), { id: "other", label: t("mt.otherEnd") }]} /></Field>
      </div>
      {slot.duration === "other" ? <div className={WIDE}><Field label={t("mt.end")} help=""><Input type="datetime-local" required value={slot.otherEnd} min={slot.startAt || undefined} onChange={(event) => slot.setOtherEnd(event.target.value)} /></Field></div> : null}
      <input type="hidden" name="startAt" value={slot.startAt} /><input type="hidden" name="endAt" value={slot.endAt} />

      <fieldset className={`grid gap-2 ${WIDE}`}><legend className="mb-1.5 text-meta font-medium text-dtsc-ink">{enterpriseCoreT(locale, "meetings.participants.2")}{selected.length ? ` · ${selected.length}` : ""}</legend>
        {selected.length ? <ul className="divide-y divide-dtsc-border border-y border-dtsc-border">{selected.map((id) => <li key={id} className="flex min-w-0 items-center gap-2 py-1.5">
          <input type="hidden" name="participantIds" value={id} /><span className="min-w-0 flex-1 text-body text-dtsc-ink [overflow-wrap:anywhere]">{nameOf(id)}</span>
          <select name={"participantRole:" + id} aria-label={nameOf(id) + " · " + enterpriseCoreT(locale, "meetings.participant.role")} defaultValue={value?.participantRoles?.[id] || "PARTICIPANT"} className="h-11 w-36 min-w-0 shrink-0 truncate rounded-control border border-dtsc-border bg-dtsc-surface px-2 text-base text-dtsc-ink md:text-sm">{MEETING_PARTICIPANT_ROLES.map((role) => <option key={role} value={role}>{roleLabel(locale, role)}</option>)}</select>
          <Button type="button" variant="ghost" size="icon" aria-label={t("mt.removePerson", { name: nameOf(id) })} onClick={() => setSelected((current) => current.filter((entry) => entry !== id))}><X aria-hidden="true" /></Button>
        </li>)}</ul> : null}
        {selected.length < 100 ? <>
          <Input type="search" aria-label={enterpriseCoreT(locale, "meetings.participant.search")} value={participantSearch} onChange={(event) => setParticipantSearch(event.target.value)} placeholder={enterpriseCoreT(locale, "meetings.participant.search")} autoComplete="off" onKeyDown={(event) => { if (event.key !== "Enter") return; event.preventDefault(); if (wanted && proposed[0]) { setSelected((current) => [...current, proposed[0].id]); setParticipantSearch(""); } }} />
          <div className="flex min-w-0 flex-wrap gap-2">{proposed.map((member) => <Button key={member.id} type="button" variant="outline" className="max-w-full" aria-label={t("mt.invitePerson", { name: member.label })} onClick={() => { setSelected((current) => [...current, member.id]); setParticipantSearch(""); }}><Plus aria-hidden="true" /><span className="min-w-0 truncate">{member.label}</span></Button>)}</div>
          {free.length > proposed.length ? <p className="text-meta text-dtsc-muted">{t("mt.morePeople", { count: free.length - proposed.length })}</p> : !free.length && wanted ? <p role="status" className="text-meta text-dtsc-muted">{t("notFound")}</p> : null}
        </> : null}
      </fieldset>

      <Field label={t("mt.where")} help=""><NativeSelect name="locationMode" required value={locationMode} onChange={setLocationMode} items={MEETING_LOCATION_MODES.map((id) => ({ id, label: meetingLocationModeLabel(locale, id) }))} /></Field>
      {locationMode !== "PHYSICAL" ? <Field label={enterpriseCoreT(locale, "meetings.conference.mode")} help={enterpriseCoreT(locale, mediaAvailable === true ? "meetings.conference.available" : mediaAvailable === null ? "meetings.conference.checking" : "meetings.conference.pending")}><NativeSelect name="conferenceMode" required value={conferenceMode} onChange={setConferenceMode} items={conferenceChoices.map((id) => ({ id, label: enterpriseCoreT(locale, id === "DTSC_AUDIO" ? "meetings.conference.audio" : id === "DTSC_VIDEO" ? "meetings.conference.video" : "meetings.conference.external") }))} /></Field> : null}
      {needsPhysicalLocation ? <Field label={t("mt.place")} help=""><Input name="physicalLocation" required aria-required="true" maxLength={500} defaultValue={value?.physicalLocation || ""} /></Field> : null}
      {needsMeetingLink ? <div className={WIDE}><Field label={enterpriseCoreT(locale, "meetings.form.meeting.link")} help={t("mt.linkHelp")}><Input name="meetingLink" type="url" inputMode="url" required aria-required="true" maxLength={1000} placeholder="https://" defaultValue={value?.meetingLink || ""} /></Field></div> : null}

      <details className={WIDE} open={options} onToggle={(event) => setOptions(event.currentTarget.open)} onInvalidCapture={() => setOptions(true)}>
        <summary className="flex min-h-11 w-fit cursor-pointer items-center rounded-control text-body font-semibold text-dtsc-blue focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus">{t("dc.more")}</summary>
        <div className={`${GRID} pt-2`}>
          <div className={WIDE}><Field label={enterpriseCoreT(locale, "meetings.form.agenda")} help=""><textarea name="agenda" rows={4} maxLength={8000} defaultValue={value?.agenda || ""} className={FINANCE_TEXTAREA} /></Field></div>
          <Field label={enterpriseCoreT(locale, "meetings.reminder.label")} help={t("mt.reminderHelp")}><NativeSelect name="reminderMinutes" defaultValue={String(value?.reminderMinutes ?? (creating && !value ? 15 : 0))} items={([0, 15, 30, 60, 1440] as const).map((minutes) => ({ id: String(minutes), label: enterpriseCoreT(locale, `meetings.reminder.${minutes}`) }))} /></Field>
          <Field label={t("department")} help=""><NativeSelect name="departmentId" defaultValue={value?.departmentId || ""} items={[{ id: "", label: t("noDepartment") }, ...departments]} /></Field>
          {creating ? <div className={recurrenceFrequency ? WIDE : "min-w-0"}><Field label={t("mt.repeat")} help={recurrenceFrequency ? enterpriseCoreT(locale, "meetings.recurrence.help") : ""}><NativeSelect name="recurrenceFrequency" value={recurrenceFrequency} onChange={setRecurrenceFrequency} items={[{ id: "", label: enterpriseCoreT(locale, "meetings.recurrence.none") }, { id: "DAILY", label: enterpriseCoreT(locale, "meetings.recurrence.DAILY") }, { id: "WEEKLY", label: enterpriseCoreT(locale, "meetings.recurrence.WEEKLY") }, { id: "MONTHLY", label: enterpriseCoreT(locale, "meetings.recurrence.MONTHLY") }]} /></Field></div> : null}
          {creating && recurrenceFrequency ? <><Field label={enterpriseCoreT(locale, "meetings.recurrence.interval")} help=""><Input name="recurrenceInterval" type="number" min={1} max={4} required value={recurrenceInterval} onChange={(event) => setRecurrenceInterval(event.target.value)} /></Field><Field label={enterpriseCoreT(locale, "meetings.recurrence.count")} help=""><Input name="recurrenceCount" type="number" min={2} max={8} required value={recurrenceCount} onChange={(event) => setRecurrenceCount(event.target.value)} /></Field></> : null}
          {choosesGroup ? <>
            <div className={WIDE}><Field label={enterpriseCoreT(locale, "meetings.group.choice")} help={t("mt.groupHelp")}><NativeSelect required value={groupMode} onChange={(mode) => { setGroupMode(mode); setGroupId(""); setRequestedGroupId(""); setGroups([]); }} items={[...(!creating ? [{ id: "keep", label: enterpriseCoreT(locale, "meetings.group.keep") }] : []), { id: "new", label: enterpriseCoreT(locale, "meetings.group.new") }, { id: "existing", label: enterpriseCoreT(locale, "meetings.group.existing") }]} /></Field></div>
            {groupMode === "existing" ? <>
              <Field label={enterpriseCoreT(locale, "meetings.group.search")} help=""><Input value={groupSearch} onChange={(event) => { setGroupSearch(event.target.value); setGroupId(""); setRequestedGroupId(""); setGroups([]); }} maxLength={120} /></Field>
              <Field label={enterpriseCoreT(locale, "meetings.group.existing")} help=""><NativeSelect name="collaborationGroupId" required items={groups} value={groupId} onChange={setGroupId} disabled={groupLoading || groupError} /></Field>
              {groupLoading ? <p role="status" className={`text-meta text-dtsc-muted ${WIDE}`}>{enterpriseCoreT(locale, "common.loading")}</p> : groupError ? <p role="alert" className={`text-meta text-dtsc-danger ${WIDE}`}>{enterpriseCoreT(locale, "meetings.group.unavailable")}</p> : !groups.length ? <p className={`text-meta text-dtsc-muted ${WIDE}`}>{enterpriseCoreT(locale, "meetings.group.empty")}</p> : null}
            </> : null}
            {groupMode === "new" ? <div className={WIDE}><Field label={enterpriseCoreT(locale, "meetings.group.name")} help={enterpriseCoreT(locale, "meetings.group.inviteHelp")}><Input maxLength={120} value={groupName} placeholder={name.trim().slice(0, 120)} onChange={(event) => setGroupName(event.target.value)} /></Field></div> : null}
          </> : null}
          {creating ? <div className={WIDE}><MeetingPlanningPanel organizationId={organizationId} startAt={slot.startAt} endAt={slot.endAt} participantIds={selected} members={members} locale={locale} recurrence={recurrenceFrequency ? { frequency: recurrenceFrequency, interval: recurrenceInterval, count: recurrenceCount } : undefined} /></div> : null}
        </div>
      </details>
      {choosesGroup && groupMode === "new" ? <input type="hidden" name="newGroupName" value={newGroupName} /> : null}
      {creating ? <p className={`text-meta text-dtsc-muted ${WIDE}`}>{t("mt.told")}</p> : null}
      {creating ? <div className={`flex flex-wrap gap-2 ${WIDE}`}>
        <Button type="button" variant="ghost" disabled={submitting} onClick={slot.now}>{enterpriseCoreT(locale, "meetings.quick.now")}</Button>
        {onSaveDraft ? <Button type="button" variant="ghost" disabled={submitting || groupLoading} onClick={() => { const current = form(); if (current) onSaveDraft(new FormData(current)); }}>{t("mt.keepDraft")}</Button> : null}
        {onDiscardDraft ? <Button type="button" variant="ghost" className="text-dtsc-danger" disabled={submitting} onClick={onDiscardDraft}>{enterpriseCoreT(locale, "meetings.draft.discard")}</Button> : null}
      </div> : null}
    </div>
  </FinanceFormDialog>;
}
