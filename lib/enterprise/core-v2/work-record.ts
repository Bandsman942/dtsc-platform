import type { Prisma } from "@prisma/client";
import { enterpriseBusinessCalendarWindows, enterpriseBusinessDateStart, formatEnterpriseBusinessDate } from "@/lib/enterprise/business-context";
import { prisma } from "@/lib/prisma";
import type { WorkAccess } from "@/lib/enterprise/core-v2/work-rules";

/** Read alike by the lists and by the records of the daily work: people by their name, days as the company lives them. */
const unique = (ids: Array<string | null | undefined>) => [...new Set(ids.filter((id): id is string => Boolean(id)))];
export async function peopleNames(ids: Array<string | null | undefined>) {
  const wanted = unique(ids);
  const users = wanted.length ? await prisma.user.findMany({ where: { id: { in: wanted } }, select: { id: true, name: true, email: true } }) : [];
  const names = new Map(users.map((user) => [user.id, user.name || user.email]));
  return (id: string | null | undefined) => (id && names.get(id)) || null;
}
export async function departmentNames(organizationId: string, ids: Array<string | null | undefined>) {
  const wanted = unique(ids);
  const departments = wanted.length ? await prisma.enterpriseDepartment.findMany({ where: { organizationId, id: { in: wanted } }, select: { id: true, labelFr: true, labelEn: true } }) : [];
  return new Map(departments.map((department) => [department.id, { labelFr: department.labelFr, labelEn: department.labelEn }]));
}

export type CompanyClock = { timezone: string; today: string; start: Date; end: Date };
export async function companyClock(organizationId: string, now = new Date(), db: Prisma.TransactionClient = prisma): Promise<CompanyClock> {
  const organization = await db.organization.findUnique({ where: { id: organizationId }, select: { timezone: true } });
  const windows = enterpriseBusinessCalendarWindows(now, organization?.timezone || "Africa/Kinshasa");
  return { timezone: windows.timezone, today: windows.businessDate, start: windows.day.gte, end: windows.day.lt };
}

const nextDay = (day: string) => { const date = new Date(`${day}T00:00:00.000Z`); date.setUTCDate(date.getUTCDate() + 1); return date.toISOString().slice(0, 10); };
/** A day is due until its last minute, for the company that writes it. */
export const endOfDay = (day: string, timezone: string) => new Date(enterpriseBusinessDateStart(nextDay(day), timezone).getTime() - 60_000);
/** `undefined` leaves the date as it is; an empty day takes it away. */
export function dueInstant(day: string | null | undefined, timezone: string) {
  return day === undefined ? undefined : day ? endOfDay(day, timezone) : null;
}

/** A day written again as it was keeps the hour that was given with it. */
export async function dueOf(organizationId: string, former: Date | null, day: string | null) {
  const { timezone } = await companyClock(organizationId);
  return former && day && formatEnterpriseBusinessDate(former, timezone) === day ? former : dueInstant(day, timezone) ?? null;
}

/** The two days of a filter, from the first minute of one to the last of the other. */
export function dayRange(params: URLSearchParams, timezone: string) {
  const from = params.get("dateFrom"); const to = params.get("dateTo");
  return from || to ? { ...(from ? { gte: enterpriseBusinessDateStart(from, timezone) } : {}), ...(to ? { lt: enterpriseBusinessDateStart(nextDay(to), timezone) } : {}) } : null;
}

