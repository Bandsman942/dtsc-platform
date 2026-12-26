import { Prisma, UserRole, UserStatus } from "@prisma/client";
import { NextResponse } from "next/server";
import type { AdminSession } from "@/lib/admin-api";
import { writeAuditLog } from "@/lib/audit";
import { approvalActions, ApprovalConflict, type AppliedChange, type ApprovalPayloads } from "@/lib/console/approvals/actions";
import {
  APPROVAL_DAYS, approversFor, canStartApprovals, isApprovalAction, stableText,
  type ApprovalAction, type ApprovalChange, type ApprovalPost, type ApprovalStatus, type PostHolders,
} from "@/lib/console/approvals/rule";
import { translate } from "@/lib/i18n";
import { notifyUser } from "@/lib/notifications";
import { prisma } from "@/lib/prisma";
import { getAppSettings } from "@/lib/settings";
import { getEmployeePositionCode } from "@/lib/work-prestations";

type Db = Prisma.TransactionClient;

const DAY = 24 * 60 * 60 * 1000;
export const APPROVAL_REASON_HEADER = "x-approval-reason";
const text = (locale: string | null | undefined, key: string, values: Record<string, string> = {}) =>
  Object.entries(values).reduce((copy, [name, value]) => copy.replaceAll(`{${name}}`, value), translate(locale, `console.approvals.${key}`));

export const approvalHref = (id?: string) => id ? `/admin?approval=${encodeURIComponent(id)}` : "/admin";

/** Who holds the two official posts now, with an account that can open the Console. */
export async function postHolders(db: Db = prisma): Promise<PostHolders> {
  const employees = await db.hrcfoEmployee.findMany({
    where: { status: { notIn: ["EXITED", "SUSPENDED"] }, user: { is: { status: UserStatus.ACTIVE, role: { not: UserRole.CLIENT } } } },
    select: { userId: true, fullName: true, positionCode: true, jobTitle: true, position: { select: { code: true } } },
    orderBy: { createdAt: "asc" },
  });
  const at = (post: ApprovalPost) => employees.filter((employee) => getEmployeePositionCode(employee) === post).map((employee) => ({ userId: employee.userId as string, name: employee.fullName }));
  return { CEO: at("CEO"), COO: at("COO") };
}

export const approvalsActive = async () => (await getAppSettings()).consoleSecondApproval;

type HoldInput<A extends ApprovalAction> = {
  action: A;
  targetId: string;
  targetLabel: string;
  subjectUserId?: string | null;
  payload: ApprovalPayloads[A];
  changes: ApprovalChange[];
  reason?: string | null;
};

function refusal(status: number, reasonCode: string, message: string, extra: Record<string, unknown> = {}) {
  return NextResponse.json({ error: reasonCode, reasonCode, message, ...extra }, { status });
}

/** For a route that writes something before it asks: the same refusals, checked first. */
export async function missingApprovalReason(req: Request, session: AdminSession, action: ApprovalAction) {
  const author = await prisma.user.findUniqueOrThrow({ where: { id: session.userId }, select: { locale: true } });
  const approvers = approversFor({ action, requestedById: session.userId }, await postHolders());
  if (!approvers) return refusal(409, "NO_APPROVER", text(author.locale, "noApprover"));
  return readReason(req).length < 3 ? refusal(428, "APPROVAL_REASON_REQUIRED", text(author.locale, "reasonRequired"), { post: approvers.post }) : null;
}

/**
 * Called by a write route right before it writes. Null: the rule is off, the route goes on.
 * Otherwise the answer to send back: the change now waits, or it lacks a reason or an approver.
 */
