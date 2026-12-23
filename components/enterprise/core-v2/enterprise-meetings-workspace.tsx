"use client";
import { draftPayloadFromForm,meetingDraftPayloadSchema,type MeetingDraftPayload,type MeetingDraftReference } from "@/lib/enterprise/core-v2/meeting-draft-schema";

import { ErpDesign2Metric, ErpDesign2RegisterSection } from "@/components/enterprise/professional/erp-design2-register";
import { CoordinationDesign2Tools, coordinationDesign2Locale } from "@/components/enterprise/professional/coordination-design2-tools";
import { MEETING_STATUSES } from "@/lib/enterprise/core-v2/constants";

import { enterpriseCoreT } from "@/lib/enterprise-core-i18n";

import { Archive, CheckCircle2, Eye, FileCheck2, Pencil, Play, Plus, SquareCheckBig, XCircle } from "lucide-react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { BusinessList, BusinessListItem } from "@/components/workspace/business-list";
import { ContextActions, type BusinessContextAction } from "@/components/workspace/context-actions";
import { EmptyState } from "@/components/workspace/empty-state";
import { ModuleMetrics } from "@/components/workspace/module-metrics";
import { ModuleSection } from "@/components/workspace/module-workspace";
import { StatusBadge } from "@/components/workspace/status-badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useToastMessage } from "@/components/ui/use-toast-message";
import { MeetingInvitationActions } from "@/components/enterprise/core-v2/meeting-invitation-actions";
import { MeetingLobbyPanel } from "@/components/enterprise/core-v2/meeting-lobby-panel";
import { EnterpriseMeetingForm } from "@/components/enterprise/core-v2/meeting-form";
import { MeetingCoordinationPanel } from "@/components/enterprise/core-v2/meeting-coordination-panel";
import { EnterpriseTaskForm } from "@/components/enterprise/core-v2/task-form";
import { EnterpriseRequestForm } from "@/components/enterprise/core-v2/request-form";
import { Field, NativeSelect, formatEnterpriseDate, statusLabel, statusTone, type EnterpriseChoice } from "@/components/enterprise/core-v2/erp-v2-ui";
import { enterpriseV2Mutation, useEnterpriseV2Collection } from "@/components/enterprise/core-v2/use-enterprise-v2-collection";

type Participant = { id: string; userId: string; role: string; responseStatus: string };
type Decision = { id: string; title: string; description: string | null; decidedAt: string; taskId: string | null };
type Meeting = { id: string; reminderMinutes?:number; recurrenceIndex?: number | null; recurrenceCount?: number | null; recurrenceTimezone?: string | null; title: string; agenda: string | null; organizerUserId: string; startAt: string; endAt: string; status: string; locationMode: string; conferenceMode?: string | null; physicalLocation: string | null; meetingLink: string | null; collaborationGroupId?: string | null; minutes: string | null; departmentId: string | null; revision: number; participants: Participant[]; decisions: Decision[] };
type LegacyRecord = { id: string; recordType: string; title: string; description: string | null; status: string; updatedAt: string };

