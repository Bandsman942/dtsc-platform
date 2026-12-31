import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { getHealthConsultationAccess } from "@/lib/health-consultation-access";
import { getHealthMedicalRecordAccess } from "@/lib/health-medical-record-access";
import { dpiLevels } from "@/lib/health-dpi-contract";
import { getHealthLaboratoryAccess } from "@/lib/health-laboratory-access";
import { getHealthPharmacyAccess } from "@/lib/health-pharmacy-access";
import { healthConsultationUpdateSchema } from "@/lib/health-consultation-validators";
import { maskHealthConsultationSensitive, updateHealthConsultation } from "@/lib/health-consultations";
import { prisma } from "@/lib/prisma";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";

type Params = { params: Promise<{ organizationId: string; consultationId: string }> };

export async function GET(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { organizationId, consultationId } = await params;
  const access = await getHealthConsultationAccess({ session, organizationId, action: "read" });
  if (!access) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const [labAccess, pharmacyAccess, dpiAccess, write] = await Promise.all([getHealthLaboratoryAccess({ session, organizationId, action: "read" }), getHealthPharmacyAccess({ session, organizationId, action: "read" }), getHealthMedicalRecordAccess({ session, organizationId, action: "read" }), getHealthConsultationAccess({ session, organizationId, action: "write" })]);
  const clinical = access.canViewSensitive;
  const labLevels = Array.from(new Set(["MEDICAL_STANDARD", ...(dpiAccess ? dpiLevels(dpiAccess) : [])]));
  const consultation = await prisma.healthConsultation.findFirst({ where: { id: consultationId, organizationId }, select: { id: true, consultationNumber: true, patientId: true, appointmentId: true, professionalId: true, departmentId: true, consultationDate: true, consultationType: true, priority: true, status: true, createdAt: true, updatedAt: true, closedAt: true, reopenedAt: true, cancelledAt: true,
    chiefComplaint: clinical, reason: clinical, historyOfPresentIllness: clinical, symptoms: clinical, symptomDuration: clinical, aggravatingFactors: clinical, relievingFactors: clinical, relevantHistory: clinical, temperature: clinical, systolicBp: clinical, diastolicBp: clinical, heartRate: clinical, respiratoryRate: clinical, oxygenSaturation: clinical, weight: clinical, height: clinical, bmi: clinical, capillaryGlucose: clinical, painScore: clinical, vitalsNotes: clinical, generalCondition: clinical, cardiovascularExam: clinical, respiratoryExam: clinical, abdominalExam: clinical, neurologicalExam: clinical, entExam: clinical, dermatologicalExam: clinical, musculoskeletalExam: clinical, otherExamNotes: clinical, clinicalConclusion: clinical, provisionalDiagnosis: clinical, finalDiagnosis: clinical, differentialDiagnoses: clinical, diagnosisCertainty: clinical, diagnosisCode: clinical, diagnosisNotes: clinical, managementPlan: clinical, treatmentPlan: clinical, prescriptionText: clinical, requestedTests: clinical, referralNotes: clinical, hospitalizationRecommended: clinical, sickLeaveRecommended: clinical, followUpRecommended: clinical, followUpDate: clinical, patientAdvice: clinical, warningSigns: clinical, lifestyleRecommendations: clinical, returnInstructions: clinical, reopenReason: clinical, cancellationReason: clinical,
    patient: { select: { id: true, patientNumber: true, fullName: true, phonePrimary: true, sex: true, birthDate: true, knownAllergies: access.canViewSensitive, chronicTreatments: access.canViewSensitive } },
    appointment: { select: { id: true, appointmentNumber: true, appointmentDate: true } }, professional: { select: { id: true, name: true } }, department: { select: { id: true, labelFr: true } },
    createdBy: { select: { name: true } }, updatedBy: { select: { name: true } }, closedBy: { select: { name: true } }, reopenedBy: { select: { name: true } }, cancelledBy: { select: { name: true } },
    events: clinical ? { where: { organizationId }, orderBy: { createdAt: "desc" }, take: 40, include: { actor: { select: { name: true } } } } : false,
    labRequests: clinical && labAccess?.canViewSensitive ? { where: { organizationId, confidentialityLevel: { in: labLevels } }, take: 40, orderBy: { requestedAt: "desc" }, select: { id: true, labRequestNumber: true, testLabel: true, status: true, priority: true, requestedAt: true, abnormalityLevel: true, resultText: access.canViewSensitive, validatedAt: true } } : false,
  } });
  if (!consultation) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const labRequests = consultation.labRequests?.map(item => {
    const validated = item.validatedAt && ["VALIDATED", "TRANSMITTED"].includes(item.status);
    return { ...item, resultText: validated ? item.resultText : null, abnormalityLevel: validated ? item.abnormalityLevel : null };
  });
  const pharmacyDispensations = clinical && pharmacyAccess ? await prisma.healthPharmacyDispensation.findMany({ where: { organizationId, consultationId, ...(pharmacyAccess.canViewSensitive ? {} : { product: { isSensitive: false } }) }, orderBy: { dispensedAt: "desc" }, take: 30, select: { id: true, quantity: true, dispensedAt: true, billingStatus: true, product: { select: { name: true, productCode: true, unit: true } }, dispensedBy: { select: { name: true } } } }) : [];
  await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, moduleCode: "CONSULTATIONS" } });
  return NextResponse.json({ consultation: { ...maskHealthConsultationSensitive({ ...consultation, labRequests }, access.canViewSensitive), pharmacyDispensations: pharmacyDispensations.map((item) => ({ ...item, quantity: Number(item.quantity) })) }, permissions: { canUpdate: Boolean(write?.canUpdate), canClose: Boolean(write?.canClose), canReopen: Boolean(write?.canReopen), canCancel: Boolean(write?.canCancel), canViewSensitive: access.canViewSensitive }, canOpenDpi: Boolean(dpiAccess) }, { headers: { "Cache-Control": "no-store, private" } });
}

