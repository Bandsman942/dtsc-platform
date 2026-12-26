import { NextResponse } from "next/server";
import { requireConsoleWrite, requireRecentIdentity } from "@/lib/admin-api";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { normalizePositionCode } from "@/lib/business-roles";
import { syncDtscInternalMembershipForEmployee } from "@/lib/dtsc-internal-membership";
import { deleteHrcfoTransaction, reconcileFinancialState, updateHrcfoTransaction } from "@/lib/hr-cfo-finance";
import { prisma } from "@/lib/prisma";
import { hrcfoReferenceSchemas, hrcfoSchemas } from "@/lib/validators";

type Params = { params: Promise<{ entity: string; id: string }> };
type HrcfoEntity = "employees" | "budgets" | "transactions" | "departments" | "accounts" | "positions";

/** Salary, official position and money accounts: the person confirms their identity first. */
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

  if (identityEntities.has(entity)) {
    const identity = await requireRecentIdentity(req, session, `HR_CFO_${entity.toUpperCase()}`);
    if (identity) return identity;
  }

  const rawBody = await req.json();
  const body = parsePatch(entity, rawBody);
  if (!body.success) {
    await writeApiLog({ request: req, statusCode: 400, userId: session.userId, startedAt });
    return NextResponse.json({ error: "Invalid HR & CFO update", message: "La mise à jour demandée est invalide." }, { status: 400 });
  }

  try {
    const record = await updateRecord(entity, id, body.data as Record<string, unknown>);
    await writeAuditLog({
      userId: session.userId,
      action: `HR_CFO_${entity.toUpperCase()}_UPDATED`,
      entity,
      entityId: id,
      metadata: JSON.parse(JSON.stringify(body.data)),
      request: req,
    });
    await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { entity } });

    return NextResponse.json({ ok: true, record });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Mise à jour impossible.";
    await writeApiLog({ request: req, statusCode: 400, userId: session.userId, startedAt, metadata: { entity, message } });
    return NextResponse.json({ error: "HR_CFO_UPDATE_FAILED", message }, { status: 400 });
  }
}

export async function DELETE(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const { session, response } = await requireConsoleWrite(req, { block: "hrCfo" }, { identity: "RECORD_DELETION" });
  if (!session) {
    return response || NextResponse.json({ error: "Forbidden", message: "Accès refusé." }, { status: 403 });
  }

  const { entity, id } = await params;
  if (!isHrcfoEntity(entity)) {
    await writeApiLog({ request: req, statusCode: 404, userId: session.userId, startedAt });
    return NextResponse.json({ error: "Unknown HR & CFO entity", message: "Module HR & CFO introuvable." }, { status: 404 });
  }

  try {
    await deleteRecord(entity, id);
    await writeAuditLog({
      userId: session.userId,
      action: `HR_CFO_${entity.toUpperCase()}_DELETED`,
      entity,
      entityId: id,
      request: req,
    });
    await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { entity } });

    return NextResponse.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Suppression impossible.";
    await writeApiLog({ request: req, statusCode: 400, userId: session.userId, startedAt, metadata: { entity, message } });
    return NextResponse.json({ error: "HR_CFO_DELETE_FAILED", message }, { status: 400 });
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

