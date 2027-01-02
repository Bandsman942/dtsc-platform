import type { Prisma } from "@prisma/client";
import { companyClock, type CompanyClock } from "@/lib/enterprise/core-v2/work-record";
import { resolveEnterpriseModuleReadiness } from "@/lib/enterprise/module-access";
import { REMINDER_KIND_CODES, REMINDER_KINDS, readReminderSettings, type ReminderKind } from "@/lib/enterprise/reminders/catalog";
import { REMINDER_SOURCES, type Reminder } from "@/lib/enterprise/reminders/sources";
import { reminderWords } from "@/lib/enterprise/reminders/words";
import { retailFinanceReadSiteScope } from "@/lib/enterprise/retail/site-access";
import { deterministicNotificationId } from "@/lib/notifications";
import { prisma } from "@/lib/prisma";
import { buildWebPushDomainEventData } from "@/lib/push/queue";

/**
 * One service recalls the dates of every module. Each morning of the company it reads the dates that exist, tells whoever has
 * them in charge, and writes down what it told: the same date is recalled once for each step. Meetings and the calendar keep
 * their own reminders, which follow an hour.
 */
const TYPE = "WORK_DATE_1513";
const DAY_DONE = "WORK_DATE_DAY_1513";
const FROM_HOUR = 7;
const UNTIL_HOUR = 20;
/** Something that waits is recalled again after the same delay, three times at most. */
const ROUNDS = 3;

/** Off until the platform turns it on. The settings of a company say so instead of promising a reminder. */
export const workRemindersAvailable = () => process.env.WORK_REMINDER_WORKER_ENABLED === "true" && process.env.WORK_REMINDER_CRON_ENABLED === "true" && Boolean(process.env.CRON_SECRET);

