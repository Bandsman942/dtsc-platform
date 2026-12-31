import { hasRequiredPharmacistValidation } from "@/lib/pharmacy-validation-contract";
import type { z } from "zod";
import { Prisma } from "@prisma/client";
import { money } from "@/lib/enterprise/accounting/helpers";
import { calculateSectorSourceTax } from "@/lib/enterprise/sector-convergence/sector-line-fiscal";
import { enterpriseBusinessCalendarWindows, formatEnterpriseBusinessDate, getEnterpriseBusinessContext } from "@/lib/enterprise/business-context";
import { effectivePharmacyBatchStatus } from "@/lib/pharmacy-batches";
import { convertPharmacyMoneyToBase } from "@/lib/pharmacy-currencies";
import { resolvePharmacyAmountKpi } from "@/lib/pharmacy-kpi-currency";
import type { pharmacySaleSchema } from "@/lib/pharmacy-sale-validators";
import { generatePharmacyEntityNumber, getEffectivePharmacySettings } from "@/lib/pharmacy-settings";
import { prisma } from "@/lib/prisma";
type SaleInput = z.infer<typeof pharmacySaleSchema>;
const nil = <T>(value: T | "" | undefined) => value === "" || value === undefined ? null : value;
const roundMoney = (value: number) => Math.round(value * 100) / 100;
export async function validateSaleReferences(organizationId: string, data: SaleInput) {
  const settings = (await getEffectivePharmacySettings(organizationId)).sections; const salesSettings = settings.sales; const prescriptionSettings = settings.prescriptions; const stockSettings = settings["stock-inventory"]; const expirySettings = settings["expiry-fefo"];
  const [cashier, department, products, batches, prescription] = await Promise.all([
    prisma.organizationMember.findFirst({ where: { organizationId, userId: data.cashierId, status: "ACTIVE", removedAt: null }, select: { id: true } }),
    data.departmentId ? prisma.enterpriseDepartment.findFirst({ where: { id: data.departmentId, organizationId, isActive: true }, select: { id: true } }) : null,
    prisma.pharmacyProduct.findMany({ where: { organizationId, id: { in: data.lines.map((line) => line.productId) }, status: "ACTIVE" } }),
    prisma.pharmacyBatch.findMany({ where: { organizationId, id: { in: data.lines.map((line) => line.batchId) } } }),
    data.prescriptionId ? prisma.pharmacyPrescription.findFirst({ where: { id: data.prescriptionId, organizationId, status: { notIn: ["REJECTED", "ARCHIVED", "CANCELLED"] } }, select: { id: true } }) : null,
  ]);
  if (!cashier) return "Le caissier n'appartient pas à cette pharmacie.";
  if (data.departmentId && !department) return "Le département n'appartient pas à cette pharmacie.";
  if (data.prescriptionId && !prescription) return "L'ordonnance n'appartient pas à cette pharmacie.";
  if (!salesSettings.allowAnonymousSales && !data.customerName?.trim()) return "Le client est obligatoire selon les paramètres pharmacie.";
  const productMap = new Map(products.map((item) => [item.id, item]));
  const batchMap = new Map(batches.map((item) => [item.id, item]));
  for (const line of data.lines) {
    const product = productMap.get(line.productId); const batch = batchMap.get(line.batchId);
    if (!product) return "Un produit n'appartient pas à cette pharmacie.";
    if (!batch || batch.productId !== line.productId) return "Un lot ne correspond pas au produit ou à cette pharmacie.";
    const batchStatus = effectivePharmacyBatchStatus({ ...batch, expiryAlertDays: Number(expirySettings.nearExpiryThresholdDays) });
    if ((batchStatus === "EXPIRED" && expirySettings.blockExpiredBatchSale) || (batchStatus === "RECALLED" && expirySettings.blockRecalledBatchSale) || (batchStatus === "QUARANTINED" && expirySettings.blockQuarantinedBatchSale) || (batchStatus === "BLOCKED" && expirySettings.blockBlockedBatchSale) || batchStatus === "CANCELLED") return "Un lot sélectionné n'est pas vendable selon les paramètres pharmacie.";
    if (Number(batch.availableQuantity) < line.quantity && (!stockSettings.allowNegativeStock || stockSettings.blockSaleWhenStockUnavailable)) return "La quantité demandée dépasse le stock disponible.";
    if (product.maxQuantityPerSale !== null && line.quantity > Number(product.maxQuantityPerSale)) return "La quantité dépasse la limite autorisée par vente.";
    if ((!salesSettings.allowPriceEditAtSale || !product.priceEditableAtSale) && product.referenceSalePrice !== null && line.unitPrice !== Number(product.referenceSalePrice)) return "Le prix de ce produit ne peut pas être modifié.";
    if ((!salesSettings.allowDiscountAtSale || !product.discountAllowed) && line.lineDiscount > 0) return "Les remises ne sont pas autorisées pour ce produit.";
    if (line.lineDiscount > Number(salesSettings.maxLineDiscountRate)) return "La remise de ligne dépasse le plafond pharmacie.";
    if (product.maxDiscountRate !== null && line.lineDiscount > Number(product.maxDiscountRate)) return "La remise dépasse la limite autorisée.";
    if (product.prescriptionRequired && prescriptionSettings.requirePrescriptionForPrescriptionProducts && !data.prescriptionId && !prescriptionSettings.allowSaleWithoutPrescriptionWithPharmacistValidation) return "Une ordonnance est obligatoire pour un produit du panier.";
  }
  if (data.globalDiscount > Number(salesSettings.maxGlobalDiscountRate)) return "La remise globale dépasse le plafond pharmacie.";
  if (expirySettings.enforceFefoSale) for (const line of data.lines) { const first = await prisma.pharmacyBatch.findFirst({ where: { organizationId, productId: line.productId, availableQuantity: { gt: 0 }, expiryDate: { gt: new Date() }, recall: false, quarantine: false, status: { in: ["ACTIVE", "NEAR_EXPIRY"] } }, orderBy: [{ expiryDate: "asc" }, { id: "asc" }], select: { id: true } }); if (first && first.id !== line.batchId) return "La règle FEFO impose de sélectionner le lot vendable qui expire le plus tôt."; }
  return null;
}
export async function createSale(organizationId: string, userId: string, data: SaleInput) {
  const products = await prisma.pharmacyProduct.findMany({ where: { organizationId, id: { in: data.lines.map((line) => line.productId) } } });
  const productMap = new Map(products.map((item) => [item.id, item]));
  const lines = data.lines.map((line) => { const product = productMap.get(line.productId)!; const totalLine = roundMoney(line.quantity * line.unitPrice * (1 - line.lineDiscount / 100)); return { ...line, totalLine, requiresPrescription: product.prescriptionRequired, requiresPharmacistValidation: product.pharmacistValidationRequired || product.controlledProduct || (product.prescriptionRequired && !data.prescriptionId) }; });
  const subtotal = roundMoney(lines.reduce((sum, line) => sum + line.totalLine, 0));
  const sourceTax = await calculateSectorSourceTax({organizationId,effectiveAt:data.saleDate,netAmounts:lines.map(line=>money(line.totalLine)),globalDiscountAmount:money(new Prisma.Decimal(subtotal).times(data.globalDiscount).div(100)),lines,declaredTaxAmount:data.taxAmount});
  const totalAmount = roundMoney(subtotal * (1 - data.globalDiscount / 100) + sourceTax.total.toNumber()); const validationRequired = lines.some((line) => line.requiresPharmacistValidation);
  const subtotalConversion = await convertPharmacyMoneyToBase(organizationId, subtotal, data.currency);
  const totalConversion = await convertPharmacyMoneyToBase(organizationId, totalAmount, data.currency);
  const paidConversion = await convertPharmacyMoneyToBase(organizationId, 0, data.currency);
  const saleNumber = data.saleNumber || await generatePharmacyEntityNumber(organizationId, "SALE");
  return prisma.$transaction(async (tx) => { const sale = await tx.pharmacySale.create({ data: { organizationId, saleNumber, saleType: data.saleType, customerName: nil(data.customerName), customerPhone: nil(data.customerPhone), customerType: nil(data.customerType), prescriptionId: nil(data.prescriptionId), prescriberName: nil(data.prescriberName), cashierId: data.cashierId, departmentId: nil(data.departmentId), saleDate: data.saleDate, subtotal, globalDiscount: data.globalDiscount, taxAmount: sourceTax.total, totalAmount, paidAmount: 0, remainingAmount: totalAmount, currency: totalConversion.currency, baseCurrency: totalConversion.baseCurrency, exchangeRateToBase: totalConversion.exchangeRateToBase, subtotalBase: subtotalConversion.baseAmount, totalAmountBase: totalConversion.baseAmount, paidAmountBase: paidConversion.baseAmount, remainingAmountBase: totalConversion.baseAmount, paymentMethod: null, paymentReference: null, paymentStatus: "UNPAID", validationRequired, pharmacistValidationStatus: validationRequired ? "PENDING" : "NOT_REQUIRED", status: validationRequired ? "PHARMACIST_VALIDATION" : "DRAFT", notes: nil(data.notes), createdById: userId, updatedById: userId } }); await tx.pharmacySaleLine.createMany({ data: lines.map((line,index) => ({ organizationId, saleId: sale.id, ...sourceTax.lines[index], productId: line.productId, batchId: line.batchId, quantity: line.quantity, unit: line.unit, unitPrice: line.unitPrice, lineDiscount: line.lineDiscount, totalLine: line.totalLine, requiresPrescription: line.requiresPrescription, requiresPharmacistValidation: line.requiresPharmacistValidation, lineStatus: line.requiresPharmacistValidation ? "PENDING_VALIDATION" : "VALID", notes: nil(line.notes) })) }); return sale; });
}
export async function applySaleStockImpact(organizationId: string, saleId: string, userId: string) { const settings = (await getEffectivePharmacySettings(organizationId, userId)).sections; return prisma.$transaction(async (tx) => { const sale = await tx.pharmacySale.findFirst({ where: { id: saleId, organizationId }, include: { lines: true } }); if (!sale) throw new Error("SALE_NOT_FOUND"); if (sale.stockImpactApplied) return sale; if (!hasRequiredPharmacistValidation(sale.validationRequired, sale.pharmacistValidationStatus)) throw new Error("PHARMACIST_VALIDATION_REQUIRED"); for (const line of sale.lines) { const batch = await tx.pharmacyBatch.findFirst({ where: { id: line.batchId, organizationId, productId: line.productId } }); if (!batch) throw new Error("BATCH_NOT_SELLABLE"); const batchStatus = effectivePharmacyBatchStatus({ ...batch, expiryAlertDays: Number(settings["expiry-fefo"].nearExpiryThresholdDays) }); if ((batchStatus === "EXPIRED" && settings["expiry-fefo"].blockExpiredBatchSale) || (batchStatus === "RECALLED" && settings["expiry-fefo"].blockRecalledBatchSale) || (batchStatus === "QUARANTINED" && settings["expiry-fefo"].blockQuarantinedBatchSale) || (batchStatus === "BLOCKED" && settings["expiry-fefo"].blockBlockedBatchSale)) throw new Error("BATCH_NOT_SELLABLE"); const before = Number(batch.availableQuantity); const quantity = Number(line.quantity); if (before < quantity && (!settings["stock-inventory"].allowNegativeStock || settings["stock-inventory"].blockSaleWhenStockUnavailable)) throw new Error("INSUFFICIENT_STOCK"); await tx.pharmacyBatch.update({ where: { id: batch.id }, data: { availableQuantity: before - quantity, status: before - quantity === 0 ? "DEPLETED" : batch.status, updatedById: userId } }); await tx.pharmacyStockMovement.create({ data: { organizationId, productId: line.productId, batchId: line.batchId, movementType: "SALE", direction: "OUT", quantity, quantityBefore: before, quantityAfter: before - quantity, reason: `Vente ${sale.saleNumber}`, relatedEntityType: "PharmacySale", relatedEntityId: sale.id, createdById: userId } }); } return tx.pharmacySale.update({ where: { id: sale.id }, data: { stockImpactApplied: true, status: Number(sale.paidAmount) >= Number(sale.totalAmount) ? "PAID" : "VALIDATED", updatedById: userId } }); }); }
export async function reverseSaleStockImpact(organizationId: string, saleId: string, userId: string, reason: string) { return prisma.$transaction(async (tx) => { const sale = await tx.pharmacySale.findFirst({ where: { id: saleId, organizationId }, include: { lines: true } }); if (!sale) throw new Error("SALE_NOT_FOUND"); if (sale.stockImpactApplied) for (const line of sale.lines) { const batch = await tx.pharmacyBatch.findFirst({ where: { id: line.batchId, organizationId } }); if (!batch) throw new Error("BATCH_NOT_FOUND"); const before = Number(batch.availableQuantity); const quantity = Number(line.quantity); await tx.pharmacyBatch.update({ where: { id: batch.id }, data: { availableQuantity: before + quantity, status: batch.status === "DEPLETED" ? "ACTIVE" : batch.status, updatedById: userId } }); await tx.pharmacyStockMovement.create({ data: { organizationId, productId: line.productId, batchId: line.batchId, movementType: "SALE_CANCELLATION", direction: "IN", quantity, quantityBefore: before, quantityAfter: before + quantity, reason, relatedEntityType: "PharmacySale", relatedEntityId: sale.id, createdById: userId } }); } return tx.pharmacySale.update({ where: { id: sale.id }, data: { stockImpactApplied: false, status: "CANCELLED", cancellationReason: reason, cancelledById: userId, cancelledAt: new Date(), updatedById: userId } }); }); }
type PharmacySalesView = "dashboard" | "today" | "history" | "lines" | "validation" | "refunds" | "exceptional" | "receipts" | "anomalies" | "movements";
type PharmacySalesQuery = { page: number; pageSize: number; query: string; view: PharmacySalesView };

