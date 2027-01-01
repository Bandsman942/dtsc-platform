"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Archive, Check, CheckCircle2, Copy, ExternalLink, FileCheck2, FileText, NotebookPen, Pencil, Play, Plus, XCircle } from "lucide-react";
import { Field, NativeSelect } from "@/components/enterprise/core-v2/erp-v2-ui";
import { MeetingCoordinationPanel, type UnsavedMinutes } from "@/components/enterprise/core-v2/meeting-coordination-panel";
import { EnterpriseMeetingForm, type MeetingFormValue } from "@/components/enterprise/core-v2/meeting-form";
import { MeetingInvitationActions } from "@/components/enterprise/core-v2/meeting-invitation-actions";
import { MeetingLobbyPanel } from "@/components/enterprise/core-v2/meeting-lobby-panel";
import type { FinanceExportColumn } from "@/components/enterprise/professional/finance-design2-controls";
import { FINANCE_TEXTAREA, FinanceRecordDialog, HeaderActionLabel } from "@/components/enterprise/professional/finance-register";
import { useHrSaver } from "@/components/enterprise/professional/hr-contracts-view";
import { HrRegister } from "@/components/enterprise/professional/hr-register";
import { answerWords, awaitsAnswer, isDtscCall, meetingDay, meetingHeading, meetingHours, meetingPlace, MeetingStanding, roleLabel, shortDay, type Meeting, type MeetingDecision } from "@/components/enterprise/professional/meeting-parts";
import { useProfessionalErpLocale } from "@/components/enterprise/professional/professional-erp-i18n";
import { ProfessionalLoading, ProfessionalTabs, professionalMutation, professionalRequest } from "@/components/enterprise/professional/professional-erp-ui";
import { ProjectActDialog, type ProjectAct } from "@/components/enterprise/professional/project-acts";
import { RecordHistory, RecordSection } from "@/components/enterprise/professional/record-sections";
import { RecordFacts, useAddress } from "@/components/enterprise/professional/register-parts";
import { RequestForm, TaskForm } from "@/components/enterprise/professional/work-forms";
import { departmentColumn, departmentLabel, FormerRecords, useWorkSender, workError, workHistory, workStatus, workText, type Choice, type FormerRecord } from "@/components/enterprise/professional/work-parts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToastMessage } from "@/components/ui/use-toast-message";
import { BusinessList, BusinessListItem } from "@/components/workspace/business-list";
import { ContextActions, type BusinessContextAction } from "@/components/workspace/context-actions";
import { ModuleHeader, ModuleWorkspace } from "@/components/workspace/module-workspace";
import { enterpriseCoreT } from "@/lib/enterprise-core-i18n";
import { draftPayloadFromForm, meetingDraftPayloadSchema, type MeetingDraftPayload, type MeetingDraftReference } from "@/lib/enterprise/core-v2/meeting-draft-schema";
import { workCoordinationDeepLink } from "@/lib/standard-work-coordination/deep-links";

type Tab = "upcoming" | "invitations" | "past";
type Extra = { lists?: Partial<Record<Tab, number>>; statusTotals?: Record<string, number>; currentUserId?: string };
type Draft = MeetingDraftReference & { payload: MeetingDraftPayload };
type Asked = { kind: "new"; from?: Meeting; draft?: Draft } | { kind: "edit"; meeting: Meeting } | { kind: "task" | "request"; meeting: Meeting; decision: MeetingDecision };
const ID = /^[A-Za-z0-9_-]{1,191}$/;
const TABS: Record<string, Tab> = { INVITATIONS: "invitations", PAST: "past" };

