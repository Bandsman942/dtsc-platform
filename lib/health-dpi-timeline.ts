import { prisma } from "@/lib/prisma";
import { getHealthPatientAccess } from "@/lib/health-patient-access";
import { getHealthConsultationAccess } from "@/lib/health-consultation-access";
import { getHealthLaboratoryAccess } from "@/lib/health-laboratory-access";
import { getHealthPharmacyAccess } from "@/lib/health-pharmacy-access";
import { getHealthDocumentAccess } from "@/lib/health-document-access";
import { compareDpiEntries, DPI_PAGE_SIZE, DPI_SOURCES, dpiLevels, dpiNoteVisibility, type DpiAccess, type DpiCursor, type DpiEntry, type DpiSource } from "@/lib/health-dpi-contract";
import type { SessionPayload } from "@/lib/session";

// Each source overfetches at most one bounded page. The global keyset orders
// immutable source timestamps, then source rank and ID (no cross-source copies).
function boundary<F extends string>(field: F, kind: DpiSource, cursor: DpiCursor | null) {
  if (!cursor) return {};
  const date = new Date(cursor.date);
  const rank = DPI_SOURCES.indexOf(kind) - DPI_SOURCES.indexOf(cursor.kind);
  return { OR: [
    { [field]: { lt: date } },
    ...(rank > 0 ? [{ [field]: date }] : rank === 0 ? [{ [field]: date, id: { lt: cursor.id } }] : []),
  ] };
}
const take = DPI_PAGE_SIZE + 1;
const entry = (kind: DpiSource, id: string, date: Date, rest: Omit<DpiEntry, "kind" | "id" | "date"> = {}): DpiEntry => ({ kind, id, date: date.toISOString(), ...rest });

