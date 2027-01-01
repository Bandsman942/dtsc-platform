import { UserRole, UserStatus, type Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import type { AdminSession } from "@/lib/admin-api";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { holdStaffChange } from "@/lib/console/approvals/staff";
import type { InternalRegisterSection } from "@/lib/console/internal-register-page";
import { updateDtscEmployee } from "@/lib/console/mutations/dtsc-staff";
import { explainRecordError, RecordRefusal, recordMessage, type RecordMessageCode } from "@/lib/console/registers/record-messages";
import { changedFields, LOCKED_TRANSACTION_FIELDS, POSTED_TRANSACTION_STATUSES, putAwayStatus, registerTable, resumeStatus } from "@/lib/console/registers/record-state";
import { calculateAccountAvailableForBudget, cancelHrcfoTransaction } from "@/lib/hr-cfo-finance";
import { prisma } from "@/lib/prisma";

type Db = Prisma.TransactionClient;
type Row = Record<string, unknown> & { id: string; status: string; updatedAt: Date };
type Input = { req: Request; session: AdminSession; section: InternalRegisterSection; register: string; id: string; startedAt: number };
type Table = { findUnique: (args: unknown) => Promise<Row | null>; update: (args: unknown) => Promise<Row> };

/** Prefix of the actions in the log, kept as it was before #1512. */
const LOG_PREFIX: Record<InternalRegisterSection, string> = { "hr-cfo": "HR_CFO", sco: "SCO", coo: "COO", ceo: "CEO", mpo: "MPO", cto: "CTO", legal: "LA" };
const FINISHED_TASKS = ["COMPLETED", "VALIDATED", "CANCELED", "CANCELLED", "ARCHIVED"];
const OPEN_BUDGETS = ["OPEN", "MONITORING", "OVER_BUDGET"];
const OUT_OF_USE = ["ARCHIVED", "RETIRED", "LOST"];

const table = (section: InternalRegisterSection, register: string, db: Db | typeof prisma = prisma) =>
  (db as unknown as Record<string, Table>)[registerTable(section, register)];

async function localeOf(session: AdminSession) {
  return (await prisma.user.findUnique({ where: { id: session.userId }, select: { locale: true } }))?.locale;
}

async function refuse({ req, session, startedAt, register, id }: Input, status: number, code: RecordMessageCode, extra: Record<string, unknown> = {}) {
  await writeApiLog({ request: req, statusCode: status, userId: session.userId, startedAt, metadata: { entity: register, id, reasonCode: code } });
  return NextResponse.json({ error: code, reasonCode: code, message: recordMessage(code, await localeOf(session)), ...extra }, { status });
}

/** The answer of a route when the service said no. `error` keeps the name that the route used before. */
export async function recordFailure(input: Omit<Input, "section" | "id"> & { id?: string; error: string }, cause: unknown) {
  const answer = explainRecordError(cause, await localeOf(input.session));
  if (answer.status === 500) console.error("[internal-record]", input.register, input.id, cause instanceof Error ? cause.message : "UNKNOWN");
  await writeApiLog({ request: input.req, statusCode: answer.status, userId: input.session.userId, startedAt: input.startedAt, metadata: { entity: input.register, id: input.id ?? null, reasonCode: answer.reasonCode } });
  return NextResponse.json({ error: input.error, reasonCode: answer.reasonCode, message: answer.message }, { status: answer.status });
}

/** The form was refused: the screen marks the fields. */
export async function invalidRecord(input: Omit<Input, "section" | "id"> & { id?: string; error: string }, issues: ReadonlyArray<{ path: ReadonlyArray<PropertyKey> }>) {
  await writeApiLog({ request: input.req, statusCode: 400, userId: input.session.userId, startedAt: input.startedAt, metadata: { entity: input.register, id: input.id ?? null, reasonCode: "INVALID_FIELDS" } });
  const fields = [...new Set(issues.map(({ path }) => String(path[0] ?? "")).filter(Boolean))];
  return NextResponse.json({ error: input.error, reasonCode: "INVALID_FIELDS", fields, message: recordMessage("INVALID_FIELDS", await localeOf(input.session)) }, { status: 400 });
}

/** Who changed what, by the names of the fields. A salary or a note never enters the log. */
export async function logRecordChange({ req, session, section, register, id }: Input, before: Row, data: Record<string, unknown>) {
  const next = typeof data.status === "string" && data.status !== before.status ? data.status : null;
  await writeAuditLog({
    userId: session.userId, action: `${LOG_PREFIX[section]}_${register.toUpperCase()}_UPDATED`, entity: register, entityId: id, request: req,
    metadata: { fields: changedFields(before, data), ...(next ? { fromStatus: before.status, toStatus: next } : {}) },
  });
}

/**
 * The entrance of every change of an internal record, right after access and identity. It answers when the request puts
 * the record away, gives it back, or may not touch it. Otherwise it hands the row that the route is about to change.
 */
export async function openRecord(input: Input, raw: unknown): Promise<{ response: NextResponse; before?: undefined } | { response?: undefined; before: Row }> {
  const { section, register, id } = input;
  const body = raw && typeof raw === "object" && !Array.isArray(raw) ? raw as Record<string, unknown> : {};
  const before = await table(section, register).findUnique({ where: { id } });
  if (!before) return { response: await refuse(input, 404, "RECORD_NOT_FOUND") };

  if (typeof body.expectedUpdatedAt === "string" && body.expectedUpdatedAt !== before.updatedAt.toISOString()) {
    const last = await prisma.auditLog.findFirst({ where: { entity: register, entityId: id, result: "SUCCESS" }, orderBy: { createdAt: "desc" }, select: { user: { select: { name: true } } } });
    return { response: await refuse(input, 409, "CONCURRENT_MODIFICATION", { updatedAt: before.updatedAt.toISOString(), by: last?.user?.name ?? null }) };
  }

  const away = putAwayStatus(section, register);
  const isAway = before.status === away;
  const asked = typeof body.status === "string" ? body.status : null;
  const reason = typeof body.reason === "string" ? body.reason.trim().slice(0, 500) : "";
  const special = section === "hr-cfo" && (register === "employees" || register === "transactions");
  // Leaving and coming back, or canceling, by the state of the form means the same as the action.
  const action = body.action === "ARCHIVE" || body.action === "RESTORE" ? body.action
    : special && asked === away && !isAway ? "ARCHIVE"
    : section === "hr-cfo" && register === "employees" && isAway && asked && asked !== away ? "RESTORE" : null;

  if (action === "ARCHIVE") return { response: isAway ? await refuse(input, 409, "RECORD_ARCHIVED") : await run(input, () => putAway(input, before, reason)) };
  if (action === "RESTORE") return { response: isAway ? await run(input, () => giveBack(input, before, asked, reason)) : await refuse(input, 409, "RECORD_NOT_ARCHIVED") };
  if (isAway) return { response: await refuse(input, 409, register === "transactions" ? "TRANSACTION_CANCELED" : "RECORD_ARCHIVED") };
  if (asked === "ARCHIVED") return { response: await refuse(input, 400, "USE_ARCHIVE") };
  if (section === "hr-cfo" && register === "transactions") {
    const touched = changedFields(before, Object.fromEntries(LOCKED_TRANSACTION_FIELDS.filter((field) => field in body).map((field) => [field, body[field] ?? ""])));
    if (before.sourceType && (touched.length || (asked && asked !== before.status))) return { response: await refuse(input, 409, "TRANSACTION_MANAGED") };
    if (POSTED_TRANSACTION_STATUSES.includes(before.status) && (touched.length || (asked && !POSTED_TRANSACTION_STATUSES.includes(asked)))) return { response: await refuse(input, 409, "TRANSACTION_LOCKED") };
  }
  return { before };
}

async function run(input: Input, work: () => Promise<NextResponse>) {
  try {
    return await work();
  } catch (error) {
    return recordFailure({ ...input, error: "RECORD_STATE_REFUSED" }, error);
  }
}

async function done({ req, session, section, register, id, startedAt }: Input, event: "ARCHIVED" | "RESTORED" | "CANCELED" | "EXITED", from: string, to: string, reason: string) {
  await writeAuditLog({
    userId: session.userId, action: `${LOG_PREFIX[section]}_${register.toUpperCase()}_${event}`, entity: register, entityId: id, request: req,
    riskLevel: section === "hr-cfo" ? "HIGH" : "MEDIUM", metadata: { fromStatus: from, toStatus: to, reason: reason || null },
  });
  await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { entity: register, id, event } });
  return NextResponse.json({ ok: true, status: to });
}