/** What the form holds, in the shape that the server reads. */
function meetingPayload(form: FormData, locale: string) {
  const payload = Object.fromEntries(form.entries());
  const frequency = String(form.get("recurrenceFrequency") || "");
  const recurrence = frequency ? { frequency, interval: Number(form.get("recurrenceInterval")), count: Number(form.get("recurrenceCount")) } : undefined;
  for (const key of Object.keys(payload)) if (key.startsWith("participantRole:") || ["participantIds", "recurrenceFrequency", "recurrenceInterval", "recurrenceCount", "reminderMinutes"].includes(key)) delete payload[key];
  const locationMode = String(payload.locationMode || "ONLINE");
  const start = new Date(String(form.get("startAt") || "")), end = new Date(String(form.get("endAt") || ""));
  if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || end <= start) throw new Error(enterpriseCoreT(locale, "meetings.schedule.invalidRange"));
  return {
    ...payload, ...(recurrence ? { recurrence } : {}), reminderMinutes: Number(form.get("reminderMinutes") || 0), startAt: start.toISOString(), endAt: end.toISOString(),
    physicalLocation: locationMode === "ONLINE" ? "" : String(form.get("physicalLocation") || ""), meetingLink: locationMode === "PHYSICAL" ? "" : String(form.get("meetingLink") || ""),
    participants: form.getAll("participantIds").map((userId) => ({ userId: String(userId), role: String(form.get("participantRole:" + userId) || "PARTICIPANT") })),
  };
}
const peopleOf = (meeting: Pick<Meeting, "participants">) => ({ participantIds: meeting.participants.map((person) => person.userId), participantRoles: Object.fromEntries(meeting.participants.map((person) => [person.userId, person.role])), participantNames: Object.fromEntries(meeting.participants.map((person) => [person.userId, person.name])) });
/** A new meeting like another one: what it is and where, never when. */
const like = (meeting: Meeting): MeetingFormValue => ({ title: meeting.title, agenda: meeting.agenda, locationMode: meeting.locationMode, conferenceMode: meeting.conferenceMode, physicalLocation: meeting.physicalLocation, departmentId: meeting.departmentId, reminderMinutes: meeting.reminderMinutes, ...peopleOf({ participants: meeting.participants.filter((person) => person.userId !== meeting.organizerUserId) }) });
const fromDraft = ({ payload }: Draft): MeetingFormValue => ({ ...payload, participantIds: payload.participants.map((person) => person.userId), participantRoles: Object.fromEntries(payload.participants.map((person) => [person.userId, person.role])) });

