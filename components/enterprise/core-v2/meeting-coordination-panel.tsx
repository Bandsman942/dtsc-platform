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
import { AlertTriangle, CircleCheck, CircleSlash, Clock3, Link2, Plus, Trash2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode, type RefObject } from "react";
import { RecordSection } from "@/components/enterprise/professional/record-sections";
import { Button } from "@/components/ui/button";
import { BusinessList, BusinessListItem } from "@/components/workspace/business-list";
import { ContextActions } from "@/components/workspace/context-actions";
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
  meeting: { id: string; title: string; status: string; agenda?: string | null; participants: Array<{ userId: string }>; organizerUserId: string };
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

/** What was being written in the minutes when another window took the place of the record. */
export type UnsavedMinutes = { content: string; format: MinutesFormat; attendance: Record<string, "PRESENT" | "ABSENT">; expectedVersion: number };
const AGENDA_STATUSES = ["DISCUSSED", "DEFERRED", "CANCELLED", "PENDING"] as const;
const AGENDA_ICONS = { DISCUSSED: CircleCheck, DEFERRED: Clock3, CANCELLED: CircleSlash, PENDING: Clock3 } as const;
const SELECT = "h-11 min-w-0 rounded-control border border-dtsc-border bg-dtsc-surface px-3 text-base text-dtsc-ink md:text-sm";
/** A part inside a part: what it holds stays one tap away. */
function Folded({ title, children, open = false }: { title: string; children: ReactNode; open?: boolean }) {
  return <details open={open} className="min-w-0"><summary className="flex min-h-11 w-fit cursor-pointer items-center rounded-control text-body font-semibold text-dtsc-blue focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus">{title}</summary><div className="grid min-w-0 gap-3 pt-1">{children}</div></details>;
}

/**
 * The work of a meeting: its agenda, its minutes, what follows from it. What comes first depends on where it stands: an
 * agenda is prepared before, minutes are written during, and the follow-up is what people come back for.
 */