export function EnterpriseMeetingsWorkspace({ organizationId, organizationName = "Entreprise", members, departments, canCreate, canManage, locale, legacyRecords = [] }: { organizationId: string; organizationName?: string; members: EnterpriseChoice[]; departments: EnterpriseChoice[]; canCreate: boolean; canManage: boolean; locale?: string | null; legacyRecords?: LegacyRecord[] }) {
  const searchParams = useSearchParams();
  const deepLinkedMeetingId = searchParams.get("meeting");
  const schedulingGroupId = searchParams.get("scheduleGroup");
  const calendarCreateRequested = searchParams.get("create") === "1";
  const [view, setView] = useState("upcoming");
  const [search, setSearch] = useState("");
  const [participant, setParticipant] = useState("");
  const [department, setDepartment] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [refreshKey, setRefreshKey] = useState(0);
  const [createOpen, setCreateOpen] = useState(Boolean(canCreate && (schedulingGroupId || calendarCreateRequested)));
  const [duplicateMeeting,setDuplicateMeeting]=useState<Meeting|null>(null);
  const [draft,setDraft]=useState<(MeetingDraftReference&{payload:MeetingDraftPayload;organizationId:string})|null>(null);
  const activeDraft=draft?.organizationId===organizationId?draft:null;
  const [draftDiscardOpen,setDraftDiscardOpen]=useState(false);
  const [requestDecision,setRequestDecision]=useState<{meeting:Meeting;decision:Decision}|null>(null);
  const [requestSaving,setRequestSaving]=useState(false);
  const [saving, setSaving] = useState(false);
  const creationRef = useRef<{ payload: string; key: string } | null>(null);
  const [detail, setDetail] = useState<Meeting | null>(null);
  const [deepLinkResolved, setDeepLinkResolved] = useState(false);
  const [edit, setEdit] = useState<Meeting | null>(null);
  const [pendingAction, setPendingAction] = useState<{ meeting: Meeting; action: string } | null>(null);
  const [actionComment, setActionComment] = useState("");
  const [actionError, setActionError] = useState("");
  const [decisionMeeting, setDecisionMeeting] = useState<Meeting | null>(null);
  const [taskDecision, setTaskDecision] = useState<{ meeting: Meeting; decision: Decision } | null>(null);
  const [message, setMessage] = useState("");
  useToastMessage(message);
  const params = useMemo(() => {
    const value = new URLSearchParams({ page: String(page), pageSize: "20", view });
    if (search.trim()) value.set("search", search.trim());
    if (participant) value.set("participant", participant);
    if (department) value.set("department", department);
    if (status) value.set("status", status);
    if (dateFrom) value.set("dateFrom", dateFrom);
    if (dateTo) value.set("dateTo", dateTo);
    return value;
  }, [dateFrom, dateTo, department, page, participant, search, status, view]);
  const collection = useEnterpriseV2Collection<Meeting>({ endpoint: `/api/enterprise/${organizationId}/meetings`, params, refreshKey });
  const currentUserId = collection.meta.currentUserId || "";

  useEffect(() => {
    if (!deepLinkedMeetingId || deepLinkResolved) return;
    const visible = collection.items.find((item) => item.id === deepLinkedMeetingId);
    if (visible) {
      setDetail(visible);
      setDeepLinkResolved(true);
      return;
    }
    if (collection.loading) return;
    void fetch(`/api/enterprise/${organizationId}/meetings/${deepLinkedMeetingId}/coordination`, { cache: "no-store" })
      .then(async (response) => ({ response, body: await response.json().catch(() => null) as { meeting?: Omit<Meeting, "decisions">; message?: string } | null }))
      .then(({ response, body }) => {
        if (response.ok && body?.meeting) setDetail({ ...body.meeting, decisions: [] });
        else setMessage(body?.message || enterpriseCoreT(locale, "meetings.this.meeting.is.unavailable"));
        setDeepLinkResolved(true);
      });
  }, [collection.items, collection.loading, deepLinkResolved, deepLinkedMeetingId, locale, organizationId]);

  function meetingPayload(form: FormData) {
    const payload = Object.fromEntries(form.entries());
    delete payload.participantIds;
    const frequency=String(form.get("recurrenceFrequency")||"");
    const recurrence=frequency ? {frequency,interval:Number(form.get("recurrenceInterval")),count:Number(form.get("recurrenceCount"))} : undefined;
    delete payload.recurrenceFrequency; delete payload.recurrenceInterval; delete payload.recurrenceCount;
    delete payload.reminderMinutes;
    for (const key of Object.keys(payload)) if (key.startsWith("participantRole:")) delete payload[key];
    const locationMode = String(payload.locationMode || "ONLINE");
    const start = new Date(String(form.get("startAt") || ""));
    const end = new Date(String(form.get("endAt") || ""));
    if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || end <= start) throw new Error(enterpriseCoreT(locale, "meetings.schedule.invalidRange"));
    return {
      ...payload,
      ...(recurrence ? {recurrence} : {}),
      reminderMinutes:Number(form.get("reminderMinutes")||0),
      startAt: start.toISOString(),
      endAt: end.toISOString(),
      physicalLocation: locationMode === "ONLINE" ? "" : String(form.get("physicalLocation") || ""),
      meetingLink: locationMode === "PHYSICAL" ? "" : String(form.get("meetingLink") || ""),
      participants: form.getAll("participantIds").map((userId) => ({ userId: String(userId), role: String(form.get("participantRole:" + userId) || "PARTICIPANT") })),
    };
  }

  async function createMeeting(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      const payload = meetingPayload(new FormData(event.currentTarget));
      const serialized = JSON.stringify(payload);
      if (!creationRef.current || creationRef.current.payload !== serialized) creationRef.current = { payload: serialized, key: crypto.randomUUID() };
      const result=await enterpriseV2Mutation(`/api/enterprise/${organizationId}/meetings`, "POST", { ...payload, requestKey: creationRef.current.key,...(activeDraft?{draftReference:{id:activeDraft.id,revision:activeDraft.revision}}:{}) });
      creationRef.current = null;
      setCreateOpen(false); setDuplicateMeeting(null); setDraft(null); setPage(1); setRefreshKey((value) => value + 1); setMessage(typeof result?.occurrenceCount==="number" && result.occurrenceCount>1 ? enterpriseCoreT(locale,"meetings.recurrence.created",{count:String(result.occurrenceCount)}) : enterpriseCoreT(locale, "meetings.meeting.scheduled")); }
    catch (error) { setMessage(error instanceof Error ? error.message : "ACTION_FAILED"); }
    finally { setSaving(false); }
  }

  async function updateMeeting(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!edit) return;
    try { await enterpriseV2Mutation(`/api/enterprise/${organizationId}/meetings/${edit.id}`, "PATCH", { ...meetingPayload(new FormData(event.currentTarget)), revision: edit.revision }); setEdit(null); setDetail(null); setRefreshKey((value) => value + 1); setMessage(enterpriseCoreT(locale, "meetings.meeting.updated")); }
    catch (error) { setMessage(error instanceof Error ? error.message : "ACTION_FAILED"); }
  }

  async function runAction() {
    if (!pendingAction) return;
    const needsReason = ["CANCEL", "ARCHIVE"].includes(pendingAction.action);
    if (needsReason && actionComment.trim().length < 3) {
      setActionError(enterpriseCoreT(locale, "meetings.action.reason.required"));
      return;
    }
    try {
      await enterpriseV2Mutation(`/api/enterprise/${organizationId}/meetings/${pendingAction.meeting.id}/actions`, "POST", { action: pendingAction.action, revision: pendingAction.meeting.revision, comment: actionComment.trim() || undefined });
      setPendingAction(null); setActionComment(""); setActionError(""); setDetail(null); setRefreshKey((value) => value + 1); setMessage(enterpriseCoreT(locale, "meetings.meeting.action.saved"));
    } catch (error) { setActionError(error instanceof Error ? error.message : "ACTION_FAILED"); }
  }

  async function createDecision(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!decisionMeeting) return;
    try { await enterpriseV2Mutation(`/api/enterprise/${organizationId}/meetings/${decisionMeeting.id}/decisions`, "POST", Object.fromEntries(new FormData(event.currentTarget).entries())); setDecisionMeeting(null); setDetail(null); setRefreshKey((value) => value + 1); setMessage(enterpriseCoreT(locale, "meetings.decision.recorded")); }
    catch (error) { setMessage(error instanceof Error ? error.message : "ACTION_FAILED"); }
  }

  async function createDecisionTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!taskDecision) return;
    try { await enterpriseV2Mutation(`/api/enterprise/${organizationId}/meetings/${taskDecision.meeting.id}/decisions/${taskDecision.decision.id}/task`, "POST", Object.fromEntries(new FormData(event.currentTarget).entries())); setTaskDecision(null); setDetail(null); setRefreshKey((value) => value + 1); setMessage(enterpriseCoreT(locale, "meetings.task.created.from.decision")); }
    catch (error) { setMessage(error instanceof Error ? error.message : "ACTION_FAILED"); }
  }

  async function createDecisionRequest(event:FormEvent<HTMLFormElement>){
    event.preventDefault();if(!requestDecision||requestSaving)return;
    setRequestSaving(true);
    try{await enterpriseV2Mutation("/api/enterprise/"+organizationId+"/meetings/"+requestDecision.meeting.id+"/decisions/"+requestDecision.decision.id+"/task?kind=request","POST",Object.fromEntries(new FormData(event.currentTarget).entries()));setRequestDecision(null);setDetail(null);setRefreshKey(value=>value+1);setMessage(enterpriseCoreT(locale,"meetings.request.created"));}catch(error){setMessage(error instanceof Error?error.message:"ACTION_FAILED");}finally{setRequestSaving(false);}
  }
  const draftEndpoint="/api/enterprise/"+encodeURIComponent(organizationId)+"/meetings?draft=1";
  async function openDraft(){
    if(saving)return;setSaving(true);
    try{const response=await fetch(draftEndpoint,{cache:"no-store"});const result=await response.json();if(!response.ok)throw Error(result.message||"MEETING_DRAFT_FORBIDDEN");if(!result.draft){setMessage(enterpriseCoreT(locale,"meetings.draft.empty"));return;}const payload=meetingDraftPayloadSchema.parse(result.draft.payload);setDraft({id:result.draft.id,revision:result.draft.revision,payload,organizationId});creationRef.current=null;setDuplicateMeeting(null);setCreateOpen(true);}catch(error){setMessage(error instanceof Error?error.message:"ACTION_FAILED");}finally{setSaving(false);}
  }
  async function saveDraft(form:FormData){
    if(saving)return;setSaving(true);
    try{await enterpriseV2Mutation(draftEndpoint,"POST",{action:"SAVE",payload:draftPayloadFromForm(form),...(activeDraft?{reference:{id:activeDraft.id,revision:activeDraft.revision}}:{})});setCreateOpen(false);setDraft(null);setDuplicateMeeting(null);creationRef.current=null;setMessage(enterpriseCoreT(locale,"meetings.draft.saved"));}catch(error){setMessage(error instanceof Error?error.message:"ACTION_FAILED");}finally{setSaving(false);}
  }
  async function discardDraft(){
    if(!activeDraft||saving)return;setSaving(true);
    try{await enterpriseV2Mutation(draftEndpoint,"POST",{action:"DISCARD",reference:{id:activeDraft.id,revision:activeDraft.revision}});setDraftDiscardOpen(false);setCreateOpen(false);setDraft(null);setMessage(enterpriseCoreT(locale,"meetings.draft.discarded"));}catch(error){setMessage(error instanceof Error?error.message:"ACTION_FAILED");}finally{setSaving(false);}
  }
  function duplicate(meeting:Meeting){if(!canCreate||meeting.organizerUserId!==currentUserId)return;creationRef.current=null;setDraft(null);setDuplicateMeeting(meeting);setCreateOpen(true);}

  function openAction(meeting: Meeting, action: string) {
    setActionComment("");
    setActionError("");
    setPendingAction({ meeting, action });
  }

  return <div className="grid min-w-0 gap-5">
    <ModuleMetrics label={enterpriseCoreT(locale, "meetings.meeting.indicators")}>
      <ErpDesign2Metric tone="sky" label={enterpriseCoreT(locale, "tasks.visible")} value={collection.pagination.total} />
      <ErpDesign2Metric tone="amber" label={enterpriseCoreT(locale, "meetings.scheduled.here")} value={collection.meta.metrics?.SCHEDULED ?? 0} />
      <ErpDesign2Metric tone="emerald" label={enterpriseCoreT(locale, "meetings.completed.here")} value={collection.meta.metrics?.COMPLETED ?? 0} />
      <ErpDesign2Metric tone="violet" label={enterpriseCoreT(locale, "tasks.historicalMetric")} value={legacyRecords.length} />
    </ModuleMetrics>
    <ErpDesign2RegisterSection title={enterpriseCoreT(locale, "meetings.meetings.minutes")} description={enterpriseCoreT(locale, "meetings.meetings.own.their.agenda.participants.minutes.and.decisions")} count={`${collection.pagination.total}`} action={canCreate ? <div className="flex flex-wrap gap-2"><Button type="button" variant="outline" disabled={saving} onClick={()=>void openDraft()}>{enterpriseCoreT(locale,"meetings.draft.open")}</Button><Button disabled={saving} onClick={() => {setDraft(null);setDuplicateMeeting(null);setCreateOpen(true);}} className="bg-dtsc-action hover:bg-dtsc-action-hover text-dtsc-action-text"><Plus className="h-4 w-4" />{enterpriseCoreT(locale, "meetings.new.meeting")}</Button></div> : undefined}>
      <div className="grid gap-2 border-y border-dtsc-border py-3 md:grid-cols-3 xl:grid-cols-5">
        <NativeSelect value={view} onChange={(value) => { setView(value || "upcoming"); setStatus(""); setPage(1); }} items={[{ id: "all", label: enterpriseCoreT(locale, "meetings.meetings") }, { id: "upcoming", label: enterpriseCoreT(locale, "meetings.upcoming") }, { id: "inProgress", label: enterpriseCoreT(locale, "meetings.view.inProgress") }, { id: "invitations", label: enterpriseCoreT(locale, "meetings.view.invitations") }, { id: "past", label: enterpriseCoreT(locale, "meetings.past") }, { id: "cancelled", label: enterpriseCoreT(locale, "meetings.cancelled") }]} />
        <Input value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} placeholder={enterpriseCoreT(locale, "meetings.search.meetings")} />
        <NativeSelect value={participant} onChange={(value) => { setParticipant(value); setPage(1); }} items={members} />
        <NativeSelect value={department} onChange={(value) => { setDepartment(value); setPage(1); }} items={departments} />

      </div>
      <CoordinationDesign2Tools kind="meetings" organizationId={organizationId} organizationName={organizationName}
        title={enterpriseCoreT(locale, "meetings.meetings.minutes")} locale={coordinationDesign2Locale(locale)} filters={params}
        status={status} statuses={[{ id: "", label: enterpriseCoreT(locale, "requests.all.statuses") }, ...MEETING_STATUSES.map((id) => ({ id, label: statusLabel(locale, id) }))]}
        onStatusChange={(next) => { setStatus(next); if (next) setView("all"); setPage(1); }} dateFrom={dateFrom} dateTo={dateTo}
        onDateChange={(from, to) => { setDateFrom(from); setDateTo(to); if (from || to) setView("all"); setPage(1); }} />
      {collection.loading ? <p className="py-8 text-center text-sm text-dtsc-muted">{enterpriseCoreT(locale, "common.loading")}</p> : collection.items.length ? <BusinessList ariaLabel={enterpriseCoreT(locale, "meetings.meetings")}>{collection.items.map((meeting) => <BusinessListItem key={meeting.id} title={meeting.title} status={<StatusBadge tone={statusTone(meeting.status)}>{statusLabel(locale, meeting.status)}</StatusBadge>} meta={`${formatEnterpriseDate(meeting.startAt, locale)} · ${meetingLocationModeLabel(locale, meeting.locationMode)} · ${meeting.participants.length} ${enterpriseCoreT(locale, "meetings.participants")}`} description={meeting.agenda || enterpriseCoreT(locale, "meetings.no.agenda")} onOpen={() => setDetail(meeting)} openLabel={enterpriseCoreT(locale, "meetings.open.named", { title: meeting.title })} actions={<ContextActions label={enterpriseCoreT(locale, "meetings.meeting.actions")} actions={meetingActions(meeting, Boolean(collection.meta.canManage ?? canManage), currentUserId, locale, setDetail, setEdit, setDecisionMeeting, openAction,canCreate?duplicate:undefined)} />} />)}</BusinessList> : <EmptyState compact title={enterpriseCoreT(locale, "meetings.no.meetings")} description={collection.error || enterpriseCoreT(locale, "meetings.no.meeting.matches.this.view")} />}
      <div className="mt-3 flex items-center justify-between border-t border-dtsc-border pt-3 text-sm text-dtsc-muted"><span>{enterpriseCoreT(locale, "common.page", { current: collection.pagination.page, total: collection.pagination.pageCount })}</span><div className="flex gap-2"><Button variant="outline" disabled={page <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))}>{enterpriseCoreT(locale, "common.previous")}</Button><Button variant="outline" disabled={page >= collection.pagination.pageCount} onClick={() => setPage((value) => value + 1)}>{enterpriseCoreT(locale, "common.next")}</Button></div></div>
    </ErpDesign2RegisterSection>
    {legacyRecords.length ? <ModuleSection title={enterpriseCoreT(locale, "meetings.historical.meetings")} description={enterpriseCoreT(locale, "meetings.legacy.meetings.and.minutes.records.remain.read.only")}><BusinessList ariaLabel={enterpriseCoreT(locale, "meetings.legacy.aria")}>{legacyRecords.map((record) => <BusinessListItem key={record.id} title={record.title} status={<StatusBadge>{enterpriseCoreT(locale, "tasks.historyBadge")}</StatusBadge>} meta={`${record.recordType} · ${statusLabel(locale, record.status)}`} description={record.description || formatEnterpriseDate(record.updatedAt, locale)} />)}</BusinessList></ModuleSection> : null}
    <Dialog open={createOpen} onClose={() => { if (!saving) { setCreateOpen(false); setDuplicateMeeting(null); setDraft(null); creationRef.current = null; } }} title={enterpriseCoreT(locale, activeDraft?"meetings.draft.open":duplicateMeeting?"meetings.duplicate.title":"meetings.new.meeting")} presentation="editor" className="h-[94dvh] max-w-4xl"><EnterpriseMeetingForm key={activeDraft?.id||duplicateMeeting?.id||"new"} locale={locale} members={members} departments={departments} organizationId={organizationId} initialGroupId={activeDraft?activeDraft.payload.collaborationGroupId:duplicateMeeting?.collaborationGroupId||(!duplicateMeeting?schedulingGroupId:null)} duplicate={Boolean(duplicateMeeting||activeDraft)} onSaveDraft={form=>void saveDraft(form)} onDiscardDraft={activeDraft?()=>setDraftDiscardOpen(true):undefined} value={activeDraft?{...activeDraft.payload,participantIds:activeDraft.payload.participants.map(p=>p.userId),participantRoles:Object.fromEntries(activeDraft.payload.participants.map(p=>[p.userId,p.role]))}:duplicateMeeting?{title:duplicateMeeting.title,agenda:duplicateMeeting.agenda,locationMode:duplicateMeeting.locationMode,conferenceMode:duplicateMeeting.conferenceMode,physicalLocation:duplicateMeeting.physicalLocation,departmentId:duplicateMeeting.departmentId,reminderMinutes:duplicateMeeting.reminderMinutes,participantIds:[],participantRoles:{}}:undefined} submitting={saving} onSubmit={createMeeting} /></Dialog>
    <Dialog open={draftDiscardOpen} onClose={()=>{if(!saving)setDraftDiscardOpen(false);}} title={enterpriseCoreT(locale,"meetings.draft.discard")}><div className="grid gap-3"><p>{enterpriseCoreT(locale,"meetings.draft.discardHelp")}</p><Button type="button" variant="outline" disabled={saving} onClick={()=>void discardDraft()}>{enterpriseCoreT(locale,"meetings.draft.discard")}</Button></div></Dialog>
    <Dialog open={Boolean(edit)} onClose={() => setEdit(null)} title={enterpriseCoreT(locale, "meetings.edit.meeting")} presentation="editor" className="h-[94dvh] max-w-4xl">{edit ? <EnterpriseMeetingForm key={edit.id} organizationId={organizationId} canChangeGroup={edit.status === "SCHEDULED" && edit.organizerUserId === currentUserId} submitting={saving} locale={locale} members={members} departments={departments} value={{ ...edit, participantIds: edit.participants.map((item) => item.userId), participantRoles: Object.fromEntries(edit.participants.map((item) => [item.userId, item.role])) }} onSubmit={updateMeeting} /> : null}</Dialog>
    <Dialog open={Boolean(detail)} onClose={() => setDetail(null)} title={detail?.title || ""} presentation="editor" className="h-[94dvh] max-w-5xl">{detail ? <MeetingDetail organizationId={organizationId} currentUserId={currentUserId} meeting={detail} members={members} locale={locale} onDecision={() => setDecisionMeeting(detail)} onTask={(decision) => setTaskDecision({ meeting: detail, decision })} onRequest={(decision)=>setRequestDecision({meeting:detail,decision})} onChanged={() => {
      const id = detail.id;
      setRefreshKey((value) => value + 1);
      void fetch(`/api/enterprise/${encodeURIComponent(organizationId)}/meetings/${encodeURIComponent(id)}`, { cache: "no-store" }).then(async (response) => {
        if (!response.ok) return;
        const body = await response.json() as { meeting?: Meeting };
        if (body.meeting) setDetail((current) => current?.id === id ? body.meeting! : current);
      }).catch(() => null);
    }} onResponse={(responseStatus, revision) => { setDetail((current) => current ? { ...current, revision, participants: current.participants.map((participant) => participant.userId === currentUserId ? { ...participant, responseStatus } : participant) } : current); setRefreshKey((value) => value + 1); }} /> : null}</Dialog>
    <Dialog open={Boolean(pendingAction)} onClose={() => { setPendingAction(null); setActionComment(""); setActionError(""); }} title={enterpriseCoreT(locale, "meetings.confirm.meeting.action")} presentation="editor" className="h-[94dvh] max-w-3xl"><div className="grid gap-4"><p className="text-sm text-dtsc-muted">{pendingAction ? meetingActionLabel(locale, pendingAction.action) : ""} · {pendingAction?.meeting.title}</p>{pendingAction && ["CANCEL", "ARCHIVE"].includes(pendingAction.action) ? <Field label={enterpriseCoreT(locale, "meetings.action.reason")}><textarea value={actionComment} onChange={(event) => { setActionComment(event.target.value); setActionError(""); }} minLength={3} required aria-invalid={Boolean(actionError)} className="min-h-32 w-full rounded-xl border border-dtsc-border bg-dtsc-surface p-3 text-sm" /></Field> : null}{actionError ? <p className="rounded-xl border border-red-300 bg-red-50 p-3 text-sm text-red-800" role="alert">{actionError}</p> : null}<Button onClick={() => void runAction()} className="bg-dtsc-action hover:bg-dtsc-action-hover text-dtsc-action-text">{enterpriseCoreT(locale, "common.confirm")}</Button></div></Dialog>
    <Dialog open={Boolean(decisionMeeting)} onClose={() => setDecisionMeeting(null)} title={enterpriseCoreT(locale, "meetings.record.a.decision")} presentation="editor" className="h-[94dvh] max-w-3xl"><form onSubmit={createDecision} className="grid gap-4"><Field label={enterpriseCoreT(locale, "meetings.decision.title")}><Input name="title" required minLength={3} /></Field><Field label={enterpriseCoreT(locale, "tasks.form.description")}><textarea name="description" className="min-h-28 w-full rounded-xl border border-dtsc-border bg-dtsc-surface p-3" /></Field><Button className="bg-dtsc-action hover:bg-dtsc-action-hover text-dtsc-action-text">{enterpriseCoreT(locale, "meetings.save.decision")}</Button></form></Dialog>
    <Dialog open={Boolean(requestDecision)} onClose={()=>{if(!requestSaving)setRequestDecision(null);}} title={enterpriseCoreT(locale,"meetings.request.create")} description={enterpriseCoreT(locale,"meetings.request.help")} presentation="editor" className="h-[94dvh] max-w-4xl">{requestDecision?<EnterpriseRequestForm key={requestDecision.decision.id} locale={locale} members={members} departments={departments} value={{requestType:"FOLLOW_UP",title:requestDecision.decision.title,description:requestDecision.decision.description||""}} onSubmit={createDecisionRequest}/>:null}</Dialog>
    <Dialog open={Boolean(taskDecision)} onClose={() => setTaskDecision(null)} title={enterpriseCoreT(locale, "meetings.create.action.from.decision")} description={taskDecision?.decision.title} presentation="editor" className="h-[94dvh] max-w-4xl"><EnterpriseTaskForm locale={locale} members={members} departments={departments} onSubmit={createDecisionTask} /></Dialog>
  </div>;
}

