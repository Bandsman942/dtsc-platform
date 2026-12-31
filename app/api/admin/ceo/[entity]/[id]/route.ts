import { NextResponse } from "next/server";
import { requireConsoleWrite } from "@/lib/admin-api";
import { writeApiLog } from "@/lib/audit";
import { invalidRecord, logRecordChange, openRecord, recordFailure } from "@/lib/console/registers/record-service";
import { syncDerivedOperationalProgress, validateOperationalClosure } from "@/lib/operational-progress";
import { prisma } from "@/lib/prisma";
import { ceoSchemas } from "@/lib/validators";

type Params = { params: Promise<{ entity: string; id: string }> };
type CeoEntity = keyof typeof ceoSchemas;

function isCeoEntity(value: string): value is CeoEntity {
  return value === "objectives" || value === "supervisionLogs";
}

export async function PATCH(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const { session, response } = await requireConsoleWrite(req, { block: "ceo" });
  if (!session) {
    return response || NextResponse.json({ error: "Forbidden", message: "Accès CEO refusé." }, { status: 403 });
  }
  const { entity, id } = await params;
  if (!isCeoEntity(entity)) {
    await writeApiLog({ request: req, statusCode: 404, userId: session.userId, startedAt });
    return NextResponse.json({ error: "Unknown CEO entity", message: "Module CEO introuvable." }, { status: 404 });
  }

  const raw = await req.json().catch(() => null);
  const input = { req, session, section: "ceo" as const, register: entity, id, startedAt };
  const opened = await openRecord(input, raw);
  if (opened.response) return opened.response;
  const parsed = parseCeoPatch(entity, raw);
  if (!parsed.success) return invalidRecord({ ...input, error: "Invalid CEO update" }, parsed.error.issues);

  try {
    const nextStatus = typeof parsed.data.status === "string" ? parsed.data.status : null;
    const objectType = entity === "objectives" ? "CEO_OBJECTIVE" : "CEO_SUPERVISION";
    if (nextStatus) {
      const closureError = await validateOperationalClosure(objectType, id, nextStatus);
      if (closureError) throw new Error(closureError);
    }
    const record = await updateRecord(entity, id, parsed.data as Record<string, unknown>, opened.before.updatedAt);
    const derived = await syncDerivedOperationalProgress(objectType, id);
    const synchronizedRecord = entity === "objectives" ? { ...record, progress: derived.progress } : record;
    await notifyCeoRecipients(entity, id, session.userId);
    await logRecordChange(input, opened.before, parsed.data as Record<string, unknown>);
    await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { entity } });
    return NextResponse.json({ ok: true, record: synchronizedRecord });
  } catch (error) {
    return recordFailure({ ...input, error: "CEO_UPDATE_FAILED" }, error);
  }
}

function parseCeoPatch(entity: CeoEntity, body: unknown) {
  if (entity === "objectives") {
    return ceoSchemas.objectives.partial().safeParse(body);
  }
  return ceoSchemas.supervisionLogs.partial().safeParse(body);
}

