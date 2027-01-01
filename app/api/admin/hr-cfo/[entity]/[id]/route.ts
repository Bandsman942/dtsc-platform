import { NextResponse } from "next/server";
import { requireConsoleWrite, requireRecentIdentity } from "@/lib/admin-api";
import { writeApiLog } from "@/lib/audit";
import { RecordRefusal } from "@/lib/console/registers/record-messages";
import { invalidRecord, logRecordChange, openRecord, recordFailure } from "@/lib/console/registers/record-service";
import { normalizePositionCode } from "@/lib/business-roles";
import { changesOwnRecord, holdStaffChange } from "@/lib/console/approvals/staff";
import { updateDtscEmployee, updateDtscPosition } from "@/lib/console/mutations/dtsc-staff";
import { reconcileFinancialState, updateHrcfoBudget, updateHrcfoTransaction } from "@/lib/hr-cfo-finance";
import { prisma } from "@/lib/prisma";
import { hrcfoReferenceSchemas, hrcfoSchemas } from "@/lib/validators";

type Params = { params: Promise<{ entity: string; id: string }> };
type HrcfoEntity = "employees" | "budgets" | "transactions" | "departments" | "accounts" | "positions";

/** Salary, official position, money accounts, and the cancellation of a transaction: the person confirms their identity first. */
const identityEntities = new Set<HrcfoEntity>(["employees", "positions", "accounts"]);

function isHrcfoEntity(value: string): value is HrcfoEntity {
  return value === "employees" || value === "budgets" || value === "transactions" || value === "departments" || value === "accounts" || value === "positions";
}

export async function PATCH(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const { session, response } = await requireConsoleWrite(req, { block: "hrCfo" });
  if (!session) {
    return response || NextResponse.json({ error: "Forbidden", message: "Accès refusé." }, { status: 403 });
  }

  const { entity, id } = await params;
  if (!isHrcfoEntity(entity)) {
    await writeApiLog({ request: req, statusCode: 404, userId: session.userId, startedAt });
    return NextResponse.json({ error: "Unknown HR & CFO entity", message: "Module HR & CFO introuvable." }, { status: 404 });
  }

  const rawBody = await req.json().catch(() => null);
  const cancels = entity === "transactions" && (rawBody?.action === "ARCHIVE" || rawBody?.status === "CANCELED");
  if (identityEntities.has(entity) || cancels) {
    const identity = await requireRecentIdentity(req, session, `HR_CFO_${entity.toUpperCase()}`);
    if (identity) return identity;
  }

  const input = { req, session, section: "hr-cfo" as const, register: entity, id, startedAt };
  const opened = await openRecord(input, rawBody);
  if (opened.response) return opened.response;
  const body = parsePatch(entity, rawBody && typeof rawBody === "object" ? rawBody : {});
  if (!body.success) return invalidRecord({ ...input, error: "Invalid HR & CFO update" }, body.error.issues);
  if (await changesOwnRecord(session, entity, id, body.data as Record<string, unknown>)) return recordFailure({ ...input, error: "SELF_CHANGE_REFUSED" }, new RecordRefusal("SELF_CHANGE_REFUSED"));

  const held = await holdStaffChange(req, session, entity, id, body.data as Record<string, unknown>);
  if (held) return held;

  try {
    const record = await updateRecord(entity, id, body.data as Record<string, unknown>, opened.before.updatedAt);
    await logRecordChange(input, opened.before, body.data as Record<string, unknown>);
    await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { entity } });

    return NextResponse.json({ ok: true, record });
  } catch (error) {
    return recordFailure({ ...input, error: "HR_CFO_UPDATE_FAILED" }, error);
  }
}

function parsePatch(entity: HrcfoEntity, body: Record<string, unknown>) {
  if (entity === "departments") {
    return hrcfoReferenceSchemas.departments.partial().safeParse(body);
  }
  if (entity === "accounts") {
    return hrcfoReferenceSchemas.accounts.partial().safeParse(body);
  }
  if (entity === "positions") {
    const payload = typeof body === "object" && body ? { ...(body as Record<string, unknown>) } : {};
    if (payload.code) {
      payload.code = normalizePositionCode(payload.code);
    }
    return hrcfoReferenceSchemas.positions.partial().safeParse(payload);
  }
  if (entity === "transactions") {
    return hrcfoSchemas.transactions.partial().safeParse({ ...body, category: body.transactionCategory });
  }
  if (entity === "employees") {
    return hrcfoSchemas.employees.partial().safeParse(body);
  }
  if (entity === "budgets") {
    return hrcfoSchemas.budgets.partial().safeParse(body);
  }
  return hrcfoSchemas.budgets.partial().safeParse(body);
}

async function updateRecord(entity: HrcfoEntity, id: string, data: Record<string, unknown>, updatedAt: Date) {
  if (entity === "departments") {
    return prisma.department.update({ where: { id, updatedAt }, data: data as never });
  }
  if (entity === "accounts") {
    if (data.currency) {
      const account = await prisma.financialAccount.findUnique({ where: { id }, select: { currency: true } });
      if (!account) throw new Error("Compte introuvable.");
      const currencies = await prisma.hrcfoExpense.findMany({ where: { accountId: id }, distinct: ["currency"], select: { currency: true } });
      if (currencies.some((movement) => movement.currency !== data.currency) || (account.currency && account.currency !== data.currency && currencies.length)) {
        throw new Error("Devise incompatible avec les mouvements existants. Un rapprochement est nécessaire.");
      }
    }
    if (data.openingBalance !== undefined && await prisma.hrcfoExpense.count({ where: { accountId: id } })) throw new Error("Le solde initial d'un compte mouvementé ne peut être modifié sans régularisation.");
    return prisma.$transaction(async (tx) => {
      const updated = await tx.financialAccount.update({ where: { id, updatedAt }, data: data as never });
      if (!data.currency && data.openingBalance === undefined) return updated;
      // Revalidate the entire ledger before releasing an account for further postings.
      await reconcileFinancialState(tx);
      return tx.financialAccount.findUniqueOrThrow({ where: { id } });
    }, { maxWait: 10_000, timeout: 30_000 });
  }
  if (entity === "positions") return updateDtscPosition(id, data, prisma, updatedAt);
  if (entity === "employees") return prisma.$transaction((tx) => updateDtscEmployee(id, data, tx, { updatedAt }));
  if (entity === "budgets") return updateHrcfoBudget(id, data, updatedAt);
  if (entity === "transactions") {
    return updateHrcfoTransaction(id, data, updatedAt);
  }
  throw new Error("Entité HR & CFO non prise en charge par le CRUD générique.");
}
