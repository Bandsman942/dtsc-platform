"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { CalendarCheck2, CalendarClock, Plus, RefreshCcw, Search, UserRoundPlus, Users, Video } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useToastMessage } from "@/components/ui/use-toast-message";
import { ContextualUserGuide } from "@/components/user-guides/contextual-user-guide";
import { confirmSensitiveAction } from "@/lib/client-confirmation";
import { ITERATION04_USER_GUIDES } from "@/lib/user-guides/iteration04-guides";
import { AvailabilityExplorer } from "./availability-view";
import { TeamScheduleComparison } from "./team-schedule-comparison";
import { EventFormDialog } from "./event-dialog";
import { CalendarSeriesDialog } from "./series-dialog";
import { EventDetail, InvitationList } from "./event-views";
import { CalendarPeriodView } from "./period-view";
import { calendarCivilKey } from "@/lib/calendar-period";
import { availabilityIntersectsRange, currentDateKey, resolveDateRange } from "./format";
import { collaboratorName, groupBy } from "./helpers";
import { calendarWorkspaceText, serverFallback } from "./text";
import type { AvailabilityView, CalendarContext, CalendarView, DatePreset, EventTemplate, ProfessionalAvailability, ProfessionalCalendarCollaborator, ProfessionalCalendarEvent } from "./types";

export type { ProfessionalAvailability, ProfessionalCalendarCollaborator, ProfessionalCalendarConflict, ProfessionalCalendarEvent, ProfessionalCalendarParticipant } from "./types";

