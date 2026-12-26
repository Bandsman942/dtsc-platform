"use client";

import { hrText, isAhead, type HrApprover } from "@/components/enterprise/professional/hr-parts";
import { professionalErpDate, professionalErpEnumLabel, professionalErpT, type ProfessionalErpLocale } from "@/components/enterprise/professional/professional-erp-i18n";
import { RegisterStanding } from "@/components/enterprise/professional/register-parts";
import { StatusBadge } from "@/components/workspace/status-badge";
import { clockIsForgotten } from "@/lib/enterprise/hr-payroll/work-clock";

type Person = { id: string; employeeNumber: string; displayName: string; siteId?: string | null };
export type TimeSite = { id: string; code: string; name: string; timezone: string | null };
export type TimeLookups = {
  employees: Person[]; approvers: HrApprover[]; sites: TimeSite[];
  projects: Array<{ id: string; reference: string; name: string }>; tasks: Array<{ id: string; title: string }>;
  canWrite: boolean; canAdminister: boolean; canSubmit: boolean;
};
export const NO_TIME_LOOKUPS: TimeLookups = { employees: [], approvers: [], sites: [], projects: [], tasks: [], canWrite: false, canAdminister: false, canSubmit: false };

export type Leave = {
  id: string; reference: string; leaveType: string; startDate: string; endDate: string; partialDay: boolean; startMinute: number | null; endMinute: number | null;
  status: string; reason: string | null; decisionComment: string | null; revision: number; canCancel: boolean;
  approverUserId?: string | null; canDecide?: boolean; employee?: Person;
};
export type SheetEntry = {
  workDate: string; startAt: string | null; endAt: string | null; breakMinutes: number; declaredMinutes: number;
  projectId: string | null; milestoneId?: string | null; deliverableId?: string | null; taskId: string | null; contractId?: string | null; businessPartyId?: string | null; catalogItemId?: string | null;
  serviceDescription: string | null; billable: boolean; notes: string | null;
};
export type Sheet = {
  id: string; reference: string; employeeId?: string; periodStart: string; periodEnd: string; status: string; totalDeclaredMinutes: number; totalApprovedMinutes: number;
  approverUserId: string | null; rejectionComment: string | null; revision: number; entries: SheetEntry[];
  canDecide?: boolean; canWithdraw?: boolean; canResend?: boolean; employee?: Person;
};
export type Schedule = { id: string; employeeId: string; scheduleType: string; dayOfWeek: number | null; scheduleDate: string | null; startMinute: number; endMinute: number; breakMinutes: number; timezone: string; status: string; effectiveFrom: string; effectiveUntil: string | null; revision: number; employee: Person };
export type Presence = { id: string; employeeId: string; attendanceDate: string; observedStartAt: string | null; observedEndAt: string | null; status: string; source: string; siteId: string | null; notes: string | null; revision: number; canCorrect: boolean; employee: Person };
export type Clock = { id: string; startedAt: string; stoppedAt: string | null; workSummary: string | null; revision: number; corrected?: boolean; employee: Person };

export const LEAVE_TYPES = ["ANNUAL", "SICK", "MATERNITY", "PATERNITY", "UNPAID", "OTHER"];
export const REQUEST_STATUSES = ["SUBMITTED", "APPROVED", "REJECTED", "CANCELLED"];
export const PRESENCE_STATUSES = ["PRESENT", "LATE", "PARTIAL", "REMOTE", "ABSENT"] as const;
const PRESENCE_LABELS = { PRESENT: "tm.present", LATE: "tm.late", PARTIAL: "tm.partial", REMOTE: "tm.remote", ABSENT: "tm.absent" } as const;
export const presenceLabel = (locale: ProfessionalErpLocale, status: string) => professionalErpT(locale, PRESENCE_LABELS[status as keyof typeof PRESENCE_LABELS] || "common.valueToReview");