async function updateRecord(entity: CeoEntity, id: string, data: Record<string, unknown>, updatedAt: Date) {
  if (entity === "objectives") {
    const references = await resolveReferences(data.departmentId, data.responsibleEmployeeId);
    return prisma.ceoObjective.update({
      where: { id, updatedAt },
      data: {
        title: data.title ? String(data.title) : undefined,
        description: data.description ? String(data.description) : data.description === "" ? null : undefined,
        objectiveType: data.objectiveType ? String(data.objectiveType) : undefined,
        departmentId: data.departmentId ? references.department?.id : data.departmentId === "" ? null : undefined,
        departmentName: data.departmentId ? references.department?.name : data.departmentId === "" ? null : undefined,
        responsibleEmployeeId: data.responsibleEmployeeId ? references.employee?.id : data.responsibleEmployeeId === "" ? null : undefined,
        responsibleName: data.responsibleEmployeeId ? references.employee?.fullName : data.responsibleEmployeeId === "" ? null : undefined,
        periodStart: data.periodStart as Date | undefined,
        periodEnd: data.periodEnd as Date | undefined,
        targetValue: data.targetValue as number | undefined,
        currentValue: data.currentValue as number | undefined,
        status: data.status ? String(data.status) : undefined,
        priority: data.priority ? String(data.priority) : undefined,
        comments: data.comments ? String(data.comments) : data.comments === "" ? null : undefined,
      },
    });
  }

  const references = await resolveReferences(data.departmentId, data.employeeId);
  const followUp = await resolveEmployee(data.followUpResponsibleId);
  return prisma.ceoSupervisionLog.update({
    where: { id, updatedAt },
    data: {
      title: data.title ? String(data.title) : undefined,
      entryType: data.entryType ? String(data.entryType) : undefined,
      description: data.description ? String(data.description) : data.description === "" ? null : undefined,
      departmentId: data.departmentId ? references.department?.id : data.departmentId === "" ? null : undefined,
      departmentName: data.departmentId ? references.department?.name : data.departmentId === "" ? null : undefined,
      employeeId: data.employeeId ? references.employee?.id : data.employeeId === "" ? null : undefined,
      employeeName: data.employeeId ? references.employee?.fullName : data.employeeId === "" ? null : undefined,
      priority: data.priority ? String(data.priority) : undefined,
      status: data.status ? String(data.status) : undefined,
      logDate: data.logDate as Date | undefined,
      expectedAction: data.expectedAction ? String(data.expectedAction) : data.expectedAction === "" ? null : undefined,
      followUpResponsibleId: data.followUpResponsibleId ? followUp?.id : data.followUpResponsibleId === "" ? null : undefined,
      followUpResponsibleName: data.followUpResponsibleId ? followUp?.fullName : data.followUpResponsibleId === "" ? null : undefined,
      comments: data.comments ? String(data.comments) : data.comments === "" ? null : undefined,
    },
  });
}

async function resolveReferences(departmentId: unknown, employeeId: unknown) {
  const department = departmentId ? await prisma.department.findUnique({ where: { id: String(departmentId) } }) : null;
  if (departmentId && (!department || department.status !== "ACTIVE")) {
    throw new Error("Le département sélectionné est inactif ou introuvable.");
  }
  const employee = await resolveEmployee(employeeId);
  return { department, employee };
}

async function resolveEmployee(employeeId: unknown) {
  if (!employeeId) {
    return null;
  }
  const employee = await prisma.hrcfoEmployee.findFirst({ where: { id: String(employeeId), status: { not: "EXITED" } } });
  if (!employee) {
    throw new Error("Le collaborateur sélectionné est introuvable ou sorti.");
  }
  return employee;
}

async function notifyCeoRecipients(entity: CeoEntity, recordId: string, senderId: string) {
  if (entity === "objectives") {
    const objective = await prisma.ceoObjective.findUnique({ where: { id: recordId } });
    if (!objective) {
      return;
    }
    await notifyEmployees([objective.responsibleEmployeeId], senderId, "Objectif CEO mis à jour", objective.title, "CEO_OBJECTIVE");
    return;
  }
  const log = await prisma.ceoSupervisionLog.findUnique({ where: { id: recordId } });
  if (!log) {
    return;
  }
  await notifyEmployees([log.employeeId, log.followUpResponsibleId], senderId, "Suivi CEO mis à jour", log.title, "CEO_SUPERVISION");
}

async function notifyEmployees(employeeIds: Array<string | null>, senderId: string, title: string, body: string, type: string) {
  const employees = await prisma.hrcfoEmployee.findMany({
    where: { id: { in: employeeIds.filter((id): id is string => Boolean(id)) } },
    select: { userId: true },
  });
  const recipients = [...new Set(employees.map((employee) => employee.userId).filter((id): id is string => Boolean(id) && id !== senderId))];
  for (const userId of recipients) {
    await prisma.notification.create({
      data: {
        userId,
        title,
        body: body.slice(0, 220),
        type,
        targetUrl: "/activities",
      },
    });
  }
}