async function putAway(input: Input, before: Row, reason: string): Promise<NextResponse> {
  const { req, session, section, register, id } = input;
  const away = putAwayStatus(section, register);
  if (section === "hr-cfo" && register === "employees") {
    if (before.userId === session.userId) throw new RecordRefusal("SELF_CHANGE_REFUSED");
    await assertCanLeave(before);
    const held = await holdStaffChange(req, session, "employees", id, { status: away, reason: reason || undefined }, reason);
    if (held) return held;
    if (reason.length < 3) return refuse(input, 400, "REASON_REQUIRED");
    await prisma.$transaction((tx) => updateDtscEmployee(id, { status: away }, tx, { by: session.userId, reason }));
    return done(input, "EXITED", before.status, away, reason);
  }
  if (section === "hr-cfo" && register === "transactions") {
    if (before.sourceType) throw new RecordRefusal("TRANSACTION_MANAGED");
    if (reason.length < 3) return refuse(input, 400, "REASON_REQUIRED");
    await prisma.$transaction(async (tx) => {
      const from = await cancelHrcfoTransaction(id, tx);
      await tx.dtscRecordArchive.create({ data: { section, register, recordId: id, previousStatus: from, reason, archivedById: session.userId } });
    }, { maxWait: 10_000, timeout: 30_000 });
    return done(input, "CANCELED", before.status, away, reason);
  }
  await prisma.$transaction(async (tx) => {
    await assertNothingDependsOn(section, register, before, tx);
    await table(section, register, tx).update({ where: { id, updatedAt: before.updatedAt }, data: { status: away } });
    await tx.dtscRecordArchive.create({ data: { section, register, recordId: id, previousStatus: before.status, reason: reason || null, archivedById: session.userId } });
  });
  return done(input, "ARCHIVED", before.status, away, reason);
}

