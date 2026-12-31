import { NextResponse } from "next/server";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { getHealthPatientAccess } from "@/lib/health-patient-access";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { BED_STATES, BED_FILTERS, STAY_FILTERS, WARD_PAGE_SIZE, bedCode, bedTransitionAllowed, WARD_PLACEMENT_SELECTION } from "@/lib/health-ward-contract";
import type { SessionPayload } from "@/lib/session";

const identifier = z.string().min(1).max(128);
const querySchema = z.object({
  view: z.enum(["beds", "stays", "units"]),
  page: z.coerce.number().int().min(1).max(10000).default(1),
  q: z.string().trim().max(100).default(""),
  filter: z.string().max(20).default(""),
});
const bedCommand = z.discriminatedUnion("operation", [
  z.object({ operation: z.literal("createBed"), departmentId: identifier, code: z.string().trim().min(1).max(40).transform(bedCode).pipe(z.string().regex(/^[A-Z0-9][A-Z0-9._/-]{0,39}$/)) }).strict(),
  z.object({ operation: z.literal("setBedState"), bedId: identifier, revision: z.number().int().min(1), status: z.enum(BED_STATES) }).strict(),
]);
const activePlacement = { releasedAt: null } as const;
const departmentSelect = { id: true, departmentCode: true, labelFr: true, labelEn: true, isActive: true } as const;
const bedSelect = { id: true, code: true, status: true, revision: true, department: { select: departmentSelect }, assignments: { where: activePlacement, select: { id: true }, take: 1 } } as const;
const placementSelect = WARD_PLACEMENT_SELECTION;
type Context = { req: Request; session: SessionPayload; organizationId: string; startedAt: number };

function wardResponse({ req, session, organizationId, startedAt }: Context, operation: string) {
  return async (status: number, body: object) => {
    await writeApiLog({ request: req, statusCode: status, userId: session.userId, startedAt, metadata: { organizationId, moduleCode: "PATIENTS", operation } });
    return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
  };
}

