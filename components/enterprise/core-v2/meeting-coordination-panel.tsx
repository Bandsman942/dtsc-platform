"use client";
import { meetingMinutesTemplate, type MeetingMinutesTemplate } from "@/lib/enterprise/core-v2/meeting-minutes-templates";

import { MeetingMinutesEditor,type MinutesFormat } from "@/components/enterprise/core-v2/meeting-minutes-editor";
import { CollaborationFormattedText } from "@/components/chat/collaboration-formatted-text";
import { MeetingMinutesExportActions } from "@/components/enterprise/core-v2/meeting-minutes-export-actions";
import { MeetingMinutesReviewPanel } from "@/components/enterprise/core-v2/meeting-minutes-review-panel";
import { MeetingStudioReferencesPanel } from "@/components/enterprise/core-v2/meeting-studio-references-panel";
import { MeetingPrivateNotePanel } from "@/components/enterprise/core-v2/meeting-private-note-panel";

import { formatEnterpriseDate as coreFormatEnterpriseDate, statusLabel as coreStatusLabel } from "@/components/enterprise/core-v2/erp-v2-ui";
import { enterpriseCoreT } from "@/lib/enterprise-core-i18n";
import Link from "next/link";
import { AlertTriangle, Check, FileText, Link2, Plus, Trash2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { StatusBadge } from "@/components/workspace/status-badge";
import type { EnterpriseChoice } from "@/components/enterprise/core-v2/erp-v2-ui";
import { meetingAssistantDeepLink, workCoordinationDeepLink } from "@/lib/standard-work-coordination/deep-links";

type MeetingCoordination = {
  agendaItems: Array<{ id: string; title: string; description: string | null; ownerUserId: string | null; durationMinutes: number | null; status: string; position: number }>;
  minutesVersions: Array<{ id: string; versionNumber: number; content: string; contentFormat?:MinutesFormat; status: string; createdAt: string; publishedAt: string | null; attendeeUserIds?: unknown; absentUserIds?: unknown }>;
  actions: Array<{ id: string; taskId: string; agendaItemId: string | null; createdAt: string; task: { title: string; status: string; priority: string; dueAt: string | null; completedAt: string | null } }>;
  actionsTruncated: boolean;
  meetingDocuments?: { rows: Array<{ id: string; title: string; currentVersion: number; updatedAt: string }>; truncated: boolean } | null;
  requestFollowUps?:{rows:Array<{id:string;title:string;status:string;priority:string;dueAt:string|null;approvals:Array<{id:string;status:string;requestedAt:string;decidedAt:string|null}>|null}>;truncated:boolean;approvalsTruncated:boolean}|null;
  mediaAttendance?: { truncated: boolean; rows: Array<{ userId: string; confirmedSeconds: number; incomplete: boolean; unmatchedEvents: number; intervals: Array<{ joinedAt: string; leftAt: string | null; status: string }> }> };
  conflicts: Array<{ id: string; title: string; startAt: string; endAt: string; participantUserIds: string[] }>;
};

type MeetingCoordinationResponse = {
  meeting: { id: string; title: string; status: string; participants: Array<{ userId: string }>; organizerUserId: string };
  coordination: MeetingCoordination;
  tasks: Array<{ id: string; title: string; status: string; assignedToUserId: string | null }>;
  meetingMembers?:EnterpriseChoice[];
  capabilities: {
    canUpdateAgenda: boolean;
    canAddOrDeleteAgenda: boolean;
    canSaveMinutes: boolean;
    canPublishMinutes: boolean;
    canCreateFollowUpActions: boolean;
    canLinkTasks?: boolean;
    canUseMeetingAssistant?: boolean;
  };
};

export function MeetingCoordinationPanel({ organizationId, meetingId, groupId, members, locale, onChanged }: { organizationId: string; meetingId: string; groupId?: string; members: EnterpriseChoice[]; locale?: string | null; onChanged?: () => void }) {
  const [data, setData] = useState<MeetingCoordinationResponse | null>(null);
  const displayMembers=members.length?members:data?.meetingMembers||[];
  const [minutes, setMinutes] = useState("");
  const [minutesFormat,setMinutesFormat]=useState<MinutesFormat>("PLAIN");
  const [editorInvalid,setEditorInvalid]=useState(false);
  const [editorRevision,setEditorRevision]=useState(0);
  const [expectedVersion, setExpectedVersion] = useState(0);
  const pendingSave = useRef<{ signature: string; key: string } | null>(null);
  const [selectedVersionId, setSelectedVersionId] = useState<string | null>(null);
  const [versionConflict, setVersionConflict] = useState(false);
  const [attendance, setAttendance] = useState<Record<string, "PRESENT" | "ABSENT">>({});
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const endpoint = `/api/enterprise/${encodeURIComponent(organizationId)}/meetings/${encodeURIComponent(meetingId)}/coordination${groupId ? `?groupId=${encodeURIComponent(groupId)}` : ""}`;

  const load = useCallback(async () => {
    setLoading(true);
    try {
    const response = await fetch(endpoint, { cache: "no-store" });
    const body = (await response.json().catch(() => null)) as MeetingCoordinationResponse & { message?: string } | null;
    if (!response.ok || !body?.coordination) { setData(null); setMinutes(""); setAttendance({}); setSelectedVersionId(null); setMessage(body?.message || enterpriseCoreT(locale, "meetings.coordination.unable.to.load.meeting.coordination")); }
    else {
      setData(body);
      const latest = body.coordination.minutesVersions[0];
      setMinutes(latest?.content || "");
      setMinutesFormat(latest?.contentFormat==="FORMATTED"?"FORMATTED":"PLAIN");setEditorInvalid(false);setEditorRevision(value=>value+1);
      setExpectedVersion(latest?.versionNumber || 0);
      pendingSave.current = null;
      setSelectedVersionId(null);
      setVersionConflict(false);
      const values: Record<string, "PRESENT" | "ABSENT"> = {};
      if (Array.isArray(latest?.attendeeUserIds)) for (const id of latest.attendeeUserIds) if (typeof id === "string") values[id] = "PRESENT";
      if (Array.isArray(latest?.absentUserIds)) for (const id of latest.absentUserIds) if (typeof id === "string") values[id] = "ABSENT";
      setAttendance(values);
      setMessage("");
    }
    } catch { setData(null); setMinutes(""); setAttendance({}); setSelectedVersionId(null); setMessage(enterpriseCoreT(locale, "meetings.coordination.unable.to.load.meeting.coordination")); }
    finally { setLoading(false); }
  }, [endpoint, locale]);

  useEffect(() => { void load(); }, [load]);

  async function mutate(payload: Record<string, unknown>) {
    if (submitting) return false;
    setSubmitting(true);
    try {
    const response = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
    const body = (await response.json().catch(() => null)) as { coordination?: MeetingCoordination; result?: { version?: { versionNumber: number } }; message?: string; error?: string } | null;
    if (!response.ok || !body?.coordination) {
      if (body?.error === "MEETING_MINUTES_VERSION_CONFLICT") setVersionConflict(true);
      setMessage(body?.message || enterpriseCoreT(locale, "meetings.coordination.meeting.action.failed"));
      setSubmitting(false);
      return false;
    }
    setData((current) => current ? { ...current, coordination: body.coordination as MeetingCoordination } : current);
    if (payload.action === "SAVE_MINUTES") {
      const savedVersion = body.result?.version?.versionNumber;
      if (typeof savedVersion === "number") setExpectedVersion(savedVersion);
      setVersionConflict(typeof savedVersion !== "number" || body.coordination.minutesVersions[0]?.versionNumber !== savedVersion);
    }
    setMessage(enterpriseCoreT(locale, "meetings.coordination.meeting.coordination.updated"));
    onChanged?.();
    setSubmitting(false);
    return true;
    } catch { setMessage(enterpriseCoreT(locale, "meetings.coordination.meeting.action.failed")); return false; }
    finally { setSubmitting(false); }
  }

  async function addAgenda(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    if (await mutate({ action: "ADD_AGENDA_ITEM", title: String(values.get("title") || ""), description: String(values.get("description") || ""), ownerUserId: String(values.get("ownerUserId") || "") || undefined, durationMinutes: Number(values.get("durationMinutes") || 0) || undefined, position: data?.coordination.agendaItems.length || 0 })) form.reset();
  }

  function insertTemplate(kind: MeetingMinutesTemplate) {
    if (!data?.capabilities.canSaveMinutes || submitting || editorInvalid) return;
    setEditorRevision(value=>value+1);
    const addition = meetingMinutesTemplate(kind, locale, data.coordination.agendaItems);
    setMinutes(current => { const combined = current.trim() ? current + "\n\n" + addition : addition; return combined.length <= 40000 ? combined : current; });
  }

  async function saveMinutes(publish: boolean) {
    if (!data || !minutes.trim() || editorInvalid) return;
    const participantIds = [...new Set([data.meeting.organizerUserId, ...data.meeting.participants.map((participant) => participant.userId)])];
    const payload = { action: "SAVE_MINUTES", content: minutes, contentFormat:minutesFormat, attendeeUserIds: participantIds.filter((id) => attendance[id] === "PRESENT"), absentUserIds: participantIds.filter((id) => attendance[id] === "ABSENT"), publish, expectedVersion };
    const signature = JSON.stringify([endpoint, payload]);
    if (pendingSave.current?.signature !== signature) pendingSave.current = { signature, key: crypto.randomUUID() };
    if (await mutate({ ...payload, requestKey: pendingSave.current.key })) pendingSave.current = null;
  }

  if (loading) return <p className="text-sm text-dtsc-muted">{enterpriseCoreT(locale, "meetings.coordination.loading.agenda.and.minutes")}</p>;
  if (!data) return <p className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700" role="alert">{message}</p>;

  return <div className="grid min-w-0 gap-5 border-t border-dtsc-border pt-4">
    {message ? <p className="rounded-xl border border-dtsc-border bg-dtsc-page p-3 text-sm text-dtsc-muted" role="status">{message}</p> : null}
    {data.coordination.conflicts.length ? <section className="grid gap-2 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-amber-950"><h4 className="flex items-center gap-2 font-black"><AlertTriangle className="h-4 w-4" />{enterpriseCoreT(locale, "meetings.coordination.scheduling.conflicts")}</h4>{data.coordination.conflicts.map((conflict) => <p key={conflict.id} className="text-sm">{conflict.title} · {coreFormatEnterpriseDate(conflict.startAt, locale)}</p>)}</section> : <p className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800"><Check className="h-4 w-4" />{enterpriseCoreT(locale, "meetings.coordination.no.participant.conflict.detected")}</p>}

    <section data-meeting-media-attendance className="grid min-w-0 gap-2 rounded-xl border border-dtsc-border p-3">
      <h4 className="font-semibold">{enterpriseCoreT(locale,"meetings.mediaAttendance.title")}</h4>
      <p className="text-xs text-dtsc-muted">{enterpriseCoreT(locale,"meetings.mediaAttendance.help")}</p>
      {data.coordination.mediaAttendance?.truncated ? <p role="status" className="text-xs text-amber-700 dark:text-amber-400">{enterpriseCoreT(locale,"meetings.mediaAttendance.partial")}</p> : null}
      {!data.coordination.mediaAttendance?.rows.length ? <p className="text-sm text-dtsc-muted">{enterpriseCoreT(locale,"meetings.mediaAttendance.empty")}</p> : data.coordination.mediaAttendance.rows.map(row=><details key={row.userId} className="rounded-lg border border-dtsc-border p-2"><summary className="cursor-pointer break-words text-sm font-semibold">{displayMembers.find(member=>member.id===row.userId)?.label||enterpriseCoreT(locale,"meetings.attendance.unknownMember")} · {Math.floor(row.confirmedSeconds/60)} min {row.confirmedSeconds%60} s {row.incomplete?enterpriseCoreT(locale,"meetings.mediaAttendance.partial"):""}</summary><div className="grid gap-1 pt-2 text-xs text-dtsc-muted">{row.intervals.map((interval,index)=><p key={index}>{coreFormatEnterpriseDate(interval.joinedAt,locale)} — {interval.leftAt?coreFormatEnterpriseDate(interval.leftAt,locale):enterpriseCoreT(locale,"meetings.mediaAttendance.unknownEnd")}</p>)}</div></details>)}
    </section>
    {data.capabilities.canUseMeetingAssistant?<section data-meeting-ai-context className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2 rounded-xl border border-dtsc-border p-3">
      <h4 className="font-semibold">{enterpriseCoreT(locale,"meetings.ai.title")}</h4>
      <p className="text-xs text-dtsc-muted">{enterpriseCoreT(locale,"meetings.ai.help")}</p>
      <Link href={meetingAssistantDeepLink(meetingId)} className="w-fit max-w-full break-words rounded-lg border border-dtsc-border px-3 py-2 text-sm font-semibold text-dtsc-blue hover:bg-dtsc-soft focus-visible:outline focus-visible:outline-2">{enterpriseCoreT(locale,"meetings.ai.open")}</Link>
    </section>:null}
    {data.meeting.status==="COMPLETED"?<MeetingMinutesReviewPanel key={endpoint} endpoint={endpoint} locale={locale} members={displayMembers} draftKey={data.coordination.minutesVersions[0]?.id||""}/>:null}
    {data.capabilities.canUseMeetingAssistant?<MeetingStudioReferencesPanel key={endpoint} endpoint={endpoint} locale={locale}/>:null}
    {data.coordination.meetingDocuments?<section data-meeting-linked-documents className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2 border-t border-dtsc-border pt-4">
      <h4 className="flex items-center gap-2 font-semibold"><FileText aria-hidden="true" className="h-4 w-4"/>{enterpriseCoreT(locale,"meetings.documents.title")}</h4>
      <p className="text-xs text-dtsc-muted">{enterpriseCoreT(locale,"meetings.documents.help")}</p>
      {data.coordination.meetingDocuments.rows.length?data.coordination.meetingDocuments.rows.map(document=><Link key={document.id} href={workCoordinationDeepLink("DOCUMENT",document.id)} className="flex min-w-0 flex-wrap items-center gap-2 rounded-lg border border-dtsc-border p-2 text-sm focus-visible:outline focus-visible:outline-2"><span className="min-w-0 flex-1 break-words font-semibold text-dtsc-blue">{document.title}</span><StatusBadge>v{document.currentVersion}</StatusBadge><span className="text-xs text-dtsc-muted">{coreFormatEnterpriseDate(document.updatedAt,locale)}</span></Link>):<p className="text-sm text-dtsc-muted">{enterpriseCoreT(locale,"meetings.documents.empty")}</p>}
      {data.coordination.meetingDocuments.truncated?<p role="status" className="text-xs text-dtsc-muted">{enterpriseCoreT(locale,"meetings.followUps.partial")}</p>:null}
    </section>:null}
    <MeetingPrivateNotePanel key={JSON.stringify([organizationId, meetingId, groupId])} organizationId={organizationId} meetingId={meetingId} groupId={groupId} locale={locale} />
    <section className="grid gap-3">
      <h4 className="font-black text-dtsc-ink">{enterpriseCoreT(locale, "meetings.coordination.structured.agenda")}</h4>
      {data.coordination.agendaItems.map((item) => <article key={item.id} className="grid gap-2 rounded-xl border border-dtsc-border p-3"><div className="flex min-w-0 flex-wrap items-center gap-2"><StatusBadge>{coreStatusLabel(locale, item.status)}</StatusBadge><h5 className="min-w-0 flex-1 break-words font-black text-dtsc-ink">{item.title}</h5>{item.durationMinutes ? <span className="text-xs text-dtsc-muted">{item.durationMinutes} min</span> : null}{data.capabilities.canAddOrDeleteAgenda ? <button type="button" disabled={submitting} onClick={() => void mutate({ action: "DELETE_AGENDA_ITEM", agendaItemId: item.id })} className="flex h-9 w-9 items-center justify-center rounded-xl text-red-700 dark:text-red-300 hover:bg-red-50 disabled:opacity-50" aria-label={enterpriseCoreT(locale, "meetings.coordination.delete.agenda.item")}><Trash2 className="h-4 w-4" /></button> : null}</div>{item.description ? <p className="text-sm text-dtsc-muted">{item.description}</p> : null}{data.capabilities.canUpdateAgenda ? <div className="flex min-w-0 gap-2 overflow-x-auto pb-1">{["PENDING", "DISCUSSED", "DEFERRED", "CANCELLED"].map((status) => <button key={status} type="button" disabled={submitting} onClick={() => void mutate({ action: "SET_AGENDA_STATUS", agendaItemId: item.id, status })} className="h-9 shrink-0 rounded-xl border border-dtsc-border px-3 text-xs font-black disabled:opacity-50">{coreStatusLabel(locale, status)}</button>)}</div> : null}</article>)}
      {data.capabilities.canAddOrDeleteAgenda ? <form onSubmit={addAgenda} className="grid gap-2 sm:grid-cols-2"><Input name="title" required minLength={2} maxLength={240} placeholder={enterpriseCoreT(locale, "meetings.coordination.agenda.topic")} /><Input name="description" maxLength={3000} placeholder={enterpriseCoreT(locale, "tasks.form.description")} /><select name="ownerUserId" defaultValue="" className="h-11 rounded-xl border border-dtsc-border bg-dtsc-surface px-3 text-sm"><option value="">{enterpriseCoreT(locale, "meetings.coordination.no.topic.owner")}</option>{displayMembers.map((member) => <option key={member.id} value={member.id}>{member.label}</option>)}</select><div className="flex gap-2"><Input name="durationMinutes" type="number" min={1} max={480} placeholder={enterpriseCoreT(locale, "meetings.coordination.minutes")} /><Button type="submit" variant="outline" disabled={submitting}><Plus className="h-4 w-4" />{enterpriseCoreT(locale, "common.add")}</Button></div></form> : null}
    </section>

    <section className="grid gap-3 border-t border-dtsc-border pt-4">
      <h4 className="flex items-center gap-2 font-black text-dtsc-ink"><FileText className="h-4 w-4" />{enterpriseCoreT(locale, "meetings.coordination.versioned.minutes")}</h4>
      {versionConflict ? <div role="alert" className="grid gap-2 rounded-lg border border-amber-300 p-3"><p className="text-sm">{enterpriseCoreT(locale,"meetings.versions.conflict")}</p><Button type="button" variant="outline" onClick={() => void load()}>{enterpriseCoreT(locale,"meetings.versions.reload")}</Button></div> : null}
      {data.capabilities.canSaveMinutes ? <div className="grid gap-1"><p className="text-xs text-dtsc-muted">{enterpriseCoreT(locale,"meetings.templates.help")}</p><div className="flex flex-wrap gap-2">{(["STANDARD","DECISIONS","FOLLOW_UP"] as const).map(kind => <Button key={kind} type="button" size="sm" variant="outline" disabled={submitting || editorInvalid || minutes.length + meetingMinutesTemplate(kind,locale,data.coordination.agendaItems).length + 2 > 40000} onClick={() => insertTemplate(kind)}>{enterpriseCoreT(locale,`meetings.templates.${kind}`)}</Button>)}</div></div> : null}
      <MeetingMinutesEditor key={editorRevision} content={minutes} format={minutesFormat} locale={locale} disabled={!data.capabilities.canSaveMinutes||submitting} onChange={setMinutes} onFormat={setMinutesFormat} onInvalid={setEditorInvalid}/>
      {data.capabilities.canSaveMinutes ? <p className="text-xs text-dtsc-muted text-right" aria-live="polite">{minutes.length.toLocaleString()} / 40 000</p> : null}
      {data.capabilities.canSaveMinutes ? <div className="grid gap-2">
        <h5 className="font-semibold">{enterpriseCoreT(locale, "meetings.attendance.title")}</h5>
        {[...new Set([data.meeting.organizerUserId, ...data.meeting.participants.map((participant) => participant.userId)])].map((id) => <label key={id} className="grid min-w-0 gap-1 sm:grid-cols-2 sm:items-center"><span className="break-words">{displayMembers.find((member) => member.id === id)?.label || enterpriseCoreT(locale, "meetings.attendance.unknownMember")}</span><select value={attendance[id] || ""} disabled={submitting} onChange={(event) => { const next = event.target.value; setAttendance((current) => { const copy = { ...current }; if (next === "PRESENT" || next === "ABSENT") copy[id] = next; else delete copy[id]; return copy; }); }} className="h-11 min-w-0 rounded-xl border border-dtsc-border bg-dtsc-surface px-3 text-sm"><option value="">{enterpriseCoreT(locale, "meetings.attendance.unknown")}</option><option value="PRESENT">{enterpriseCoreT(locale, "meetings.attendance.present")}</option><option value="ABSENT">{enterpriseCoreT(locale, "meetings.attendance.absent")}</option></select></label>)}
      </div> : null}
      {data.capabilities.canSaveMinutes ? <div className="flex flex-wrap gap-2"><Button type="button" variant="outline" disabled={submitting || editorInvalid || versionConflict || !minutes.trim()} onClick={() => void saveMinutes(false)}>{enterpriseCoreT(locale, "meetings.coordination.save.draft.version")}</Button>{data.capabilities.canPublishMinutes ? <Button type="button" disabled={submitting || editorInvalid || versionConflict || !minutes.trim()} onClick={() => void saveMinutes(true)} className="bg-dtsc-action hover:bg-dtsc-action-hover text-dtsc-action-text">{enterpriseCoreT(locale, "meetings.coordination.publish.minutes")}</Button> : null}</div> : null}
      <div className="grid gap-2">{data.coordination.minutesVersions.map((version) => <div key={version.id} className="rounded-xl border border-dtsc-border p-3 text-sm"><div className="flex flex-wrap items-center gap-2"><StatusBadge>v{version.versionNumber}</StatusBadge><StatusBadge>{coreStatusLabel(locale, version.status)}</StatusBadge><span className="text-dtsc-muted">{coreFormatEnterpriseDate(version.createdAt, locale)}</span><Button type="button" size="sm" variant="outline" aria-expanded={selectedVersionId === version.id} onClick={() => setSelectedVersionId(selectedVersionId === version.id ? null : version.id)}>{enterpriseCoreT(locale,selectedVersionId === version.id ? "meetings.versions.hide" : "meetings.versions.view")}</Button></div>{selectedVersionId === version.id ? <div className="mt-2 max-h-64 overflow-y-auto">{version.contentFormat==="FORMATTED"?<CollaborationFormattedText content={version.content}/>:<p className="whitespace-pre-wrap break-words">{version.content}</p>}</div> : null}{version.status === "PUBLISHED" && version.publishedAt ? <MeetingMinutesExportActions organizationId={organizationId} meetingId={meetingId} groupId={groupId} version={version.versionNumber} locale={locale} /> : null}</div>)}</div>
    </section>

    {data.coordination.requestFollowUps?<section className="grid gap-2 border-t border-dtsc-border pt-4">
      <h4 className="font-black">{enterpriseCoreT(locale,"meetings.followUpRequests.title")}</h4><p className="text-xs text-dtsc-muted">{enterpriseCoreT(locale,"meetings.followUpRequests.help")}</p>
      {!data.coordination.requestFollowUps.rows.length?<p className="text-sm text-dtsc-muted">{enterpriseCoreT(locale,"meetings.followUpRequests.empty")}</p>:data.coordination.requestFollowUps.rows.map(request=><article key={request.id} className="grid min-w-0 gap-2 rounded-xl border border-dtsc-border p-3"><div className="flex flex-wrap items-center gap-2"><Link href={workCoordinationDeepLink("REQUEST",request.id)} className="min-w-0 flex-1 break-words font-semibold text-dtsc-blue">{request.title}</Link><StatusBadge>{coreStatusLabel(locale,request.status)}</StatusBadge>{request.dueAt?<span className="text-xs text-dtsc-muted">{coreFormatEnterpriseDate(request.dueAt,locale)}</span>:null}</div>{request.approvals!==null?<div className="grid gap-1">{request.approvals.map(approval=><Link key={approval.id} href={workCoordinationDeepLink("APPROVAL",approval.id)} className="flex flex-wrap items-center gap-2 text-xs text-dtsc-blue"><span>{enterpriseCoreT(locale,"meetings.followUpRequests.approval")}</span><StatusBadge>{coreStatusLabel(locale,approval.status)}</StatusBadge><span>{coreFormatEnterpriseDate(approval.decidedAt||approval.requestedAt,locale)}</span></Link>)}</div>:null}</article>)}
      {data.coordination.requestFollowUps.truncated||data.coordination.requestFollowUps.approvalsTruncated?<p className="text-xs text-dtsc-muted">{enterpriseCoreT(locale,"meetings.followUps.partial")}</p>:null}
    </section>:null}
    <section className="grid gap-3 border-t border-dtsc-border pt-4">
      <h4 className="flex items-center gap-2 font-black text-dtsc-ink"><Link2 className="h-4 w-4" />{enterpriseCoreT(locale, "meetings.coordination.follow.up.tasks")}</h4>
      {data.coordination.actions.map((action) => <div key={action.id} className="flex min-w-0 items-center gap-2 rounded-xl border border-dtsc-border p-3"><Link href={workCoordinationDeepLink("TASK", action.taskId)} className="min-w-0 flex-1 break-words text-sm font-bold text-dtsc-blue">{action.task.title}</Link><div className="flex flex-wrap items-center gap-1 text-xs text-dtsc-muted"><StatusBadge>{coreStatusLabel(locale, action.task.status)}</StatusBadge>{action.task.dueAt ? <span>{coreFormatEnterpriseDate(action.task.dueAt, locale)}</span> : null}</div>{data.capabilities.canLinkTasks ? <button type="button" disabled={submitting} onClick={() => void mutate({ action: "UNLINK_TASK", meetingActionId: action.id })} className="flex h-9 w-9 items-center justify-center rounded-xl text-red-700 dark:text-red-300 hover:bg-red-50 disabled:opacity-50" aria-label={enterpriseCoreT(locale, "meetings.coordination.unlink.task")}><Trash2 className="h-4 w-4" /></button> : null}</div>)}
      {data.coordination.actionsTruncated ? <p className="text-xs text-dtsc-muted">{enterpriseCoreT(locale, "meetings.followUps.partial")}</p> : null}
      {data.capabilities.canLinkTasks ? <form onSubmit={(event) => { event.preventDefault(); const form = event.currentTarget; const values = new FormData(form); void mutate({ action: "LINK_TASK", taskId: String(values.get("taskId") || ""), agendaItemId: String(values.get("agendaItemId") || "") || undefined }).then((ok) => { if (ok) form.reset(); }); }} className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]"><select name="taskId" required defaultValue="" className="h-11 min-w-0 rounded-xl border border-dtsc-border bg-dtsc-surface px-3 text-sm"><option value="">{enterpriseCoreT(locale, "meetings.coordination.select.task")}</option>{data.tasks.map((task) => <option key={task.id} value={task.id}>{task.title} · {coreStatusLabel(locale, task.status)}</option>)}</select><select name="agendaItemId" defaultValue="" className="h-11 min-w-0 rounded-xl border border-dtsc-border bg-dtsc-surface px-3 text-sm"><option value="">{enterpriseCoreT(locale, "meetings.coordination.no.agenda.topic")}</option>{data.coordination.agendaItems.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select><Button type="submit" variant="outline" disabled={submitting}><Link2 className="h-4 w-4" />{enterpriseCoreT(locale, "common.link")}</Button></form> : null}
    </section>
  </div>;
}