export async function holdForSecondApproval<A extends ApprovalAction>(req: Request, session: AdminSession, input: HoldInput<A>): Promise<NextResponse | null> {
  if (!await approvalsActive()) return null;
  const author = await prisma.user.findUniqueOrThrow({ where: { id: session.userId }, select: { locale: true, name: true } });
  const approvers = approversFor({ action: input.action, requestedById: session.userId, subjectUserId: input.subjectUserId }, await postHolders());
  if (!approvers) return refusal(409, "NO_APPROVER", text(author.locale, "noApprover"));

  const reason = (input.reason?.trim() || readReason(req)).slice(0, 500);
  if (reason.length < 3) return refusal(428, "APPROVAL_REASON_REQUIRED", text(author.locale, "reasonRequired"), { post: approvers.post });

  const state = await approvalActions[input.action].state(prisma, input.targetId, input.payload);
  if (state === null) return refusal(409, "RECORD_CHANGED", text(author.locale, "recordChanged"));
  const pendingKey = `${input.action}:${input.targetId}`;
  const now = new Date();
  await prisma.consoleApprovalRequest.updateMany({ where: { pendingKey, expiresAt: { lte: now } }, data: { status: "EXPIRED", pendingKey: null, payloadJson: {}, decidedAt: now } });
  let request: { id: string };
  try {
    request = await prisma.consoleApprovalRequest.create({
      data: {
        action: input.action, targetId: input.targetId, targetLabel: input.targetLabel.slice(0, 200), subjectUserId: input.subjectUserId || null, pendingKey,
        payloadJson: JSON.parse(JSON.stringify(input.payload)), stateJson: JSON.parse(JSON.stringify(state)), changesJson: input.changes,
        reason, requestedById: session.userId, expiresAt: new Date(now.getTime() + APPROVAL_DAYS * DAY),
      },
      select: { id: true },
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return refusal(409, "APPROVAL_ALREADY_PENDING", text(author.locale, "alreadyPending"));
    throw error;
  }
  await writeAuditLog({ userId: session.userId, action: "CONSOLE_APPROVAL_REQUESTED", entity: "ConsoleApprovalRequest", entityId: request.id, riskLevel: "HIGH", request: req, metadata: { requestedAction: input.action, targetId: input.targetId, post: approvers.post, reason } });
  await tell(approvers.people.map(({ userId }) => userId), request.id, "asked", (locale) => ({ title: text(locale, `actions.${input.action}`), body: text(locale, "askedBody", { author: author.name, target: input.targetLabel }) }));
  return NextResponse.json({ ok: true, approval: "REQUESTED", requestId: request.id, post: approvers.post, message: text(author.locale, "requested", { post: approvers.post }) }, { status: 202, headers: { "x-console-approval": "requested" } });
}

function readReason(req: Request) {
  const raw = req.headers.get(APPROVAL_REASON_HEADER) || "";
  try { return decodeURIComponent(raw).trim(); } catch { return ""; }
}

async function tell(userIds: string[], requestId: string | null, step: string, copy: (locale: string | null) => { title: string; body: string }) {
  const users = await prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, locale: true } });
  await Promise.all(users.map((user) => notifyUser({
    userId: user.id, ...copy(user.locale), type: "CONSOLE_APPROVAL", targetUrl: approvalHref(requestId || undefined),
    ...(requestId ? { idempotencyKey: `console-approval:${requestId}:${step}:${user.id}` } : {}),
  }).catch(() => null)));
}

/** Cutting an access never waits. The CEO and the COO learn about it at once. */
export async function tellAccessCut(session: AdminSession, target: string, change: "accountSuspended" | "adminRemoved" | "permissionRefused" | "permissionRevoked" | "matrixReduced") {
  if (!await approvalsActive()) return;
  const [holders, author] = await Promise.all([postHolders(), prisma.user.findUnique({ where: { id: session.userId }, select: { name: true } })]);
  const people = new Set([...holders.CEO, ...holders.COO].map(({ userId }) => userId));
  people.delete(session.userId);
  await tell([...people], null, change, (locale) => ({ title: text(locale, `cuts.${change}`), body: text(locale, "cutBody", { author: author?.name || "DTSC", target }) }));
}

export type ApprovalDecision = "APPROVE" | "REJECT" | "CANCEL";
type Outcome = { status: ApprovalStatus | "DENIED" | "NOT_FOUND" | "CLOSED"; applied?: AppliedChange; requestedById?: string; action?: ApprovalAction; targetLabel?: string };