function MeetingDetail({ organizationId, currentUserId, meeting, members, locale, onDecision, onTask, onRequest,onChanged, onResponse }: { organizationId: string; currentUserId: string; meeting: Meeting; members: EnterpriseChoice[]; locale?: string | null; onDecision: () => void; onTask: (decision: Decision) => void; onRequest:(decision:Decision)=>void; onChanged: () => void; onResponse: (status: string, revision: number) => void }) {
  const ownInvitation = meeting.participants.find((participant) => participant.userId === currentUserId);
  const canRecordDecision = ["IN_PROGRESS", "COMPLETED"].includes(meeting.status) && (!meeting.collaborationGroupId || meeting.organizerUserId === currentUserId);
  return <div className="grid gap-5 text-sm"><div className="flex flex-wrap gap-2"><StatusBadge tone={statusTone(meeting.status)}>{statusLabel(locale, meeting.status)}</StatusBadge><StatusBadge>{meetingLocationModeLabel(locale, meeting.locationMode)}</StatusBadge>{meeting.recurrenceCount && meeting.recurrenceIndex ? <StatusBadge>{enterpriseCoreT(locale,"meetings.recurrence.occurrence")} {meeting.recurrenceIndex}/{meeting.recurrenceCount} · {meeting.recurrenceTimezone}</StatusBadge> : null}{meeting.conferenceMode === "DTSC_AUDIO" || meeting.conferenceMode === "DTSC_VIDEO" ? <StatusBadge>{enterpriseCoreT(locale, meeting.conferenceMode === "DTSC_AUDIO" ? "meetings.conference.audio" : "meetings.conference.video")}</StatusBadge> : null}</div><p className="leading-6 text-dtsc-muted">{meeting.agenda || enterpriseCoreT(locale, "meetings.no.agenda")}</p><div className="grid gap-2 border-y border-dtsc-border py-3 sm:grid-cols-2"><span>{enterpriseCoreT(locale, "meetings.start")} : {formatEnterpriseDate(meeting.startAt, locale)}</span><span>{enterpriseCoreT(locale, "meetings.end")} : {formatEnterpriseDate(meeting.endAt, locale)}</span>{meeting.physicalLocation ? <span>{enterpriseCoreT(locale, "meetings.location")} : {meeting.physicalLocation}</span> : null}{meeting.meetingLink ? <span className="min-w-0 break-all">{enterpriseCoreT(locale, "meetings.form.meeting.link")} : {meeting.meetingLink}</span> : null}<span>{enterpriseCoreT(locale, "tasks.revision")} : {meeting.revision}</span></div>{(meeting.conferenceMode === "DTSC_AUDIO" || meeting.conferenceMode === "DTSC_VIDEO") && ["SCHEDULED", "IN_PROGRESS"].includes(meeting.status) && (meeting.organizerUserId === currentUserId || (ownInvitation && ownInvitation.responseStatus !== "DECLINED")) ? <MeetingLobbyPanel key={meeting.id} organizationId={organizationId} meetingId={meeting.id} conferenceMode={meeting.conferenceMode} members={members} locale={locale} /> : null}{meeting.collaborationGroupId ? <Link className="w-fit rounded-lg border border-dtsc-border px-3 py-2 text-sm font-semibold text-dtsc-blue focus-visible:ring-2" href={`/collaborators?groupId=${encodeURIComponent(meeting.collaborationGroupId)}`}>{enterpriseCoreT(locale, "meetings.group.open")}</Link> : null}<section><h3 className="mb-2 font-black">{enterpriseCoreT(locale, "meetings.participants.2")}</h3><div className="flex flex-wrap gap-2">{meeting.participants.map((participant) => <StatusBadge key={participant.id}>{members.find((item) => item.id === participant.userId)?.label || participant.userId} · {enterpriseCoreT(locale, participant.role === "SECRETARY" ? "meetings.role.SECRETARY" : participant.role === "COORGANIZER" ? "meetings.role.COORGANIZER" : participant.role === "OPTIONAL" ? "meetings.role.OPTIONAL" : participant.role === "OBSERVER" ? "meetings.role.OBSERVER" : "meetings.role.PARTICIPANT")} · {statusLabel(locale, participant.responseStatus)}</StatusBadge>)}</div>{ownInvitation && meeting.status === "SCHEDULED" ? <MeetingInvitationActions organizationId={organizationId} meetingId={meeting.id} revision={meeting.revision} responseStatus={ownInvitation.responseStatus} locale={locale} onResponse={onResponse} onConflict={onChanged} /> : null}</section><section><h3 className="mb-2 font-black">{enterpriseCoreT(locale, "meetings.minutes")}</h3><p className="whitespace-pre-wrap text-dtsc-muted">{meeting.minutes || enterpriseCoreT(locale, "meetings.no.minutes.yet")}</p></section><section className="grid gap-2"><div className="flex items-center justify-between gap-2"><h3 className="font-black">{enterpriseCoreT(locale, "meetings.decisions")}</h3>{canRecordDecision ? <Button variant="outline" onClick={onDecision}><Plus className="h-4 w-4" />{enterpriseCoreT(locale, "meetings.decision")}</Button> : null}</div>{meeting.decisions.length ? meeting.decisions.map((decision) => <div key={decision.id} className="flex min-w-0 items-start justify-between gap-3 border-t border-dtsc-border py-3"><div className="min-w-0"><p className="font-semibold">{decision.title}</p><p className="text-dtsc-muted">{decision.description || formatEnterpriseDate(decision.decidedAt, locale)}</p></div><div className="flex shrink-0 flex-wrap gap-2">{decision.taskId ? <StatusBadge tone="success">{enterpriseCoreT(locale, "meetings.task.linked")}</StatusBadge> : canRecordDecision ? <Button variant="outline" size="sm" onClick={() => onTask(decision)}><SquareCheckBig className="h-4 w-4" />{enterpriseCoreT(locale, "meetings.create.task")}</Button> : null}{canRecordDecision&&meeting.organizerUserId===currentUserId?<Button type="button" variant="outline" size="sm" onClick={()=>onRequest(decision)}>{enterpriseCoreT(locale,"meetings.request.create")}</Button>:null}</div></div>) : <p className="text-dtsc-muted">{enterpriseCoreT(locale, "meetings.no.decision.recorded")}</p>}</section><MeetingCoordinationPanel organizationId={organizationId} meetingId={meeting.id} members={members} locale={locale} onChanged={onChanged} /></div>;
}

