import { NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { getSession } from "@/lib/auth";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { getHealthMedicalRecordAccess } from "@/lib/health-medical-record-access";
import { healthMedicalRecordCreateSchema } from "@/lib/health-medical-record-validators";
import { createHealthMedicalRecord, validateHealthMedicalRecordPatient } from "@/lib/health-medical-records";
import { DPI_PAGE_SIZE, dpiLevels } from "@/lib/health-dpi-contract";
import { prisma } from "@/lib/prisma";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";

type Params = { params: Promise<{ organizationId: string }> };
const reply = (body: object, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
const patientSelect = { id: true, legacyRecordId: true, patientNumber: true, fullName: true } as const;
const recordSelect = { id: true, recordNumber: true, patientId: true, status: true, confidentialityLevel: true, createdAt: true, updatedAt: true, patient: { select: patientSelect } } as const;

export async function GET(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const session = await getSession();
  if (!session) return reply({ error: "UNAUTHORIZED" }, 401);
  const { organizationId } = await params;
  const access = await getHealthMedicalRecordAccess({ session, organizationId, action: "read" });
  if (!access) return reply({ error: "FORBIDDEN" }, 403);
  const url = new URL(req.url);
  const page = Number(url.searchParams.get("page") ?? "1"), query = (url.searchParams.get("q") ?? "").trim(), status = url.searchParams.get("status") ?? "";
  const patientQuery = (url.searchParams.get("patientQuery") ?? "").trim();
  const patientLegacyId = url.searchParams.get("patientLegacyId");
  const patientId = url.searchParams.get("patientId");
  if (!Number.isSafeInteger(page) || page < 1 || page > 10000 || query.length > 120 || patientQuery.length > 120 || !["", "ACTIVE", "ARCHIVED"].includes(status) || (patientId !== null && (!patientId || patientId.length > 128 || patientLegacyId !== null)) || (patientLegacyId !== null && (!patientLegacyId || patientLegacyId.length > 128))) return reply({ error: "INVALID_INPUT" }, 400);
  const patientFilter = (value: string): Prisma.HealthPatientWhereInput => ({ OR: [{ fullName: { contains: value, mode: "insensitive" } }, { patientNumber: { contains: value, mode: "insensitive" } }] });
  const where: Prisma.HealthMedicalRecordWhereInput = { organizationId, ...(status ? { status } : {}), ...(query ? { OR: [{ recordNumber: { contains: query, mode: "insensitive" } }, { patient: patientFilter(query) }] } : {}) };
  const create = await getHealthMedicalRecordAccess({ session, organizationId, action: "submit" });
  const write = await getHealthMedicalRecordAccess({ session, organizationId, action: "write" });
  const levels = dpiLevels(access);
  const decorate = (record: Prisma.HealthMedicalRecordGetPayload<{ select: typeof recordSelect }>) => ({ ...record, clinicalVisible: levels.includes(record.confidentialityLevel) });
  const [records, filteredCount, totalCount, patients, targetPatient] = await prisma.$transaction([
    prisma.healthMedicalRecord.findMany({ where, select: recordSelect, orderBy: [{ updatedAt: "desc" }, { id: "desc" }], skip: (page - 1) * DPI_PAGE_SIZE, take: DPI_PAGE_SIZE }),
    prisma.healthMedicalRecord.count({ where }), prisma.healthMedicalRecord.count({ where: { organizationId } }),
    prisma.healthPatient.findMany({ where: { organizationId, ...(create?.canCreate ? { status: { notIn: ["ARCHIVED", "DECEASED"] }, medicalRecord: null, ...(patientQuery ? patientFilter(patientQuery) : {}) } : { id: { in: [] } }) }, select: patientSelect, orderBy: [{ fullName: "asc" }, { id: "asc" }], take: 30 }),
    prisma.healthPatient.findFirst({ where: { organizationId, ...(patientId ? { id: patientId } : patientLegacyId ? { legacyRecordId: patientLegacyId } : { id: { in: [] } }) }, select: { ...patientSelect, status: true, medicalRecord: { select: recordSelect } } }),
  ], { isolationLevel: "RepeatableRead" });
  const target = targetPatient ? { patient: targetPatient.medicalRecord || (create?.canCreate && !["ARCHIVED", "DECEASED"].includes(targetPatient.status)) ? { id: targetPatient.id, legacyRecordId: targetPatient.legacyRecordId, patientNumber: targetPatient.patientNumber, fullName: targetPatient.fullName } : null, record: targetPatient.medicalRecord ? decorate(targetPatient.medicalRecord) : null } : null;
  await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, moduleCode: "MEDICAL_RECORDS" } });
  return reply({ records: records.map(decorate), patients, target, page, pageSize: DPI_PAGE_SIZE, totalCount, filteredCount, permissions: { canCreate: Boolean(create?.canCreate), canUpdate: Boolean(write?.canUpdate), canArchive: Boolean(write?.canArchive), canManageStructuredItems: Boolean(write?.canManageStructuredItems), canViewSensitive: access.canViewSensitive, canManageConfidentialNotes: Boolean(write?.canManageConfidentialNotes), canViewDirectorNotes: access.canViewDirectorNotes, levels } });
}

export async function POST(req: Request, { params }: Params) {
  if (!isSameOriginRequest(req)) return reply({ error: "FORBIDDEN" }, 403);
  const session = await getSession();
  if (!session) return reply({ error: "UNAUTHORIZED" }, 401);
  const limited = await rateLimit(getRateLimitKey(req, `health-medical-records:${session.userId}`), 60, 60 * 60 * 1000);
  if (!limited.ok) return reply({ error: "RATE_LIMITED" }, 429);
  const { organizationId } = await params;
  const access = await getHealthMedicalRecordAccess({ session, organizationId, action: "submit" });
  if (!access?.canCreate) return reply({ error: "FORBIDDEN" }, 403);
  const parsed = healthMedicalRecordCreateSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return reply({ error: "INVALID_INPUT" }, 400);
  if (!dpiLevels(access).includes(parsed.data.confidentialityLevel)) return reply({ error: "FORBIDDEN" }, 403);
  if (!(await validateHealthMedicalRecordPatient(organizationId, parsed.data.patientId))) return reply({ error: "INVALID_PATIENT" }, 400);
  try {
    const record = await createHealthMedicalRecord(organizationId, session.userId, parsed.data);
    await writeAuditLog({ userId: session.userId, action: "HEALTH_MEDICAL_RECORD_CREATED", entity: "HealthMedicalRecord", entityId: record.id, request: req, metadata: { organizationId } });
    return reply({ ok: true, record: { id: record.id } }, 201);
  } catch {
    return reply({ error: "RECORD_ALREADY_EXISTS" }, 409);
  }
}