/** One decision, taken once: the request stays locked until the change it carries is written. */
export async function decideApproval(input: { id: string; decision: ApprovalDecision; note: string | null; session: AdminSession; request: Request }): Promise<{ status: Outcome["status"]; conflict?: string }> {
  const { id, decision, note, session } = input;
  const row = await prisma.consoleApprovalRequest.findUnique({ where: { id }, select: { action: true, requestedById: true, requestedBy: { select: { id: true, role: true, status: true } } } });
  if (!row || !isApprovalAction(row.action)) return { status: "NOT_FOUND" };
  const definition = approvalActions[row.action] as unknown as {
    state: (db: Db, targetId: string, payload: unknown) => Promise<unknown>;
    allowed: (requester: { id: string; role: UserRole }, access: unknown) => Promise<boolean>;
    apply: (db: Db, targetId: string, payload: unknown, requester: { id: string; role: UserRole }) => Promise<AppliedChange>;
  };
  // Read outside the transaction: these helpers use their own connection.
  const stillAllowed = decision !== "APPROVE" || (row.requestedBy.status === UserStatus.ACTIVE && await definition.allowed(row.requestedBy, (await getAppSettings()).adminRoleAccess));

  let outcome: Outcome;
  try {
    outcome = await prisma.$transaction(async (tx): Promise<Outcome> => {
      await tx.$queryRaw`SELECT "id" FROM "ConsoleApprovalRequest" WHERE "id" = ${id} FOR UPDATE`;
      const current = await tx.consoleApprovalRequest.findUniqueOrThrow({ where: { id } });
      const action = current.action as ApprovalAction;
      const known = { requestedById: current.requestedById, action, targetLabel: current.targetLabel };
      if (current.status !== "PENDING") return { status: "CLOSED", ...known };
      const now = new Date();
      const close = (status: ApprovalStatus) => tx.consoleApprovalRequest.update({ where: { id }, data: { status, pendingKey: null, payloadJson: {}, decidedAt: now, ...(status === "EXPIRED" ? {} : { decidedById: session.userId, decisionNote: note }) } });
      if (current.expiresAt <= now) { await close("EXPIRED"); return { status: "EXPIRED", ...known }; }
      if (decision === "CANCEL") {
        if (current.requestedById !== session.userId) return { status: "DENIED", ...known };
        await close("CANCELED");
        return { status: "CANCELED", ...known };
      }
      const approvers = approversFor({ action, requestedById: current.requestedById, subjectUserId: current.subjectUserId }, await postHolders(tx));
      if (!approvers?.people.some(({ userId }) => userId === session.userId)) return { status: "DENIED", ...known };
      if (decision === "REJECT") { await close("REJECTED"); return { status: "REJECTED", ...known }; }
      const state = await definition.state(tx, current.targetId, current.payloadJson);
      if (!stillAllowed || state === null || stableText(JSON.parse(JSON.stringify(state))) !== stableText(current.stateJson)) {
        await close("OBSOLETE");
        return { status: "OBSOLETE", ...known };
      }
      const applied = await definition.apply(tx, current.targetId, current.payloadJson, row.requestedBy);
      await close("APPROVED");
      return { status: "APPROVED", applied, ...known };
    }, { maxWait: 10_000, timeout: 30_000 });
  } catch (error) {
    // A protection of the record itself (last administrator, inactive post…): nothing was written, the request still waits.
    if (error instanceof ApprovalConflict || (error instanceof Error && error.constructor === Error)) return { status: "PENDING", conflict: error.message };
    throw error;
  }

  await writeAuditLog({
    userId: session.userId, action: outcome.status === "DENIED" ? "CONSOLE_APPROVAL_DECISION_DENIED" : `CONSOLE_APPROVAL_${outcome.status}`,
    entity: "ConsoleApprovalRequest", entityId: id, result: outcome.status === "DENIED" ? "DENIED" : "SUCCESS", reasonCode: outcome.status === "DENIED" ? "TWO_PERSON_RULE" : null,
    riskLevel: "CRITICAL", request: input.request, metadata: { requestedAction: row.action, requestedByUserId: row.requestedById, note },
  });
  if (outcome.applied) {
    const { audit, afterCommit } = outcome.applied;
    await writeAuditLog({ ...audit, userId: row.requestedById, request: input.request, metadata: { ...audit.metadata, approvalRequestId: id, approvedByUserId: session.userId } });
    await afterCommit?.().catch((error) => { console.error("[console approval] follow-up failed", { id, message: error instanceof Error ? error.message : "UNKNOWN" }); });
  }
  if (["APPROVED", "REJECTED", "OBSOLETE"].includes(outcome.status) && outcome.action) {
    await tell([row.requestedById], id, outcome.status, (locale) => ({ title: text(locale, `results.${outcome.status}`), body: `${text(locale, `actions.${outcome.action}`)} · ${outcome.targetLabel}${note ? ` · ${note}` : ""}` }));
  }
  return { status: outcome.status };
}