async function updateRecord(entity: HrcfoEntity, id: string, data: Record<string, unknown>) {
  if (entity === "departments") {
    return prisma.department.update({ where: { id }, data: data as never });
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
      const updated = await tx.financialAccount.update({ where: { id }, data: data as never });
      if (!data.currency && data.openingBalance === undefined) return updated;
      // Revalidate the entire ledger before releasing an account for further postings.
      await reconcileFinancialState(tx);
      return tx.financialAccount.findUniqueOrThrow({ where: { id } });
    }, { maxWait: 10_000, timeout: 30_000 });
  }
  if (entity === "positions") {
    const departmentId = data.departmentId ? String(data.departmentId) : undefined;
    const department = departmentId ? await prisma.department.findUnique({ where: { id: departmentId } }) : null;
    if (departmentId && (!department || department.status !== "ACTIVE")) {
      throw new Error("Le département associé au poste est inactif ou introuvable.");
    }
    const updateData = {
      title: data.title ? String(data.title) : undefined,
      code: data.code ? normalizePositionCode(data.code) : undefined,
      description: data.description ? String(data.description) : null,
      departmentId: departmentId ? department?.id : data.departmentId === "" ? null : undefined,
      departmentName: departmentId ? department?.name : data.departmentId === "" ? null : undefined,
      hierarchyLevel: data.hierarchyLevel != null && data.hierarchyLevel !== "" ? Number(data.hierarchyLevel) : undefined,
      status: data.status ? String(data.status) : undefined,
      permissions: data.permissions ? String(data.permissions) : null,
    };
    const position = await prisma.dtscPosition.update({ where: { id }, data: updateData });
    if (data.title || data.code) {
      await prisma.hrcfoEmployee.updateMany({
        where: { positionId: id },
        data: { jobTitle: position.title, positionTitle: position.title, positionCode: position.code },
      });
    }
    return position;
  }
  if (entity === "employees") {
    const departmentId = data.departmentId ? String(data.departmentId) : undefined;
    const department = departmentId ? await prisma.department.findUnique({ where: { id: departmentId } }) : null;
    if (departmentId && (!department || department.status !== "ACTIVE")) {
      throw new Error("Le département sélectionné est inactif ou introuvable.");
    }
    const managerUserId = data.managerUserId ? String(data.managerUserId) : undefined;
    const managerEmployee = managerUserId
      ? await prisma.hrcfoEmployee.findFirst({ where: { userId: managerUserId, status: { not: "EXITED" } } })
      : null;
    if (managerUserId && !managerEmployee) {
      throw new Error("Le responsable doit être un collaborateur DTSC déjà enregistré et actif.");
    }
    const positionId = data.positionId ? String(data.positionId) : undefined;
    const position = positionId ? await prisma.dtscPosition.findUnique({ where: { id: positionId } }) : null;
    if (positionId && (!position || position.status !== "ACTIVE")) {
      throw new Error("Le poste sélectionné est inactif ou introuvable.");
    }
    const updateData = {
      department: department?.name,
      departmentId: department?.id,
      jobTitle: position?.title,
      positionId: position?.id,
      positionCode: position?.code,
      positionTitle: position?.title,
      contractType: data.contractType ? String(data.contractType) : undefined,
      status: data.status ? String(data.status) : undefined,
      startDate: data.startDate as Date | undefined,
      monthlyCompensation: data.monthlyCompensation as number | undefined,
      managerName: managerEmployee?.fullName || null,
      managerUserId: managerEmployee?.userId || null,
      skills: data.skills ? String(data.skills) : null,
      kpis: data.kpis ? String(data.kpis) : null,
      complianceStatus: data.complianceStatus ? String(data.complianceStatus) : undefined,
      notes: data.notes ? String(data.notes) : null,
    };
    const employee = await prisma.hrcfoEmployee.update({ where: { id }, data: updateData });
    if (employee.userId) {
      await syncDtscInternalMembershipForEmployee(employee.userId, employee.status);
    }
    return employee;
  }
  if (entity === "budgets") {
    const departmentId = data.departmentId ? String(data.departmentId) : undefined;
    const department = departmentId ? await prisma.department.findUnique({ where: { id: departmentId } }) : null;
    const updateData = { ...data, ownerDepartment: department?.name } as Record<string, unknown>;
    return prisma.hrcfoBudget.update({ where: { id }, data: updateData as never });
  }
  if (entity === "transactions") {
    return updateHrcfoTransaction(id, data);
  }
  throw new Error("Entité HR & CFO non prise en charge par le CRUD générique.");
}

async function deleteRecord(entity: HrcfoEntity, id: string) {
  if (entity === "departments") {
    const linked = await prisma.department.findUnique({
      where: { id },
      include: { _count: { select: { employees: true, budgets: true, transactions: true } } },
    });
    if (linked && (linked._count.employees || linked._count.budgets || linked._count.transactions)) {
      throw new Error("Ce département est utilisé. Désactivez-le au lieu de le supprimer.");
    }
    return prisma.department.delete({ where: { id } });
  }
  if (entity === "accounts") {
    const linked = await prisma.financialAccount.findUnique({
      where: { id },
      include: { _count: { select: { budgets: true, transactions: true, payrolls: true } } },
    });
    if (linked && (linked._count.budgets || linked._count.transactions || linked._count.payrolls)) {
      throw new Error("Ce compte est utilisé. Désactivez-le au lieu de le supprimer.");
    }
    return prisma.financialAccount.delete({ where: { id } });
  }
  if (entity === "positions") {
    const linked = await prisma.dtscPosition.findUnique({
      where: { id },
      include: { _count: { select: { employees: true } } },
    });
    if (linked && linked._count.employees) {
      throw new Error("Ce poste est déjà utilisé. Désactivez-le au lieu de le supprimer.");
    }
    return prisma.dtscPosition.delete({ where: { id } });
  }
  if (entity === "employees") {
    const employee = await prisma.hrcfoEmployee.findUnique({ where: { id }, select: { userId: true } });
    const deleted = await prisma.hrcfoEmployee.delete({ where: { id } });
    if (employee?.userId) {
      await syncDtscInternalMembershipForEmployee(employee.userId, "EXITED");
    }
    return deleted;
  }
  if (entity === "budgets") {
    const linked = await prisma.hrcfoBudget.findUnique({ where: { id }, include: { _count: { select: { transactions: true, payrolls: true } } } });
    if (linked && (linked._count.transactions || linked._count.payrolls)) {
      throw new Error("Ce budget est déjà utilisé par des transactions ou paies.");
    }
    return prisma.hrcfoBudget.delete({ where: { id } });
  }
  if (entity === "transactions") {
    return deleteHrcfoTransaction(id);
  }
  throw new Error("Entité HR & CFO non prise en charge par le CRUD générique.");
}
