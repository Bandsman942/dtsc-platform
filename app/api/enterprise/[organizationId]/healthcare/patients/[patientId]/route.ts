import { NextResponse } from "next/server";
import { healthIdentityHttp } from "@/lib/health-ward-http";
import { healthAdmissionsHttp } from "@/lib/health-admission-http";
import { getSession } from "@/lib/auth";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { getHealthConsultationAccess } from "@/lib/health-consultation-access";
import { getHealthPatientAccess } from "@/lib/health-patient-access";
import { getHealthPharmacyAccess } from "@/lib/health-pharmacy-access";
import { healthPatientUpdateSchema } from "@/lib/health-patient-validators";
import { maskHealthPatientSensitive, updateHealthPatient } from "@/lib/health-patients";
import { prisma } from "@/lib/prisma";
import { safeHealthLegacyProjection } from "@/lib/health-legacy-projection";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";

type Params = { params: Promise<{ organizationId: string; patientId: string }> };

export async function GET(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { organizationId, patientId } = await params;
  const sihOperation = new URL(req.url).searchParams.get("sihOperation");
  if (sihOperation === "admissions") return healthAdmissionsHttp({ req, session, organizationId, patientId, startedAt });
  if (sihOperation === "identity") return healthIdentityHttp({ req, session, organizationId, patientId, startedAt });
  if (sihOperation !== null) return NextResponse.json({ error: "INVALID_OPERATION" }, { status: 400 });
  const access = await getHealthPatientAccess({ session, organizationId, action: "read" });
  if (!access) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const patient = await prisma.healthPatient.findFirst({
    where: { id: patientId, organizationId },
    include: {
      createdBy: { select: { name: true } }, updatedBy: { select: { name: true } },
      events: { orderBy: { createdAt: "desc" }, take: 20, include: { actor: { select: { name: true } } } },
    },
  });
  if (!patient) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const pharmacyAccess = await getHealthPharmacyAccess({ session, organizationId, action: "read" });
  const consultationAccess = await getHealthConsultationAccess({ session, organizationId, action: "read" });
  const [related, dispensations, consultations] = await Promise.all([patient.legacyRecordId ? prisma.enterpriseSectorRecord.findMany({
    where: { organizationId, sectorCode: "HEALTH_CARE", moduleCode: { in: ["APPOINTMENTS", "LABORATORY", "MEDICAL_BILLING", "MEDICAL_DOCUMENTS", "INSURANCE_COVERAGE", "QUALITY_INCIDENTS", "MEDICAL_RECORDS"] }, deletedAt: null, payloadJson: { path: ["patientRecordId"], equals: patient.legacyRecordId } },
    orderBy: { updatedAt: "desc" }, take: 60,
    select: { id: true, moduleCode: true, title: true, summary: true, status: true, updatedAt: true },
  }) : Promise.resolve([]), pharmacyAccess ? prisma.healthPharmacyDispensation.findMany({ where: { organizationId, patientId, ...(pharmacyAccess.canViewSensitive ? {} : { product: { isSensitive: false } }) }, orderBy: { dispensedAt: "desc" }, take: 20, select: { id: true, quantity: true, dispensedAt: true, billingStatus: true, product: { select: { name: true, productCode: true, unit: true } }, consultation: { select: { consultationNumber: true } }, dispensedBy: { select: { name: true } } } }) : Promise.resolve([]), consultationAccess ? prisma.healthConsultation.findMany({ where: { organizationId, patientId }, orderBy: [{ consultationDate: "desc" }, { id: "desc" }], take: 40, select: { id: true, consultationNumber: true, status: true, updatedAt: true } }) : []]);
  await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, moduleCode: "PATIENTS" } });
  return NextResponse.json({ patient: maskHealthPatientSensitive(patient, access.canViewSensitive), related: [...consultations.map(item=>({ id:item.id, moduleCode:"CONSULTATIONS", title:item.consultationNumber, summary:null, status:item.status, updatedAt:item.updatedAt })), ...related.map((item) => safeHealthLegacyProjection(item))], dispensations: dispensations.map((item) => ({ ...item, quantity: Number(item.quantity) })), permissions: { canUpdate: access.canUpdate, canArchive: access.canArchive, canViewSensitive: access.canViewSensitive } });
}

export async function PATCH(req: Request, { params }: Params) {
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const limited = await rateLimit(getRateLimitKey(req, `health-patient-update:${session.userId}`), 80, 60 * 60 * 1000);
  if (!limited.ok) return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  const { organizationId, patientId } = await params;
  const sihOperation = new URL(req.url).searchParams.get("sihOperation");
  if (sihOperation === "admissions") return healthAdmissionsHttp({ req, session, organizationId, patientId, startedAt });
  if (sihOperation !== null) return NextResponse.json({ error: "INVALID_OPERATION" }, { status: 400 });
  const access = await getHealthPatientAccess({ session, organizationId, action: "write" });
  if (!access?.canUpdate) return NextResponse.json({ error: "Forbidden", message: "Vous n’êtes pas autorisé à modifier ce patient." }, { status: 403 });
  const existing = await prisma.healthPatient.findFirst({ where: { id: patientId, organizationId } });
  if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const parsed = healthPatientUpdateSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "ENTERPRISE_INPUT_INVALID", message: "Les modifications du patient sont invalides." }, { status: 400 });
  const data = { ...parsed.data };
  if (!access.canViewSensitive) {
    // The generic patient form contains both administrative and clinical fields.
    // A managerial membership may edit the former but must never edit the latter.
    const protectedFields = ["bloodGroup","knownAllergies","importantHistory","chronicTreatments","medicalNotes"] as const;
    if (protectedFields.some((field) => typeof data[field] === "string" && Boolean(data[field]?.trim()))) {
      return NextResponse.json({error:"CLINICAL_PERMISSION_REQUIRED",message:"La modification des informations médicales nécessite une habilitation clinique active."},{status:403});
    }
    for (const field of protectedFields) delete data[field];
  }
  if (existing.status === "ARCHIVED" && data.status !== "ACTIVE") return NextResponse.json({ error: "Archived patient", message: "Réactivez d’abord le patient archivé avant de modifier ses informations." }, { status: 409 });
  if ((data.status === "DECEASED" || data.status === "ARCHIVED") && !data.actionReason) return NextResponse.json({ error: "Reason required", message: "Un motif est obligatoire pour ce changement de statut." }, { status: 400 });
  const patient = await updateHealthPatient(organizationId, patientId, session.userId, data);
  if (!patient) return NextResponse.json({ error: "Not found" }, { status: 404 });
  await writeAuditLog({ userId: session.userId, action: "HEALTH_PATIENT_UPDATED", entity: "HealthPatient", entityId: patient.id, request: req, metadata: { organizationId, fromStatus: existing.status, toStatus: patient.status } });
  await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, moduleCode: "PATIENTS" } });
  return NextResponse.json({ ok: true, patient: maskHealthPatientSensitive(patient, access.canViewSensitive) });
}