export async function healthWardHttp(ctx: Context) {
  const { req, session, organizationId } = ctx;
  const respond = wardResponse(ctx, "WARD");
  if (session.activeOrganizationId !== organizationId) return respond(403, { error: "FORBIDDEN" });
  const read = await getHealthPatientAccess({ session, organizationId, action: "read" });
  if (!read) return respond(403, { error: "FORBIDDEN" });
  const manage = await getHealthPatientAccess({ session, organizationId, action: "manage" });
  const canManage = Boolean(manage?.canUpdate);
  const limited = await rateLimit(getRateLimitKey(req, `health-ward:${organizationId}:${session.userId}:${req.method}`), req.method === "GET" ? 180 : 40, 60 * 1000);
  if (!limited.ok) return respond(429, { error: "RATE_LIMITED" });
  if (req.method === "GET") {
    const url = new URL(req.url);
    const parsed = querySchema.safeParse(Object.fromEntries(url.searchParams));
    if (!parsed.success) return respond(400, { error: "INVALID_INPUT" });
    const { view, q, page, filter } = parsed.data;
    const skip = (page - 1) * WARD_PAGE_SIZE;
    if (view === "units") {
      if (!canManage) return respond(403, { error: "FORBIDDEN" });
      const where: Prisma.EnterpriseDepartmentWhereInput = { organizationId, isActive: true, ...(q ? { OR: [{ departmentCode: { contains: q, mode: "insensitive" } }, { labelFr: { contains: q, mode: "insensitive" } }, { labelEn: { contains: q, mode: "insensitive" } }] } : {}) };
      const [units, total] = await prisma.$transaction([
        prisma.enterpriseDepartment.findMany({ where, select: departmentSelect, orderBy: [{ departmentCode: "asc" }, { id: "asc" }], skip, take: WARD_PAGE_SIZE }),
        prisma.enterpriseDepartment.count({ where }),
      ], { isolationLevel: "RepeatableRead" });
      return respond(200, { units, total, page, pageSize: WARD_PAGE_SIZE, canManage });
    }
    if (view === "beds") {
      if (filter && !BED_FILTERS.some(value => value === filter)) return respond(400, { error: "INVALID_FILTER" });
      const available: Prisma.HealthBedWhereInput = { status: "ACTIVE", department: { isActive: true }, assignments: { none: activePlacement } };
      const occupied: Prisma.HealthBedWhereInput = { assignments: { some: activePlacement } };
      const unavailable: Prisma.HealthBedWhereInput = { status: { not: "ARCHIVED" }, assignments: { none: activePlacement }, OR: [{ status: "OUT_OF_SERVICE" }, { department: { isActive: false } }] };
      const statusFilter = filter === "AVAILABLE" ? available : filter === "OCCUPIED" ? occupied : filter === "OUT_OF_SERVICE" ? unavailable : filter === "ARCHIVED" ? { status: "ARCHIVED" } : {};
      const where: Prisma.HealthBedWhereInput = { organizationId, AND: [statusFilter, ...(q ? [{ OR: [{ code: { contains: q, mode: "insensitive" as const } }, { department: { OR: [{ labelFr: { contains: q, mode: "insensitive" as const } }, { labelEn: { contains: q, mode: "insensitive" as const } }] } }] }] : [])] };
      const [beds, total, availableCount, occupiedCount, unavailableCount] = await prisma.$transaction([
        prisma.healthBed.findMany({ where, select: bedSelect, orderBy: [{ code: "asc" }, { id: "asc" }], skip, take: WARD_PAGE_SIZE }),
        prisma.healthBed.count({ where }),
        prisma.healthBed.count({ where: { organizationId, ...available } }),
        prisma.healthBed.count({ where: { organizationId, ...occupied } }),
        prisma.healthBed.count({ where: { organizationId, ...unavailable } }),
      ], { isolationLevel: "RepeatableRead" });
      await writeAuditLog({ userId: session.userId, organizationId, request: req, action: "HEALTH_BED_REGISTRY_READ", entity: "HealthBed" });
      return respond(200, { beds: beds.map(({ assignments, ...bed }) => ({ ...bed, occupied: assignments.length > 0 })), total, page, pageSize: WARD_PAGE_SIZE, canManage, occupancy: { available: availableCount, occupied: occupiedCount, unavailable: unavailableCount } });
    }
    if (filter && !STAY_FILTERS.some(value => value === filter)) return respond(400, { error: "INVALID_FILTER" });
    const status = filter || "OPEN";
    const where: Prisma.HealthAdmissionWhereInput = { organizationId, ...(status !== "ALL" ? { status } : {}), ...(q ? { patient: { OR: [{ patientNumber: { contains: q, mode: "insensitive" } }, { fullName: { contains: q, mode: "insensitive" } }] } } : {}) };
    const [stays, total] = await prisma.$transaction([
      prisma.healthAdmission.findMany({ where, select: { id: true, admissionType: true, status: true, admittedAt: true, closedAt: true, patient: { select: { id: true, patientNumber: true, fullName: true } }, bedAssignments: { where: activePlacement, select: placementSelect, take: 1 } }, orderBy: [{ admittedAt: "desc" }, { id: "desc" }], skip, take: WARD_PAGE_SIZE }),
      prisma.healthAdmission.count({ where }),
    ], { isolationLevel: "RepeatableRead" });
    await writeAuditLog({ userId: session.userId, organizationId, request: req, action: "HEALTH_STAY_REGISTRY_READ", entity: "HealthAdmission" });
    return respond(200, { stays, total, page, pageSize: WARD_PAGE_SIZE, canManage });
  }
  if (req.method !== "POST" || !canManage) return respond(403, { error: "FORBIDDEN" });
  const parsed = bedCommand.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return respond(400, { error: "INVALID_INPUT" });
  const data = parsed.data;
  try {
    const result = await prisma.$transaction(async tx => {
      if (data.operation === "createBed") {
        const units = await tx.$queryRaw<{ isActive: boolean }[]>`SELECT "isActive" FROM "EnterpriseDepartment" WHERE "organizationId" = ${organizationId} AND "id" = ${data.departmentId} FOR SHARE`;
        if (!units.length) return { status: 404, body: { error: "NOT_FOUND" } };
        if (!units[0].isActive) return { status: 409, body: { error: "UNIT_INACTIVE" } };
        const bed = await tx.healthBed.create({ data: { organizationId, departmentId: data.departmentId, code: data.code, createdById: session.userId }, select: { id: true } });
        await tx.auditLog.create({ data: { organizationId, userId: session.userId, entity: "HealthBed", entityId: bed.id, action: "HEALTH_BED_CREATED" } });
        return { status: 201, body: { id: bed.id } };
      }
      const locked = await tx.$queryRaw<{ status: string; revision: number; departmentId: string }[]>`SELECT "status", "revision", "departmentId" FROM "HealthBed" WHERE "organizationId" = ${organizationId} AND "id" = ${data.bedId} FOR UPDATE`;
      if (!locked.length) return { status: 404, body: { error: "NOT_FOUND" } };
      const bed = locked[0];
      if (bed.revision !== data.revision) return { status: 409, body: { error: "STALE_BED" } };
      const occupied = await tx.healthBedAssignment.count({ where: { organizationId, bedId: data.bedId, ...activePlacement } }) > 0;
      if (!bedTransitionAllowed(bed.status, data.status, occupied)) return { status: 409, body: { error: occupied ? "BED_OCCUPIED" : "INVALID_BED_TRANSITION" } };
      if (data.status === "ACTIVE") {
        const units = await tx.$queryRaw<{ isActive: boolean }[]>`SELECT "isActive" FROM "EnterpriseDepartment" WHERE "organizationId" = ${organizationId} AND "id" = ${bed.departmentId} FOR SHARE`;
        if (!units[0]?.isActive) return { status: 409, body: { error: "UNIT_INACTIVE" } };
      }
      const changed = await tx.healthBed.updateMany({ where: { organizationId, id: data.bedId, revision: data.revision }, data: { status: data.status, revision: { increment: 1 } } });
      if (changed.count !== 1) return { status: 409, body: { error: "STALE_BED" } };
      await tx.auditLog.create({ data: { organizationId, userId: session.userId, entity: "HealthBed", entityId: data.bedId, action: "HEALTH_BED_STATE_CHANGED", metadata: { status: data.status } } });
      return { status: 200, body: { ok: true } };
    });
    return respond(result.status, result.body);
  } catch (error) {
    if (typeof error === "object" && error && "code" in error && error.code === "P2002") return respond(409, { error: "BED_CODE_EXISTS" });
    return respond(500, { error: "WARD_OPERATION_FAILED" });
  }
}