/** The meetings to come, the ones that wait for an answer, and what was decided in the others. */
export function EnterpriseMeetingsWorkspace({ organizationId, organizationName, title, members, departments, canCreate, legacyRecords = [], footer }: { organizationId: string; organizationName: string; title: string; members: Choice[]; departments: Choice[]; canCreate: boolean; legacyRecords?: FormerRecord[]; footer?: ReactNode }) {
  const locale = useProfessionalErpLocale();
  const t = workText(locale);
  const endpoint = `/api/enterprise/${organizationId}/meetings`;
  const [address, changeAddress] = useAddress();
  const tab: Tab = TABS[address.get("tab") || ""] || "upcoming";
  const schedulingGroupId = address.get("scheduleGroup");
  const calendarCreateRequested = address.get("create") === "1";
  const [refreshKey, setRefreshKey] = useState(0);
  const [read, setRead] = useState<Extra>({});
  const [participant, setParticipant] = useState("");
  const [department, setDepartment] = useState("");
  const [opened, setOpened] = useState<{ id: string; name: string } | null>(null);
  const [meeting, setMeeting] = useState<Meeting | null>(null);
  const [recordError, setRecordError] = useState("");
  const [asked, setAsked] = useState<Asked | null>(canCreate && (schedulingGroupId || calendarCreateRequested) ? { kind: "new" } : null);
  const [act, setAct] = useState<ProjectAct | null>(null);
  const [message, setMessage] = useState("");
  const [told, setTold] = useState("");
  const request = useRef(0);
  const unsaved = useRef(new Map<string, UnsavedMinutes>());
  const creation = useRef<{ payload: string; key: string } | null>(null);
  useToastMessage(message, "error");
  useToastMessage(told, "success");

  const open = useCallback(async (id: string, name = "", keep = false) => {
    const mine = ++request.current;
    setOpened({ id, name });
    if (!keep) setMeeting(null);
    setRecordError("");
    try {
      const body = await professionalRequest<{ meeting: Meeting }>(`${endpoint}/${encodeURIComponent(id)}`);
      if (mine === request.current) setMeeting(body.meeting);
      return true;
    } catch { if (mine === request.current) setRecordError(workText(locale)("unavailable")); return false; }
  }, [endpoint, locale]);
  const changed = useCallback(() => { setRefreshKey((value) => value + 1); setOpened((current) => { if (current) void open(current.id, current.name, true); return current; }); }, [open]);
  const { saving, error: stepError, setError, save } = useHrSaver(changed);
  const send = useWorkSender({ endpoint, locale, revisionOf: (body) => (body.meeting as Meeting | undefined)?.revision, onStale: changed });

  // A notification, the calendar or another module names one meeting in the address.
  const linked = address.get("meeting") || (address.get("entityType") === "EnterpriseMeeting" ? address.get("recordId") : "") || "";
  useEffect(() => {
    if (!ID.test(linked)) return;
    void open(linked).then((found) => { if (!found) { setOpened(null); setMessage(""); setMessage(workText(locale)("unavailable")); } });
  }, [linked, locale, open]);
  const close = () => { request.current++; setOpened(null); setMeeting(null); setError(""); if (linked) changeAddress((params) => ["meeting", "recordId", "entityType"].forEach((name) => params.delete(name))); };
  // A step taken from the foot of a record closes it first. It is put back under the dialog that follows.
  const over = (then: () => void) => () => { const current = opened; const record = meeting; then(); setOpened(current); setMeeting(record); };
  const ask = (next: Asked) => over(() => setAsked(next));
  const start = (next: ProjectAct) => over(() => setAct(next))();
  const closeForm = () => { if (asked?.kind === "new") { creation.current = null; if (schedulingGroupId || calendarCreateRequested) changeAddress((params) => ["scheduleGroup", "create"].forEach((name) => params.delete(name))); } setAsked(null); };

  const respond = (item: Meeting) => save(() => send(item, "/actions", { action: "RESPOND", responseStatus: "ACCEPTED" }), t("mt.answered"), () => {});
  const step = (item: Meeting, action: "START" | "COMPLETE", done: string) => save(() => send(item, "/actions", { action }), done, () => {});
  /** A meeting that took place without anyone pressing anything: both steps in one. */
  const held = (item: Meeting) => save(async () => {
    const begun = await send(item, "/actions", { action: "START" }) as { meeting?: { revision: number } };
    await send({ id: item.id, revision: begun.meeting?.revision ?? item.revision + 1 }, "/actions", { action: "COMPLETE" });
  }, t("mt.heldDone"), () => {});
  const ended = (item: Meeting, action: "CANCEL" | "ARCHIVE") => start({
    about: item.title, title: t(`mt.act.${action}`), consequence: t(`mt.warn.${action}`), confirmLabel: t(`mt.act.${action}`), destructive: true, reason: "required", done: t(action === "CANCEL" ? "mt.cancelDone" : "mt.archived"),
    write: async (data) => { await send(item, "/actions", { action, comment: String(data.get("reason") || "").trim() }); if (action === "ARCHIVE") close(); },
  });
  const decide = (item: Meeting) => start({
    about: item.title, title: t("mt.act.DECISION"), consequence: t("mt.decisionTold"), confirmLabel: t("save"), done: t("mt.decided"),
    fields: <><Field label={t("mt.decision")} help=""><Input name="title" required minLength={3} maxLength={180} autoComplete="off" /></Field><Field label={t("mt.decisionMore")} help=""><textarea name="description" rows={3} maxLength={5000} className={FINANCE_TEXTAREA} /></Field></>,
    write: async (data) => { try { await professionalMutation(`${endpoint}/${item.id}/decisions`, { title: String(data.get("title") || "").trim(), description: String(data.get("description") || "").trim() }); } catch (issue) { throw workError(locale, issue); } },
  });
  /** Opened by the tap itself: a phone blocks the windows that come later. */
  const join = (item: Meeting) => window.open(item.meetingLink || "", "_blank", "noopener,noreferrer");
  const toMinutes = () => window.requestAnimationFrame(() => { const part = document.querySelector<HTMLElement>("[data-meeting-minutes]"); part?.querySelector("details")?.setAttribute("open", ""); part?.scrollIntoView({ block: "start", behavior: "smooth" }); });

  function meetingActions(item: Meeting, inRecord = false): BusinessContextAction[] {
    const may = (name: Meeting["steps"][number]) => item.steps.includes(name);
    const gone = item.moment === "PAST";
    const entry = (id: string, label: string, icon: BusinessContextAction["icon"], onSelect: () => void, destructive = false) => ({ id, label, icon, destructive, disabled: saving, onSelect });
    return [
      ...(awaitsAnswer(item) ? [entry("accept", t("mt.act.ACCEPT"), Check, over(() => void respond(item)))] : []),
      ...(item.meetingLink && ["NOW", "AHEAD"].includes(item.moment) ? [entry("join", t("mt.act.JOIN"), ExternalLink, over(() => void join(item)))] : []),
      ...(may("START") && !gone ? [entry("start", t("mt.act.START"), Play, over(() => void step(item, "START", t("mt.startDone"))))] : []),
      ...(may("START") && gone ? [entry("held", t("mt.act.HELD"), CheckCircle2, over(() => void held(item)))] : []),
      ...(may("COMPLETE") ? [entry("complete", t("mt.act.COMPLETE"), CheckCircle2, over(() => void step(item, "COMPLETE", t("mt.completeDone"))))] : []),
      ...(inRecord && item.status === "COMPLETED" && (item.minutes || may("DECISION")) ? [entry("minutes", t(item.minutes ? "mt.act.READ" : "mt.act.WRITE"), item.minutes ? FileText : NotebookPen, over(toMinutes))] : []),
      ...(may("DECISION") && item.moment !== "AHEAD" ? [entry("decision", t("mt.act.DECISION"), FileCheck2, () => decide(item))] : []),
      ...(may("EDIT") && !gone ? [entry("edit", t("edit"), Pencil, ask({ kind: "edit", meeting: item }))] : []),
      ...(may("DUPLICATE") ? [entry("duplicate", t("mt.act.DUPLICATE"), Copy, ask({ kind: "new", from: item }))] : []),
      ...(may("CANCEL") ? [entry("cancel", t("mt.act.CANCEL"), XCircle, () => ended(item, "CANCEL"), true)] : []),
      ...(may("ARCHIVE") ? [entry("archive", t("mt.act.ARCHIVE"), Archive, () => ended(item, "ARCHIVE"), true)] : []),
    ];
  }
  const menuOf = (item: Meeting) => { const actions = meetingActions(item); return actions.length ? <ContextActions label={t("actionsFor", { name: item.title })} actions={actions} /> : undefined; };
  const recordActions = meeting ? meetingActions(meeting, true) : [];
  const first = !meeting ? [] : meeting.moment === "NOW" ? ["accept", ...(isDtscCall(meeting) ? ["start"] : ["join", "start"]), "complete"] : ["accept", "held", "complete", "minutes", "join"];
  const next = first.find((id) => recordActions.some((action) => action.id === id));

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const draft = asked?.kind === "new" ? asked.draft : undefined;
    let count = 1;
    await save(async () => {
      const payload = meetingPayload(form, locale);
      const serialized = JSON.stringify(payload);
      // The same meeting sent twice, after a cut for instance, is planned once.
      if (creation.current?.payload !== serialized) creation.current = { payload: serialized, key: crypto.randomUUID() };
      try { count = Number((await professionalMutation(endpoint, { ...payload, requestKey: creation.current.key, ...(draft ? { draftReference: { id: draft.id, revision: draft.revision } } : {}) })).occurrenceCount) || 1; } catch (issue) { throw workError(locale, issue); }
    }, "", () => { closeForm(); setTold(""); setTold(count > 1 ? enterpriseCoreT(locale, "meetings.recurrence.created", { count: String(count) }) : t("mt.created")); });
  }
  function update(event: FormEvent<HTMLFormElement>, item: Meeting) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void save(async () => { await send(item, "", meetingPayload(form, locale), { method: "PATCH", strict: true }); }, t("saved"), closeForm);
  }
  const draftEndpoint = `${endpoint}?draft=1`;
  async function openDraft() {
    try {
      const { draft } = await professionalRequest<{ draft: (MeetingDraftReference & { payload: unknown }) | null }>(draftEndpoint);
      creation.current = null;
      if (draft) setAsked({ kind: "new", draft: { id: draft.id, revision: draft.revision, payload: meetingDraftPayloadSchema.parse(draft.payload) } });
      else { setTold(""); setTold(enterpriseCoreT(locale, "meetings.draft.empty")); }
    } catch (issue) { setMessage(""); setMessage(workError(locale, issue).message); }
  }
  const saveDraft = (form: FormData, draft?: Draft) => void save(async () => { try { await professionalMutation(draftEndpoint, { action: "SAVE", payload: draftPayloadFromForm(form), ...(draft ? { reference: { id: draft.id, revision: draft.revision } } : {}) }); } catch (issue) { throw workError(locale, issue); } }, enterpriseCoreT(locale, "meetings.draft.saved"), closeForm);
  const discardDraft = (draft: Draft) => void save(async () => { try { await professionalMutation(draftEndpoint, { action: "DISCARD", reference: { id: draft.id, revision: draft.revision } }); } catch (issue) { throw workError(locale, issue); } }, enterpriseCoreT(locale, "meetings.draft.discarded"), closeForm);

  const columns = useMemo<FinanceExportColumn[]>(() => [
    { key: "title", labelFr: "Réunion", labelEn: "Meeting", get: (row) => String(row.title || "") },
    { key: "status", labelFr: "Statut", labelEn: "Status", get: (row) => workStatus(locale, String(row.status || "")) },
    { key: "day", labelFr: "Date", labelEn: "Date", get: (row) => shortDay(locale, String(row.startAt)) },
    { key: "hours", labelFr: "Horaire", labelEn: "Time", get: (row) => meetingHours(locale, row as unknown as Meeting) },
    { key: "where", labelFr: "Lieu", labelEn: "Place", get: (row) => meetingPlace(locale, row as unknown as Meeting) },
    { key: "organizer", labelFr: "Organisée par", labelEn: "Organised by", get: (row) => String(row.organizerName || "") },
    { key: "people", labelFr: "Invités", labelEn: "Invited", get: (row) => Number(row.guests || 0) },
    { key: "accepted", labelFr: "Ont accepté", labelEn: "Accepted", get: (row) => Number(row.accepted || 0) },
    departmentColumn(locale),
  ], [locale]);
  const nameIn = (choices: Choice[], id: string) => choices.find((choice) => choice.id === id)?.label || "";
  const applied = [
    ...(participant ? [{ key: "participant", label: nameIn(members, participant), onRemove: () => setParticipant("") }] : []),
    ...(department ? [{ key: "department", label: nameIn(departments, department), onRemove: () => setDepartment("") }] : []),
  ];
  const onRead = useCallback((extra: Partial<Extra>) => { if (extra.lists) setRead({ lists: extra.lists, currentUserId: extra.currentUserId }); }, []);
  const past = tab === "past";
  const tabs = [{ id: "upcoming" as const, label: t("mt.upcoming"), count: read.lists?.upcoming }, { id: "invitations" as const, label: t("mt.toAnswer"), count: read.lists?.invitations }, { id: "past" as const, label: t("mt.past"), count: read.lists?.past }];
  const people = (item: Meeting) => item.organizedByMe || item.moment === "PAST"
    ? [t(item.guests === 0 ? "mt.guestNone" : item.guests === 1 ? "mt.guestOne" : "mt.guests", { count: item.guests }), item.moment === "AHEAD" && item.accepted ? t(item.accepted === 1 ? "mt.acceptedOne" : "mt.accepted", { count: item.accepted }) : ""].filter(Boolean).join(" · ")
    : item.organizerName ? t("mt.by", { name: item.organizerName }) : "";

  return <ModuleWorkspace density="compact">
    <ModuleHeader compact title={title} primaryAction={canCreate ? <Button className="min-w-11" aria-label={t("mt.new")} onClick={() => setAsked({ kind: "new" })}><Plus aria-hidden="true" /><HeaderActionLabel label={t("mt.new")} /></Button> : undefined} />
    <ProfessionalTabs value={tab} onChange={(id) => changeAddress((search) => { if (id === "upcoming") search.delete("tab"); else search.set("tab", id.toUpperCase()); })} items={tabs} label={t("views")} />
    <HrRegister<Meeting, Extra> key={tab} kind={{ id: "meetings", columns }} endpoint={endpoint} organizationId={organizationId} organizationName={organizationName} refreshKey={refreshKey}
      title={t("mt.register")} searchLabel={t("mt.search")} onRead={onRead} scopes={[{ id: "MINE", label: t("mt.organized") }]} quick={past ? ["MINE", "CANCELLED"] : tab === "upcoming" ? ["MINE"] : []}
      statuses={(past ? ["COMPLETED", "CANCELLED", "SCHEDULED", "IN_PROGRESS"] : ["SCHEDULED", "IN_PROGRESS"]).map((id) => ({ id, label: t(`mt.status.${id as "COMPLETED"}`) }))}
      menu={canCreate ? [{ id: "draft", label: enterpriseCoreT(locale, "meetings.draft.open"), icon: NotebookPen, onSelect: () => void openDraft() }] : undefined}
      narrowed={{ params: { view: tab, counts: "1", participant, department }, applied, fields: <>
        <Field label={t("mt.withPerson")} help=""><NativeSelect value={participant} onChange={setParticipant} items={[{ id: "", label: t("everyone") }, ...members]} /></Field>
        <Field label={t("department")} help=""><NativeSelect value={department} onChange={setDepartment} items={[{ id: "", label: t("allDepartments") }, ...departments]} /></Field>
      </> }}
      group={(item) => meetingHeading(locale, item, past)} empty={{ title: t(`mt.none.${tab}`), description: t(`mt.noneHelp.${tab}`) }}
      item={(item) => <BusinessListItem key={item.id} title={item.title} status={<MeetingStanding meeting={item} locale={locale} />} meta={[past ? shortDay(locale, item.startAt) : "", meetingHours(locale, item), meetingPlace(locale, item)].filter(Boolean).join(" · ")} description={people(item) || undefined}
        onOpen={() => void open(item.id, item.title)} openLabel={t("open", { name: item.title })} actions={menuOf(item)} />} />
    <FormerRecords records={legacyRecords} locale={locale} />
    {footer}

    <FinanceRecordDialog open={Boolean(opened) && !asked && !act} wide locale={locale} title={meeting?.title || opened?.name || t("mt.one")} description={meeting ? `${meetingDay(locale, meeting.startAt)}, ${meetingHours(locale, meeting)}` : undefined}
      actions={recordActions} next={next} busy={saving} error={recordError || stepError} onClose={close}>
      {!meeting ? recordError ? null : <ProfessionalLoading /> : <>
        <MeetingStanding meeting={meeting} locale={locale} inRecord />
        {meeting.steps.includes("RESPOND") ? <div className="grid gap-1.5"><p className="text-meta text-dtsc-muted">{t("mt.yourAnswer")}</p>
          <MeetingInvitationActions organizationId={organizationId} meetingId={meeting.id} revision={meeting.revision} responseStatus={meeting.ownResponse || "INVITED"} locale={locale} onResponse={changed} onConflict={changed} /></div> : null}
        {isDtscCall(meeting) && ["SCHEDULED", "IN_PROGRESS"].includes(meeting.status) && meeting.moment !== "PAST" && (meeting.organizedByMe || (meeting.ownResponse && meeting.ownResponse !== "DECLINED")) ? <MeetingLobbyPanel key={meeting.id} organizationId={organizationId} meetingId={meeting.id} conferenceMode={meeting.conferenceMode || ""} members={members} locale={locale} /> : null}
        <RecordFacts facts={[
          { label: t("mt.where"), value: meeting.meetingLink ? <a href={meeting.meetingLink} target="_blank" rel="noopener noreferrer" className="font-semibold text-dtsc-blue underline-offset-4 hover:underline">{meetingPlace(locale, meeting)}</a> : meetingPlace(locale, meeting) },
          { label: t("mt.organizer"), value: meeting.organizerName || enterpriseCoreT(locale, "meetings.attendance.unknownMember") },
          ...(["SCHEDULED", "IN_PROGRESS"].includes(meeting.status) && meeting.reminderMinutes ? [{ label: t("mt.reminder"), value: t("mt.before", { time: enterpriseCoreT(locale, `meetings.reminder.${meeting.reminderMinutes as 15}`) }) }] : []),
          ...(meeting.recurrenceCount && meeting.recurrenceIndex ? [{ label: t("mt.series"), value: t("mt.seriesAt", { index: meeting.recurrenceIndex, count: meeting.recurrenceCount }) }] : []),
          ...(meeting.department ? [{ label: t("department"), value: departmentLabel(locale, meeting.department) }] : []),
          ...(meeting.collaborationGroupId ? [{ label: t("mt.group"), value: <Link className="font-semibold text-dtsc-blue underline-offset-4 hover:underline" href={`/collaborators?groupId=${encodeURIComponent(meeting.collaborationGroupId)}`}>{meeting.groupName || enterpriseCoreT(locale, "meetings.group.open")}</Link> }] : []),
        ]} />
        {meeting.moment === "AHEAD" ? <Guests meeting={meeting} currentUserId={read.currentUserId || ""} /> : <Decisions meeting={meeting} busy={saving} onAdd={meeting.steps.includes("DECISION") ? () => decide(meeting) : undefined} onFollow={meeting.steps.includes("DECISION") ? (kind, decision) => ask({ kind, meeting, decision })() : undefined} />}
        <MeetingCoordinationPanel key={`${meeting.id}:${meeting.status}:${meeting.decisions.filter((decision) => decision.taskId).length}`} organizationId={organizationId} meetingId={meeting.id} members={members} locale={locale} onChanged={changed} unsaved={unsaved} />
        {meeting.moment === "AHEAD" ? null : <Guests meeting={meeting} currentUserId={read.currentUserId || ""} folded />}
        <RecordHistory key={`${meeting.id}:${meeting.revision}`} endpoint={`${endpoint}/${meeting.id}?part=history`} {...workHistory(locale)} />
      </>}
    </FinanceRecordDialog>
    <ProjectActDialog organizationId={organizationId} act={act} onClose={() => setAct(null)} onChanged={changed} />
    {asked?.kind === "new" ? <EnterpriseMeetingForm key={asked.draft?.id || asked.from?.id || "new"} title={asked.draft ? enterpriseCoreT(locale, "meetings.draft.open") : t(asked.from ? "mt.duplicateTitle" : "mt.new")} organizationId={organizationId} members={members} departments={departments} currentUserId={read.currentUserId}
      value={asked.draft ? fromDraft(asked.draft) : asked.from ? like(asked.from) : undefined} duplicate={Boolean(asked.draft || asked.from)} initialGroupId={asked.draft ? asked.draft.payload.collaborationGroupId : asked.from ? asked.from.collaborationGroupId : schedulingGroupId}
      submitting={saving} error={stepError} onClose={() => { setError(""); closeForm(); }} onSubmit={(event) => void create(event)} onSaveDraft={(form) => saveDraft(form, asked.draft)} onDiscardDraft={asked.draft ? () => discardDraft(asked.draft!) : undefined} /> : null}
    {asked?.kind === "edit" ? <EnterpriseMeetingForm key={asked.meeting.id} title={t("mt.editTitle")} organizationId={organizationId} members={members} departments={departments} currentUserId={read.currentUserId} value={{ ...asked.meeting, ...peopleOf(asked.meeting) }}
      canChangeGroup={asked.meeting.status === "SCHEDULED" && asked.meeting.organizedByMe} submitting={saving} error={stepError} onClose={() => { setError(""); closeForm(); }} onSubmit={(event) => update(event, asked.meeting)} /> : null}
    {asked?.kind === "task" ? <TaskForm value={{ title: asked.decision.title, description: asked.decision.description, departmentId: asked.meeting.departmentId }} members={members} departments={departments} onClose={() => setAsked(null)} onChanged={changed} send={followUp(asked)} /> : null}
    {asked?.kind === "request" ? <RequestForm proposed={{ title: asked.decision.title, description: asked.decision.description, departmentId: asked.meeting.departmentId }} members={members} departments={departments} onClose={() => setAsked(null)} onChanged={changed} send={followUp(asked)} /> : null}
  </ModuleWorkspace>;

  function followUp({ kind, meeting: item, decision }: Extract<Asked, { kind: "task" | "request" }>) {
    return async (body: Record<string, unknown>) => { try { return await professionalMutation(`${endpoint}/${item.id}/decisions/${decision.id}/task?kind=${kind}`, body); } catch (issue) { throw workError(locale, issue); } };
  }
}