export function InternalCalendarWorkspaceV2({ initialEvents, initialInvitations, availabilityRecords, collaborators, context, locale = "fr", timezone = "Africa/Kinshasa" }: {
  initialEvents: ProfessionalCalendarEvent[];
  initialInvitations: ProfessionalCalendarEvent[];
  availabilityRecords: ProfessionalAvailability[];
  collaborators: ProfessionalCalendarCollaborator[];
  context: CalendarContext;
  locale?: string | null;
  timezone?: string | null;
}) {
  const text = calendarWorkspaceText(locale);
  const searchParams = useSearchParams();
  const initialEventId = searchParams.get("event") || searchParams.get("invitation");
  const [events, setEvents] = useState(initialEvents);
  const [invitations, setInvitations] = useState(initialInvitations);
  const [activeView, setActiveView] = useState<CalendarView>(() => {
    if(searchParams.get("invitation"))return "invitations";
    const linked=initialEvents.find(event=>event.id===initialEventId);
    if(!linked||linked.createdBy===context.userId||linked.ownerCollaboratorId===context.employeeId||linked.participants.some(p=>p.collaboratorId===context.employeeId&&p.participantStatus==="Actif"&&p.responseStatus==="Accepté"))return "mine";
    return linked.visibility==="Privé"&&context.canViewGlobal?"team":"shared";
  });
  const [selectedEventId, setSelectedEventId] = useState(initialEventId || "");
  const [query, setQuery] = useState("");
  const [periodRevision, setPeriodRevision] = useState(0);
  const [periodSelection, setPeriodSelection] = useState<ProfessionalCalendarEvent | null>(null);
  const [eventForm, setEventForm] = useState<{ event?: ProfessionalCalendarEvent; template?: EventTemplate } | null>(null);
  const [seriesOpen,setSeriesOpen]=useState(false);
  const [eventToDelete, setEventToDelete] = useState<ProfessionalCalendarEvent | null>(null);
  const [message, setMessage] = useState("");
  const [datePreset, setDatePreset] = useState<DatePreset>("month");
  const [customDate, setCustomDate] = useState(currentDateKey(timezone));
  const [departmentId, setDepartmentId] = useState("ALL");
  const [availabilityView, setAvailabilityView] = useState<AvailabilityView>("list");
  const [availabilityStatus, setAvailabilityStatus] = useState("ALL");
  useToastMessage(message);

  const selectedEvent = useMemo(() => periodSelection?.id === selectedEventId ? periodSelection : [...events, ...invitations].find(event => event.id === selectedEventId) || null, [events, invitations, periodSelection, selectedEventId]);
  const departments = useMemo(() => {
    const values = new Map<string, string>();
    for (const collaborator of collaborators) values.set(collaborator.departmentId || collaborator.department || "UNASSIGNED", collaborator.department || text.department);
    return [...values.entries()].sort((a, b) => a[1].localeCompare(b[1], locale || undefined));
  }, [collaborators, locale, text.department]);
  const statuses = useMemo(() => [...new Set(availabilityRecords.map((record) => record.availabilityStatus))].sort(), [availabilityRecords]);
  const dateRange = useMemo(() => resolveDateRange(datePreset, customDate, timezone), [customDate, datePreset, timezone]);
  const filteredAvailabilities = useMemo(() => availabilityRecords.filter((record) => {
    const collaborator = collaborators.find((item) => item.id === record.collaboratorId);
    const collaboratorDepartment = collaborator?.departmentId || collaborator?.department || "UNASSIGNED";
    if (departmentId !== "ALL" && collaboratorDepartment !== departmentId) return false;
    if (availabilityStatus !== "ALL" && record.availabilityStatus !== availabilityStatus) return false;
    return availabilityIntersectsRange(record, dateRange.start, dateRange.end, Boolean(context.dtscScheduleProjection));
  }), [availabilityRecords, availabilityStatus, collaborators, dateRange.end, dateRange.start, departmentId, context.dtscScheduleProjection]);
  const availabilityByCollaborator = useMemo(() => groupBy(filteredAvailabilities, (record) => record.collaboratorId), [filteredAvailabilities]);
  const availabilityByStatus = useMemo(() => groupBy(filteredAvailabilities, (record) => record.availabilityStatus), [filteredAvailabilities]);

  async function refresh() {
    const response = await fetch(`/api/calendar?scope=${activeView==="shared"?"shared":context.canViewGlobal && activeView === "team" ? "team" : "mine"}`, { cache: "no-store" });
    const body = (await response.json().catch(() => null)) as { events?: ProfessionalCalendarEvent[]; message?: string } | null;
    if (!response.ok || !body) {
      setMessage(serverFallback(locale, body?.message, text.refreshFailed));
      return;
    }
    setEvents(body.events || []);
    setPeriodSelection(null);
    setPeriodRevision(value => value + 1);
    setMessage(text.refreshSuccess);
  }

  async function respondToInvitation(event: ProfessionalCalendarEvent, responseValue: "ACCEPT" | "DECLINE", confirmConflicts = false) {
    const response = await fetch(`/api/calendar/events/${event.id}/participants/respond`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ response: responseValue, confirmConflicts }),
    });
    const body = (await response.json().catch(() => null)) as { message?: string; conflicts?: Array<{ message: string; severity: string }> } | null;
    if (response.status === 409 && responseValue === "ACCEPT" && body?.conflicts?.length && !confirmConflicts) {
      const hasBlocking = body.conflicts.some((conflict) => conflict.severity === "Bloquant");
      if (hasBlocking) {
        setMessage(serverFallback(locale, body.message, text.blockingConflictAcceptance));
        return;
      }
      const conflictDetails = body.conflicts.map((conflict) => `• ${serverFallback(locale, conflict.message, text.slotWarning)}`).join("\n");
      const confirmation = await confirmSensitiveAction({
        title: text.conflictsExist,
        description: `${serverFallback(locale, body.message, text.conflictsExist)}\n\n${conflictDetails}\n\n${text.confirmAcceptance}`,
        confirmLabel: text.accept,
        cancelLabel: text.cancel,
        tone: "warning",
      });
      if (confirmation.confirmed) await respondToInvitation(event, responseValue, true);
      return;
    }
    if (!response.ok) {
      setMessage(serverFallback(locale, body?.message, text.invitationResponseFailed));
      return;
    }
    setInvitations((current) => current.filter((item) => item.id !== event.id));
    setPeriodSelection(null);
    setPeriodRevision(value => value + 1);
    if (responseValue === "ACCEPT") {
      setEvents((current) => current.some((item) => item.id === event.id) ? current : [...current, event]);
      setActiveView("mine");
      setSelectedEventId(event.id);
      setMessage(text.invitationAccepted);
    } else {
      setSelectedEventId("");
      setMessage(text.invitationDeclined);
    }
  }

  async function deleteEvent(event: ProfessionalCalendarEvent) {
    const response = await fetch(`/api/calendar/events/${event.id}`, { method: "DELETE" });
    const body = (await response.json().catch(() => null)) as { message?: string } | null;
    if (!response.ok) {
      setMessage(serverFallback(locale, body?.message, text.cancelEventFailed));
      return;
    }
    setEvents((current) => current.filter((item) => item.id !== event.id));
    setPeriodSelection(null);
    setPeriodRevision(value => value + 1);
    setSelectedEventId("");
    setEventToDelete(null);
    setMessage(text.eventCancelled);
  }

  function upsertEvent(event: ProfessionalCalendarEvent) {
    setEvents((current) => current.some((item) => item.id === event.id) ? current.map((item) => item.id === event.id ? event : item) : [event, ...current]);
    setSelectedEventId(event.id);
    setPeriodSelection(event);
    setPeriodRevision(value => value + 1);
    setActiveView("mine");
  }

  return (
    <div className="min-w-0 space-y-6">
      <section className="min-w-0 border-b border-dtsc-border pb-4">
        <div className="flex min-w-0 flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0"><p className="text-xs font-black uppercase tracking-[0.16em] text-cyan-700 dark:text-cyan-300">{text.eyebrow}</p><h1 className="mt-1 break-words text-2xl font-semibold text-dtsc-ink sm:text-3xl">{text.title}</h1><p className="mt-2 max-w-3xl text-sm leading-6 text-dtsc-muted">{text.description}</p></div>
          <div className="flex min-w-0 flex-wrap gap-2"><ContextualUserGuide guide={ITERATION04_USER_GUIDES.CALENDAR} compact /><Button type="button" variant="outline" onClick={() => void refresh()} className="rounded-xl border-dtsc-border bg-dtsc-surface text-dtsc-blue"><RefreshCcw className="h-4 w-4" /> {text.refresh}</Button>{context.canScheduleEnterpriseMeeting ? <Link href="/enterprise-modules/MEETINGS?create=1" className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-dtsc-border bg-dtsc-surface px-3 text-sm font-semibold text-dtsc-blue hover:bg-dtsc-blue/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus"><Video className="h-4 w-4" aria-hidden="true"/>{text.periodScheduleMeeting}</Link> : null}<Button type="button" variant="outline" onClick={()=>setSeriesOpen(true)}>{text.periodNewSeries}</Button><Button type="button" onClick={() => setEventForm({})} className="rounded-xl bg-dtsc-action hover:bg-dtsc-action-hover text-dtsc-action-text"><Plus className="h-4 w-4" /> {text.newEvent}</Button></div>
        </div>
      </section>

      <section className="min-w-0 border-b border-dtsc-border pb-2">
        <div className="flex min-w-0 gap-2 overflow-x-auto pb-1" aria-label={text.viewsAria}>
          <ViewButton active={activeView === "mine"} onClick={() => { setPeriodSelection(null); setSelectedEventId(""); setActiveView("mine"); }} icon={CalendarCheck2} label={text.myCalendar} count={undefined} />
          <ViewButton active={activeView === "shared"} onClick={()=>{setPeriodSelection(null);setSelectedEventId("");setActiveView("shared");}} icon={Users} label={text.periodSharedCalendar} />
          {context.canViewGlobal ? <ViewButton active={activeView === "team"} onClick={() => { setPeriodSelection(null); setSelectedEventId(""); setActiveView("team"); }} icon={Users} label={text.teamCalendar} count={undefined} /> : null}
          <ViewButton active={activeView === "invitations"} onClick={() => { setPeriodSelection(null); setSelectedEventId(""); setActiveView("invitations"); }} icon={UserRoundPlus} label={text.invitations} count={invitations.length} />
          <ViewButton active={activeView === "availability"} onClick={() => setActiveView("availability")} icon={CalendarClock} label={text.availability} count={filteredAvailabilities.length} />
        </div>
      </section>

      {activeView === "availability" ? (
        <div className="min-w-0 space-y-4">{context.dtscScheduleProjection&&context.canViewPeopleAvailability?<TeamScheduleComparison collaborators={collaborators} locale={locale} timezone={timezone} revision={periodRevision}/>:null}<AvailabilityExplorer records={filteredAvailabilities} collaborators={collaborators} departments={departments} statuses={statuses} datePreset={datePreset} customDate={customDate} departmentId={departmentId} availabilityStatus={availabilityStatus} view={availabilityView} range={dateRange} byCollaborator={availabilityByCollaborator} byStatus={availabilityByStatus} onDatePreset={setDatePreset} onCustomDate={setCustomDate} onDepartment={setDepartmentId} onStatus={setAvailabilityStatus} onView={setAvailabilityView} onInvite={(collaboratorId) => setEventForm({ template: { participantIds: [collaboratorId], title: `${text.eventWith} ${collaboratorName(collaborators, collaboratorId, text.collaborator)}` } })} locale={locale} timezone={timezone} /></div>
      ) : activeView === "invitations" ? (
        <InvitationList invitations={invitations} collaborators={collaborators} locale={locale} timezone={timezone} onSelect={setSelectedEventId} onRespond={(event, value) => void respondToInvitation(event, value)} />
      ) : (
        <div className={selectedEvent ? "grid min-w-0 gap-4 2xl:grid-cols-[minmax(0,1fr)_minmax(280px,340px)]" : "min-w-0"}>
          <div className="min-w-0 space-y-3">
            <label className="relative block min-w-0"><span className="sr-only">{text.searchEvents}</span><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-dtsc-muted" /><Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={text.searchEventsPlaceholder} className="h-11 rounded-xl bg-dtsc-page pl-10" /></label>
            <CalendarPeriodView scope={activeView==="shared"?"shared":activeView === "team" && context.canViewGlobal ? "team" : "mine"} revision={periodRevision} query={query} selectedId={selectedEventId} collaborators={collaborators} ownScheduleSupported={context.dtscScheduleProjection} locale={locale} timezone={timezone} initialDate={initialEventId && selectedEvent ? calendarCivilKey(selectedEvent.startDateTime, timezone || "Africa/Kinshasa") : undefined} onSelect={event => { setPeriodSelection(event); setSelectedEventId(event.id); }} onCreate={(day, hour) => { const startCivil = day + "T" + String(hour).padStart(2, "0") + ":00"; const end = new Date(startCivil + ":00.000Z"); end.setUTCHours(end.getUTCHours() + 1); setEventForm({ template: { startCivil, endCivil: end.toISOString().slice(0, 16) } }); }} />
          </div>
          {selectedEvent ? <section className="min-w-0 border-t border-dtsc-border pt-4 2xl:border-l 2xl:border-t-0 2xl:pl-4 2xl:pt-0"><EventDetail event={selectedEvent} collaborators={collaborators} context={context} locale={locale} timezone={timezone} onReminderSaved={(event)=>{upsertEvent(event);setMessage(text.periodReminderSaved);}} onEdit={() => setEventForm({ event: selectedEvent })} onDelete={() => setEventToDelete(selectedEvent)} /></section> : null}
        </div>
      )}

      {seriesOpen?<CalendarSeriesDialog locale={locale} timezone={timezone} reminderAvailable={context.calendarReminderAvailable} onClose={()=>setSeriesOpen(false)} onSaved={(event,count)=>{upsertEvent(event);setSeriesOpen(false);setMessage(text.periodSeriesSaved+" ("+count+")");}}/>:null}
      {eventForm ? <EventFormDialog event={eventForm.event} template={eventForm.template} collaborators={collaborators} context={context} locale={locale} timezone={timezone} onClose={() => setEventForm(null)} onSaved={(event) => { upsertEvent(event); setEventForm(null); setMessage(eventForm.event ? text.eventUpdated : text.eventCreated); }} /> : null}
      {eventToDelete ? <Dialog open title={text.cancelEventTitle} description={eventToDelete.title} onClose={() => setEventToDelete(null)} className="max-w-lg"><p className="text-sm leading-6 text-dtsc-muted">{text.cancelEventDescription}</p><div className="mt-5 flex flex-col justify-end gap-2 sm:flex-row"><Button type="button" variant="outline" onClick={() => setEventToDelete(null)} className="rounded-xl border-dtsc-border bg-dtsc-surface text-dtsc-blue">{text.keepEvent}</Button><Button type="button" onClick={() => void deleteEvent(eventToDelete)} className="rounded-xl bg-red-600 text-white">{text.cancelEventAction}</Button></div></Dialog> : null}
    </div>
  );
}

function ViewButton({ active, onClick, icon: Icon, label, count }: { active: boolean; onClick: () => void; icon: typeof CalendarCheck2; label: string; count?: number }) {
  return <button type="button" onClick={onClick} aria-pressed={active} className={`inline-flex min-h-11 shrink-0 items-center gap-2 rounded-lg px-3 text-sm font-semibold ${active ? "bg-dtsc-blue/10 text-dtsc-blue" : "text-dtsc-muted hover:bg-dtsc-surface"}`}><Icon className="h-4 w-4" aria-hidden="true" />{label}{count !== undefined ? <span className="rounded-full bg-dtsc-page px-2 py-0.5 text-xs">{count}</span> : null}</button>;
}
