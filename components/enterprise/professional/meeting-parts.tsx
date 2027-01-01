"use client";

import { RegisterStanding } from "@/components/enterprise/professional/register-parts";
import { readerToday, workText } from "@/components/enterprise/professional/work-parts";
import type { ProfessionalErpLocale } from "@/components/enterprise/professional/professional-erp-i18n";
import { StatusBadge } from "@/components/workspace/status-badge";
import { enterpriseCoreIntlLocale, enterpriseCoreT } from "@/lib/enterprise-core-i18n";
import type { MeetingMoment, MeetingStep } from "@/lib/enterprise/core-v2/meeting-rules";

export type MeetingPerson = { id: string; userId: string; name: string | null; role: string; responseStatus: string };
export type MeetingDecision = { id: string; title: string; description: string | null; decidedAt: string; taskId: string | null };
export type Meeting = {
  id: string; revision: number; title: string; agenda: string | null; status: string; startAt: string; endAt: string; reminderMinutes?: number;
  recurrenceIndex?: number | null; recurrenceCount?: number | null; recurrenceTimezone?: string | null;
  locationMode: string; conferenceMode?: string | null; physicalLocation: string | null; meetingLink: string | null; minutes: string | null;
  organizerUserId: string; organizerName: string | null; organizedByMe: boolean; collaborationGroupId?: string | null; groupName: string | null;
  departmentId: string | null; department: { labelFr: string; labelEn: string } | null;
  participants: MeetingPerson[]; guests: number; accepted: number; ownResponse: string | null; decisions: MeetingDecision[]; moment: MeetingMoment; steps: MeetingStep[];
};