const pad = (value: number) => String(value).padStart(2, "0");
export const clockTime = (minute: number) => `${pad(Math.floor(Math.min(1439, Math.max(0, minute)) / 60))}:${pad(Math.min(1439, Math.max(0, minute)) % 60)}`;
export const minuteOf = (time: string) => { const [hours, minutes] = time.split(":").map(Number); return (hours || 0) * 60 + (minutes || 0); };
export const minutesText = (locale: ProfessionalErpLocale, minutes: number) => professionalErpT(locale, "time.minutesValue", { hours: Math.floor(minutes / 60), minutes: pad(minutes % 60) });
/** The hour of an instant where it happened: on the clock of the site, or of this device when no site is known. */
export const hourAt = (instant: string, timezone?: string | null) => new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", ...(timezone ? { timeZone: timezone } : {}) }).format(new Date(instant)).replace(" h ", ":").replace("h", ":");
export const dayAndHour = (locale: ProfessionalErpLocale, instant: string) => new Intl.DateTimeFormat(locale === "en" ? "en-GB" : "fr-FR", { dateStyle: "medium", timeStyle: "short" }).format(new Date(instant));
export const weekday = (locale: ProfessionalErpLocale, day: number, style: "long" | "short" = "long") => {
  // 1 January 2024 was a Monday.
  const name = new Intl.DateTimeFormat(locale === "en" ? "en-GB" : "fr-FR", { weekday: style, timeZone: "UTC" }).format(new Date(Date.UTC(2024, 0, day)));
  return name.charAt(0).toUpperCase() + name.slice(1);
};
export function localToday(now = new Date()) { return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`; }

export function dayRange(locale: ProfessionalErpLocale, from: string, to: string) {
  const start = professionalErpDate(from, locale); const end = professionalErpDate(to, locale);
  return start === end ? start : professionalErpT(locale, "contracts.fromTo", { start, end });
}
export function leaveLength(leave: Pick<Leave, "startDate" | "endDate" | "partialDay" | "startMinute" | "endMinute">, locale: ProfessionalErpLocale) {
  if (leave.partialDay && leave.startMinute != null && leave.endMinute != null) return `${clockTime(leave.startMinute)} – ${clockTime(leave.endMinute)}`;
  const days = Math.round((Date.parse(leave.endDate.slice(0, 10)) - Date.parse(leave.startDate.slice(0, 10))) / 86_400_000) + 1;
  return professionalErpT(locale, days === 1 ? "tm.oneDay" : "tm.days", { count: days });
}

const requestTone = (status: string) => status === "APPROVED" ? "success" as const : status === "SUBMITTED" ? "warning" as const : status === "REJECTED" ? "danger" as const : "neutral" as const;
/** Where a request stands, for its approver, its author and HR alike. */
export function RequestStanding({ record, locale, inRecord = false }: { record: { status: string; canDecide?: boolean; startDate?: string; endDate?: string }; locale: ProfessionalErpLocale; inRecord?: boolean }) {
  const t = hrText(locale);
  const running = record.status === "APPROVED" && record.startDate && record.endDate && !isAhead(record.startDate) && record.endDate.slice(0, 10) >= localToday();
  return <RegisterStanding inRecord={inRecord}>
    {record.canDecide ? <StatusBadge tone="warning">{t("contracts.decisionRequired")}</StatusBadge> : <StatusBadge tone={requestTone(record.status)}>{professionalErpEnumLabel(locale, "timeStatus", record.status)}</StatusBadge>}
    {running ? <StatusBadge tone="info">{t("tm.awayNow")}</StatusBadge> : null}
  </RegisterStanding>;
}
export function PresenceStanding({ presence, locale, inRecord = false }: { presence: Presence; locale: ProfessionalErpLocale; inRecord?: boolean }) {
  return <RegisterStanding inRecord={inRecord}><StatusBadge tone={presence.status === "ABSENT" ? "danger" : ["LATE", "PARTIAL"].includes(presence.status) ? "warning" : "success"}>{presenceLabel(locale, presence.status)}</StatusBadge></RegisterStanding>;
}
export function ClockStanding({ clock, locale, now }: { clock: Pick<Clock, "startedAt" | "stoppedAt" | "corrected">; locale: ProfessionalErpLocale; now: number }) {
  const t = hrText(locale);
  return <RegisterStanding>{clockIsForgotten(clock, now) ? <StatusBadge tone="danger">{t("tm.clockForgotten")}</StatusBadge> : clock.stoppedAt ? <StatusBadge>{t("tm.clockEnded")}</StatusBadge> : <StatusBadge tone="info">{t("tm.clockRunning")}</StatusBadge>}
    {clock.corrected ? <StatusBadge tone="warning">{t("tm.clockCorrected")}</StatusBadge> : null}</RegisterStanding>;
}
export const clockLength = (locale: ProfessionalErpLocale, clock: Pick<Clock, "startedAt" | "stoppedAt">) => clock.stoppedAt ? minutesText(locale, Math.max(0, Math.round((Date.parse(clock.stoppedAt) - Date.parse(clock.startedAt)) / 60_000))) : "";

/** Why a request was refused or given up, in the words of whoever did it. */
export function DecisionNote({ status, reason, locale }: { status: string; reason: string | null; locale: ProfessionalErpLocale }) {
  const t = hrText(locale);
  if (!["REJECTED", "CANCELLED"].includes(status) || (!reason && status === "CANCELLED")) return null;
  return <div data-hr-refusal className={`rounded-control px-3 py-2 text-body ${status === "REJECTED" ? "bg-dtsc-danger-soft text-dtsc-danger" : "bg-dtsc-soft text-dtsc-ink"}`}>
    <p className="font-semibold">{t(status === "REJECTED" ? "tm.refusedBecause" : "tm.cancelledBecause")}</p>
    <p className="mt-0.5 whitespace-pre-wrap break-words">{reason || t("hr.noReasonGiven")}</p>
  </div>;
}
export const approverName = (approvers: HrApprover[], userId: string | null | undefined) => { const found = approvers.find((entry) => entry.userId === userId); return found ? found.name || found.email : ""; };
export const approverChoices = (approvers: HrApprover[], locale: ProfessionalErpLocale) => [
  { id: "", label: professionalErpT(locale, approvers.length ? "tm.chooseApprover" : "tm.noApproverShort") },
  ...approvers.map((entry) => ({ id: entry.userId, label: [entry.name || entry.email, entry.positionTitle || (entry.role ? professionalErpEnumLabel(locale, "role", entry.role) : "")].filter(Boolean).join(" · ") })),
];