/** The day something is due, its hour when one was given, and where that day stands. */
export function dueStanding(dueAt: Date | null, open: boolean, clock: CompanyClock) {
  if (!dueAt) return { dueDay: null, dueTime: null, late: false, today: false };
  const time = new Intl.DateTimeFormat("en-GB", { timeZone: clock.timezone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(dueAt);
  return { dueDay: formatEnterpriseBusinessDate(dueAt, clock.timezone), dueTime: time === "23:59" || time === "00:00" ? null : time, late: open && dueAt < clock.start, today: open && dueAt >= clock.start && dueAt < clock.end };
}

const metadata = (value: Prisma.JsonValue | null): Record<string, Prisma.JsonValue | undefined> => value && typeof value === "object" && !Array.isArray(value) ? value : {};
const text = (value: Prisma.JsonValue | undefined) => typeof value === "string" ? value : null;
/** Codes and ready-made sentences that older versions wrote where the words of a person go. */
const NOT_SAID = /^(Action [A-Z_]+ appliquée|Tâche (créée|mise à jour)\.$|Demande (créée|mise à jour|prise en charge)|Validation (demandée|approuvée|rejetée|annulée)|La (validation liée|demande est passée)|Checklist |Élément de checklist |Dépendance |[A-Z_]+$)/;

/** What happened to a task or a request, by whom, in the shape that every record reads. */
export async function readWorkHistory(organizationId: string, entityType: "EnterpriseTask" | "EnterpriseRequest", entityId: string) {
  const events = await prisma.enterpriseOperationalEvent.findMany({ where: { organizationId, entityType, entityId }, orderBy: { createdAt: "desc" }, take: 60 });
  const name = await peopleNames([...events.map((event) => event.actorUserId), ...events.flatMap((event) => changesOf(event.metadataJson).filter((change) => change.field === "assignedToUserId").map((change) => typeof change.from === "string" ? change.from : null))]);
  return events.map((event) => {
    const data = metadata(event.metadataJson);
    const said = text(data.comment) || (NOT_SAID.test(event.summary) ? null : event.summary.replace(/^Blocage (déclaré|résolu) : /, "").replace(/\.\.$/, "."));
    return {
      id: event.id, type: event.eventType, at: event.createdAt, actor: name(event.actorUserId), subject: text(data.subject), reason: null, comment: said,
      changes: changesOf(event.metadataJson).map((change) => change.field === "assignedToUserId" ? { ...change, from: name(typeof change.from === "string" ? change.from : null) } : change),
    };
  });
}
type Change = { field: string; from: Prisma.JsonValue };
function changesOf(value: Prisma.JsonValue | null): Change[] {
  const changes = metadata(value).changes;
  return Array.isArray(changes) ? changes.flatMap((change) => change && typeof change === "object" && !Array.isArray(change) && typeof change.field === "string" ? [{ field: change.field, from: change.from ?? null }] : []) : [];
}

export const workAccess = (access: { capabilities: { canSubmit: boolean }; canManage: boolean }): WorkAccess => ({ submit: access.capabilities.canSubmit, manage: access.canManage });
export const pagination = (url: URL, size = 25) => ({ page: Math.max(1, Number(url.searchParams.get("page")) || 1), pageSize: Math.min(100, Math.max(5, Number(url.searchParams.get("pageSize")) || size)) });

const RANKS = ["CRITICAL", "HIGH", "NORMAL", "LOW"];
/**
 * A page of a list where what is urgent comes first. The database sorts these words by their letters: the page is read rank
 * by rank instead, each with the order of the list.
 */
export async function pageByPriority<T>(where: Prisma.EnterpriseRequestWhereInput, page: { page: number; pageSize: number }, read: (where: Prisma.EnterpriseRequestWhereInput, skip: number, take: number) => Promise<T[]>) {
  const counts = await Promise.all([...RANKS.map((priority) => ({ priority })), { priority: { notIn: RANKS } }].map(async (rank) => ({ rank, count: await prisma.enterpriseRequest.count({ where: { AND: [where, rank] } }) })));
  let skip = (page.page - 1) * page.pageSize;
  let left = page.pageSize;
  const rows: T[] = [];
  for (const { rank, count } of counts) {
    if (!left) break;
    if (skip >= count) { skip -= count; continue; }
    const read1 = await read({ AND: [where, rank] }, skip, left);
    rows.push(...read1); left -= read1.length; skip = 0;
  }
  return { rows, total: counts.reduce((sum, { count }) => sum + count, 0) };
}
