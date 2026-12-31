import type { Prisma } from "@prisma/client";
import type { z } from "zod";
import { effectivePharmacyBatchStatus } from "@/lib/pharmacy-batches";
import type { pharmacyPrescriptionSchema } from "@/lib/pharmacy-prescription-validators";
import { prisma } from "@/lib/prisma";

type PrescriptionInput = z.infer<typeof pharmacyPrescriptionSchema>;
type PreparedSaleLine = {
  line: {
    id: string;
    prescribedQuantity: unknown;
  };
  product: {
    id: string;
    referenceSalePrice: unknown;
    saleUnit: string;
    prescriptionRequired: boolean;
  };
  batch: {
    id: string;
    salePrice: unknown;
  };
  quantity: number;
};
const nil = <T>(value: T | "" | undefined) => value === "" || value === undefined ? null : value;

export async function validatePrescriptionReferences(organizationId: string, data: PrescriptionInput) {
  const productIds = data.lines.flatMap((line) => line.productId ? [line.productId] : []);
  const [products, pharmacist] = await Promise.all([
    prisma.pharmacyProduct.findMany({ where: { organizationId, id: { in: productIds }, status: "ACTIVE" }, select: { id: true } }),
    data.pharmacistId
      ? prisma.organizationMember.findFirst({ where: { organizationId, userId: data.pharmacistId, status: "ACTIVE", removedAt: null }, select: { id: true } })
      : null,
  ]);
  if (products.length !== new Set(productIds).size) return "Un produit sélectionné n'appartient pas à cette pharmacie.";
  if (data.pharmacistId && !pharmacist) return "Le pharmacien sélectionné n'appartient pas à cette pharmacie.";
  return null;
}

async function addPrescriptionEvent(
  transaction: Prisma.TransactionClient,
  organizationId: string,
  prescriptionId: string,
  actorId: string,
  action: string,
  notes?: string | null,
) {
  await transaction.pharmacyPrescriptionAuditEvent.create({
    data: { organizationId, prescriptionId, actorId, action, notes: notes || null },
  });
}

export async function createPharmacyPrescription(organizationId: string, userId: string, data: PrescriptionInput) {
  const count = await prisma.pharmacyPrescription.count({ where: { organizationId } });
  const prescriptionNumber = data.prescriptionNumber || `ORD-${new Date().getFullYear()}-${String(count + 1).padStart(5, "0")}`;
  return prisma.$transaction(async (transaction) => {
    const prescription = await transaction.pharmacyPrescription.create({
      data: {
        organizationId,
        prescriptionNumber,
        prescriptionType: data.prescriptionType,
        prescriptionDate: data.prescriptionDate,
        receivedAt: data.receivedAt,
        priority: data.priority,
        patientName: data.patientName,
        patientAge: data.patientAge === "" || data.patientAge === undefined ? null : Number(data.patientAge),
        patientSex: nil(data.patientSex),
        patientPhone: nil(data.patientPhone),
        patientAddress: nil(data.patientAddress),
        patientType: nil(data.patientType),
        patientNotes: nil(data.patientNotes),
        prescriberName: data.prescriberName,
        prescriberType: nil(data.prescriberType),
        prescriberIdentifier: nil(data.prescriberIdentifier),
        prescriberPhone: nil(data.prescriberPhone),
        prescriberFacility: nil(data.prescriberFacility),
        prescriberSpeciality: nil(data.prescriberSpeciality),
        prescriberAddress: nil(data.prescriberAddress),
        pharmacistId: nil(data.pharmacistId),
        notes: nil(data.notes),
        createdById: userId,
        updatedById: userId,
      },
    });
    await transaction.pharmacyPrescriptionLine.createMany({
      data: data.lines.map((line) => ({
        organizationId,
        prescriptionId: prescription.id,
        prescribedProductText: line.prescribedProductText,
        prescribedGenericName: nil(line.prescribedGenericName),
        productId: nil(line.productId),
        matchedProductId: nil(line.productId),
        dosage: nil(line.dosage),
        pharmaceuticalForm: nil(line.pharmaceuticalForm),
        prescribedQuantity: line.prescribedQuantity === "" || line.prescribedQuantity === undefined ? null : Number(line.prescribedQuantity),
        prescribedUnit: nil(line.prescribedUnit),
        frequency: nil(line.frequency),
        duration: nil(line.duration),
        administrationRoute: nil(line.administrationRoute),
        posology: nil(line.posology),
        substitutionAllowed: line.substitutionAllowed,
        matchingStatus: line.productId ? "MATCHED" : "UNMATCHED",
        notes: nil(line.notes),
      })),
    });
    await addPrescriptionEvent(transaction, organizationId, prescription.id, userId, "CREATED");
    return prescription;
  });
}

