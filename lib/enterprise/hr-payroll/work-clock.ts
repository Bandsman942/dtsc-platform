const HOUR_MS = 60 * 60 * 1000;

/** A session still open after this long was most likely forgotten. The screens say so, and nothing is stopped on its own. */
export const CLOCK_FORGOTTEN_MS = 14 * HOUR_MS;
/** What one session can last once corrected. */
export const CLOCK_LONGEST_SESSION_MS = 24 * HOUR_MS;

export const clockIsForgotten = (session: { startedAt: Date | string; stoppedAt?: Date | string | null }, now: number) =>
  !session.stoppedAt && now - new Date(session.startedAt).getTime() > CLOCK_FORGOTTEN_MS;
