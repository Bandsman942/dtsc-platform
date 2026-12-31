import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { getHealthConsultationAccess } from "@/lib/health-consultation-access";
import { healthConsultationCreateSchema, healthConsultationPostSchema } from "@/lib/health-consultation-validators";
import { createHealthConsultation, maskHealthConsultationSensitive, validateHealthConsultationReferences } from "@/lib/health-consultations";
import type { Prisma } from "@prisma/client";
import { CONSULTATION_PAGE_SIZE, CONSULTATION_PICKER_SIZE, CONVERTIBLE_APPOINTMENT_STATUSES, CONSULTATION_STATUSES } from "@/lib/health-consultation-contract";
import { prisma } from "@/lib/prisma";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";
import { listAssignableHealthStaff } from "@/lib/health-staff";
import { enterpriseBusinessCalendarWindows, enterpriseBusinessDateStart, getEnterpriseBusinessContext } from "@/lib/enterprise/business-context";
import { isValidEnterpriseActivityCivilDate } from "@/lib/enterprise/enterprise-activity-civil-date";

type Params = { params: Promise<{ organizationId: string }> };

export async function GET(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { organizationId } = await params;
  const access = await getHealthConsultationAccess({ session, organizationId, action: "read" });
  if (!access) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const url = new URL(req.url);
  const param = (key: string) => (url.searchParams.get(key) ?? "").trim();
  const q = param("q"), status = param("status"), priority = param("priority"), consultationType = param("consultationType"), professionalId = param("professionalId"), dateFrom = param("dateFrom"), dateTo = param("dateTo");
  const patientQuery = param("patientQuery"), appointmentQuery = param("appointmentQuery"), patientId = param("patientId"), patientLegacyId = param("patientLegacyId");
  const page = Number(param("page") || "1");
  const validDay = (value: string) => !value || isValidEnterpriseActivityCivilDate(value);
  if (!Number.isSafeInteger(page) || page < 1 || page > 100000 || [q,patientQuery,appointmentQuery,professionalId,patientId,patientLegacyId].some(value => value.length > 128) || (patientId && patientLegacyId) || !validDay(dateFrom) || !validDay(dateTo) || (dateFrom && dateTo && dateFrom > dateTo) || (status && !CONSULTATION_STATUSES.includes(status)) || (priority && !["LOW","NORMAL","HIGH","URGENT"].includes(priority)) || (consultationType && !["GENERAL","SPECIALIST","EMERGENCY","FOLLOW_UP","CHECKUP","PRENATAL","PEDIATRICS","NURSING_CARE","TELECONSULTATION","OTHER"].includes(consultationType))) return NextResponse.json({ error: "INVALID_FILTER" }, { status: 400 });
  const [submit, write] = await Promise.all([getHealthConsultationAccess({ session, organizationId, action: "submit" }), getHealthConsultationAccess({ session, organizationId, action: "write" })]);
  const canCreate = Boolean(submit?.canCreate), canUpdate = Boolean(write?.canUpdate);
  const patientSearch = (value: string): Prisma.HealthPatientWhereInput => ({ OR: [{ fullName: { contains: value, mode: "insensitive" } }, { patientNumber: { contains: value, mode: "insensitive" } }] });
  let consultationDate: Prisma.DateTimeFilter | undefined;
  if (dateFrom || dateTo) {
    try {
      const { timezone } = await getEnterpriseBusinessContext(prisma, organizationId);
      consultationDate = {
        ...(dateFrom ? { gte: enterpriseBusinessDateStart(dateFrom, timezone) } : {}),
        ...(dateTo ? { lt: enterpriseBusinessCalendarWindows(enterpriseBusinessDateStart(dateTo, timezone), timezone).day.lt } : {}),
      };
    } catch {
      return NextResponse.json({ error: "CONSULTATION_BUSINESS_DATE_UNAVAILABLE" }, { status: 409 });
    }
  }
  const where: Prisma.HealthConsultationWhereInput = { organizationId, ...(status ? { status } : {}), ...(priority ? { priority } : {}), ...(consultationType ? { consultationType } : {}), ...(professionalId ? { professionalId } : {}), ...(consultationDate ? { consultationDate } : {}), ...(q ? { OR: [{ consultationNumber: { contains: q, mode: "insensitive" } }, { patient: patientSearch(q) }] } : {}) };
  const patientSelect = { id: true, patientNumber: true, fullName: true, sex: true, birthDate: true, phonePrimary: access.canViewSensitive, knownAllergies: access.canViewSensitive, chronicTreatments: access.canViewSensitive } as const;
  const activePatient = { organizationId, status: { notIn: ["ARCHIVED", "DECEASED"] } };
  const [consultations, filteredCount, totalCount, grouped, patients, targetPatient, appointments, members, departments] = await Promise.all([
    prisma.healthConsultation.findMany({ where, orderBy: [{ consultationDate: "desc" }, { createdAt: "desc" }, { id: "desc" }], skip: (page - 1) * CONSULTATION_PAGE_SIZE, take: CONSULTATION_PAGE_SIZE,
      select: { id: true, consultationNumber: true, patientId: true, appointmentId: true, professionalId: true, departmentId: true, consultationDate: true, consultationType: true, priority: true, status: true, chiefComplaint: access.canViewSensitive, updatedAt: true, patient: { select: { id: true, fullName: true, patientNumber: true } }, appointment: { select: { id: true, appointmentNumber: true, appointmentDate: true } }, professional: { select: { id: true, name: true } }, department: { select: { id: true, labelFr: true } } },
    }),
    prisma.healthConsultation.count({ where }), prisma.healthConsultation.count({ where: { organizationId } }),
    prisma.healthConsultation.groupBy({ by: ["status"], where: { organizationId }, _count: { _all: true } }),
    canCreate ? prisma.healthPatient.findMany({ where: { ...activePatient, ...(patientQuery ? patientSearch(patientQuery) : {}) }, orderBy: [{ fullName: "asc" }, { id: "asc" }], take: CONSULTATION_PICKER_SIZE, select: patientSelect }) : [],
    canCreate && (patientId || patientLegacyId) ? prisma.healthPatient.findFirst({ where: { ...activePatient, ...(patientId ? { id: patientId } : { legacyRecordId: patientLegacyId }) }, select: patientSelect }) : null,
    canCreate && patientId ? prisma.healthAppointment.findMany({ where: { organizationId, patientId, convertedConsultationId: null, status: { in: CONVERTIBLE_APPOINTMENT_STATUSES }, ...(appointmentQuery ? { appointmentNumber: { contains: appointmentQuery, mode: "insensitive" } } : {}) }, orderBy: [{ appointmentDate: "desc" }, { id: "desc" }], take: CONSULTATION_PICKER_SIZE, select: { id: true, appointmentNumber: true, patientId: true, professionalId: true, departmentId: true, appointmentDate: true, reason: true, appointmentType: true, priority: true, administrativeNotes: true } }) : [],
    listAssignableHealthStaff(organizationId, true),
    prisma.enterpriseDepartment.findMany({ where: { organizationId, isActive: true }, orderBy: { labelFr: "asc" }, select: { id: true, labelFr: true } }),
  ]);
  await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, moduleCode: "CONSULTATIONS" } });
  return NextResponse.json({ consultations: consultations.map((item) => maskHealthConsultationSensitive(item, access.canViewSensitive)), page, pageSize: CONSULTATION_PAGE_SIZE, totalCount, filteredCount, counts: Object.fromEntries(grouped.map(item => [item.status, item._count._all])), patients, targetPatient, appointments, members: members.map((item) => ({ ...item.user, role: item.enterprisePosition.labelFr, availabilityStatus: item.availabilityStatus, department: item.enterpriseDepartment.labelFr, specialty: item.healthSpecialty?.labelFr || null })), departments, permissions: { canCreate, canUpdate, canClose: Boolean(write?.canClose), canReopen: Boolean(write?.canReopen), canCancel: Boolean(write?.canCancel), canViewSensitive: access.canViewSensitive } }, { headers: { "Cache-Control": "no-store, private" } });
}

