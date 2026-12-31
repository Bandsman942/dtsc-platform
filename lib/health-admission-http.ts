import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { getHealthPatientAccess } from "@/lib/health-patient-access";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { ADMISSION_TYPES, ADMISSION_TERMINAL_STATES, admissionTransitionAllowed } from "@/lib/health-admission-contract";
import { canAssignBed, WARD_PAGE_SIZE, WARD_PLACEMENT_SELECTION } from "@/lib/health-ward-contract";
import type { SessionPayload } from "@/lib/session";

const input = z.discriminatedUnion("operation", [
  z.object({ operation: z.literal("admit"), requestKey: z.string().uuid(), admissionType: z.enum(ADMISSION_TYPES) }).strict(),
  z.object({ operation: z.literal("assignBed"), admissionId: z.string().min(1).max(128), revision: z.number().int().min(1), bedId: z.string().min(1).max(128), requestKey: z.string().uuid() }).strict(),
  z.object({ operation: z.literal("close"), admissionId: z.string().min(1).max(128), revision: z.number().int().min(1), status: z.enum(ADMISSION_TERMINAL_STATES) }).strict(),
]);

const selection = { id: true, admissionType: true, status: true, revision: true, admittedAt: true, closedAt: true, bedAssignments: { where: { releasedAt: null }, select: WARD_PLACEMENT_SELECTION, take: 1 } } as const;
type Context = { req: Request; session: SessionPayload; organizationId: string; patientId: string; startedAt: number };

