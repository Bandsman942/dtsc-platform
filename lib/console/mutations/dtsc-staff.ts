import { UserRole, type Prisma } from "@prisma/client";
import { normalizePositionCode } from "@/lib/business-roles";
import { syncDtscInternalMembershipForEmployee } from "@/lib/dtsc-internal-membership";
import { prisma } from "@/lib/prisma";

type Db = Prisma.TransactionClient;
type Data = Record<string, unknown>;
const optional = (value: unknown) => value === undefined ? undefined : value ? String(value) : null;

/** Creates the record of a collaborator. `db` lets a second approval write it in its own transaction. */
export async function createDtscEmployee(data: Data, createdById: string, db: Db = prisma) {
  const userId = String(data.userId);
  const user = await db.user.findUnique({ where: { id: userId } });
  if (!user || user.role === UserRole.CLIENT) {
    throw new Error("Le collaborateur doit être un membre interne non-client.");
  }
  const department = await db.department.findUnique({ where: { id: String(data.departmentId) } });
  if (!department || department.status !== "ACTIVE") {
    throw new Error("Le département sélectionné est inactif ou introuvable.");
  }
  const position = await db.dtscPosition.findUnique({ where: { id: String(data.positionId) } });
  if (!position || position.status !== "ACTIVE") {
    throw new Error("Le poste sélectionné est inactif ou introuvable.");
  }
  const managerUserId = data.managerUserId ? String(data.managerUserId) : undefined;
  const managerEmployee = managerUserId
    ? await db.hrcfoEmployee.findFirst({ where: { userId: managerUserId, status: { not: "EXITED" } }, include: { user: true } })
    : null;
  if (managerUserId && (!managerEmployee || !managerEmployee.user || managerEmployee.user.role === UserRole.CLIENT)) {
    throw new Error("Le responsable doit être un collaborateur DTSC déjà enregistré et actif.");
  }

  const employee = await db.hrcfoEmployee.create({
    data: {
      userId,
      fullName: user.name,
      email: user.email,
      department: department.name,
      departmentId: department.id,
      jobTitle: position.title,
      positionId: position.id,
      positionCode: position.code,
      positionTitle: position.title,
      contractType: String(data.contractType || "PERMANENT"),
      status: String(data.status || "ACTIVE"),
      startDate: data.startDate ? new Date(data.startDate as string | Date) : undefined,
      monthlyCompensation: data.monthlyCompensation as number | undefined,
      managerName: managerEmployee?.fullName,
      managerUserId: managerEmployee?.userId,
      skills: data.skills ? String(data.skills) : null,
      kpis: data.kpis ? String(data.kpis) : null,
      complianceStatus: String(data.complianceStatus || "TO_REVIEW"),
      notes: data.notes ? String(data.notes) : null,
      createdById,
    },
  });
  await syncDtscInternalMembershipForEmployee(userId, employee.status, db);
  return employee;
}

