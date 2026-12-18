/** Hard application resource bounds (independent of model tokens and plan quotas). All accepted messages are projected; no silent truncation. */
export const GLOBAL_CHAT_HISTORY_LIMIT = 256;
export const GLOBAL_CHAT_HISTORY_WARNING = 224;
export const GLOBAL_CHAT_HISTORY_MAX_BYTES = 4 * 1024 * 1024;
export function globalChatHistoryState(messageCount: number): "available" | "near" | "full" {
  // Reserve one position for the new user prompt. The response itself may be
  // stored afterwards; only subsequent turns need to fit the history projection.
  return messageCount >= GLOBAL_CHAT_HISTORY_LIMIT ? "full" : messageCount >= GLOBAL_CHAT_HISTORY_WARNING ? "near" : "available";
}

/** Civil-day grouping, using the profile timezone when valid. */
export function chatHistoryBucket(value: string, now: Date, timezone: string | null | undefined, en: boolean): { key: string; label: string } {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return { key: "older", label: en ? "Older" : "Plus anciennes" };
  let formatter: Intl.DateTimeFormat;
  try { formatter = new Intl.DateTimeFormat("en-CA", { timeZone: timezone || undefined, year: "numeric", month: "2-digit", day: "2-digit" }); }
  catch { formatter = new Intl.DateTimeFormat("en-CA", { timeZone: "UTC", year: "numeric", month: "2-digit", day: "2-digit" }); }
  const parts = (d: Date) => Object.fromEntries(formatter.formatToParts(d).map(part => [part.type, part.value]));
  const civil = (d: Date) => { const p = parts(d); return Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day)); };
  const age = Math.round((civil(now) - civil(date)) / 86_400_000);
  if (age <= 0) return { key: "today", label: en ? "Today" : "Aujourd’hui" };
  if (age === 1) return { key: "yesterday", label: en ? "Yesterday" : "Hier" };
  if (age < 7) return { key: "week", label: en ? "Last 7 days" : "7 derniers jours" };
  if (age < 30) return { key: "month", label: en ? "Last 30 days" : "30 derniers jours" };
  const p = parts(date);
  return { key: "month-" + p.year + "-" + p.month, label: new Intl.DateTimeFormat(en ? "en" : "fr", { year: "numeric", month: "long", timeZone: "UTC" }).format(new Date(Date.UTC(Number(p.year), Number(p.month) - 1, 1))) };
}