/** The hours are the ones of the reader, wherever the meeting was planned from. */
const say = (locale: ProfessionalErpLocale, value: string, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(enterpriseCoreIntlLocale(locale), options).format(new Date(value));
const raised = (words: string) => words.charAt(0).toUpperCase() + words.slice(1);
export const meetingHour = (locale: ProfessionalErpLocale, value: string) => say(locale, value, { hour: "2-digit", minute: "2-digit" });
const sameDay = (left: string, right: string) => readerToday(new Date(left)) === readerToday(new Date(right));
const thisYear = (value: string) => new Date(value).getFullYear() === new Date().getFullYear();
export const meetingDay = (locale: ProfessionalErpLocale, value: string) => raised(say(locale, value, { weekday: "long", day: "numeric", month: "long", ...(thisYear(value) ? {} : { year: "numeric" }) }));
export const shortDay = (locale: ProfessionalErpLocale, value: string) => say(locale, value, { day: "numeric", month: "short", ...(thisYear(value) ? {} : { year: "numeric" }) });
export function meetingHours(locale: ProfessionalErpLocale, meeting: Pick<Meeting, "startAt" | "endAt">) {
  const to = meetingHour(locale, meeting.endAt);
  return workText(locale)("mt.fromTo", { from: meetingHour(locale, meeting.startAt), to: sameDay(meeting.startAt, meeting.endAt) ? to : `${to} (${shortDay(locale, meeting.endAt)})` });
}
/** What is going on, then today, tomorrow and each day. What is over goes by month. */
export function meetingHeading(locale: ProfessionalErpLocale, meeting: Meeting, over: boolean) {
  const t = workText(locale);
  if (over) return raised(say(locale, meeting.startAt, { month: "long", year: "numeric" }));
  if (meeting.moment === "NOW") return t("mt.now");
  const tomorrow = new Date(); tomorrow.setDate(tomorrow.getDate() + 1);
  const day = readerToday(new Date(meeting.startAt));
  return day === readerToday() ? t("today") : day === readerToday(tomorrow) ? t("mt.tomorrow") : meetingDay(locale, meeting.startAt);
}

export function meetingLocationModeLabel(locale: string | null | undefined, mode: string) {
  return mode === "ONLINE" ? enterpriseCoreT(locale, "meeting.locationMode.ONLINE") : mode === "PHYSICAL" ? enterpriseCoreT(locale, "meeting.locationMode.PHYSICAL") : mode === "HYBRID" ? enterpriseCoreT(locale, "meeting.locationMode.HYBRID") : mode;
}
export const isDtscCall = (meeting: Pick<Meeting, "conferenceMode" | "locationMode">) => meeting.locationMode !== "PHYSICAL" && ["DTSC_AUDIO", "DTSC_VIDEO"].includes(meeting.conferenceMode || "");
export function meetingPlace(locale: ProfessionalErpLocale, meeting: Meeting) {
  const online = isDtscCall(meeting) ? enterpriseCoreT(locale, meeting.conferenceMode === "DTSC_AUDIO" ? "meetings.conference.audio" : "meetings.conference.video") : meetingLocationModeLabel(locale, "ONLINE");
  return meeting.locationMode === "ONLINE" ? online : meeting.locationMode === "HYBRID" ? [meeting.physicalLocation, online].filter(Boolean).join(" · ") : meeting.physicalLocation || meetingLocationModeLabel(locale, meeting.locationMode);
}
export function roleLabel(locale: string | null | undefined, role: string) {
  return enterpriseCoreT(locale, role === "SECRETARY" ? "meetings.role.SECRETARY" : role === "COORGANIZER" ? "meetings.role.COORGANIZER" : role === "OPTIONAL" ? "meetings.role.OPTIONAL" : role === "OBSERVER" ? "meetings.role.OBSERVER" : "meetings.role.PARTICIPANT");
}
const ANSWERS = ["INVITED", "ACCEPTED", "TENTATIVE", "DECLINED"] as const;
export const answerWords = (locale: ProfessionalErpLocale, answer: string) => workText(locale)(`mt.answer.${(ANSWERS as readonly string[]).includes(answer) ? answer as (typeof ANSWERS)[number] : "INVITED"}`);
export const awaitsAnswer = (meeting: Meeting) => meeting.ownResponse === "INVITED" && meeting.steps.includes("RESPOND");

/** What is going on, or what is expected from the reader. A meeting to come that waits for nothing says nothing. */
export function MeetingStanding({ meeting, locale, inRecord = false }: { meeting: Meeting; locale: ProfessionalErpLocale; inRecord?: boolean }) {
  const t = workText(locale);
  const answer = awaitsAnswer(meeting);
  const started = meeting.status === "IN_PROGRESS";
  const badges = [
    meeting.moment === "NOW" ? <StatusBadge key="now" tone="info">{t(started ? "mt.started" : "mt.since", { time: meetingHour(locale, meeting.startAt) })}</StatusBadge> : null,
    answer ? <StatusBadge key="answer" tone="warning">{t(inRecord ? "mt.awaited" : "mt.yourAnswer")}</StatusBadge> : null,
    meeting.moment === "CANCELLED" ? <StatusBadge key="cancelled">{t("mt.cancelled")}</StatusBadge> : null,
    meeting.moment === "PAST" && started ? <StatusBadge key="open" tone="warning">{t("mt.toEnd")}</StatusBadge> : null,
    meeting.moment === "PAST" && meeting.status === "SCHEDULED" ? <StatusBadge key="unheld">{t("mt.unheld")}</StatusBadge> : null,
    inRecord && meeting.status === "COMPLETED" ? <StatusBadge key="done" tone="success">{t("mt.done")}</StatusBadge> : null,
    meeting.minutes ? <StatusBadge key="minutes">{t("mt.published")}</StatusBadge> : null,
    inRecord && meeting.moment === "AHEAD" && !answer ? <StatusBadge key="ahead">{t("mt.planned")}</StatusBadge> : null,
  ].filter(Boolean);
  return badges.length ? <RegisterStanding inRecord={inRecord}>{badges}</RegisterStanding> : null;
}