export async function getSalesDataset(organizationId: string, params: PharmacySalesQuery) {
  const [settings, businessContext] = await Promise.all([
    getEffectivePharmacySettings(organizationId),
    getEnterpriseBusinessContext(prisma, organizationId),
  ]);
  const currency = String(settings.sections.general.currency || "");
  const businessCalendar = enterpriseBusinessCalendarWindows(new Date(), businessContext.timezone);
  // Today in the organization's timezone, so a sale entered after midnight in Kinshasa is not dated the day before.
  const businessDate = formatEnterpriseBusinessDate(new Date(), businessContext.timezone);
  const currencyRates = await prisma.pharmacyCurrencyRate.findMany({ where: { organizationId, active: true }, orderBy: [{ isBase: "desc" }, { code: "asc" }], select: { code: true, label: true } });
  const todayFilter = businessCalendar.day;
  const monthFilter = businessCalendar.month;
  const viewFilter: Prisma.PharmacySaleWhereInput =
    params.view === "today" ? { saleDate: todayFilter } :
    params.view === "validation" ? { pharmacistValidationStatus: "PENDING" } :
    params.view === "refunds" ? { status: { in: ["CANCELLED", "REFUNDED"] } } :
    params.view === "exceptional" ? { saleType: "EXCEPTIONAL_EXIT" } :
    params.view === "receipts" ? { receiptGenerated: true } :
    params.view === "anomalies" ? { anomalies: { some: {} } } : {};
  const queryFilter: Prisma.PharmacySaleWhereInput = params.query ? {
    OR: [
      { saleNumber: { contains: params.query, mode: "insensitive" } },
      { customerName: { contains: params.query, mode: "insensitive" } },
      { paymentStatus: { contains: params.query, mode: "insensitive" } },
      { status: { contains: params.query, mode: "insensitive" } },
    ],
  } : {};
  const where: Prisma.PharmacySaleWhereInput = { organizationId, ...viewFilter, ...queryFilter };
  const base = { organizationId };
  const [
    sales, total, totalUnfiltered, members, departments, movements,
    todayStats, monthStats, todayInvalidSnapshots, monthInvalidSnapshots,
    paid, partial, cancelled, refunds, pendingValidation, linkedPrescriptions, anomalies, stockImpacted,
  ] = await Promise.all([
    prisma.pharmacySale.findMany({ where, orderBy: [{ saleDate: "desc" }, { id: "desc" }], skip: (params.page - 1) * params.pageSize, take: params.pageSize, include: { lines: true, refunds: true, anomalies: true } }),
    prisma.pharmacySale.count({ where }),
    prisma.pharmacySale.count({ where: base }),
    prisma.organizationMember.findMany({ where: { organizationId, status: "ACTIVE", removedAt: null }, select: { positionCode: true, positionTitle: true, user: { select: { id: true, name: true } } } }),
    prisma.enterpriseDepartment.findMany({ where: { organizationId, isActive: true }, select: { id: true, labelFr: true } }),
    prisma.pharmacyStockMovement.findMany({ where: { organizationId, relatedEntityType: "PharmacySale" }, orderBy: { createdAt: "desc" }, take: 100 }),
    prisma.pharmacySale.groupBy({ by: ["baseCurrency"], where: { ...base, saleDate: todayFilter }, _count: { _all: true }, _sum: { totalAmountBase: true } }),
    prisma.pharmacySale.groupBy({ by: ["baseCurrency"], where: { ...base, saleDate: monthFilter }, _count: { _all: true }, _sum: { totalAmountBase: true } }),
    prisma.pharmacySale.count({ where: { ...base, saleDate: todayFilter, OR: [{ exchangeRateToBase: { lte: 0 } }, { totalAmountBase: 0, totalAmount: { not: 0 } }] } }),
    prisma.pharmacySale.count({ where: { ...base, saleDate: monthFilter, OR: [{ exchangeRateToBase: { lte: 0 } }, { totalAmountBase: 0, totalAmount: { not: 0 } }] } }),
    prisma.pharmacySale.count({ where: { ...base, paymentStatus: "PAID" } }),
    prisma.pharmacySale.count({ where: { ...base, paymentStatus: "PARTIALLY_PAID" } }),
    prisma.pharmacySale.count({ where: { ...base, status: "CANCELLED" } }),
    prisma.pharmacySaleRefund.count({ where: base }),
    prisma.pharmacySale.count({ where: { ...base, pharmacistValidationStatus: "PENDING" } }),
    prisma.pharmacySale.count({ where: { ...base, prescriptionId: { not: null } } }),
    prisma.pharmacySaleAnomaly.count({ where: { ...base, status: "OPEN" } }),
    prisma.pharmacySale.count({ where: { ...base, stockImpactApplied: true, saleDate: todayFilter } }),
  ]);
  const todayKpi = resolvePharmacyAmountKpi(todayStats, currency, todayInvalidSnapshots);
  const monthKpi = resolvePharmacyAmountKpi(monthStats, currency, monthInvalidSnapshots);
  // The sale page determines the only product labels needed by the historical view.
  // Form selectors use /sales/references with server search and bounded pages.
  const visibleProductIds = [...new Set(sales.flatMap((sale) => sale.lines.map((line) => line.productId)))];
  const products = visibleProductIds.length
    ? await prisma.pharmacyProduct.findMany({ where: { organizationId, id: { in: visibleProductIds } }, select: { id: true, name: true } })
    : [];
  const metrics = {
    today: todayStats.reduce((total, group) => total + group._count._all, 0),
    month: monthStats.reduce((total, group) => total + group._count._all, 0),
    todayAmount: todayKpi.amount,
    monthAmount: monthKpi.amount,
    paid, partial, cancelled, refunds, pendingValidation,
    prescriptions: linkedPrescriptions, anomalies, stockImpacted,
  };
  const cashierMembers = members.filter((member) => `${member.positionCode || ""} ${member.positionTitle || ""}`.toLocaleLowerCase("fr").includes("caiss"));
  return {
    metrics, currency, sales, businessDate,
    currencies: currencyRates.map((rate) => ({ code: rate.code, label: rate.label })),
    financialKpiReliable: { today: todayKpi.reliable, month: monthKpi.reliable },
    pagination: { page: params.page, pageSize: params.pageSize, total, totalUnfiltered, pageCount: Math.max(1, Math.ceil(total / params.pageSize)) },
    products, members: cashierMembers.map((m) => m.user), departments,
    movements,
  };
}
