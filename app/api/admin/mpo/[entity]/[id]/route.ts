import { NextResponse } from "next/server";
import { requireConsoleWrite } from "@/lib/admin-api";
import { writeApiLog } from "@/lib/audit";
import { invalidRecord, logRecordChange, openRecord, recordFailure } from "@/lib/console/registers/record-service";
import { syncDerivedOperationalProgress, validateOperationalClosure } from "@/lib/operational-progress";
import { prisma } from "@/lib/prisma";
import { mpoSchemas } from "@/lib/validators";

type Params = { params: Promise<{ entity: string; id: string }> };
type MpoEntity = keyof typeof mpoSchemas;

function isMpoEntity(value: string): value is MpoEntity {
  return value === "projects" || value === "records";
}

export async function PATCH(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const { session, response } = await requireConsoleWrite(req, { block: "mpo" });
  if (!session) {
    return response || NextResponse.json({ error: "Forbidden", message: "Accès MPO refusé." }, { status: 403 });
  }
  const { entity, id } = await params;
  if (!isMpoEntity(entity)) {
    await writeApiLog({ request: req, statusCode: 404, userId: session.userId, startedAt });
    return NextResponse.json({ error: "Unknown MPO entity", message: "Module MPO introuvable." }, { status: 404 });
  }

  const raw = await req.json().catch(() => null);
  const input = { req, session, section: "mpo" as const, register: entity, id, startedAt };
  const opened = await openRecord(input, raw);
  if (opened.response) return opened.response;
  const parsed = mpoSchemas[entity].partial().safeParse(raw);
  if (!parsed.success) return invalidRecord({ ...input, error: "Invalid MPO update" }, parsed.error.issues);

  try {
    const objectType = entity === "projects" ? "MPO_PROJECT" : "MPO_RECORD";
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
    return recordFailure({ ...input, error: "MPO_UPDATE_FAILED" }, error);
  }
}

async function updateRecord(entity: MpoEntity, id: string, data: Record<string, unknown>, updatedAt: Date) {
  const enriched = await enrichMpoData(data);
  delete enriched.progress;
  if (entity === "projects") {
    return prisma.mpoProject.update({ where: { id, updatedAt }, data: enriched as never });
  }
  return prisma.mpoProjectRecord.update({ where: { id, updatedAt }, data: enriched as never });
}

async function enrichMpoData(data: Record<string, unknown>) {
  const enriched = normalizeEmptyStrings(data);
  for (const [field, nameField] of [
    ["responsibleMpoId", "responsibleMpoName"],
    ["ctoEmployeeId", "ctoEmployeeName"],
    ["cooEmployeeId", "cooEmployeeName"],
    ["hrCfoEmployeeId", "hrCfoEmployeeName"],
    ["scoEmployeeId", "scoEmployeeName"],
    ["ceoEmployeeId", "ceoEmployeeName"],
    ["responsibleEmployeeId", "responsibleName"],
    ["targetEmployeeId", "targetEmployeeName"],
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
