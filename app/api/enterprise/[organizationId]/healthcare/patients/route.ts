import { NextResponse } from "next/server";
import { healthWardHttp } from "@/lib/health-ward-http";
import type { Prisma } from "@prisma/client";
import { getSession } from "@/lib/auth";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { getHealthPatientAccess } from "@/lib/health-patient-access";
import { healthPatientCreateSchema } from "@/lib/health-patient-validators";
import { createHealthPatient, maskHealthPatientSensitive } from "@/lib/health-patients";
import { prisma } from "@/lib/prisma";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";

type Params = { params: Promise<{ organizationId: string }> };

export async function GET(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { organizationId } = await params;
  const sihOperation = new URL(req.url).searchParams.get("sihOperation");
  if (sihOperation === "ward") return healthWardHttp({ req, session, organizationId, startedAt });
  if (sihOperation !== null) return NextResponse.json({ error: "INVALID_OPERATION" }, { status: 400 });
  const access = await getHealthPatientAccess({ session, organizationId, action: "read" });
  if (!access) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const url = new URL(req.url);
  const admissionFilter = url.searchParams.get("admission");
  const withAdmissions = url.searchParams.get("withAdmissions") === "true";
  if (admissionFilter !== null && (!withAdmissions || !["OPEN", "NONE"].includes(admissionFilter))) return NextResponse.json({ error: "INVALID_ADMISSION_FILTER" }, { status: 400 });
  if (withAdmissions && session.activeOrganizationId !== organizationId) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const q = (url.searchParams.get("q") || "").trim();
  const sex = url.searchParams.get("sex") || undefined;
  const status = url.searchParams.get("status") || undefined;
  const createdFrom = url.searchParams.get("createdFrom");
  const createdTo = url.searchParams.get("createdTo");
  // Keep legacy unpaged consumers compatible while letting the patient registry request true server pages.
  const page = Math.min(100_000, Math.max(1, Number.parseInt(url.searchParams.get("page") || "1", 10) || 1));
  const pageSize = Math.min(300, Math.max(1, Number.parseInt(url.searchParams.get("pageSize") || "300", 10) || 300));
  const where: Prisma.HealthPatientWhereInput = {
      organizationId,
      ...(sex ? { sex } : {}),
      ...(status ? { status } : {}),
      ...(admissionFilter === "OPEN" ? { admissions: { some: { organizationId, status: "OPEN" } } } : {}),
      ...(admissionFilter === "NONE" ? { admissions: { none: { organizationId, status: "OPEN" } } } : {}),
      ...(createdFrom || createdTo ? { createdAt: { ...(createdFrom ? { gte: new Date(createdFrom) } : {}), ...(createdTo ? { lte: new Date(`${createdTo}T23:59:59.999Z`) } : {}) } } : {}),
      ...(q ? { OR: [{ fullName: { contains: q, mode: "insensitive" } }, { phonePrimary: { contains: q, mode: "insensitive" } }, { patientNumber: { contains: q, mode: "insensitive" } }] } : {}),
  };
  const [total, totalUnfiltered, patients] = await Promise.all([
    prisma.healthPatient.count({ where }),
    prisma.healthPatient.count({ where: { organizationId } }),
    prisma.healthPatient.findMany({
    where,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    skip: (page - 1) * pageSize,
    take: pageSize,
    include: { createdBy: { select: { name: true } }, updatedBy: { select: { name: true } } },
    }),
  ]);
  // Opt-in keeps the existing response contract and other patient consumers unchanged.
  const activeAdmissions = withAdmissions && patients.length ? await prisma.healthAdmission.findMany({
    where: { organizationId, patientId: { in: patients.map((patient) => patient.id) }, status: "OPEN" },
    select: { patientId: true, admissionType: true, admittedAt: true },
  }) : [];
  const admissionByPatient = new Map(activeAdmissions.map(({ patientId, ...admission }) => [patientId, admission]));
  const legacyIds = patients.flatMap((patient) => patient.legacyRecordId ? [patient.legacyRecordId] : []);
  const consultations = legacyIds.length ? await prisma.enterpriseSectorRecord.findMany({
    where: { organizationId, sectorCode: "HEALTH_CARE", moduleCode: "CONSULTATIONS", deletedAt: null, OR: legacyIds.map((legacyId) => ({ payloadJson: { path: ["patientRecordId"], equals: legacyId } })) },
    orderBy: { updatedAt: "desc" },
    select: { id: true, title: false, status: true, updatedAt: true, payloadJson: true },
  }).catch(() => []) : [];
  const lastConsultationByPatient = new Map<string, { id: string; title: string; status: string; updatedAt: Date }>();
  for (const consultation of consultations) {
    const payload = consultation.payloadJson && typeof consultation.payloadJson === "object" && !Array.isArray(consultation.payloadJson) ? consultation.payloadJson : {};
    const patientRecordId = typeof payload.patientRecordId === "string" ? payload.patientRecordId : null;
    if (patientRecordId && !lastConsultationByPatient.has(patientRecordId)) lastConsultationByPatient.set(patientRecordId, { id: consultation.id, title: "Consultation", status: consultation.status, updatedAt: consultation.updatedAt });
  }
  await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, moduleCode: "PATIENTS" } });
  return NextResponse.json({
    permissions: { canCreate: access.canCreate, canUpdate: access.canUpdate, canArchive: access.canArchive, canViewSensitive: access.canViewSensitive },
    pagination: { page, pageSize, total, totalUnfiltered, pageCount: Math.max(1, Math.ceil(total / pageSize)) },
    patients: patients.map((patient) => maskHealthPatientSensitive({ ...patient, ...(withAdmissions ? { activeAdmission: admissionByPatient.get(patient.id) || null } : {}), lastConsultation: patient.legacyRecordId ? lastConsultationByPatient.get(patient.legacyRecordId) || null : null }, access.canViewSensitive)),
  }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(req: Request, { params }: Params) {
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const limited = await rateLimit(getRateLimitKey(req, `health-patients:${session.userId}`), 80, 60 * 60 * 1000);
  if (!limited.ok) return NextResponse.json({ error: "Too many requests", message: "Trop d’enregistrements patients sur une courte période." }, { status: 429 });
  const { organizationId } = await params;
  const sihOperation = new URL(req.url).searchParams.get("sihOperation");
  if (sihOperation === "ward") return healthWardHttp({ req, session, organizationId, startedAt });
  if (sihOperation !== null) return NextResponse.json({ error: "INVALID_OPERATION" }, { status: 400 });
  const access = await getHealthPatientAccess({ session, organizationId, action: "submit" });
  if (!access?.canCreate) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const parsed = healthPatientCreateSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "ENTERPRISE_INPUT_INVALID", message: "Vérifiez les informations obligatoires du patient." }, { status: 400 });
  const data = parsed.data;
  if (data.status === "ARCHIVED" || data.status === "DECEASED") {
    return NextResponse.json({ error: "Invalid initial status", message: "Un nouveau patient doit être enregistré actif ou inactif." }, { status: 400 });
  }
  const duplicate = await prisma.healthPatient.findFirst({ where: { organizationId, fullName: { equals: data.fullName, mode: "insensitive" }, phonePrimary: data.phonePrimary, status: { not: "ARCHIVED" } }, select: { id: true } });
  if (duplicate) return NextResponse.json({ error: "Duplicate patient", message: "Un patient actif avec ce nom et ce téléphone existe déjà." }, { status: 409 });
  const patient = await createHealthPatient(organizationId, session.userId, access.canViewSensitive ? data : { ...data, bloodGroup: "", knownAllergies: "", importantHistory: "", chronicTreatments: "", medicalNotes: "" });
  await writeAuditLog({ userId: session.userId, action: "HEALTH_PATIENT_CREATED", entity: "HealthPatient", entityId: patient.id, request: req, metadata: { organizationId, patientNumber: patient.patientNumber } });
  await writeApiLog({ request: req, statusCode: 201, userId: session.userId, startedAt, metadata: { organizationId, moduleCode: "PATIENTS" } });
  return NextResponse.json({ ok: true, patient: maskHealthPatientSensitive(patient, access.canViewSensitive) }, { status: 201 });
}