function meetingLocationModeLabel(locale: string | null | undefined, mode: string) {
  if (mode === "ONLINE") return enterpriseCoreT(locale, "meeting.locationMode.ONLINE");
  if (mode === "PHYSICAL") return enterpriseCoreT(locale, "meeting.locationMode.PHYSICAL");
  if (mode === "HYBRID") return enterpriseCoreT(locale, "meeting.locationMode.HYBRID");
  return mode;
}

function meetingActionLabel(locale: string | null | undefined, action: string) {
  if (action === "START") return enterpriseCoreT(locale, "common.start");
  if (action === "COMPLETE") return enterpriseCoreT(locale, "common.complete");
  if (action === "CANCEL") return enterpriseCoreT(locale, "common.cancel");
  if (action === "ARCHIVE") return enterpriseCoreT(locale, "common.archive");
  return action;
}

function meetingActions(meeting: Meeting, canManage: boolean, currentUserId: string, locale: string | null | undefined, detail: (item: Meeting) => void, edit: (item: Meeting) => void, decision: (item: Meeting) => void, action: (meeting: Meeting, action: string) => void,duplicate?: (meeting:Meeting)=>void): BusinessContextAction[] {
  const organizer = meeting.organizerUserId === currentUserId;
  const canOperate = organizer || (canManage && !meeting.collaborationGroupId);
  const items: BusinessContextAction[] = [{ id: "open", label: enterpriseCoreT(locale, "common.open"), icon: Eye, onSelect: () => detail(meeting) }];
  if(organizer&&duplicate)items.push({id:"duplicate",label:enterpriseCoreT(locale,"meetings.duplicate.title"),icon:Plus,onSelect:()=>duplicate(meeting)});
  if (canOperate && ["SCHEDULED", "IN_PROGRESS"].includes(meeting.status)) items.push({ id: "edit", label: enterpriseCoreT(locale, "meetings.edit.meeting"), icon: Pencil, onSelect: () => edit(meeting) });
  if (canOperate && meeting.status === "SCHEDULED") items.push({ id: "start", label: enterpriseCoreT(locale, "common.start"), icon: Play, onSelect: () => action(meeting, "START") });
  if (canOperate && meeting.status === "IN_PROGRESS") items.push({ id: "complete", label: enterpriseCoreT(locale, "common.complete"), icon: CheckCircle2, onSelect: () => action(meeting, "COMPLETE") });
  if (canOperate && ["IN_PROGRESS", "COMPLETED"].includes(meeting.status)) items.push({ id: "decision", label: enterpriseCoreT(locale, "meetings.record.decision"), icon: FileCheck2, onSelect: () => decision(meeting) });
  if (canOperate && ["SCHEDULED", "IN_PROGRESS"].includes(meeting.status)) items.push({ id: "cancel", label: enterpriseCoreT(locale, "common.cancel"), icon: XCircle, destructive: true, separatorBefore: true, onSelect: () => action(meeting, "CANCEL") });
  if (canOperate && (canManage || Boolean(meeting.collaborationGroupId))) items.push({ id: "archive", label: enterpriseCoreT(locale, "common.archive"), icon: Archive, separatorBefore: true, onSelect: () => action(meeting, "ARCHIVE") });
  return items;
}
