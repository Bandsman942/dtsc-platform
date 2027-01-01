import { NextResponse } from "next/server";
import { requireConsoleWrite } from "@/lib/admin-api";
import { writeApiLog } from "@/lib/audit";
import { invalidRecord, logRecordChange, openRecord, recordFailure } from "@/lib/console/registers/record-service";
import { prisma } from "@/lib/prisma";
import { laSchemas } from "@/lib/validators";

type Params = { params: Promise<{ entity: string; id: string }> };
type LaEntity = keyof typeof laSchemas;

function isLaEntity(value: string): value is LaEntity {
  return value === "cases" || value === "contracts" || value === "templates" || value === "risks" || value === "documents" || value === "disputes" || value === "requests" || value === "reports";
}

export async function PATCH(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const { session, response } = await requireConsoleWrite(req, { block: "la" });
  if (!session) {
    return response || NextResponse.json({ error: "Forbidden", message: "Accès LA refusé." }, { status: 403 });
  }
  const { entity, id } = await params;
  if (!isLaEntity(entity)) {
    await writeApiLog({ request: req, statusCode: 404, userId: session.userId, startedAt });
    return NextResponse.json({ error: "Unknown LA entity", message: "Module LA introuvable." }, { status: 404 });
  }

  const raw = await req.json().catch(() => null);
  const input = { req, session, section: "legal" as const, register: entity, id, startedAt };
  const opened = await openRecord(input, raw);
  if (opened.response) return opened.response;
  const parsed = laSchemas[entity].partial().safeParse(raw);
  if (!parsed.success) return invalidRecord({ ...input, error: "Invalid LA update" }, parsed.error.issues);

  try {
    const record = await updateRecord(entity, id, parsed.data as Record<string, unknown>, opened.before.updatedAt);
    await logRecordChange(input, opened.before, parsed.data as Record<string, unknown>);
    await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { entity, id } });
    return NextResponse.json({ ok: true, record });
  } catch (error) {
    return recordFailure({ ...input, error: "LA_UPDATE_FAILED" }, error);
  }
}

async function updateRecord(entity: LaEntity, id: string, data: Record<string, unknown>, updatedAt: Date) {
  const enriched = await enrichLegalData(data);
  if (entity === "cases") {
    return prisma.legalCase.update({ where: { id, updatedAt }, data: enriched as never });
  }
  if (entity === "contracts") {
    return prisma.legalContract.update({ where: { id, updatedAt }, data: enriched as never });
  }
  if (entity === "templates") {
    return prisma.legalTemplate.update({ where: { id, updatedAt }, data: enriched as never });
  }
  if (entity === "risks") {
    return prisma.legalRisk.update({ where: { id, updatedAt }, data: enriched as never });
  }
  if (entity === "documents") {
    return prisma.legalDocument.update({ where: { id, updatedAt }, data: enriched as never });
  }
  if (entity === "disputes") {
    return prisma.legalDispute.update({ where: { id, updatedAt }, data: enriched as never });
  }
  if (entity === "requests") {
    return prisma.legalRequest.update({ where: { id, updatedAt }, data: enriched as never });
  }
  return prisma.legalReport.update({ where: { id, updatedAt }, data: enriched as never });
}

async function enrichLegalData(data: Record<string, unknown>) {
  const enriched = normalizeEmptyStrings(data);
  for (const [field, nameField] of [
    ["requesterEmployeeId", "requesterName"],
    ["responsibleLegalId", "responsibleLegalName"],
    ["internalResponsibleId", "internalResponsibleName"],
    ["authorId", "authorName"],
    ["responsibleEmployeeId", "responsibleName"],
    ["followUpResponsibleId", "followUpResponsibleName"],
  ] as const) {
    if (field in enriched) {
      enriched[nameField] = await employeeName(enriched[field]);
    }
  }
  for (const [field, nameField] of [
    ["requesterDepartmentId", "requesterDepartmentName"],
    ["departmentId", "departmentName"],
  ] as const) {
    if (field in enriched) {
      enriched[nameField] = await departmentName(enriched[field]);
    }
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