export function MeetingCoordinationPanel({ organizationId, meetingId, groupId, members, locale, onChanged, unsaved }: { /** Keeps what was being written while another window is open. */ unsaved?: RefObject<Map<string, UnsavedMinutes>>;  organizationId: string; meetingId: string; groupId?: string; members: EnterpriseChoice[]; locale?: string | null; onChanged?: () => void }) {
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
      const kept = unsaved?.current.get(meetingId);
      if (kept && body.capabilities.canSaveMinutes) {
        setMinutes(kept.content); setMinutesFormat(kept.format); setAttendance(kept.attendance); setExpectedVersion(kept.expectedVersion);
        setEditorInvalid(false); setEditorRevision((value) => value + 1); setSelectedVersionId(null); pendingSave.current = null;
        setVersionConflict((latest?.versionNumber || 0) !== kept.expectedVersion);
        setMessage(enterpriseCoreT(locale, "meetings.coordination.resumed"));
        return;
      }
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
  }, [endpoint, locale, meetingId, unsaved]);

  useEffect(() => { void load(); }, [load]);
  /** Called with each change of what is being written, so that nothing is lost when the record gives way to a dialog. */
  const keep = (change: Partial<UnsavedMinutes>) => unsaved?.current.set(meetingId, { content: minutes, format: minutesFormat, attendance, expectedVersion, ...change });
  const reload = () => { unsaved?.current.delete(meetingId); void load(); };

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
      unsaved?.current.delete(meetingId);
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
    const combined = minutes.trim() ? minutes + "\n\n" + addition : addition;
    if (combined.length <= 40000) { setMinutes(combined); keep({ content: combined }); }
  }

  async function saveMinutes(publish: boolean) {
    if (!data || !minutes.trim() || editorInvalid) return;
    const participantIds = [...new Set([data.meeting.organizerUserId, ...data.meeting.participants.map((participant) => participant.userId)])];
    const payload = { action: "SAVE_MINUTES", content: minutes, contentFormat:minutesFormat, attendeeUserIds: participantIds.filter((id) => attendance[id] === "PRESENT"), absentUserIds: participantIds.filter((id) => attendance[id] === "ABSENT"), publish, expectedVersion };
    const signature = JSON.stringify([endpoint, payload]);
    if (pendingSave.current?.signature !== signature) pendingSave.current = { signature, key: crypto.randomUUID() };
    if (await mutate({ ...payload, requestKey: pendingSave.current.key })) pendingSave.current = null;
  }

  if (loading) return <p role="status" className="text-meta text-dtsc-muted">{enterpriseCoreT(locale, "meetings.coordination.loading.agenda.and.minutes")}</p>;
  if (!data) return <p className="rounded-control bg-dtsc-danger-soft px-3 py-2 text-body text-dtsc-danger" role="alert">{message}</p>;

  const t = (key: Parameters<typeof enterpriseCoreT>[1]) => enterpriseCoreT(locale, key);
  const { coordination, capabilities } = data;
  const { status } = data.meeting;
  const nameOf = (id: string) => displayMembers.find((member) => member.id === id)?.label || t("meetings.attendance.unknownMember");
  const words = data.meeting.agenda?.trim();
  const published = coordination.minutesVersions.find((version) => version.status === "PUBLISHED");
  const reading = (version: { content: string; contentFormat?: MinutesFormat }) => version.contentFormat === "FORMATTED" ? <CollaborationFormattedText content={version.content} /> : <p className="whitespace-pre-wrap text-body text-dtsc-ink [overflow-wrap:anywhere]">{version.content}</p>;
  const exportsOf = (version: { versionNumber: number }) => <MeetingMinutesExportActions organizationId={organizationId} meetingId={meetingId} groupId={groupId} version={version.versionNumber} locale={locale} />;

  const agenda = words || coordination.agendaItems.length || capabilities.canAddOrDeleteAgenda ? <RecordSection key="agenda" title={t("meetings.form.agenda")} count={coordination.agendaItems.length}>
    {words ? <p className="whitespace-pre-wrap text-body text-dtsc-ink [overflow-wrap:anywhere]">{words}</p> : null}
    {coordination.agendaItems.length ? <BusinessList ariaLabel={t("meetings.coordination.structured.agenda")}>{coordination.agendaItems.map((item, index) => <BusinessListItem key={item.id} title={`${index + 1}. ${item.title}`} status={item.status === "PENDING" ? undefined : <StatusBadge tone={item.status === "DISCUSSED" ? "success" : "neutral"}>{coreStatusLabel(locale, item.status)}</StatusBadge>}
      meta={[item.ownerUserId ? nameOf(item.ownerUserId) : "", item.durationMinutes ? `${item.durationMinutes} min` : ""].filter(Boolean).join(" · ") || undefined} description={item.description || undefined}
      actions={capabilities.canUpdateAgenda ? <ContextActions label={`${t("common.moreActions")} · ${item.title}`} actions={[
        ...AGENDA_STATUSES.filter((next) => next !== item.status).map((status) => ({ id: status, label: coreStatusLabel(locale, status), icon: AGENDA_ICONS[status], disabled: submitting, onSelect: () => void mutate({ action: "SET_AGENDA_STATUS", agendaItemId: item.id, status }) })),
        ...(capabilities.canAddOrDeleteAgenda ? [{ id: "delete", label: t("meetings.coordination.delete.agenda.item"), icon: Trash2, destructive: true, disabled: submitting, onSelect: () => void mutate({ action: "DELETE_AGENDA_ITEM", agendaItemId: item.id }) }] : []),
      ]} /> : undefined} />)}</BusinessList> : !words ? <p className="text-meta text-dtsc-muted">{t("meetings.no.agenda")}</p> : null}
    {capabilities.canAddOrDeleteAgenda ? <Folded title={t("meetings.coordination.addTopic")}><form onSubmit={addAgenda} className="grid gap-3 sm:grid-cols-2"><Input name="title" aria-label={t("meetings.coordination.agenda.topic")} required minLength={2} maxLength={240} placeholder={t("meetings.coordination.agenda.topic")} /><Input name="description" aria-label={t("tasks.form.description")} maxLength={3000} placeholder={t("tasks.form.description")} /><select name="ownerUserId" aria-label={t("meetings.coordination.no.topic.owner")} defaultValue="" className={SELECT}><option value="">{t("meetings.coordination.no.topic.owner")}</option>{displayMembers.map((member) => <option key={member.id} value={member.id}>{member.label}</option>)}</select><div className="flex gap-2"><Input name="durationMinutes" aria-label={t("meetings.coordination.minutes")} type="number" min={1} max={480} placeholder={t("meetings.coordination.minutes")} /><Button type="submit" variant="outline" disabled={submitting}><Plus aria-hidden="true" />{t("common.add")}</Button></div></form></Folded> : null}
  </RecordSection> : null;

  const editor = capabilities.canSaveMinutes ? <div className="grid min-w-0 gap-3">
    {versionConflict ? <div role="alert" className="grid gap-2 rounded-control bg-dtsc-warning-soft px-3 py-2 text-dtsc-warning"><p className="text-body">{t("meetings.versions.conflict")}</p><Button type="button" variant="outline" className="w-fit" onClick={reload}>{t("meetings.versions.reload")}</Button></div> : null}
    <div className="flex flex-wrap items-center gap-2"><span className="text-meta text-dtsc-muted">{t("meetings.templates.short")}</span>{(["STANDARD", "DECISIONS", "FOLLOW_UP"] as const).map((kind) => <Button key={kind} type="button" size="sm" variant="outline" disabled={submitting || editorInvalid || minutes.length + meetingMinutesTemplate(kind, locale, coordination.agendaItems).length + 2 > 40000} onClick={() => insertTemplate(kind)}>{t(`meetings.templates.${kind}`)}</Button>)}</div>
    <MeetingMinutesEditor key={editorRevision} content={minutes} format={minutesFormat} locale={locale} disabled={submitting} onChange={(content) => { setMinutes(content); keep({ content }); }} onFormat={(format) => { setMinutesFormat(format); keep({ format }); }} onInvalid={setEditorInvalid} />
    {minutes.length > 36000 ? <p className="text-right text-meta text-dtsc-muted" aria-live="polite">{minutes.length.toLocaleString()} / 40 000</p> : null}
    <Folded title={t("meetings.attendance.title")}>{[...new Set([data.meeting.organizerUserId, ...data.meeting.participants.map((participant) => participant.userId)])].map((id) => <label key={id} className="grid min-w-0 gap-1 sm:grid-cols-2 sm:items-center"><span className="min-w-0 text-body text-dtsc-ink [overflow-wrap:anywhere]">{nameOf(id)}</span><select value={attendance[id] || ""} disabled={submitting} onChange={(event) => { const next = event.target.value; const copy = { ...attendance }; if (next === "PRESENT" || next === "ABSENT") copy[id] = next; else delete copy[id]; setAttendance(copy); keep({ attendance: copy }); }} className={SELECT}><option value="">{t("meetings.attendance.unknown")}</option><option value="PRESENT">{t("meetings.attendance.present")}</option><option value="ABSENT">{t("meetings.attendance.absent")}</option></select></label>)}</Folded>
    <div className="flex flex-wrap gap-2">{capabilities.canPublishMinutes ? <Button type="button" disabled={submitting || editorInvalid || versionConflict || !minutes.trim()} onClick={() => void saveMinutes(true)}>{t("meetings.coordination.publish.minutes")}</Button> : null}<Button type="button" variant="outline" disabled={submitting || editorInvalid || versionConflict || !minutes.trim()} onClick={() => void saveMinutes(false)}>{t("meetings.coordination.save.draft.version")}</Button></div>
  </div> : null;
  const report = editor || published || coordination.minutesVersions.length ? <div key="minutes" data-meeting-minutes><RecordSection title={t("meetings.minutes")}>
    {published ? <div className="grid min-w-0 gap-2"><p className="text-meta text-dtsc-muted">{t("meetings.group.published")} · {coreFormatEnterpriseDate(published.publishedAt || published.createdAt, locale)}</p>{reading(published)}{exportsOf(published)}</div> : editor ? null : <p className="text-meta text-dtsc-muted">{t("meetings.no.minutes.yet")}</p>}
    {published && editor ? <Folded title={t("meetings.versions.write")} open={Boolean(unsaved?.current.has(meetingId)) || coordination.minutesVersions[0].versionNumber > published.versionNumber}>{editor}</Folded> : editor}
    {status === "COMPLETED" ? <MeetingMinutesReviewPanel key={endpoint} endpoint={endpoint} locale={locale} members={displayMembers} draftKey={coordination.minutesVersions[0]?.id || ""} /> : null}
    {coordination.minutesVersions.length > 1 || (coordination.minutesVersions.length && !published) ? <Folded title={t("meetings.coordination.versioned.minutes")}>
      <ul className="divide-y divide-dtsc-border border-y border-dtsc-border">{coordination.minutesVersions.map((version) => <li key={version.id} className="grid min-w-0 gap-2 py-2"><div className="flex flex-wrap items-center gap-2 text-body text-dtsc-ink"><span className="font-semibold">v{version.versionNumber}</span><StatusBadge tone={version.status === "PUBLISHED" ? "success" : "neutral"}>{coreStatusLabel(locale, version.status)}</StatusBadge><span className="text-meta text-dtsc-muted">{coreFormatEnterpriseDate(version.createdAt, locale)}</span><Button type="button" size="sm" variant="ghost" aria-expanded={selectedVersionId === version.id} onClick={() => setSelectedVersionId(selectedVersionId === version.id ? null : version.id)}>{t(selectedVersionId === version.id ? "meetings.versions.hide" : "meetings.versions.view")}</Button></div>{selectedVersionId === version.id ? <div className="max-h-64 overflow-y-auto">{reading(version)}</div> : null}{version !== published && version.status === "PUBLISHED" && version.publishedAt ? exportsOf(version) : null}</li>)}</ul>
    </Folded> : null}
  </RecordSection></div> : null;

  const requests = coordination.requestFollowUps;
  const followed = coordination.actions.length + (requests?.rows.length || 0);
  const followUps = followed || capabilities.canLinkTasks ? <RecordSection key="followUps" title={t("meetings.followUps.title")} count={followed}>
    {followed ? <BusinessList ariaLabel={t("meetings.followUps.title")}>
      {coordination.actions.map((action) => <BusinessListItem key={action.id} title={action.task.title} href={workCoordinationDeepLink("TASK", action.taskId)} openLabel={action.task.title} status={<StatusBadge>{coreStatusLabel(locale, action.task.status)}</StatusBadge>} meta={action.task.dueAt ? coreFormatEnterpriseDate(action.task.dueAt, locale) : undefined}
        actions={capabilities.canLinkTasks ? <ContextActions label={`${t("common.moreActions")} · ${action.task.title}`} actions={[{ id: "unlink", label: t("meetings.coordination.unlink.task"), icon: Trash2, destructive: true, disabled: submitting, onSelect: () => void mutate({ action: "UNLINK_TASK", meetingActionId: action.id }) }]} /> : undefined} />)}
      {requests?.rows.flatMap((request) => [<BusinessListItem key={request.id} title={request.title} href={workCoordinationDeepLink("REQUEST", request.id)} openLabel={request.title} status={<StatusBadge>{coreStatusLabel(locale, request.status)}</StatusBadge>} meta={[t("meetings.followUpRequests.one"), request.dueAt ? coreFormatEnterpriseDate(request.dueAt, locale) : ""].filter(Boolean).join(" · ")} />,
        ...(request.approvals || []).map((approval) => <BusinessListItem key={approval.id} title={`${t("meetings.followUpRequests.approval")} · ${request.title}`} href={workCoordinationDeepLink("APPROVAL", approval.id)} openLabel={`${t("meetings.followUpRequests.approval")} · ${request.title}`} status={<StatusBadge>{coreStatusLabel(locale, approval.status)}</StatusBadge>} meta={coreFormatEnterpriseDate(approval.decidedAt || approval.requestedAt, locale)} />)])}
    </BusinessList> : <p className="text-meta text-dtsc-muted">{t("meetings.followUps.empty")}</p>}
    {coordination.actionsTruncated || requests?.truncated || requests?.approvalsTruncated ? <p className="text-meta text-dtsc-muted">{t("meetings.followUps.partial")}</p> : null}
    {capabilities.canLinkTasks && data.tasks.length ? <Folded title={t("meetings.coordination.linkTask")}><form onSubmit={(event) => { event.preventDefault(); const form = event.currentTarget; const values = new FormData(form); void mutate({ action: "LINK_TASK", taskId: String(values.get("taskId") || ""), agendaItemId: String(values.get("agendaItemId") || "") || undefined }).then((ok) => { if (ok) form.reset(); }); }} className="grid gap-3 sm:grid-cols-2"><select name="taskId" aria-label={t("meetings.coordination.select.task")} required defaultValue="" className={SELECT}><option value="">{t("meetings.coordination.select.task")}</option>{data.tasks.map((task) => <option key={task.id} value={task.id}>{task.title} · {coreStatusLabel(locale, task.status)}</option>)}</select>{coordination.agendaItems.length ? <select name="agendaItemId" aria-label={t("meetings.coordination.no.agenda.topic")} defaultValue="" className={SELECT}><option value="">{t("meetings.coordination.no.agenda.topic")}</option>{coordination.agendaItems.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select> : null}<Button type="submit" variant="outline" className="w-fit" disabled={submitting}><Link2 aria-hidden="true" />{t("common.link")}</Button></form></Folded> : null}
  </RecordSection> : null;

  const files = coordination.meetingDocuments;
  const documents = files?.rows.length ? <div key="documents" data-meeting-linked-documents><RecordSection title={t("meetings.documents.title")} count={files.rows.length}>
    <BusinessList ariaLabel={t("meetings.documents.title")}>{files.rows.map((document) => <BusinessListItem key={document.id} title={document.title} href={workCoordinationDeepLink("DOCUMENT",document.id)} openLabel={document.title} meta={`v${document.currentVersion} · ${coreFormatEnterpriseDate(document.updatedAt, locale)}`} />)}</BusinessList>
    {files.truncated ? <p role="status" className="text-meta text-dtsc-muted">{t("meetings.followUps.partial")}</p> : null}
  </RecordSection></div> : null;

  // Kept together and folded: useful to one person, or a trace of the call. None of it is what a meeting is opened for.
  const trace = coordination.mediaAttendance;
  const tools = <RecordSection key="tools" title={t("meetings.tools.title")} open={false}>
    <MeetingPrivateNotePanel key={JSON.stringify([organizationId, meetingId, groupId])} organizationId={organizationId} meetingId={meetingId} groupId={groupId} locale={locale} />
    {capabilities.canUseMeetingAssistant ? <><section data-meeting-ai-context className="grid min-w-0 gap-2 rounded-control border border-dtsc-border p-3">
      <h4 className="text-body font-semibold text-dtsc-ink">{t("meetings.ai.title")}</h4><p className="text-meta text-dtsc-muted">{t("meetings.ai.help")}</p>
      <Link href={meetingAssistantDeepLink(meetingId)} className="flex min-h-11 w-fit max-w-full items-center rounded-control border border-dtsc-border px-3 text-body font-semibold text-dtsc-blue focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus">{t("meetings.ai.open")}</Link>
    </section><MeetingStudioReferencesPanel key={endpoint} endpoint={endpoint} locale={locale} /></> : null}
    {trace?.rows.length ? <section data-meeting-media-attendance className="grid min-w-0 gap-2 rounded-control border border-dtsc-border p-3">
      <h4 className="text-body font-semibold text-dtsc-ink">{t("meetings.mediaAttendance.title")}</h4><p className="text-meta text-dtsc-muted">{t("meetings.mediaAttendance.help")}</p>
      {trace.truncated ? <p role="status" className="text-meta text-dtsc-warning">{t("meetings.mediaAttendance.partial")}</p> : null}
      {trace.rows.map((row) => <details key={row.userId} className="min-w-0"><summary className="flex min-h-11 cursor-pointer items-center text-body text-dtsc-ink [overflow-wrap:anywhere]">{nameOf(row.userId)} · {Math.floor(row.confirmedSeconds / 60)} min {row.confirmedSeconds % 60} s {row.incomplete ? t("meetings.mediaAttendance.partial") : ""}</summary><div className="grid gap-1 pb-2 text-meta text-dtsc-muted">{row.intervals.map((interval, index) => <p key={index}>{coreFormatEnterpriseDate(interval.joinedAt, locale)} — {interval.leftAt ? coreFormatEnterpriseDate(interval.leftAt, locale) : t("meetings.mediaAttendance.unknownEnd")}</p>)}</div></details>)}
    </section> : null}
  </RecordSection>;

  return <div className="grid min-w-0 gap-5">
    {message ? <p className="rounded-control bg-dtsc-page px-3 py-2 text-body text-dtsc-muted" role="status">{message}</p> : null}
    {coordination.conflicts.length && status === "SCHEDULED" ? <section className="grid gap-1 rounded-control bg-dtsc-warning-soft px-3 py-2 text-dtsc-warning"><h3 className="flex items-center gap-2 text-body font-semibold"><AlertTriangle className="size-4 shrink-0" aria-hidden="true" />{t("meetings.coordination.scheduling.conflicts")}</h3>{coordination.conflicts.map((conflict) => <p key={conflict.id} className="text-body [overflow-wrap:anywhere]">{conflict.title} · {coreFormatEnterpriseDate(conflict.startAt, locale)}</p>)}</section> : null}
    {status === "COMPLETED" ? [followUps, report, agenda, documents, tools] : status === "IN_PROGRESS" ? [agenda, report, followUps, documents, tools] : [agenda, documents, followUps, report, tools]}
  </div>;
}
