import { NextResponse } from "next/server";
import { requireConsoleWrite, requireRecentIdentity } from "@/lib/admin-api";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { RecordRefusal } from "@/lib/console/registers/record-messages";
import { invalidRecord, recordFailure } from "@/lib/console/registers/record-service";
import { normalizePositionCode } from "@/lib/business-roles";
import { changesOwnRecord, holdStaffChange } from "@/lib/console/approvals/staff";
import { createDtscEmployee } from "@/lib/console/mutations/dtsc-staff";
import { createHrcfoBudget, createValidatedTransaction } from "@/lib/hr-cfo-finance";
import { prisma } from "@/lib/prisma";
import { hrcfoReferenceSchemas, hrcfoSchemas } from "@/lib/validators";

type Params = { params: Promise<{ entity: string }> };
type HrcfoEntity = "employees" | "budgets" | "transactions" | "departments" | "accounts" | "positions";

/** Salary, official position and money accounts: the person confirms their identity first. */
const identityEntities = new Set<HrcfoEntity>(["employees", "positions", "accounts"]);

function isHrcfoEntity(value: string): value is HrcfoEntity {
  return value === "employees" || value === "budgets" || value === "transactions" || value === "departments" || value === "accounts" || value === "positions";
}

export async function POST(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const { session, response } = await requireConsoleWrite(req, { block: "hrCfo" });
  if (!session) {
    return response || NextResponse.json({ error: "Forbidden", message: "Accès refusé." }, { status: 403 });
  }

  const { entity } = await params;
  if (!isHrcfoEntity(entity)) {
    await writeApiLog({ request: req, statusCode: 404, userId: session.userId, startedAt });
    return NextResponse.json({ error: "Unknown HR & CFO entity", message: "Module HR & CFO introuvable." }, { status: 404 });
  }

  if (identityEntities.has(entity)) {
    const identity = await requireRecentIdentity(req, session, `HR_CFO_${entity.toUpperCase()}`);
    if (identity) return identity;
  }

  const input = { req, session, register: entity, startedAt };
  const rawBody = await req.json();
  const parsed = parseEntity(entity, rawBody);
  if (!parsed.success) return invalidRecord({ ...input, error: "Invalid HR & CFO payload" }, parsed.error.issues);

  if (await changesOwnRecord(session, entity, null, parsed.data as Record<string, unknown>)) return recordFailure({ ...input, error: "SELF_CHANGE_REFUSED" }, new RecordRefusal("SELF_CHANGE_REFUSED"));
  const held = await holdStaffChange(req, session, entity, null, parsed.data as Record<string, unknown>);
  if (held) return held;

  try {
    const record = await createRecord(entity, parsed.data as Record<string, unknown>, session.userId);
    await writeAuditLog({
      userId: session.userId,
      action: `HR_CFO_${entity.toUpperCase()}_CREATED`,
      entity,
      entityId: record.id,
      request: req,
    });
    await writeApiLog({ request: req, statusCode: 201, userId: session.userId, startedAt, metadata: { entity } });

    return NextResponse.json({ ok: true, record }, { status: 201 });
  } catch (error) {
    return recordFailure({ ...input, error: "HR_CFO_RULE_FAILED" }, error);
  }
}

function parseEntity(entity: HrcfoEntity, body: Record<string, unknown>) {
  if (entity === "departments") {
    return hrcfoReferenceSchemas.departments.safeParse(body);
  }
  if (entity === "accounts") {
    return hrcfoReferenceSchemas.accounts.safeParse(body);
  }
  if (entity === "positions") {
    return hrcfoReferenceSchemas.positions.safeParse({ ...body, code: normalizePositionCode(body.code) });
  }
  if (entity === "transactions") {
    return hrcfoSchemas.transactions.safeParse({ ...body, category: body.transactionCategory });
  }
  if (entity === "employees") {
    return hrcfoSchemas.employees.safeParse(body);
  }
  if (entity === "budgets") {
    return hrcfoSchemas.budgets.safeParse(body);
  }
  return hrcfoSchemas.budgets.safeParse(body);
}

async function createRecord(entity: HrcfoEntity, data: Record<string, unknown>, createdById: string) {
  if (entity === "departments") {
    return prisma.department.create({ data: data as never });
  }
  if (entity === "accounts") {
    const openingBalance = Number(data.openingBalance || 0);
    return prisma.financialAccount.create({ data: { ...data, openingBalance, currentBalance: openingBalance } as never });
  }
  if (entity === "positions") {
    const department = data.departmentId ? await prisma.department.findUnique({ where: { id: String(data.departmentId) } }) : null;
    if (data.departmentId && (!department || department.status !== "ACTIVE")) {
      throw new Error("Le département associé au poste est inactif ou introuvable.");
    }
    return prisma.dtscPosition.create({
      data: {
        title: String(data.title),
        code: normalizePositionCode(data.code),
        description: data.description ? String(data.description) : null,
        departmentId: department?.id,
        departmentName: department?.name,
        hierarchyLevel: Number(data.hierarchyLevel || 50),
        status: String(data.status || "ACTIVE"),
        permissions: data.permissions ? String(data.permissions) : null,
      },
    });
  }
  if (entity === "employees") return createDtscEmployee(data, createdById);
  if (entity === "budgets") {
    return createHrcfoBudget({ ...(data as Parameters<typeof createHrcfoBudget>[0]), createdById });
  }
  if (entity === "transactions") {
    const transaction = await createValidatedTransaction({ ...(data as Parameters<typeof createValidatedTransaction>[0]), createdById });
    const saved = await prisma.hrcfoExpense.findUnique({
      where: { id: transaction.id },
      include: { account: true, department: true, budget: true, invoice: true },
    });
    return saved ? {
      ...saved,
      accountName: saved.account?.name,
      departmentName: saved.department?.name,
      budgetName: saved.budget?.name,
      invoiceId: saved.invoice?.id,
    } : transaction;
  }
  throw new Error("Entité HR & CFO non prise en charge par le CRUD générique.");
}