/** Turning the rule on is direct, for an administrator, once two people can decide for each other. */
export async function startApprovals(session: AdminSession, request: Request) {
  if (!canStartApprovals(await postHolders())) return false;
  const before = await approvalsActive();
  await prisma.appSetting.upsert({ where: { id: "global" }, update: { consoleSecondApproval: true }, create: { id: "global", consoleSecondApproval: true } });
  if (!before) await writeAuditLog({ userId: session.userId, action: "CONSOLE_SECOND_APPROVAL_TURNED_ON", entity: "AppSetting", entityId: "global", riskLevel: "CRITICAL", request, before: { enabled: false }, after: { enabled: true } });
  return true;
}

export type ApprovalItem = {
  id: string; action: ApprovalAction; target: string; reason: string; author: string; createdAt: string; expiresAt: string;
  status: ApprovalStatus; changes: ApprovalChange[]; post: ApprovalPost | null; decidedBy: string | null; decidedAt: string | null; note: string | null;
};

/** What this person has to decide, what they asked for, and the last answers. Nobody else reads a request. */
export async function approvalsOf(userId: string): Promise<{ toDecide: ApprovalItem[]; asked: ApprovalItem[]; closed: ApprovalItem[] }> {
  const now = new Date();
  const include = { requestedBy: { select: { name: true } }, decidedBy: { select: { name: true } } } as const;
  const [open, closed, holders] = await Promise.all([
    prisma.consoleApprovalRequest.findMany({ where: { status: "PENDING", expiresAt: { gt: now } }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], include }),
    prisma.consoleApprovalRequest.findMany({
      where: { createdAt: { gt: new Date(now.getTime() - 2 * APPROVAL_DAYS * DAY) }, AND: [{ OR: [{ requestedById: userId }, { decidedById: userId }] }, { OR: [{ status: { not: "PENDING" } }, { expiresAt: { lte: now } }] }] },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 10, include,
    }),
    postHolders(),
  ]);
  const item = (row: (typeof open)[number], post: ApprovalPost | null): ApprovalItem => ({
    id: row.id, action: row.action as ApprovalAction, target: row.targetLabel, reason: row.reason, author: row.requestedBy.name,
    createdAt: row.createdAt.toISOString(), expiresAt: row.expiresAt.toISOString(), status: row.status === "PENDING" && row.expiresAt <= now ? "EXPIRED" : row.status as ApprovalStatus,
    changes: row.changesJson as ApprovalChange[], post, decidedBy: row.decidedBy?.name ?? null, decidedAt: row.decidedAt?.toISOString() ?? null, note: row.decisionNote,
  });
  const known = open.filter((row) => isApprovalAction(row.action)).map((row) => ({ row, approvers: approversFor({ action: row.action as ApprovalAction, requestedById: row.requestedById, subjectUserId: row.subjectUserId }, holders) }));
  return {
    toDecide: known.filter(({ approvers }) => approvers?.people.some((person) => person.userId === userId)).map(({ row, approvers }) => item(row, approvers?.post ?? null)),
    asked: known.filter(({ row }) => row.requestedById === userId).map(({ row, approvers }) => item(row, approvers?.post ?? null)),
    closed: closed.filter((row) => isApprovalAction(row.action)).map((row) => item(row, null)),
  };
}