async function giveBack(input: Input, before: Row, asked: string | null, reason: string): Promise<NextResponse> {
  const { req, session, section, register, id } = input;
  if (section === "hr-cfo" && register === "transactions") throw new RecordRefusal("TRANSACTION_CANCELED");
  const last = await prisma.dtscRecordArchive.findFirst({ where: { section, register, recordId: id, restoredAt: null }, orderBy: { archivedAt: "desc" } });
  const status = section === "hr-cfo" && register === "employees" ? asked ?? last?.previousStatus ?? "ACTIVE" : last?.previousStatus ?? resumeStatus(section, register);
  if (section === "hr-cfo" && register === "employees") {
    if (before.userId === session.userId) throw new RecordRefusal("SELF_CHANGE_REFUSED");
    const held = await holdStaffChange(req, session, "employees", id, { status }, reason);
    if (held) return held;
    await prisma.$transaction((tx) => updateDtscEmployee(id, { status }, tx, { by: session.userId }));
    return done(input, "RESTORED", before.status, status, reason);
  }
  if (section === "hr-cfo" && register === "budgets" && ["OPEN", "MONITORING"].includes(status) && before.accountId) {
    const rest = Math.max(0, Number(before.amount) - Number(before.spentAmount));
    if (rest > 0 && await calculateAccountAvailableForBudget(String(before.accountId)) < rest) throw new RecordRefusal("BUDGET_NOT_FUNDED");
  }
  await prisma.$transaction(async (tx) => {
    await table(section, register, tx).update({ where: { id, updatedAt: before.updatedAt }, data: { status } });
    if (last) await tx.dtscRecordArchive.update({ where: { id: last.id }, data: { restoredAt: new Date(), restoredById: session.userId } });
  });
  return done(input, "RESTORED", before.status, status, reason);
}

/** A person who leaves hands over their team first, and the platform keeps an administrator. */
async function assertCanLeave(employee: Row) {
  if (!employee.userId) return;
  const userId = String(employee.userId);
  const [team, user] = await Promise.all([
    prisma.hrcfoEmployee.count({ where: { managerUserId: userId, status: { not: "EXITED" }, id: { not: employee.id } } }),
    prisma.user.findUnique({ where: { id: userId }, select: { role: true, status: true } }),
  ]);
  if (team) throw new RecordRefusal("STILL_MANAGES", [team]);
  if (user?.role === UserRole.ADMIN && user.status === UserStatus.ACTIVE && await prisma.user.count({ where: { role: UserRole.ADMIN, status: UserStatus.ACTIVE, id: { not: userId } } }) === 0) throw new RecordRefusal("LAST_ADMINISTRATOR");
}

/** What is still in use keeps its links: the person learns what to change first. */
async function assertNothingDependsOn(section: InternalRegisterSection, register: string, row: Row, db: Db) {
  const id = row.id;
  const stop = (code: RecordMessageCode, count: number) => { if (count) throw new RecordRefusal(code, [count]); };
  if (section === "hr-cfo") {
    if (register === "departments") stop("PEOPLE_ATTACHED", await db.hrcfoEmployee.count({ where: { departmentId: id, status: { not: "EXITED" } } }));
    if (register === "positions") stop("PEOPLE_ATTACHED", await db.hrcfoEmployee.count({ where: { positionId: id, status: { not: "EXITED" } } }));
    if (register === "accounts") {
      if (row.reconciliationIssue || Number(row.currentBalance ?? 0) !== 0) throw new RecordRefusal("ACCOUNT_NOT_EMPTY");
      stop("BUDGETS_ATTACHED", await db.hrcfoBudget.count({ where: { accountId: id, status: { in: OPEN_BUDGETS } } }));
    }
    if (register === "budgets") {
      const [payrolls, transactions] = await Promise.all([
        db.hrcfoPayroll.count({ where: { budgetId: id, status: { in: ["DRAFT", "PENDING_APPROVAL", "CHANGES_REQUESTED", "VALIDATED"] } } }),
        db.hrcfoExpense.count({ where: { budgetId: id, status: { in: ["DRAFT", "PENDING", "SUBMITTED"] } } }),
      ]);
      stop("BUDGET_IN_USE", payrolls + transactions);
    }
  }
  if (section === "coo" && register === "operations") stop("TASKS_OPEN", await db.cooTask.count({ where: { operationId: id, status: { notIn: FINISHED_TASKS } } }));
  if (section === "sco" && register === "materialItems") {
    const [stock, assets] = await Promise.all([
      db.scoInventoryItem.count({ where: { materialItemId: id, status: { notIn: OUT_OF_USE } } }),
      db.scoAsset.count({ where: { materialItemId: id, status: { notIn: OUT_OF_USE } } }),
    ]);
    stop("ITEMS_ATTACHED", stock + assets);
  }
}