const hourIn = (timezone: string, now: Date) => Number(new Intl.DateTimeFormat("en-GB", { timeZone: timezone, hour: "2-digit", hourCycle: "h23" }).format(now));
const dayKey = (organizationId: string, day: string) => JSON.stringify([DAY_DONE, organizationId, day]);
const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to.slice(0, 10)}T00:00:00.000Z`) - Date.parse(`${from.slice(0, 10)}T00:00:00.000Z`)) / 86_400_000);

export async function processWorkReminders({ batchSize = 10, now = new Date() }: { batchSize?: number; now?: Date } = {}) {
  const organizations = await prisma.organization.findMany({ where: { status: "ACTIVE", organizationType: "CLIENT", deletedAt: null }, select: { id: true, timezone: true }, orderBy: { id: "asc" }, take: 5000 });
  const awake = organizations.flatMap((organization) => {
    try {
      const timezone = organization.timezone || "Africa/Kinshasa";
      const hour = hourIn(timezone, now);
      return hour >= FROM_HOUR && hour < UNTIL_HOUR ? [{ id: organization.id, key: dayKey(organization.id, new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now)) }] : [];
    } catch { return []; }
  });
  const done = new Set((awake.length ? await prisma.enterpriseWorkReminder.findMany({ where: { idempotencyKey: { in: awake.map((organization) => organization.key) } }, select: { idempotencyKey: true } }) : []).map((row) => row.idempotencyKey));
  const waiting = awake.filter((organization) => !done.has(organization.key));
  const result = { companies: 0, notices: 0, dates: 0, failed: 0, remaining: Math.max(0, waiting.length - batchSize) };
  for (const organization of waiting.slice(0, Math.max(1, Math.min(50, batchSize)))) {
    try {
      const told = await remindOrganization(organization.id, now);
      // Written last: a company whose reminders failed is read again at the next run, and nothing is told twice.
      await prisma.enterpriseWorkReminder.createMany({ data: [{ organizationId: organization.id, userId: "system", entityType: "Organization", entityId: organization.id, reminderType: DAY_DONE, remindAt: now, status: "SENT", sentAt: now, idempotencyKey: organization.key }], skipDuplicates: true });
      await prisma.enterpriseWorkReminder.deleteMany({ where: { organizationId: organization.id, reminderType: DAY_DONE, remindAt: { lt: new Date(now.getTime() - 30 * 86_400_000) } } });
      result.companies++; result.notices += told.notices; result.dates += told.dates;
    } catch (error) {
      result.failed++;
      console.error("WORK_REMINDERS_FAILED", organization.id, error instanceof Error ? error.name : "UNKNOWN");
    }
  }
  return result;
}

type Kept = Reminder & { kind: ReminderKind; key: string };
export async function remindOrganization(organizationId: string, now = new Date()) {
  const organization = await prisma.organization.findFirst({ where: { id: organizationId, status: "ACTIVE", organizationType: "CLIENT", deletedAt: null }, select: { settingsJson: true } });
  if (!organization) return { notices: 0, dates: 0 };
  const settings = readReminderSettings(organization.settingsJson);
  const clock = await companyClock(organizationId, now);
  const found = (await Promise.all(REMINDER_KIND_CODES.filter((kind) => settings[kind].on).map(async (kind) => (await REMINDER_SOURCES[kind](prisma, organizationId, clock, settings[kind].days)).flatMap((reminder) => keep(organizationId, kind, reminder, clock, settings[kind].days))))).flat();
  if (!found.length) return { notices: 0, dates: 0 };
  const told = new Set<string>();
  for (let start = 0; start < found.length; start += 1000) for (const row of await prisma.enterpriseWorkReminder.findMany({ where: { idempotencyKey: { in: found.slice(start, start + 1000).map((reminder) => reminder.key) } }, select: { idempotencyKey: true } })) told.add(row.idempotencyKey);
  const byPerson = new Map<string, Kept[]>();
  for (const reminder of found) if (!told.has(reminder.key)) byPerson.set(reminder.userId, [...(byPerson.get(reminder.userId) || []), reminder]);
  let notices = 0; let dates = 0;
  for (const [userId, reminders] of byPerson) {
    const allowed = await stillTheirs(organizationId, userId, reminders);
    if (!allowed.reminders.length) continue;
    const sent = await tell(organizationId, userId, allowed.locale, allowed.reminders, clock, now);
    notices += sent; dates += allowed.reminders.length;
  }
  return { notices, dates };
}

function keep(organizationId: string, kind: ReminderKind, reminder: Reminder, clock: CompanyClock, days: number): Kept[] {
  const round = reminder.stage === "WAITING" ? Math.floor(daysBetween(reminder.when, clock.today) / days) : 0;
  if (reminder.stage === "WAITING" && (round < 1 || round > ROUNDS)) return [];
  return [{ ...reminder, kind, key: JSON.stringify([TYPE, organizationId, reminder.entityType, reminder.entityId, reminder.userId, reminder.when, reminder.stage, round]) }];
}

/** The rights are read when the reminder leaves: someone who no longer opens the record is not told of it. */
async function stillTheirs(organizationId: string, userId: string, reminders: Kept[]) {
  const member = await prisma.organizationMember.findFirst({ where: { organizationId, userId, status: "ACTIVE", removedAt: null, user: { status: "ACTIVE" } }, select: { user: { select: { locale: true } } } });
  if (!member) return { locale: "fr", reminders: [] };
  const readiness = await resolveEnterpriseModuleReadiness({ userId, organizationId, moduleCodes: reminders.map((reminder) => REMINDER_KINDS[reminder.kind].module) });
  const access = new Map(readiness.map((entry) => [entry.moduleCode, entry]));
  const money = reminders.some((reminder) => reminder.kind === "RECEIVABLE" || reminder.kind === "PAYABLE");
  const shops = money ? await retailFinanceReadSiteScope(organizationId, userId, "VIEW_SALES") : null;
  return { locale: member.user.locale, reminders: reminders.filter((reminder) => {
    const rights = access.get(REMINDER_KINDS[reminder.kind].module);
    // The contracts of the staff are read by whoever handles them, not by everyone who opens the module for themselves.
    // A fiscal year is opened by whoever manages the accounting.
    if (!(reminder.kind === "EMPLOYMENT" ? rights?.canWrite : reminder.kind === "FISCAL_YEAR" ? rights?.canManage : rights?.canRead)) return false;
    if (shops === null || (reminder.kind !== "RECEIVABLE" && reminder.kind !== "PAYABLE")) return true;
    return Boolean(reminder.siteId && shops.includes(reminder.siteId));
  }) };
}

/** Several dates of the same kind make one notice. It names a record by its number, never a customer, an amount or a reason. */
async function tell(organizationId: string, userId: string, locale: string | null, reminders: Kept[], clock: CompanyClock, now: Date) {
  const groups = new Map<string, Kept[]>();
  for (const reminder of reminders) { const key = `${reminder.kind}:${reminder.stage}`; groups.set(key, [...(groups.get(key) || []), reminder]); }
  const english = Boolean(locale?.toLowerCase().startsWith("en"));
  const notices = [...groups].map(([key, dates]) => {
    const [first] = dates;
    return {
      id: deterministicNotificationId(JSON.stringify([TYPE, organizationId, userId, key, clock.today])), userId, organizationId, type: "WORK_REMINDER",
      ...reminderWords(first.kind, first.stage, english, dates.length, dates.length === 1 ? first.reference : null, daysBetween(clock.today, first.stage === "WAITING" ? clock.today : localDay(first, clock))),
      targetUrl: dates.length === 1 ? first.url : `/enterprise-modules/${REMINDER_KINDS[first.kind].module}`,
    };
  });
  await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
    await tx.enterpriseWorkReminder.createMany({ data: reminders.map((reminder) => ({ organizationId, userId, entityType: reminder.entityType, entityId: reminder.entityId, reminderType: TYPE, remindAt: now, status: "SENT", sentAt: now, idempotencyKey: reminder.key })), skipDuplicates: true });
    await tx.notification.createMany({ data: notices, skipDuplicates: true });
    await tx.enterpriseDomainEvent.createMany({ data: notices.map((notice) => buildWebPushDomainEventData({ notificationId: notice.id, organizationId })), skipDuplicates: true });
  });
  return notices.length;
}
/** Only a task has an hour: its day is read in the time of the company. */
const localDay = (reminder: Reminder, clock: CompanyClock) => reminder.when.length === 10 ? reminder.when : new Intl.DateTimeFormat("en-CA", { timeZone: clock.timezone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(reminder.when));
