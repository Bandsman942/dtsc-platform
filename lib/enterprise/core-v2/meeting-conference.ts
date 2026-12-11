export const MEETING_CONFERENCE_MODES = ["EXTERNAL", "DTSC_AUDIO", "DTSC_VIDEO"] as const;
export type MeetingConferenceMode = (typeof MEETING_CONFERENCE_MODES)[number];

export function nativeMeetingCallType(mode: string | null | undefined): "AUDIO" | "VIDEO" | null {
  return mode === "DTSC_AUDIO" ? "AUDIO" : mode === "DTSC_VIDEO" ? "VIDEO" : null;
}

export function normalizeMeetingConferenceMode(locationMode: string, mode?: MeetingConferenceMode | null): MeetingConferenceMode | null {
  return locationMode === "PHYSICAL" ? null : mode || "EXTERNAL";
}

export function isSafeExternalMeetingLink(value: string | null | undefined) {
  if (!value) return false;
  try {
    const url = new URL(value);
    return ["https:", "http:"].includes(url.protocol) && Boolean(url.hostname) && !url.username && !url.password;
  } catch {
    return false;
  }
}

// Admission is determined on the server; an organizer cannot open a room
// outside the scheduled occurrence. A clock can be injected for boundary tests.
export function nativeMeetingWindowOpen(meeting: { startAt: Date; endAt: Date; status: string; archivedAt: Date | null }, now = new Date()) {
  return !meeting.archivedAt && ["SCHEDULED", "IN_PROGRESS"].includes(meeting.status)
    && Number.isFinite(meeting.startAt.getTime()) && Number.isFinite(meeting.endAt.getTime())
    && meeting.endAt > meeting.startAt && now >= meeting.startAt && now < meeting.endAt;
}