export async function healthAdmissionsHttp({ req, session, organizationId, patientId, startedAt }: Context) {
  const respond = async (status: number, body: object) => {
    await writeApiLog({ request: req, statusCode: status, startedAt, userId: session.userId, metadata: { organizationId, moduleCode: "PATIENTS", operation: "LOCAL_ADMISSIONS" } });
    return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
  };
  if (session.activeOrganizationId !== organizationId) return respond(403, { error: "FORBIDDEN" });
  const read = await getHealthPatientAccess({ session, organizationId, action: "read" });
  if (!read) return respond(403, { error: "FORBIDDEN" });
  const where = { organizationId, patientId };
  const parent = await prisma.healthPatient.findFirst({ where: { organizationId, id: patientId }, select: { status: true } });
  if (!parent) return respond(404, { error: "NOT_FOUND" });
  const submit = await getHealthPatientAccess({ session, organizationId, action: "submit" });
  const write = await getHealthPatientAccess({ session, organizationId, action: "write" });
  const canAdmit = Boolean(submit?.canCreate);
  const canClose = Boolean(write?.canUpdate);
  if (req.method === "GET") {
    const url = new URL(req.url);
    const placementAdmissionId = url.searchParams.get("placementAdmissionId");
    const rawPage = Number(url.searchParams.get("page") ?? "1");
    if (!Number.isSafeInteger(rawPage) || rawPage < 1 || rawPage > 10000) return respond(400, { error: "INVALID_PAGE" });
    if (placementAdmissionId !== null) {
      if (!placementAdmissionId || placementAdmissionId.length > 128) return respond(400, { error: "INVALID_INPUT" });
      const belongs = await prisma.healthAdmission.findFirst({ where: { ...where, id: placementAdmissionId }, select: { id: true } });
      if (!belongs) return respond(404, { error: "NOT_FOUND" });
      const placementWhere = { organizationId, admissionId: placementAdmissionId };
      const [placements, total] = await prisma.$transaction([
        prisma.healthBedAssignment.findMany({ where: placementWhere, select: WARD_PLACEMENT_SELECTION, orderBy: [{ startedAt: "desc" }, { id: "desc" }], skip: (rawPage - 1) * WARD_PAGE_SIZE, take: WARD_PAGE_SIZE }),
        prisma.healthBedAssignment.count({ where: placementWhere }),
      ], { isolationLevel: "RepeatableRead" });
      await writeAuditLog({ userId: session.userId, organizationId, request: req, action: "HEALTH_BED_HISTORY_READ", entity: "HealthAdmission", entityId: placementAdmissionId });
      return respond(200, { placements, total, page: rawPage, pageSize: WARD_PAGE_SIZE });
    }
    const [active, history, total] = await prisma.$transaction([
      prisma.healthAdmission.findFirst({ where: { ...where, status: "OPEN" }, select: selection }),
      prisma.healthAdmission.findMany({ where: { ...where, status: { not: "OPEN" } }, select: selection, orderBy: [{ admittedAt: "desc" }, { id: "desc" }], skip: (rawPage - 1) * 10, take: 10 }),
      prisma.healthAdmission.count({ where: { ...where, status: { not: "OPEN" } } }),
    ]);
    await writeAuditLog({ userId: session.userId, organizationId, request: req, action: "HEALTH_ADMISSION_READ", entity: "HealthPatient", entityId: patientId });
    return respond(200, { active, history, total, page: rawPage, permissions: { canAdmit: canAdmit && parent.status === "ACTIVE", canClose } });
  }
  const parsed = input.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return respond(400, { error: "INVALID_INPUT" });
  const data = parsed.data;
  if (data.operation === "admit" ? !canAdmit : !canClose) return respond(403, { error: "FORBIDDEN" });
  const limited = await rateLimit(getRateLimitKey(req, `health-admission:${session.userId}`), 60, 60 * 60 * 1000);
  if (!limited.ok) return respond(429, { error: "RATE_LIMITED" });
  try {
    const result = await prisma.$transaction(async (tx) => {
      // Lock the tenant-owned patient before checking/creating the single open admission.
      const patients = await tx.$queryRaw<{ status: string }[]>`SELECT "status" FROM "HealthPatient" WHERE "organizationId" = ${organizationId} AND "id" = ${patientId} FOR UPDATE`;
      if (!patients.length) return { status: 404, body: { error: "NOT_FOUND" } };
      if (data.operation === "admit") {
        const replay = await tx.healthAdmission.findFirst({ where: { ...where, requestKey: data.requestKey }, select: selection });
        if (replay) return replay.admissionType === data.admissionType ? { status: 200, body: { admission: replay } } : { status: 409, body: { error: "REQUEST_CONFLICT" } };
        if (patients[0].status !== "ACTIVE") return { status: 409, body: { error: "PATIENT_INACTIVE" } };
        const active = await tx.healthAdmission.findFirst({ where: { ...where, status: "OPEN" }, select: { id: true } });
        if (active) return { status: 409, body: { error: "ADMISSION_ALREADY_OPEN" } };
        const admission = await tx.healthAdmission.create({ data: { ...where, requestKey: data.requestKey, admissionType: data.admissionType, createdById: session.userId }, select: selection });
        await tx.auditLog.create({ data: { userId: session.userId, organizationId, action: "HEALTH_ADMISSION_CREATED", entity: "HealthAdmission", entityId: admission.id } });
        return { status: 201, body: { admission } };
      }
      const admission = await tx.healthAdmission.findFirst({ where: { ...where, id: data.admissionId }, select: selection });
      if (!admission) return { status: 404, body: { error: "NOT_FOUND" } };
      if (data.operation === "assignBed") {
        const replay = await tx.healthBedAssignment.findFirst({ where: { organizationId, admissionId: admission.id, requestKey: data.requestKey }, select: { id: true, bedId: true } });
        if (replay) return replay.bedId === data.bedId ? { status: 200, body: { ok: true } } : { status: 409, body: { error: "REQUEST_CONFLICT" } };
        if (!admissionTransitionAllowed(admission.status, admission.revision, data.revision)) return { status: 409, body: { error: "STALE_ADMISSION" } };
        if (!canAssignBed(admission.admissionType, admission.status) || patients[0].status !== "ACTIVE") return { status: 409, body: { error: "STAY_NOT_ELIGIBLE" } };
        const current = await tx.healthBedAssignment.findFirst({ where: { organizationId, admissionId: admission.id, releasedAt: null }, select: { id: true, bedId: true, startedAt: true } });
        if (current?.bedId === data.bedId) return { status: 409, body: { error: "BED_ALREADY_ASSIGNED" } };
        // Consistent lock ordering prevents opposing transfers from deadlocking.
        for (const id of [...new Set([data.bedId, ...(current ? [current.bedId] : [])])].sort()) {
          const beds = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "HealthBed" WHERE "organizationId" = ${organizationId} AND "id" = ${id} FOR UPDATE`;
          if (!beds.length) return { status: 404, body: { error: "NOT_FOUND" } };
        }
        const bed = await tx.healthBed.findFirst({ where: { organizationId, id: data.bedId }, select: { status: true, departmentId: true } });
        if (!bed || bed.status !== "ACTIVE") return { status: 409, body: { error: "BED_UNAVAILABLE" } };
        const units = await tx.$queryRaw<{ isActive: boolean; labelFr: string; labelEn: string }[]>`SELECT "isActive", "labelFr", "labelEn" FROM "EnterpriseDepartment" WHERE "organizationId" = ${organizationId} AND "id" = ${bed.departmentId} FOR SHARE`;
        if (!units.length || !units[0].isActive) return { status: 409, body: { error: "UNIT_INACTIVE" } };
        const occupied = await tx.healthBedAssignment.findFirst({ where: { organizationId, bedId: data.bedId, releasedAt: null }, select: { id: true } });
        if (occupied) return { status: 409, body: { error: "BED_OCCUPIED" } };
        const at = new Date(Math.max(Date.now(), admission.admittedAt.getTime(), current?.startedAt.getTime() ?? 0));
        const changed = await tx.healthAdmission.updateMany({ where: { ...where, id: admission.id, status: "OPEN", revision: data.revision }, data: { revision: { increment: 1 } } });
        if (changed.count !== 1) return { status: 409, body: { error: "STALE_ADMISSION" } };
        if (current) {
          const released = await tx.healthBedAssignment.updateMany({ where: { organizationId, id: current.id, releasedAt: null }, data: { releasedAt: at, releaseReason: "TRANSFERRED", releasedById: session.userId } });
          if (released.count !== 1) throw new Error("PLACEMENT_CONFLICT");
        }
        await tx.healthBedAssignment.create({ data: { organizationId, admissionId: admission.id, bedId: data.bedId, requestKey: data.requestKey, unitLabelFr: units[0].labelFr, unitLabelEn: units[0].labelEn, startedAt: at, createdById: session.userId } });
        await tx.auditLog.create({ data: { organizationId, userId: session.userId, entity: "HealthAdmission", entityId: admission.id, action: current ? "HEALTH_BED_TRANSFERRED" : "HEALTH_BED_ASSIGNED" } });
        return { status: 200, body: { ok: true } };
      }
      if (!admissionTransitionAllowed(admission.status, admission.revision, data.revision)) return { status: 409, body: { error: "STALE_ADMISSION" } };
      const current = await tx.healthBedAssignment.findFirst({ where: { organizationId, admissionId: admission.id, releasedAt: null }, select: { id: true, bedId: true, startedAt: true } });
      if (current) await tx.$queryRaw`SELECT "id" FROM "HealthBed" WHERE "organizationId" = ${organizationId} AND "id" = ${current.bedId} FOR UPDATE`;
      const at = new Date(Math.max(Date.now(), admission.admittedAt.getTime(), current?.startedAt.getTime() ?? 0));
      const updated = await tx.healthAdmission.updateMany({ where: { ...where, id: admission.id, status: "OPEN", revision: data.revision }, data: { status: data.status, revision: { increment: 1 }, closedAt: at, closedById: session.userId } });
      if (updated.count !== 1) return { status: 409, body: { error: "STALE_ADMISSION" } };
      if (current) {
        const released = await tx.healthBedAssignment.updateMany({ where: { organizationId, id: current.id, releasedAt: null }, data: { releasedAt: at, releaseReason: data.status, releasedById: session.userId } });
        if (released.count !== 1) throw new Error("PLACEMENT_CONFLICT");
      }
      await tx.auditLog.create({ data: { userId: session.userId, organizationId, action: "HEALTH_ADMISSION_CLOSED", entity: "HealthAdmission", entityId: admission.id } });
      return { status: 200, body: { ok: true } };
    });
    return respond(result.status, result.body);
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && ["P2002", "P2034"].includes(String(error.code))) return respond(409, { error: "ADMISSION_CONFLICT" });
    return respond(500, { error: "ADMISSION_OPERATION_FAILED" });
  }
}
