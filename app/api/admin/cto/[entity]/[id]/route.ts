import { NextResponse } from "next/server";
import { requireConsoleWrite } from "@/lib/admin-api";
import { writeApiLog } from "@/lib/audit";
import { invalidRecord, logRecordChange, openRecord, recordFailure } from "@/lib/console/registers/record-service";
import { syncDerivedOperationalProgress, validateOperationalClosure } from "@/lib/operational-progress";
import { prisma } from "@/lib/prisma";
import { ctoSchemas } from "@/lib/validators";

type Params = { params: Promise<{ entity: string; id: string }> };
type CtoEntity = keyof typeof ctoSchemas;

function isCtoEntity(value: string): value is CtoEntity {
  return value === "projects" || value === "records";
}

export async function PATCH(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const { session, response } = await requireConsoleWrite(req, { block: "cto" });
  if (!session) {
    return response || NextResponse.json({ error: "Forbidden", message: "Accès CTO refusé." }, { status: 403 });
  }
  const { entity, id } = await params;
  if (!isCtoEntity(entity)) {
    await writeApiLog({ request: req, statusCode: 404, userId: session.userId, startedAt });
    return NextResponse.json({ error: "Unknown CTO entity", message: "Module CTO introuvable." }, { status: 404 });
  }
  const raw = await req.json().catch(() => null);
  const input = { req, session, section: "cto" as const, register: entity, id, startedAt };
  const opened = await openRecord(input, raw);
  if (opened.response) return opened.response;
  const parsed = ctoSchemas[entity].partial().safeParse(raw);
  if (!parsed.success) return invalidRecord({ ...input, error: "Invalid CTO update" }, parsed.error.issues);

  try {
    const objectType = entity === "projects" ? "CTO_PROJECT" : "CTO_RECORD";
    const nextStatus = typeof parsed.data.status === "string" ? parsed.data.status : null;
    if (nextStatus) {
      const closureError = await validateOperationalClosure(objectType, id, nextStatus);
      if (closureError) throw new Error(closureError);
    }
    const record = await updateRecord(entity, id, parsed.data as Record<string, unknown>, opened.before.updatedAt);
    const derived = await syncDerivedOperationalProgress(objectType, id);
    const synchronizedRecord = entity === "records" ? { ...record, progress: derived.progress } : record;
    await logRecordChange(input, opened.before, parsed.data as Record<string, unknown>);
    await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { entity, id } });
    return NextResponse.json({ ok: true, record: synchronizedRecord });
  } catch (error) {
    return recordFailure({ ...input, error: "CTO_UPDATE_FAILED" }, error);
  }
}

async function updateRecord(entity: CtoEntity, id: string, data: Record<string, unknown>, updatedAt: Date) {
  const enriched = await enrichCtoData(data);
  delete enriched.progress;
  if (entity === "projects") {
    return prisma.ctoTechnicalProject.update({ where: { id, updatedAt }, data: enriched as never });
  }
  return prisma.ctoTechnicalRecord.update({ where: { id, updatedAt }, data: enriched as never });
}

async function enrichCtoData(data: Record<string, unknown>) {
  const enriched = normalizeEmptyStrings(data);
  for (const [field, nameField] of [
    ["responsibleCtoId", "responsibleCtoName"],
    ["responsibleEmployeeId", "responsibleName"],
    ["assigneeEmployeeId", "assigneeName"],
  ] as const) {
    if (field in enriched) {
      enriched[nameField] = await employeeName(enriched[field]);
    }
  }
  if ("departmentId" in enriched) {
    enriched.departmentName = await departmentName(enriched.departmentId);
  }
  return enriched;
}

async function employeeName(id: unknown) {
  const value = typeof id === "string" ? id.trim() : "";
  if (!value) {
    return null;
  }
  const employee = await prisma.hrcfoEmployee.findFirst({ where: { id: value, status: { not: "EXITED" } }, select: { fullName: true } });
  if (!employee) {
    throw new Error("Le collaborateur sélectionné est introuvable ou sorti.");
  }
  return employee.fullName;
}

async function departmentName(id: unknown) {
  const value = typeof id === "string" ? id.trim() : "";
  if (!value) {
    return null;
  }
  const department = await prisma.department.findUnique({ where: { id: value }, select: { name: true, status: true } });
  if (!department || department.status !== "ACTIVE") {
    throw new Error("Le département sélectionné est inactif ou introuvable.");
  }
  return department.name;
}

function normalizeEmptyStrings(data: Record<string, unknown>) {
  return Object.fromEntries(Object.entries(data).map(([key, value]) => [key, value === "" ? null : value]));
}