export async function PATCH(req: Request, { params }: Params) {
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const limited = await rateLimit(getRateLimitKey(req, `health-consultation-update:${session.userId}`), 100, 60 * 60 * 1000);
  if (!limited.ok) return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  const { organizationId, consultationId } = await params;
  const access = await getHealthConsultationAccess({ session, organizationId, action: "write" });
  if (!access?.canUpdate || !access.canViewSensitive) return NextResponse.json({ error: "Forbidden", message: "Vous n’avez pas la permission de modifier cette consultation." }, { status: 403 });
  const parsed = healthConsultationUpdateSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "ENTERPRISE_INPUT_INVALID", message: "Les modifications de la consultation sont invalides." }, { status: 400 });
  try {
    const { expectedUpdatedAt, ...changes } = parsed.data;
    const consultation = await updateHealthConsultation(organizationId, consultationId, session.userId, changes, expectedUpdatedAt);
    if (!consultation) return NextResponse.json({ error: "Not found" }, { status: 404 });
    await writeAuditLog({ userId: session.userId, action: "HEALTH_CONSULTATION_UPDATED", entity: "HealthConsultation", entityId: consultation.id, request: req, metadata: { organizationId } });
    await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, moduleCode: "CONSULTATIONS" } });
    return NextResponse.json({ ok: true, consultation }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    const code = error instanceof Error && /^[A-Z][A-Z0-9_]+$/.test(error.message) ? error.message : "UPDATE_FAILED";
    const errors = ["STALE_CONSULTATION", "CONSULTATION_LOCKED", "IMMUTABLE_REFERENCE", "INVALID_REFERENCE", "CONSULTATION_NOT_FOUND"];
    return NextResponse.json({ error: errors.includes(code) ? code : "UPDATE_FAILED" }, { status: code === "CONSULTATION_NOT_FOUND" ? 404 : 409 });
  }
}