/** `trace` names who makes the person leave or come back; the archive keeps it with the state to give back. */
export async function updateDtscEmployee(id: string, data: Data, db: Db = prisma, trace: { by?: string; reason?: string; updatedAt?: Date } = {}) {
  const previous = await db.hrcfoEmployee.findUnique({ where: { id }, select: { status: true, departmentId: true, positionId: true, managerUserId: true } });
  const departmentId = data.departmentId ? String(data.departmentId) : undefined;
  const department = departmentId ? await db.department.findUnique({ where: { id: departmentId } }) : null;
  // A department, a post or a manager that the record already had stays valid, even out of use since.
  if (departmentId && departmentId !== previous?.departmentId && (!department || department.status !== "ACTIVE")) {
    throw new Error("Le département sélectionné est inactif ou introuvable.");
  }
  const managerUserId = data.managerUserId ? String(data.managerUserId) : undefined;
  const managerEmployee = managerUserId
    ? await db.hrcfoEmployee.findFirst({ where: { userId: managerUserId, status: { not: "EXITED" } } })
    : null;
  if (managerUserId && managerUserId !== previous?.managerUserId && !managerEmployee) {
    throw new Error("Le responsable doit être un collaborateur DTSC déjà enregistré et actif.");
  }
  const positionId = data.positionId ? String(data.positionId) : undefined;
  const position = positionId ? await db.dtscPosition.findUnique({ where: { id: positionId } }) : null;
  if (positionId && positionId !== previous?.positionId && (!position || position.status !== "ACTIVE")) {
    throw new Error("Le poste sélectionné est inactif ou introuvable.");
  }
  const managerChanged = data.managerUserId !== undefined && (managerUserId ?? null) !== (previous?.managerUserId ?? null);
  const employee = await db.hrcfoEmployee.update({
    where: { id, updatedAt: trace.updatedAt },
    data: {
      department: department?.name,
      departmentId: department?.id,
      jobTitle: position?.title,
      positionId: position?.id,
      positionCode: position?.code,
      positionTitle: position?.title,
      contractType: data.contractType ? String(data.contractType) : undefined,
      status: data.status ? String(data.status) : undefined,
      startDate: data.startDate ? new Date(data.startDate as string | Date) : undefined,
      monthlyCompensation: data.monthlyCompensation as number | undefined,
      // A request that does not name a field leaves it as it is.
      managerName: !managerChanged ? undefined : managerEmployee?.fullName || null,
      managerUserId: !managerChanged ? undefined : managerEmployee?.userId || null,
      skills: optional(data.skills),
      kpis: optional(data.kpis),
      complianceStatus: data.complianceStatus ? String(data.complianceStatus) : undefined,
      notes: optional(data.notes),
    },
  });
  if (previous && previous.status !== "EXITED" && employee.status === "EXITED") {
    await db.dtscRecordArchive.create({ data: { section: "hr-cfo", register: "employees", recordId: id, previousStatus: previous.status, reason: trace.reason || (typeof data.reason === "string" ? data.reason : null), archivedById: trace.by ?? null } });
  } else if (previous?.status === "EXITED" && employee.status !== "EXITED") {
    await db.dtscRecordArchive.updateMany({ where: { section: "hr-cfo", register: "employees", recordId: id, restoredAt: null }, data: { restoredAt: new Date(), restoredById: trace.by ?? null } });
  }
  if (employee.userId) await syncDtscInternalMembershipForEmployee(employee.userId, employee.status, db);
  return employee;
}

export async function updateDtscPosition(id: string, data: Data, db: Db = prisma, updatedAt?: Date) {
  const departmentId = data.departmentId ? String(data.departmentId) : undefined;
  const department = departmentId ? await db.department.findUnique({ where: { id: departmentId } }) : null;
  if (departmentId && departmentId !== (await db.dtscPosition.findUnique({ where: { id }, select: { departmentId: true } }))?.departmentId && (!department || department.status !== "ACTIVE")) {
    throw new Error("Le département associé au poste est inactif ou introuvable.");
  }
  const position = await db.dtscPosition.update({
    where: { id, updatedAt },
    data: {
      title: data.title ? String(data.title) : undefined,
      code: data.code ? normalizePositionCode(data.code) : undefined,
      description: optional(data.description),
      departmentId: departmentId ? department?.id : data.departmentId === "" ? null : undefined,
      departmentName: departmentId ? department?.name : data.departmentId === "" ? null : undefined,
      hierarchyLevel: data.hierarchyLevel != null && data.hierarchyLevel !== "" ? Number(data.hierarchyLevel) : undefined,
      status: data.status ? String(data.status) : undefined,
      permissions: optional(data.permissions),
    },
  });
  if (data.title || data.code) {
    await db.hrcfoEmployee.updateMany({
      where: { positionId: id },
      data: { jobTitle: position.title, positionTitle: position.title, positionCode: position.code },
    });
  }
  return position;
}