export async function readHealthDpiTimeline(session: SessionPayload, organizationId: string, record: { id: string; patientId: string }, access: DpiAccess, filter: DpiSource | "all", cursor: DpiCursor | null) {
  if (!access.canViewSensitive || session.activeOrganizationId !== organizationId) throw new Error("FORBIDDEN");
  const args = { session, organizationId, action: "read" as const };
  const [patient, consult, lab, pharmacy, doc] = await Promise.all([
    getHealthPatientAccess(args), getHealthConsultationAccess(args), getHealthLaboratoryAccess(args),
    getHealthPharmacyAccess(args), getHealthDocumentAccess(args),
  ]);
  const sources: DpiSource[] = [
    ...(patient ? ["stay" as const] : []), ...(consult?.canViewSensitive ? ["consultation" as const] : []),
    ...(lab?.canViewSensitive ? ["laboratory" as const] : []), ...(pharmacy?.canViewSensitive ? ["pharmacy" as const] : []),
    ...(doc?.canViewSensitive ? ["document" as const] : []),
    "history", "allergy", "treatment", "alert", ...(dpiNoteVisibility(access).length ? ["note" as const] : []), "event",
  ];
  if (filter !== "all" && !sources.includes(filter)) throw new Error("FORBIDDEN");
  const enabled = (kind: DpiSource) => sources.includes(kind) && (filter === "all" || filter === kind);
  const where = { organizationId, patientId: record.patientId };
  const own = { ...where, medicalRecordId: record.id };
  const [stays, visits, labs, meds, docs, history, allergies, treatments, alerts, notes, events] = await Promise.all([
    enabled("stay") ? prisma.healthAdmission.findMany({ where: { ...where, ...boundary("admittedAt", "stay", cursor) }, select: { id: true, admittedAt: true, admissionType: true, status: true, closedAt: true }, orderBy: [{ admittedAt: "desc" }, { id: "desc" }], take }) : [],
    enabled("consultation") ? prisma.healthConsultation.findMany({ where: { ...where, ...boundary("consultationDate", "consultation", cursor) }, select: { id: true, consultationDate: true, consultationNumber: true, chiefComplaint: true, finalDiagnosis: true, status: true }, orderBy: [{ consultationDate: "desc" }, { id: "desc" }], take }) : [],
    enabled("laboratory") ? prisma.healthLabRequest.findMany({ where: { ...where, confidentialityLevel: { in: dpiLevels(access) }, AND: [{ OR: [{ medicalRecordId: null }, { medicalRecordId: record.id }] }, boundary("requestedAt", "laboratory", cursor)] }, select: { id: true, requestedAt: true, labRequestNumber: true, testLabel: true, resultText: true, status: true, validatedAt: true }, orderBy: [{ requestedAt: "desc" }, { id: "desc" }], take }) : [],
    enabled("pharmacy") ? prisma.healthPharmacyDispensation.findMany({ where: { ...where, ...boundary("dispensedAt", "pharmacy", cursor) }, select: { id: true, dispensedAt: true, quantity: true, product: { select: { name: true, productCode: true, unit: true } } }, orderBy: [{ dispensedAt: "desc" }, { id: "desc" }], take }) : [],
    enabled("document") ? prisma.healthDocument.findMany({
      where: { organizationId, status: { not: "DELETED" }, confidentialityLevel: { in: [...(doc?.canView ? ["INTERNAL_PUBLIC", "HEALTH_ADMINISTRATIVE", "MEDICAL_STANDARD"] : []), "MEDICAL_SENSITIVE", ...(doc?.canViewRestricted ? ["RESTRICTED", "HIGHLY_SENSITIVE"] : [])] }, ...(doc?.canViewRestricted ? {} : { restrictedAccess: false }),
        AND: [{ OR: [{ patientId: record.patientId, medicalRecordId: null }, { medicalRecordId: record.id, OR: [{ patientId: record.patientId }, { patientId: null }] }] }, boundary("createdAt", "document", cursor)] },
      select: { id: true, createdAt: true, documentNumber: true, title: true, status: true }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take,
    }) : [],
    enabled("history") ? prisma.healthMedicalHistoryItem.findMany({ where: { ...own, ...boundary("createdAt", "history", cursor) }, select: { id: true, createdAt: true, label: true, description: true, status: true }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take }) : [],
    enabled("allergy") ? prisma.healthAllergy.findMany({ where: { ...own, ...boundary("createdAt", "allergy", cursor) }, select: { id: true, createdAt: true, allergen: true, reaction: true, severity: true, status: true }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take }) : [],
    enabled("treatment") ? prisma.healthCurrentTreatment.findMany({ where: { ...own, ...boundary("createdAt", "treatment", cursor) }, select: { id: true, createdAt: true, medicationName: true, dosage: true, frequency: true, indication: true, status: true }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take }) : [],
    enabled("alert") ? prisma.healthMedicalAlert.findMany({ where: { ...own, ...boundary("createdAt", "alert", cursor) }, select: { id: true, createdAt: true, title: true, description: true, severity: true, status: true }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take }) : [],
    enabled("note") ? prisma.healthConfidentialNote.findMany({ where: { ...own, visibility: { in: dpiNoteVisibility(access) }, ...boundary("createdAt", "note", cursor) }, select: { id: true, createdAt: true, title: true, content: true }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take }) : [],
    enabled("event") ? prisma.healthMedicalRecordEvent.findMany({ where: { organizationId, medicalRecordId: record.id, eventType: { in: ["CREATED", "UPDATED", "ARCHIVE", "REACTIVATE", "HISTORY_CREATED", "ALLERGY_CREATED", "TREATMENT_CREATED", "ALERT_CREATED", "ITEM_ARCHIVED", "ITEM_REACTIVATED", "ITEM_RESOLVED"] }, ...boundary("createdAt", "event", cursor) }, select: { id: true, createdAt: true, eventType: true }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take }) : [],
  ]);
  const merged = [
    ...stays.map(x => entry("stay", x.id, x.admittedAt, { status: x.status, detail: x.admissionType })),
    ...visits.map(x => entry("consultation", x.id, x.consultationDate, { reference: x.consultationNumber, title: x.chiefComplaint, description: x.finalDiagnosis, status: x.status })),
    ...labs.map(x => entry("laboratory", x.id, x.requestedAt, { reference: x.labRequestNumber, title: x.testLabel, description: x.validatedAt && ["VALIDATED", "TRANSMITTED"].includes(x.status) ? x.resultText : null, status: x.status })),
    ...meds.map(x => entry("pharmacy", x.id, x.dispensedAt, { reference: x.product.productCode, title: x.product.name, description: x.quantity.toString() + " " + x.product.unit })),
    ...docs.map(x => entry("document", x.id, x.createdAt, { reference: x.documentNumber, title: x.title, status: x.status })),
    ...history.map(x => entry("history", x.id, x.createdAt, { title: x.label, description: x.description, status: x.status })),
    ...allergies.map(x => entry("allergy", x.id, x.createdAt, { title: x.allergen, description: x.reaction, status: x.status, detail: x.severity })),
    ...treatments.map(x => entry("treatment", x.id, x.createdAt, { title: x.medicationName, description: [x.dosage, x.frequency, x.indication].filter(Boolean).join(" · "), status: x.status })),
    ...alerts.map(x => entry("alert", x.id, x.createdAt, { title: x.title, description: x.description, status: x.status, detail: x.severity })),
    ...notes.map(x => entry("note", x.id, x.createdAt, { title: x.title, description: x.content })),
    ...events.map(x => entry("event", x.id, x.createdAt, { detail: x.eventType })),
  ].sort(compareDpiEntries);
  const entries = merged.slice(0, DPI_PAGE_SIZE);
  const last = entries.at(-1);
  return { entries, sources, nextCursor: merged.length > DPI_PAGE_SIZE && last ? JSON.stringify({ date: last.date, kind: last.kind, id: last.id }) : null };
}