export const PHARMACY_PRESCRIPTION_VIEWS = ["all", "validation", "validated", "partial", "dispensed", "rejected", "lines", "documents", "audit"] as const;
export type PharmacyPrescriptionView = typeof PHARMACY_PRESCRIPTION_VIEWS[number];
export type PharmacyPrescriptionListOptions = { view?: string | null; query?: string | null; page?: number; pageSize?: number };

function prescriptionViewWhere(view: PharmacyPrescriptionView): Prisma.PharmacyPrescriptionWhereInput {
  if (view === "validation") return { validationStatus: { in: ["PENDING", "MISSING_INFORMATION"] } };
  if (view === "validated") return { status: "VALIDATED" };
  if (view === "partial") return { status: "PARTIALLY_DISPENSED" };
  if (view === "dispensed") return { status: "DISPENSED" };
  if (view === "rejected") return { status: "REJECTED" };
  if (view === "documents") return { documents: { some: {} } };
  return {};
}

export async function getPharmacyPrescriptionsDataset(organizationId: string, options: PharmacyPrescriptionListOptions = {}) {
  const view = PHARMACY_PRESCRIPTION_VIEWS.find((value) => value === options.view) || "all";
  const query = options.query?.trim().slice(0, 120) || "";
  const pageSize = Math.min(50, Math.max(1, Math.trunc(options.pageSize || 12)));
  const requestedPage = Math.max(1, Math.trunc(options.page || 1));
  const base = { organizationId };
  // Search and status filters run in the database, so each tab stays fast and searchable as prescriptions accumulate.
  const where: Prisma.PharmacyPrescriptionWhereInput = {
    ...base,
    ...prescriptionViewWhere(view),
    ...(query ? { OR: [
      { prescriptionNumber: { contains: query, mode: "insensitive" } },
      { patientName: { contains: query, mode: "insensitive" } },
      { prescriberName: { contains: query, mode: "insensitive" } },
      { prescriberFacility: { contains: query, mode: "insensitive" } },
      { status: { contains: query, mode: "insensitive" } },
    ] } : {}),
  };
  const now = new Date();
  const dayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const dayEnd = new Date(dayStart.getTime() + 86_400_000);
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const noDocument: Prisma.PharmacyPrescriptionWhereInput = { documents: { none: {} }, OR: [{ mainDocumentUrl: null }, { mainDocumentUrl: "" }] };
  const [total, totalUnfiltered, products, batches, members, metricCounts] = await Promise.all([
    prisma.pharmacyPrescription.count({ where }),
    prisma.pharmacyPrescription.count({ where: base }),
    prisma.pharmacyProduct.findMany({ where: { organizationId, status: "ACTIVE" }, orderBy: { name: "asc" } }),
    prisma.pharmacyBatch.findMany({ where: { organizationId, availableQuantity: { gt: 0 } }, orderBy: { expiryDate: "asc" } }),
    prisma.organizationMember.findMany({ where: { organizationId, status: "ACTIVE", removedAt: null }, select: { user: { select: { id: true, name: true } } } }),
    Promise.all([
      prisma.pharmacyPrescription.count({ where: { ...base, receivedAt: { gte: dayStart, lt: dayEnd } } }),
      prisma.pharmacyPrescription.count({ where: { ...base, receivedAt: { gte: monthStart } } }),
      prisma.pharmacyPrescription.count({ where: { ...base, validationStatus: { in: ["PENDING", "MISSING_INFORMATION"] } } }),
      prisma.pharmacyPrescription.count({ where: { ...base, validationStatus: "VALIDATED" } }),
      prisma.pharmacyPrescription.count({ where: { ...base, status: "PARTIALLY_DISPENSED" } }),
      prisma.pharmacyPrescription.count({ where: { ...base, status: "DISPENSED" } }),
      prisma.pharmacyPrescription.count({ where: { ...base, status: "REJECTED" } }),
      prisma.pharmacyPrescription.count({ where: { ...base, ...noDocument } }),
      prisma.pharmacyPrescription.count({ where: { ...base, linkedSaleId: { not: null } } }),
      prisma.pharmacyPrescriptionLine.count({ where: { organizationId, matchingStatus: "UNMATCHED" } }),
      prisma.pharmacyPrescriptionLine.count({ where: { organizationId, dispensingStatus: "NOT_DISPENSED" } }),
    ]),
  ]);
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(requestedPage, pageCount);
  const prescriptions = await prisma.pharmacyPrescription.findMany({
    where,
    orderBy: [{ receivedAt: "desc" }, { id: "desc" }],
    skip: (page - 1) * pageSize,
    take: pageSize,
    include: { lines: true, documents: true, auditEvents: { orderBy: { createdAt: "desc" }, take: 20 } },
  });
  const linkedSaleIds = prescriptions.map((item) => item.linkedSaleId).filter((id): id is string => Boolean(id));
  const sales = linkedSaleIds.length
    ? await prisma.pharmacySale.findMany({ where: { organizationId, id: { in: linkedSaleIds } }, select: { id: true, saleNumber: true, prescriptionId: true, status: true } })
    : [];
  const [receivedToday, receivedMonth, pendingValidation, validated, partial, dispensed, rejected, withoutDocument, linkedSale, unmatchedLines, undispensedLines] = metricCounts;
  const metrics = {
    receivedToday,
    receivedMonth,
    pendingValidation,
    validated,
    partial,
    dispensed,
    rejected,
    withDocument: totalUnfiltered - withoutDocument,
    withoutDocument,
    linkedSale,
    unmatchedLines,
    undispensedLines,
  };
  return {
    metrics,
    prescriptions,
    pagination: { page, pageSize, pageCount, total, totalUnfiltered, view },
    products,
    batches: batches.filter((batch) => ["ACTIVE", "NEAR_EXPIRY"].includes(effectivePharmacyBatchStatus(batch))),
    members: members.map((item) => item.user),
    sales,
  };
}

