import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { getHealthPatientAccess } from "@/lib/health-patient-access";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { ADMISSION_TYPES, ADMISSION_TERMINAL_STATES, admissionTransitionAllowed } from "@/lib/health-admission-contract";
import type { SessionPayload } from "@/lib/session";

const input = z.discriminatedUnion("operation", [
  z.object({ operation: z.literal("admit"), requestKey: z.string().uuid(), admissionType: z.enum(ADMISSION_TYPES) }).strict(),
  z.object({ operation: z.literal("close"), admissionId: z.string().min(1).max(128), revision: z.number().int().min(1), status: z.enum(ADMISSION_TERMINAL_STATES) }).strict(),
]);

const selection = { id: true, admissionType: true, status: true, revision: true, admittedAt: true, closedAt: true } as const;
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
    const rawPage = Number(new URL(req.url).searchParams.get("page") ?? "1");
    if (!Number.isSafeInteger(rawPage) || rawPage < 1 || rawPage > 10000) return respond(400, { error: "INVALID_PAGE" });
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
      if (!admissionTransitionAllowed(admission.status, admission.revision, data.revision)) return { status: 409, body: { error: "STALE_ADMISSION" } };
      const updated = await tx.healthAdmission.updateMany({ where: { ...where, id: admission.id, status: "OPEN", revision: data.revision }, data: { status: data.status, revision: { increment: 1 }, closedAt: new Date(), closedById: session.userId } });
      if (updated.count !== 1) return { status: 409, body: { error: "STALE_ADMISSION" } };
      await tx.auditLog.create({ data: { userId: session.userId, organizationId, action: "HEALTH_ADMISSION_CLOSED", entity: "HealthAdmission", entityId: admission.id } });
      return { status: 200, body: { ok: true } };
    });
    return respond(result.status, result.body);
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === "P2002") return respond(409, { error: "ADMISSION_CONFLICT" });
    return respond(500, { error: "ADMISSION_OPERATION_FAILED" });
  }
}
