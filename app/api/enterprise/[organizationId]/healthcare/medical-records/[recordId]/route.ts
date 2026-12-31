import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { getHealthMedicalRecordAccess } from "@/lib/health-medical-record-access";
import { healthMedicalRecordActionSchema, healthMedicalRecordUpdateSchema } from "@/lib/health-medical-record-validators";
import { transitionHealthMedicalRecord, updateHealthMedicalRecord } from "@/lib/health-medical-records";
import { decodeDpiCursor, DPI_SOURCES, dpiLevels, type DpiSource } from "@/lib/health-dpi-contract";
import { readHealthDpiTimeline } from "@/lib/health-dpi-timeline";
import { prisma } from "@/lib/prisma";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";

type Params = { params: Promise<{ organizationId: string; recordId: string }> };
const reply = (body: object, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
const metadataSelect = { id: true, recordNumber: true, patientId: true, status: true, confidentialityLevel: true, createdAt: true, updatedAt: true, patient: { select: { id: true, legacyRecordId: true, patientNumber: true, fullName: true } } } as const;

export async function GET(req: Request, { params }: Params) {
  const session = await getSession();
  if (!session) return reply({ error: "UNAUTHORIZED" }, 401);
  const { organizationId, recordId } = await params;
  const access = await getHealthMedicalRecordAccess({ session, organizationId, action: "read" });
  if (!access) return reply({ error: "FORBIDDEN" }, 403);
  const where = { id: recordId, organizationId };
  const meta = await prisma.healthMedicalRecord.findFirst({ where, select: metadataSelect });
  if (!meta) return reply({ error: "NOT_FOUND" }, 404);
  const clinicalVisible = dpiLevels(access).includes(meta.confidentialityLevel);
  const url = new URL(req.url);
  if (url.searchParams.get("view") === "timeline") {
    if (!clinicalVisible) return reply({ error: "FORBIDDEN" }, 403);
    const filter = url.searchParams.get("kind") ?? "all";
    if (filter !== "all" && !DPI_SOURCES.includes(filter as DpiSource)) return reply({ error: "INVALID_INPUT" }, 400);
    let cursor;
    try { cursor = decodeDpiCursor(url.searchParams.get("cursor")); } catch { return reply({ error: "INVALID_CURSOR" }, 400); }
    try {
      const timeline = await readHealthDpiTimeline(session, organizationId, meta, access, filter as DpiSource | "all", cursor);
      // Recheck record version/classification after source reads, before disclosure.
      if (!(await prisma.healthMedicalRecord.findFirst({ where: { ...where, updatedAt: meta.updatedAt, confidentialityLevel: { in: dpiLevels(access) } }, select: { id: true } }))) return reply({ error: "STALE_RECORD" }, 409);
      await writeAuditLog({ request: req, userId: session.userId, organizationId, action: "HEALTH_DPI_TIMELINE_READ", entity: "HealthMedicalRecord", entityId: recordId });
      return reply(timeline);
    } catch (error) { if (error instanceof Error && error.message === "FORBIDDEN") return reply({ error: "FORBIDDEN" }, 403); throw error; }
  }
  if (!clinicalVisible) return reply({ record: { ...meta, clinicalVisible: false }, permissions: { canUpdate: false, canArchive: false, canManageStructuredItems: false, canManageConfidentialNotes: false } });
  const record = await prisma.healthMedicalRecord.findFirst({ where: { ...where, confidentialityLevel: { in: dpiLevels(access) }, updatedAt: meta.updatedAt }, select: {
    ...metadataSelect, summary: true, activeProblems: true, riskFactors: true, importantHistorySummary: true, mainAllergiesSummary: true, chronicTreatmentsSummary: true, generalRecommendations: true, followUpNotes: true,
    alerts: { where: { organizationId, patientId: meta.patientId, status: "ACTIVE" }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 10, select: { id: true, title: true, description: true, status: true, severity: true } },
    _count: { select: { alerts: { where: { organizationId, patientId: meta.patientId, status: "ACTIVE" } } } },
  } });
  if (!record) return reply({ error: "STALE_RECORD" }, 409);
  const write = await getHealthMedicalRecordAccess({ session, organizationId, action: "write" });
  await writeAuditLog({ request: req, userId: session.userId, organizationId, action: "HEALTH_DPI_READ", entity: "HealthMedicalRecord", entityId: recordId });
  return reply({ record: { ...record, clinicalVisible: true, activeAlertCount: record._count.alerts }, permissions: { canUpdate: Boolean(write?.canUpdate) && record.status === "ACTIVE", canArchive: Boolean(write?.canArchive), canManageStructuredItems: Boolean(write?.canManageStructuredItems) && record.status === "ACTIVE", canManageConfidentialNotes: Boolean(write?.canManageConfidentialNotes) && record.status === "ACTIVE", canViewDirectorNotes: access.canViewDirectorNotes, levels: dpiLevels(access) } });
}

export async function PATCH(req: Request, { params }: Params) {
  if (!isSameOriginRequest(req)) return reply({ error: "FORBIDDEN" }, 403);
  const session = await getSession();
  if (!session) return reply({ error: "UNAUTHORIZED" }, 401);
  const limited = await rateLimit(getRateLimitKey(req, `health-medical-record-update:${session.userId}`), 100, 60 * 60 * 1000);
  if (!limited.ok) return reply({ error: "RATE_LIMITED" }, 429);
  const { organizationId, recordId } = await params;
  const access = await getHealthMedicalRecordAccess({ session, organizationId, action: "write" });
  if (!access) return reply({ error: "FORBIDDEN" }, 403);
  const payload = await req.json().catch(() => null);
  if (!payload || typeof payload.expectedUpdatedAt !== "string" || !Number.isFinite(Date.parse(payload.expectedUpdatedAt))) return reply({ error: "INVALID_INPUT" }, 400);
  const expected = new Date(payload.expectedUpdatedAt), levels = dpiLevels(access);
  const actionParsed = healthMedicalRecordActionSchema.safeParse(payload);
  const updateParsed = healthMedicalRecordUpdateSchema.safeParse(payload);
  if ("action" in payload && !actionParsed.success) return reply({ error: "INVALID_INPUT" }, 400);
  if (actionParsed.success ? !access.canArchive : !access.canUpdate) return reply({ error: "FORBIDDEN" }, 403);
  if (!actionParsed.success && (!updateParsed.success || !Object.keys(updateParsed.data).length)) return reply({ error: "INVALID_INPUT" }, 400);
  if (!actionParsed.success && updateParsed.success && updateParsed.data.confidentialityLevel && !levels.includes(updateParsed.data.confidentialityLevel)) return reply({ error: "FORBIDDEN" }, 403);
  try {
    const guard = { expected, levels };
    const record = actionParsed.success
      ? await transitionHealthMedicalRecord(organizationId, recordId, session.userId, actionParsed.data.action, actionParsed.data.reason, guard)
      : await updateHealthMedicalRecord(organizationId, recordId, session.userId, healthMedicalRecordUpdateSchema.parse(payload), guard);
    if (!record) return reply({ error: "NOT_FOUND" }, 404);
    await writeAuditLog({ userId: session.userId, action: actionParsed.success ? `HEALTH_MEDICAL_RECORD_${actionParsed.data.action.toUpperCase()}` : "HEALTH_MEDICAL_RECORD_UPDATED", entity: "HealthMedicalRecord", entityId: recordId, request: req, metadata: { organizationId } });
    return reply({ ok: true });
  } catch (error) {
    const code = error instanceof Error && ["FORBIDDEN", "NOT_FOUND", "STALE_RECORD", "REASON_REQUIRED", "RECORD_LOCKED", "PATIENT_IMMUTABLE", "INVALID_TRANSITION"].includes(error.message) ? error.message : "UPDATE_FAILED";
    return reply({ error: code }, code === "FORBIDDEN" ? 403 : code === "NOT_FOUND" ? 404 : 409);
  }
}