export async function createSaleFromPrescription(organizationId: string, prescriptionId: string, userId: string) {
  return prisma.$transaction(async (transaction) => {
    const prescription = await transaction.pharmacyPrescription.findFirst({
      where: { id: prescriptionId, organizationId },
      include: { lines: true },
    });
    if (!prescription) throw new Error("PRESCRIPTION_NOT_FOUND");
    if (prescription.validationStatus !== "VALIDATED" || prescription.status === "REJECTED") throw new Error("PRESCRIPTION_NOT_VALIDATED");
    const existingSale = await transaction.pharmacySale.findFirst({ where: { organizationId, prescriptionId, status: { notIn: ["CANCELLED", "REJECTED"] } } });
    if (existingSale) throw new Error("PRESCRIPTION_SALE_EXISTS");
    const matchedLines = prescription.lines.filter((line) => line.matchingStatus !== "UNAVAILABLE" && (line.substituteProductId || line.matchedProductId || line.productId));
    if (!matchedLines.length) throw new Error("NO_MATCHED_LINES");
    const preparedLines: PreparedSaleLine[] = [];
    for (const line of matchedLines) {
      const productId = line.substituteProductId || line.matchedProductId || line.productId;
      if (!productId) continue;
      const batchCandidates = await transaction.pharmacyBatch.findMany({ where: { organizationId, productId, availableQuantity: { gt: 0 } }, orderBy: { expiryDate: "asc" } });
      const batch = batchCandidates.find((item) => ["ACTIVE", "NEAR_EXPIRY"].includes(effectivePharmacyBatchStatus(item)));
      const product = await transaction.pharmacyProduct.findFirst({ where: { id: productId, organizationId, status: "ACTIVE" } });
      if (!batch || !product) continue;
      const quantity = Math.min(Number(line.prescribedQuantity || 1), Number(batch.availableQuantity));
      preparedLines.push({ line, product, batch, quantity });
    }
    if (!preparedLines.length) throw new Error("NO_SELLABLE_PRODUCTS");
    const count = await transaction.pharmacySale.count({ where: { organizationId } });
    const sale = await transaction.pharmacySale.create({
      data: {
        organizationId,
        saleNumber: `VTE-${new Date().getFullYear()}-${String(count + 1).padStart(5, "0")}`,
        saleType: "PRESCRIPTION",
        customerName: prescription.patientName,
        customerPhone: prescription.patientPhone,
        customerType: prescription.patientType,
        prescriptionId: prescription.id,
        prescriberName: prescription.prescriberName,
        cashierId: userId,
        saleDate: new Date(),
        subtotal: 0,
        totalAmount: 0,
        paidAmount: 0,
        remainingAmount: 0,
        validationRequired: true,
        pharmacistValidationStatus: "PENDING",
        status: "DRAFT",
        stockImpactApplied: false,
        notes: `Vente générée depuis ${prescription.prescriptionNumber}`,
        createdById: userId,
        updatedById: userId,
      },
    });
    let subtotal = 0;
    for (const item of preparedLines) {
      const unitPrice = Number(item.product.referenceSalePrice || item.batch.salePrice || 0);
      const totalLine = item.quantity * unitPrice;
      subtotal += totalLine;
      await transaction.pharmacySaleLine.create({
        data: {
          organizationId,
          saleId: sale.id,
          productId: item.product.id,
          batchId: item.batch.id,
          quantity: item.quantity,
          unit: item.product.saleUnit,
          unitPrice,
          totalLine,
          lineStatus: "DRAFT",
          requiresPrescription: item.product.prescriptionRequired,
          requiresPharmacistValidation: true,
        },
      });
    }
    await transaction.pharmacySale.update({ where: { id: sale.id }, data: { subtotal, totalAmount: subtotal, remainingAmount: subtotal } });
    await transaction.pharmacyPrescription.update({ where: { id: prescription.id }, data: { linkedSaleId: sale.id, updatedById: userId } });
    await addPrescriptionEvent(transaction, organizationId, prescription.id, userId, "SALE_CREATED", sale.id);
    return sale;
  });
}
