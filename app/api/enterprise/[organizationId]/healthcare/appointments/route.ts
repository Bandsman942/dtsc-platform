import { NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { healthAppointmentSearchFields, maskHealthAppointmentSensitive } from "@/lib/health-appointment-read-state";
import { getSession } from "@/lib/auth";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { getHealthAppointmentAccess } from "@/lib/health-appointment-access";
import { healthAppointmentCreateSchema } from "@/lib/health-appointment-validators";
import { createHealthAppointment, validateHealthAppointmentReferences } from "@/lib/health-appointments";
import { prisma } from "@/lib/prisma";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";
import { listAssignableHealthStaff } from "@/lib/health-staff";

type Params = { params: Promise<{ organizationId: string }> };

export async function GET(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { organizationId } = await params;
  const access = await getHealthAppointmentAccess({ session, organizationId, action: "read" });
  if (!access) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const url = new URL(req.url);
  const q = (url.searchParams.get("q") || "").trim();
  const status = url.searchParams.get("status") || undefined;
  const priority = url.searchParams.get("priority") || undefined;
  const appointmentType = url.searchParams.get("appointmentType") || undefined;
  const professionalId = url.searchParams.get("professionalId") || undefined;
  const dateFrom = url.searchParams.get("dateFrom");
  const dateTo = url.searchParams.get("dateTo");
  // Keep the legacy 500-item default for existing callers, with explicit server pages for the registry.
  const page = Math.min(100_000, Math.max(1, Number.parseInt(url.searchParams.get("page") || "1", 10) || 1));
  const pageSize = Math.min(500, Math.max(1, Number.parseInt(url.searchParams.get("pageSize") || "500", 10) || 500));
  const where: Prisma.HealthAppointmentWhereInput = {
    organizationId,
    ...(status ? { status } : {}), ...(priority ? { priority } : {}), ...(appointmentType ? { appointmentType } : {}), ...(professionalId ? { professionalId } : {}),
    ...(dateFrom || dateTo ? { appointmentDate: { ...(dateFrom ? { gte: new Date(dateFrom) } : {}), ...(dateTo ? { lte: new Date(`${dateTo}T23:59:59.999Z`) } : {}) } } : {}),
    ...(q ? { OR: healthAppointmentSearchFields(q, access.canViewSensitive) } : {}),
  };
  const [[total, totalUnfiltered, appointments], patients, members, departments] = await Promise.all([
    prisma.$transaction([
      prisma.healthAppointment.count({ where }),
      prisma.healthAppointment.count({ where: { organizationId } }),
      prisma.healthAppointment.findMany({
        where,
        orderBy: [{ appointmentDate: "asc" }, { createdAt: "desc" }, { id: "desc" }],
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: { patient: { select: { id: true, legacyRecordId: true, patientNumber: true, fullName: true, phonePrimary: true, sex: true, birthDate: true } }, professional: { select: { id: true, name: true } }, department: { select: { id: true, labelFr: true } }, createdBy: { select: { name: true } }, updatedBy: { select: { name: true } } },
      }),
    ], { isolationLevel: "RepeatableRead" }),
    prisma.healthPatient.findMany({ where: { organizationId, status: { notIn: ["ARCHIVED", "DECEASED"] } }, orderBy: { fullName: "asc" }, select: { id: true, legacyRecordId: true, patientNumber: true, fullName: true, phonePrimary: true, sex: true, birthDate: true } }),
    listAssignableHealthStaff(organizationId, true),
    prisma.enterpriseDepartment.findMany({ where: { organizationId, isActive: true }, orderBy: { labelFr: "asc" }, select: { id: true, labelFr: true } }),
  ]);
  await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, moduleCode: "APPOINTMENTS" } });
  return NextResponse.json({ pagination: { page, pageSize, total, totalUnfiltered, pageCount: Math.max(1, Math.ceil(total / pageSize)) }, appointments: appointments.map((item) => maskHealthAppointmentSensitive(item, access.canViewSensitive)), patients, members: members.map((item) => ({ ...item.user, role: item.enterprisePosition.labelFr, availabilityStatus: item.availabilityStatus, department: item.enterpriseDepartment.labelFr, specialty: item.healthSpecialty?.labelFr || null })), departments, permissions: { canCreate: access.canCreate, canUpdate: access.canUpdate, canTransition: access.canTransition, canCancel: access.canCancel, canConvert: access.canConvert, canViewSensitive: access.canViewSensitive } }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(req: Request, { params }: Params) {
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const limited = await rateLimit(getRateLimitKey(req, `health-appointments:${session.userId}`), 100, 60 * 60 * 1000);
  if (!limited.ok) return NextResponse.json({ error: "Too many requests", message: "Trop de rendez-vous créés sur une courte période." }, { status: 429 });
  const { organizationId } = await params;
  const access = await getHealthAppointmentAccess({ session, organizationId, action: "submit" });
  if (!access?.canCreate) return NextResponse.json({ error: "Forbidden", message: "Vous n’avez pas la permission de créer un rendez-vous." }, { status: 403 });
  const parsed = healthAppointmentCreateSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "ENTERPRISE_INPUT_INVALID", message: "Vérifiez le patient, la date et le motif du rendez-vous." }, { status: 400 });
  const data = parsed.data;
  const references = await validateHealthAppointmentReferences(organizationId, data);
  if (references.error) return NextResponse.json({ error: "Invalid reference", message: references.error }, { status: 400 });
  let appointment:Awaited<ReturnType<typeof createHealthAppointment>>;
  try {
    appointment = await createHealthAppointment(organizationId, session.userId, access.canViewSensitive ? data : { ...data, internalNotes: "" });
  } catch(error) {
    if(error instanceof Error && error.message==="APPOINTMENT_TIME_CONFLICT")
      return NextResponse.json({error:"APPOINTMENT_TIME_CONFLICT",message:"Ce professionnel possède déjà un rendez-vous sur ce créneau. Sélectionnez un autre horaire."},{status:409});
    if(error instanceof Error && ["APPOINTMENT_DURATION_INVALID","APPOINTMENT_TIME_INVALID"].includes(error.message))
      return NextResponse.json({error:"APPOINTMENT_TIME_INVALID",message:"La durée ou l'horaire sélectionné est invalide."},{status:400});
    return NextResponse.json({error:"APPOINTMENT_CREATE_FAILED",message:"Enregistrement du rendez-vous impossible."},{status:409});
  }
  await writeAuditLog({ userId: session.userId, action: "HEALTH_APPOINTMENT_CREATED", entity: "HealthAppointment", entityId: appointment.id, request: req, metadata: { organizationId, appointmentNumber: appointment.appointmentNumber } });
  await writeApiLog({ request: req, statusCode: 201, userId: session.userId, startedAt, metadata: { organizationId, moduleCode: "APPOINTMENTS" } });
  return NextResponse.json({ ok: true, appointment: maskHealthAppointmentSensitive(appointment, access.canViewSensitive) }, { status: 201, headers: { "Cache-Control": "no-store" } });
}