export async function healthIdentityHttp(ctx: Context & { patientId: string }) {
  const { req, session, organizationId, patientId } = ctx;
  const respond = wardResponse(ctx, "LOCAL_IDENTITY_REVIEW");
  if (req.method !== "GET" || session.activeOrganizationId !== organizationId) return respond(403, { error: "FORBIDDEN" });
  if (!await getHealthPatientAccess({ session, organizationId, action: "read" })) return respond(403, { error: "FORBIDDEN" });
  const limited = await rateLimit(getRateLimitKey(req, `health-identity:${organizationId}:${session.userId}`), 60, 60 * 1000);
  if (!limited.ok) return respond(429, { error: "RATE_LIMITED" });
  const parsed = z.coerce.number().int().min(1).max(10000).safeParse(new URL(req.url).searchParams.get("page") ?? "1");
  if (!parsed.success) return respond(400, { error: "INVALID_PAGE" });
  const patient = await prisma.healthPatient.findFirst({ where: { organizationId, id: patientId }, select: { fullName: true, patientNumber: true, phonePrimary: true, birthDate: true } });
  if (!patient) return respond(404, { error: "NOT_FOUND" });
  // Only exact combinations are suggestions, never an identity merge or an INS assertion.
  const matches: Prisma.HealthPatientWhereInput[] = [];
  if (patient.phonePrimary?.trim()) matches.push({ phonePrimary: patient.phonePrimary });
  if (patient.birthDate) matches.push({ birthDate: patient.birthDate });
  const page = parsed.data;
  const where: Prisma.HealthPatientWhereInput = { organizationId, id: { not: patientId }, fullName: { equals: patient.fullName, mode: "insensitive" }, OR: matches };
  const [candidates, total] = matches.length ? await prisma.$transaction([
    prisma.healthPatient.findMany({ where, select: { id: true, patientNumber: true, fullName: true, birthDate: true, status: true, phonePrimary: true }, orderBy: [{ patientNumber: "asc" }, { id: "asc" }], skip: (page - 1) * WARD_PAGE_SIZE, take: WARD_PAGE_SIZE }),
    prisma.healthPatient.count({ where }),
  ], { isolationLevel: "RepeatableRead" }) : [[], 0] as const;
  await writeAuditLog({ userId: session.userId, organizationId, request: req, action: "HEALTH_IDENTITY_REVIEW", entity: "HealthPatient", entityId: patientId });
  return respond(200, { patientNumber: patient.patientNumber, candidates: candidates.map(({ phonePrimary, birthDate, ...candidate }) => ({ ...candidate, birthMatch: Boolean(birthDate && patient.birthDate && birthDate.getTime() === patient.birthDate.getTime()), phoneMatch: Boolean(phonePrimary && phonePrimary === patient.phonePrimary) })), total, page, pageSize: WARD_PAGE_SIZE });
}
