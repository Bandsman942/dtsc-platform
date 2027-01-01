import { MEETING_TRANSITIONS } from "@/lib/enterprise/core-v2/constants";

/** Where a meeting stands, for whoever looks at the clock: its status says what someone pressed, not what is going on. */
export type MeetingMoment = "NOW" | "AHEAD" | "PAST" | "CANCELLED";
type Timed = { status: string; startAt: Date | string; endAt: Date | string };
const at = (value: Date | string) => new Date(value).getTime();
/** A meeting that was started and that nobody ended is over after that many hours past its planned end. */
export const MEETING_LEFT_OPEN_HOURS = 12;
export const leftOpenSince = (now: Date) => new Date(now.getTime() - MEETING_LEFT_OPEN_HOURS * 3_600_000);

export function meetingMoment(meeting: Timed, now = new Date()): MeetingMoment {
  if (meeting.status === "CANCELLED") return "CANCELLED";
  if (meeting.status === "COMPLETED") return "PAST";
  if (meeting.status === "IN_PROGRESS") return at(meeting.endAt) >= leftOpenSince(now).getTime() ? "NOW" : "PAST";
  return at(meeting.endAt) < now.getTime() ? "PAST" : at(meeting.startAt) <= now.getTime() ? "NOW" : "AHEAD";
}

export const MEETING_STEPS = ["RESPOND", "START", "COMPLETE", "EDIT", "DUPLICATE", "DECISION", "CANCEL", "ARCHIVE"] as const;
export type MeetingStep = (typeof MEETING_STEPS)[number];
type Standing = Timed & { organizerUserId: string; collaborationGroupId: string | null; participants: Array<{ userId: string }> };
export type MeetingRights = { submit: boolean; create: boolean; manage: boolean };

/** What this person may do with a meeting: what the server accepts, and nothing that it would refuse. */
export function meetingSteps(meeting: Standing, userId: string, rights: MeetingRights, now = new Date()): MeetingStep[] {
  const organizer = meeting.organizerUserId === userId;
  // A meeting of a group is led by its organizer alone: who manages the module does not enter a group by it.
  const leads = rights.submit && (organizer || (rights.manage && !meeting.collaborationGroupId));
  const from = (action: keyof typeof MEETING_TRANSITIONS) => MEETING_TRANSITIONS[action].from.includes(meeting.status as never);
  const moment = meetingMoment(meeting, now);
  const may: Record<MeetingStep, boolean> = {
    RESPOND: meeting.status === "SCHEDULED" && moment !== "PAST" && !organizer && meeting.participants.some((participant) => participant.userId === userId),
    START: leads && from("START"), COMPLETE: leads && from("COMPLETE"),
    EDIT: leads && ["SCHEDULED", "IN_PROGRESS"].includes(meeting.status),
    DUPLICATE: organizer && rights.create,
    DECISION: leads && (meeting.collaborationGroupId ? ["IN_PROGRESS", "COMPLETED"].includes(meeting.status) : meeting.status !== "CANCELLED"),
    CANCEL: leads && from("CANCEL") && moment !== "PAST",
    // A meeting to come is cancelled, which tells its guests. Filing it away would only hide it from them.
    ARCHIVE: leads && from("ARCHIVE") && (moment === "PAST" || moment === "CANCELLED"),
  };
  return MEETING_STEPS.filter((step) => may[step]);
}
