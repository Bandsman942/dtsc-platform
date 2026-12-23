"use client";

import { useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, NativeSelect, type EnterpriseChoice } from "@/components/enterprise/core-v2/erp-v2-ui";
import { enterpriseCoreT } from "@/lib/enterprise-core-i18n";
import { MeetingPlanningPanel } from "@/components/enterprise/core-v2/meeting-planning-panel";
import { MEETING_PARTICIPANT_ROLES } from "@/lib/enterprise/core-v2/constants";
import { MEETING_CONFERENCE_MODES, nativeMeetingCallType } from "@/lib/enterprise/core-v2/meeting-conference";

export type MeetingFormValue = { newGroupName?:string; recurrenceFrequency?:string; recurrenceInterval?:number; recurrenceCount?:number|null; reminderMinutes?:number; title?: string; agenda?: string | null; startAt?: string | null; endAt?: string | null; locationMode?: string; conferenceMode?: string | null; physicalLocation?: string | null; meetingLink?: string | null; departmentId?: string | null; participantIds?: string[]; participantRoles?: Record<string, string> };

export function EnterpriseMeetingForm({ locale, members, departments, value, onSubmit, organizationId, initialGroupId, duplicate = false, onSaveDraft,onDiscardDraft, canChangeGroup = false, submitting = false }: { locale?: string | null; members: EnterpriseChoice[]; departments: EnterpriseChoice[]; value?: MeetingFormValue; canChangeGroup?: boolean; onSubmit: (event: FormEvent<HTMLFormElement>) => void; organizationId?: string; initialGroupId?: string | null; duplicate?: boolean; onSaveDraft?:(form:FormData)=>void; onDiscardDraft?:()=>void; submitting?: boolean }) {
  const creating = !value || duplicate;
  const [selected, setSelected] = useState(() => new Set(value?.participantIds || []));
  const [participantSearch, setParticipantSearch] = useState("");
  const [startAt, setStartAt] = useState(toLocalInput(value?.startAt));
  const [endAt, setEndAt] = useState(toLocalInput(value?.endAt));
  const [locationMode, setLocationMode] = useState(value?.locationMode || "ONLINE");
  const [conferenceMode, setConferenceMode] = useState(value?.conferenceMode || "EXTERNAL");
  const [mediaAvailable, setMediaAvailable] = useState<boolean | null>(null);
  useEffect(() => {
    if (!organizationId) return;
    const controller = new AbortController();
    setMediaAvailable(null);
    void fetch(`/api/enterprise/${encodeURIComponent(organizationId)}/meetings?conferenceAvailability=1`, { cache: "no-store", signal: controller.signal })
      .then(async response => { if (!response.ok) throw Error("UNAVAILABLE"); const body = await response.json(); if (!controller.signal.aborted) setMediaAvailable(body.available === true); })
      .catch(() => { if (!controller.signal.aborted) setMediaAvailable(false); });
    return () => controller.abort();
  }, [organizationId]);
  const [groupMode, setGroupMode] = useState(!creating ? "keep" : initialGroupId ? "existing" : value?.newGroupName ? "new" : "");
  const [recurrenceFrequency,setRecurrenceFrequency]=useState(value?.recurrenceFrequency||"");
  const [recurrenceInterval,setRecurrenceInterval]=useState(String(value?.recurrenceInterval||1));
  const [recurrenceCount,setRecurrenceCount]=useState(String(value?.recurrenceCount||2));
  const [groups, setGroups] = useState<EnterpriseChoice[]>([]);
  const [groupSearch, setGroupSearch] = useState("");
  const [groupId, setGroupId] = useState(initialGroupId || "");
  const [requestedGroupId, setRequestedGroupId] = useState(initialGroupId || "");
  const [groupLoading, setGroupLoading] = useState(false);
  const [groupError, setGroupError] = useState(false);
  useEffect(() => {
    if (!organizationId || (!creating && !canChangeGroup) || groupMode !== "existing") return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setGroupLoading(true);
      setGroupError(false);
      const query = new URLSearchParams({ groupOptions: "1", groupSearch });
      if (requestedGroupId) query.set("selectedGroupId", requestedGroupId);
      void fetch(`/api/enterprise/${encodeURIComponent(organizationId)}/meetings?${query}`, { cache: "no-store", signal: controller.signal })
        .then(async (response) => {
          if (!response.ok) throw new Error("GROUPS_UNAVAILABLE");
          const body = await response.json() as { groups: Array<{ id: string; name: string }> };
          if (!controller.signal.aborted) setGroups(body.groups.map((group) => ({ id: group.id, label: group.name })));
        }).catch(() => { if (!controller.signal.aborted) { setGroups([]); setGroupError(true); } })
        .finally(() => { if (!controller.signal.aborted) setGroupLoading(false); });
    }, 250);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [organizationId, creating, canChangeGroup, groupMode, groupSearch, requestedGroupId]);
  function changeStart(event: ChangeEvent<HTMLInputElement>) { setStartAt(event.target.value); }
  function changeEnd(event: ChangeEvent<HTMLInputElement>) { setEndAt(event.target.value); }
  const needsPhysicalLocation = locationMode === "PHYSICAL" || locationMode === "HYBRID";
  const needsMeetingLink = (locationMode === "ONLINE" || locationMode === "HYBRID") && !nativeMeetingCallType(conferenceMode);

  const nativeSelected = Boolean(nativeMeetingCallType(conferenceMode));
  // A historical selection remains visible and editable without silently changing its type.
  const preservingNative = !creating && value?.conferenceMode === conferenceMode;
  const nativeBlocked = locationMode !== "PHYSICAL" && nativeSelected && mediaAvailable !== true && !preservingNative;
  const conferenceChoices = MEETING_CONFERENCE_MODES.filter(id => id === "EXTERNAL" || mediaAvailable === true || id === conferenceMode);
  return <form onSubmit={event => { if (nativeBlocked) { event.preventDefault(); return; } onSubmit(event); }} className="grid min-w-0 max-w-full grid-cols-[minmax(0,1fr)] gap-3">
    {creating ? <div className="flex flex-wrap items-center gap-2"><Button type="button" variant="outline" size="sm" onClick={()=>{const now=new Date();setStartAt(toLocalInput(now.toISOString()));setEndAt(toLocalInput(new Date(now.getTime()+3600000).toISOString()));}}>{enterpriseCoreT(locale,"meetings.quick.now")}</Button><span className="text-xs text-dtsc-muted">{enterpriseCoreT(locale,"meetings.quick.help")}</span></div>:null}
    <div className="grid gap-3 md:grid-cols-2">
      <Field label={enterpriseCoreT(locale, "tasks.form.title")}><Input name="title" required minLength={3} defaultValue={value?.title || ""} /></Field>
      <Field label={enterpriseCoreT(locale, "tasks.form.department")}><NativeSelect name="departmentId" defaultValue={value?.departmentId || ""} items={departments} /></Field>
      <Field label={enterpriseCoreT(locale, "meetings.start")}><Input name="startAt" type="datetime-local" required value={startAt} onChange={changeStart} /></Field>
      <Field label={enterpriseCoreT(locale, "meetings.end")}><Input name="endAt" type="datetime-local" required value={endAt} onChange={changeEnd} /></Field>
      <Field label={enterpriseCoreT(locale, "meetings.form.mode")}><NativeSelect name="locationMode" required value={locationMode} onChange={setLocationMode} items={[{ id: "ONLINE", label: enterpriseCoreT(locale, "meeting.locationMode.ONLINE") }, { id: "PHYSICAL", label: enterpriseCoreT(locale, "meeting.locationMode.PHYSICAL") }, { id: "HYBRID", label: enterpriseCoreT(locale, "meeting.locationMode.HYBRID") }]} /></Field>
      {locationMode !== "PHYSICAL" ? <Field label={enterpriseCoreT(locale, "meetings.conference.mode")} help={enterpriseCoreT(locale, mediaAvailable === true ? "meetings.conference.available" : mediaAvailable === null && organizationId ? "meetings.conference.checking" : "meetings.conference.pending")}><NativeSelect name="conferenceMode" required value={conferenceMode} onChange={setConferenceMode} items={conferenceChoices.map((id) => ({ id, label: enterpriseCoreT(locale, id === "DTSC_AUDIO" ? "meetings.conference.audio" : id === "DTSC_VIDEO" ? "meetings.conference.video" : "meetings.conference.external") }))} /></Field> : null}
      {needsPhysicalLocation ? <Field label={enterpriseCoreT(locale, "meetings.form.physical.location")}><Input name="physicalLocation" required aria-required="true" defaultValue={value?.physicalLocation || ""} /></Field> : null}
      {needsMeetingLink ? <Field label={enterpriseCoreT(locale, "meetings.form.meeting.link")}><Input name="meetingLink" type="url" required aria-required="true" defaultValue={value?.meetingLink || ""} /></Field> : null}
    </div>
    {organizationId ? <Field label={enterpriseCoreT(locale,"meetings.reminder.label")} help={enterpriseCoreT(locale,"meetings.reminder.help")}><NativeSelect name="reminderMinutes" defaultValue={String(value?.reminderMinutes||0)} items={([0,15,30,60,1440] as const).map(minutes=>({id:String(minutes),label:enterpriseCoreT(locale,`meetings.reminder.${minutes}`)}))}/></Field>:null}
    {creating && organizationId ? <section className="grid min-w-0 gap-2 rounded-xl border border-dtsc-border p-3">
      <Field label={enterpriseCoreT(locale,"meetings.recurrence.frequency")} help={enterpriseCoreT(locale,"meetings.recurrence.help")}><NativeSelect name="recurrenceFrequency" value={recurrenceFrequency} onChange={setRecurrenceFrequency} items={[{id:"",label:enterpriseCoreT(locale,"meetings.recurrence.none")},{id:"DAILY",label:enterpriseCoreT(locale,"meetings.recurrence.DAILY")},{id:"WEEKLY",label:enterpriseCoreT(locale,"meetings.recurrence.WEEKLY")},{id:"MONTHLY",label:enterpriseCoreT(locale,"meetings.recurrence.MONTHLY")}]} /></Field>
      {recurrenceFrequency ? <div className="grid gap-2 sm:grid-cols-2"><Field label={enterpriseCoreT(locale,"meetings.recurrence.interval")}><Input name="recurrenceInterval" type="number" min={1} max={4} required value={recurrenceInterval} onChange={event=>setRecurrenceInterval(event.target.value)} /></Field><Field label={enterpriseCoreT(locale,"meetings.recurrence.count")}><Input name="recurrenceCount" type="number" min={2} max={8} required value={recurrenceCount} onChange={event=>setRecurrenceCount(event.target.value)} /></Field></div> : null}
    </section> : null}
    {(creating || canChangeGroup) && organizationId ? <section className="grid min-w-0 gap-3 rounded-xl border border-dtsc-border p-3">
      <Field label={enterpriseCoreT(locale, "meetings.group.choice")} help={enterpriseCoreT(locale, "meetings.group.help")}>
        <NativeSelect required value={groupMode} onChange={(mode) => { setGroupMode(mode); setGroupId(""); setRequestedGroupId(""); setGroups([]); }} items={[...(!creating ? [{ id: "keep", label: enterpriseCoreT(locale, "meetings.group.keep") }] : []), { id: "existing", label: enterpriseCoreT(locale, "meetings.group.existing") }, { id: "new", label: enterpriseCoreT(locale, "meetings.group.new") }]} />
      </Field>
      {groupMode === "existing" ? <>
        <Field label={enterpriseCoreT(locale, "meetings.group.search")}><Input value={groupSearch} onChange={(event) => { setGroupSearch(event.target.value); setGroupId(""); setRequestedGroupId(""); setGroups([]); }} maxLength={120} /></Field>
        <Field label={enterpriseCoreT(locale, "meetings.group.existing")}><NativeSelect name="collaborationGroupId" required items={groups} value={groupId} onChange={setGroupId} disabled={groupLoading || groupError} /></Field>
        {groupLoading ? <p role="status" className="text-sm text-dtsc-muted">{enterpriseCoreT(locale, "common.loading")}</p> : groupError ? <p role="alert" className="text-sm text-dtsc-muted">{enterpriseCoreT(locale, "meetings.group.unavailable")}</p> : !groups.length ? <p className="text-sm text-dtsc-muted">{enterpriseCoreT(locale, "meetings.group.empty")}</p> : null}
      </> : null}
      {groupMode === "new" ? <Field label={enterpriseCoreT(locale, "meetings.group.name")} help={enterpriseCoreT(locale, "meetings.group.inviteHelp")}><Input name="newGroupName" minLength={2} maxLength={120} defaultValue={value?.newGroupName||""} required /></Field> : null}
    </section> : null}
    <Field label={enterpriseCoreT(locale, "meetings.form.agenda")}><textarea name="agenda" defaultValue={value?.agenda || ""} className="min-h-28 w-full rounded-xl border border-dtsc-border bg-dtsc-surface p-3 text-sm" /></Field>
    <Field label={enterpriseCoreT(locale, "meetings.participants.2")} help={enterpriseCoreT(locale, "meetings.form.only.active.organization.members.are.accepted.by.the")}>
      <Input value={participantSearch} onChange={(event) => setParticipantSearch(event.target.value)} placeholder={enterpriseCoreT(locale, "meetings.participant.search")} />
      <p className="text-xs text-dtsc-muted">{selected.size} / 100 · {enterpriseCoreT(locale, "meetings.participant.selected")}</p>
      <div className="grid max-h-72 gap-2 overflow-y-auto rounded-xl border border-dtsc-border p-3 sm:grid-cols-2">
        {members.map((member) => <div key={member.id} hidden={Boolean(participantSearch.trim() && !member.label.toLocaleLowerCase().includes(participantSearch.trim().toLocaleLowerCase()))} className="min-w-0 rounded-lg border border-dtsc-border p-2">
          <label className="flex min-w-0 items-center gap-2 text-sm"><input type="checkbox" name="participantIds" value={member.id} checked={selected.has(member.id)} disabled={!selected.has(member.id) && selected.size >= 100} onChange={(event) => setSelected((previous) => { const next = new Set(previous); if (event.target.checked) next.add(member.id); else next.delete(member.id); return next; })} /><span className="min-w-0 truncate">{member.label}</span></label>
          <select aria-label={member.label + " · " + enterpriseCoreT(locale, "meetings.participant.role")} name={"participantRole:" + member.id} disabled={!selected.has(member.id)} defaultValue={value?.participantRoles?.[member.id] || "PARTICIPANT"} className="mt-1 w-full min-w-0 rounded-lg border border-dtsc-border bg-dtsc-surface px-2 py-1 text-xs disabled:opacity-50">{MEETING_PARTICIPANT_ROLES.map((role) => <option key={role} value={role}>{enterpriseCoreT(locale, role === "SECRETARY" ? "meetings.role.SECRETARY" : role === "COORGANIZER" ? "meetings.role.COORGANIZER" : role === "OPTIONAL" ? "meetings.role.OPTIONAL" : role === "OBSERVER" ? "meetings.role.OBSERVER" : "meetings.role.PARTICIPANT")}</option>)}</select>
        </div>)}
      </div>
    </Field>
    {creating && organizationId ? <MeetingPlanningPanel organizationId={organizationId} startAt={startAt} endAt={endAt} participantIds={[...selected]} members={members} locale={locale} recurrence={recurrenceFrequency?{frequency:recurrenceFrequency,interval:recurrenceInterval,count:recurrenceCount}:undefined} /> : null}
    {creating&&onSaveDraft?<div className="flex flex-wrap gap-2"><Button type="button" variant="outline" disabled={submitting||groupLoading} onClick={event=>{const form=event.currentTarget.closest("form");if(form)onSaveDraft(new FormData(form));}}>{enterpriseCoreT(locale,"meetings.draft.save")}</Button>{onDiscardDraft?<Button type="button" variant="outline" disabled={submitting} onClick={onDiscardDraft}>{enterpriseCoreT(locale,"meetings.draft.discard")}</Button>:null}</div>:null}
    <Button disabled={nativeBlocked || submitting || ((creating || canChangeGroup) && Boolean(organizationId) && (!groupMode || (groupMode === "existing" && (groupLoading || groupError || !groups.some((group) => group.id === groupId)))))} className="w-full bg-dtsc-action hover:bg-dtsc-action-hover text-dtsc-action-text sm:w-fit">{!creating ? enterpriseCoreT(locale, "meetings.form.save.meeting") : enterpriseCoreT(locale, "meetings.form.schedule.meeting")}</Button>
  </form>;
}

function toLocalInput(value?: string | null) {
  if (!value) return "";
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}