/** Who leads it, then who is invited and what each one answered. */
function Guests({ meeting, currentUserId, folded = false }: { meeting: Meeting; currentUserId: string; folded?: boolean }) {
  const locale = useProfessionalErpLocale();
  const t = workText(locale);
  const guests = meeting.participants.filter((person) => person.userId !== meeting.organizerUserId);
  const unknown = enterpriseCoreT(locale, "meetings.attendance.unknownMember");
  return <RecordSection title={enterpriseCoreT(locale, "meetings.participants.2")} count={guests.length + 1} open={!folded}>
    <BusinessList ariaLabel={enterpriseCoreT(locale, "meetings.participants.2")}>
      <BusinessListItem title={meeting.organizedByMe ? t("mt.you") : meeting.organizerName || unknown} meta={t("mt.organizerOne")} />
      {guests.map((person) => <BusinessListItem key={person.id} title={person.userId === currentUserId ? t("mt.you") : person.name || unknown} meta={[answerWords(locale, person.responseStatus), person.role === "PARTICIPANT" ? "" : roleLabel(locale, person.role)].filter(Boolean).join(" · ")} />)}
    </BusinessList>
  </RecordSection>;
}

function Decisions({ meeting, busy, onAdd, onFollow }: { meeting: Meeting; busy: boolean; onAdd?: () => void; onFollow?: (kind: "task" | "request", decision: MeetingDecision) => void }) {
  const locale = useProfessionalErpLocale();
  const t = workText(locale);
  if (!meeting.decisions.length && !onAdd) return null;
  // The follow-up starts once the meeting has; a request is asked by its organizer alone.
  const follows = onFollow && ["IN_PROGRESS", "COMPLETED"].includes(meeting.status);
  return <RecordSection title={enterpriseCoreT(locale, "meetings.decisions")} count={meeting.decisions.length}>
    {meeting.decisions.length ? <BusinessList ariaLabel={enterpriseCoreT(locale, "meetings.decisions")}>{meeting.decisions.map((decision) => <BusinessListItem key={decision.id} title={decision.title} description={decision.description || undefined}
      meta={decision.taskId ? <Link href={workCoordinationDeepLink("TASK", decision.taskId)} className="font-semibold text-dtsc-blue underline-offset-4 hover:underline">{t("mt.itsTask")}</Link> : shortDay(locale, decision.decidedAt)}
      actions={follows && (!decision.taskId || meeting.organizedByMe) ? <ContextActions label={t("actionsFor", { name: decision.title })} actions={[
        ...(decision.taskId ? [] : [{ id: "task", label: t("mt.makeTask"), icon: CheckCircle2, disabled: busy, onSelect: () => onFollow("task", decision) }]),
        ...(meeting.organizedByMe ? [{ id: "request", label: t("mt.makeRequest"), icon: FileText, disabled: busy, onSelect: () => onFollow("request", decision) }] : []),
      ]} /> : undefined} />)}</BusinessList> : <p className="text-meta text-dtsc-muted">{enterpriseCoreT(locale, "meetings.no.decision.recorded")}</p>}
    {onAdd ? <Button type="button" variant="outline" className="w-fit" disabled={busy} onClick={onAdd}><Plus aria-hidden="true" />{t("mt.act.DECISION")}</Button> : null}
  </RecordSection>;
}