export async function POST(req: Request, { params }: Params) {
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const limited = await rateLimit(getRateLimitKey(req, `health-consultations:${session.userId}`), 100, 60 * 60 * 1000);
  if (!limited.ok) return NextResponse.json({ error: "Too many requests", message: "Trop de consultations créées sur une courte période." }, { status: 429 });
  const { organizationId } = await params;
  const access = await getHealthConsultationAccess({ session, organizationId, action: "submit" });
  if (!access?.canCreate) return NextResponse.json({ error: "Forbidden", message: "Vous n’avez pas la permission de créer une consultation." }, { status: 403 });
  const body = await req.json().catch(() => null);
  const parsed = healthConsultationPostSchema.safeParse(body);
  const clinical = healthConsultationCreateSchema.safeParse(body);
  if (!parsed.success || !clinical.success) return NextResponse.json({ error: "ENTERPRISE_INPUT_INVALID", message: "Vérifiez le patient, le professionnel et le motif de consultation." }, { status: 400 });
  const references = await validateHealthConsultationReferences(organizationId, clinical.data);
  if (references.error) return NextResponse.json({ error: "Invalid reference", message: references.error }, { status: 400 });
  try {
    const consultation = await createHealthConsultation(organizationId, session.userId, clinical.data, parsed.data.requestId);
    await writeAuditLog({ userId: session.userId, action: "HEALTH_CONSULTATION_CREATED", entity: "HealthConsultation", entityId: consultation.id, request: req, metadata: { organizationId, consultationNumber: consultation.consultationNumber } });
    await writeApiLog({ request: req, statusCode: 201, userId: session.userId, startedAt, metadata: { organizationId, moduleCode: "CONSULTATIONS" } });
    return NextResponse.json({ ok: true, consultation }, { status: 201, headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return NextResponse.json({ error: "Create failed", message: "Impossible de créer la consultation. Vérifiez que le rendez-vous n’a pas déjà été converti." }, { status: 409 });
  }
}
