import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { calculateDocumentTaxApplications, recordPostedTaxApplicationsTx, snapshotCalculatedTaxes } from "@/lib/enterprise/accounting/tax-engine";
import type { CalculatedDocumentTax } from "@/lib/enterprise/accounting/tax-engine";
import { normalizeTaxCountryCode } from "@/lib/enterprise/accounting/tax-jurisdictions";
import { assertIndependentActor } from "@/lib/enterprise/accounting/access";
import { EnterpriseAccountingError } from "@/lib/enterprise/accounting/errors";
import { assertActiveClientOrganization, financeReference, money, publishFinanceEvent, sumDecimals } from "@/lib/enterprise/accounting/helpers";
import { calculatePurchaseReceiptMatch } from "@/lib/enterprise/accounting/purchase-receipt-match";
import { postBusinessEventTx } from "@/lib/enterprise/accounting/posting-service";
import type { supplierInvoiceCreateSchema } from "@/lib/enterprise/accounting/schemas";
import type { z } from "zod";

type SupplierInvoiceInput = z.infer<typeof supplierInvoiceCreateSchema>;
type CalculatedSupplierItem = SupplierInvoiceInput["items"][number] & {
  quantityDecimal: Prisma.Decimal;
  unitPriceDecimal: Prisma.Decimal;
  netAmount: Prisma.Decimal;
  taxAmount: Prisma.Decimal;
  taxRateApplied: Prisma.Decimal;
  taxJurisdiction: string | null;
  taxTemplateVersion: string | null;
  taxBreakdown: CalculatedDocumentTax[];
  taxRecoveryRequested: boolean;
  totalAmount: Prisma.Decimal;
};

async function assertExpenseAccounts(
  tx: Prisma.TransactionClient,
  organizationId: string,
  items: SupplierInvoiceInput["items"],
) {
  const accountIds = Array.from(new Set(items.map((item) => item.expenseAccountId).filter((value): value is string => Boolean(value))));
  if (!accountIds.length) return;
  const accounts = await tx.enterpriseLedgerAccount.findMany({
    where: {
      organizationId,
      id: { in: accountIds },
      isActive: true,
      archivedAt: null,
      allowDirectPosting: true,
      accountType: { in: ["EXPENSE", "OTHER_EXPENSE"] },
    },
    select: { id: true },
  });
  if (accounts.length !== accountIds.length) throw new EnterpriseAccountingError("SUPPLIER_INVOICE_EXPENSE_ACCOUNT_INVALID", 409);
}

async function calculateSupplierItems(
  tx: Prisma.TransactionClient,
  organizationId: string,
  invoiceDate: Date,
  items: SupplierInvoiceInput["items"],
): Promise<CalculatedSupplierItem[]> {
  await assertExpenseAccounts(tx, organizationId, items);
  const calculated: CalculatedSupplierItem[] = [];
  const organization = await tx.organization.findUnique({ where: { id: organizationId }, select: { country: true } });
  const invoiceJurisdiction = normalizeTaxCountryCode(organization?.country);
  for (const item of items) {
    const quantityDecimal = new Prisma.Decimal(item.quantity);
    const unitPriceDecimal = new Prisma.Decimal(item.unitPrice);
    if (!quantityDecimal.greaterThan(0) || unitPriceDecimal.isNegative()) throw new EnterpriseAccountingError("SUPPLIER_INVOICE_LINE_INVALID", 400);
    if (item.catalogItemId) {
      const catalog = await tx.enterpriseCatalogItem.findFirst({ where: { id: item.catalogItemId, organizationId, status: "ACTIVE", archivedAt: null } });
      if (!catalog) throw new EnterpriseAccountingError("SUPPLIER_INVOICE_CATALOG_ITEM_INVALID", 409);
    }
    const netAmount = money(quantityDecimal.times(unitPriceDecimal));
    const taxBreakdown = await calculateDocumentTaxApplications(tx, {
      organizationId, effectiveAt: invoiceDate, invoiceJurisdiction,
      taxCodeIds: [...(item.taxCodeId ? [item.taxCodeId] : []), ...(item.additionalTaxCodeIds || [])],
      netAmount, sourceType: "SUPPLIER_INVOICE",
      calculationMode: item.taxCalculationMode, evidenceReference: item.taxEvidenceReference,
    });
    const taxRecoveryRequested = item.taxRecoveryRequested === true;
    if (taxRecoveryRequested && (!item.taxEvidenceReference || !taxBreakdown.length
      || taxBreakdown.some((entry) => !["VAT", "GST"].includes(entry.category)
        || entry.treatment !== "STANDARD" || !entry.recoverableAccountId))) {
      throw new EnterpriseAccountingError("SUPPLIER_INPUT_TAX_PROOF_OR_ACCOUNT_REQUIRED", 409);
    }
    const taxAmount = money(sumDecimals(taxBreakdown.map((entry) => entry.amount)));
    calculated.push({ ...item, quantityDecimal, unitPriceDecimal, netAmount, taxAmount,
      taxRateApplied: taxBreakdown[0]?.rate || new Prisma.Decimal(0),
      taxJurisdiction: taxBreakdown[0]?.jurisdiction || null,
      taxTemplateVersion: taxBreakdown[0]?.templateVersion || null, taxBreakdown,
      taxRecoveryRequested, totalAmount: money(netAmount.plus(taxAmount)) });
  }
  return calculated;
}

async function evaluateThreeWayMatch(
  tx: Prisma.TransactionClient,
  organizationId: string,
  input: SupplierInvoiceInput,
  calculated: CalculatedSupplierItem[],
  subtotal: Prisma.Decimal,
  taxTotal: Prisma.Decimal,
) {
  if (!input.purchaseId) {
    if (input.purchaseReceiptId) throw new EnterpriseAccountingError("SUPPLIER_INVOICE_RECEIPT_PURCHASE_REQUIRED", 409);
    return null;
  }
  const purchase = await tx.enterprisePurchase.findFirst({
    where: { id: input.purchaseId, organizationId, supplierId: input.supplierId, archivedAt: null, status: { notIn: ["CANCELLED", "REJECTED"] } },
    include: {
      items: { where: { organizationId }, orderBy: [{ sortOrder: "asc" }, { id: "asc" }] },
      receipts: {
        where: { organizationId, ...(input.purchaseReceiptId ? { id: input.purchaseReceiptId } : {}) },
        include: { items: { where: { organizationId } } },
      },
    },
  });
  if (!purchase) throw new EnterpriseAccountingError("SUPPLIER_INVOICE_PURCHASE_INVALID", 409);
  if (purchase.currency !== input.currencyCode) throw new EnterpriseAccountingError("THREE_WAY_MATCH_CURRENCY_MISMATCH", 409);
  if (input.purchaseReceiptId && purchase.receipts.length !== 1) throw new EnterpriseAccountingError("SUPPLIER_INVOICE_RECEIPT_INVALID", 409);
  const catalogs = await tx.enterprisePurchaseItemCatalogLink.findMany({
    where: { organizationId, purchaseItemId: { in: purchase.items.map(line => line.id) } },
    select: { purchaseItemId: true, catalogItemId: true },
  });
  return calculatePurchaseReceiptMatch({
    purchaseLines: purchase.items,
    catalogs,
    receiptLines: purchase.receipts.flatMap(receipt => receipt.items),
    invoiceLines: calculated,
    scope: input.purchaseReceiptId ? "RECEIPT" : "PURCHASE",
    subtotal, taxTotal,
  });
}

export async function createSupplierInvoice(organizationId: string, actorUserId: string, input: SupplierInvoiceInput) {
  return prisma.$transaction(async (tx) => {
    await assertActiveClientOrganization(tx, organizationId);
    const supplier = await tx.enterpriseSupplier.findFirst({ where: { id: input.supplierId, organizationId, status: { in: ["ACTIVE", "APPROVED"] }, archivedAt: null } });
    if (!supplier) throw new EnterpriseAccountingError("SUPPLIER_INVALID", 409);
    if (input.businessPartyId) {
      const supplierParty = await tx.enterpriseBusinessParty.findFirst({ where: { id: input.businessPartyId, organizationId, status: "ACTIVE", archivedAt: null, roles: { some: { roleCode: "SUPPLIER", status: "ACTIVE", archivedAt: null } } } });
      if (!supplierParty) throw new EnterpriseAccountingError("SUPPLIER_PARTY_INVALID", 409);
    }
    if (input.expenseId) {
      const expense = await tx.enterpriseExpense.findFirst({ where: { id: input.expenseId, organizationId, status: "APPROVED", accountedAt: null, supplierInvoiceId: null } });
      if (!expense) throw new EnterpriseAccountingError("EXPENSE_ALREADY_ACCOUNTED_OR_INVALID", 409);
      if (expense.currency !== input.currencyCode) throw new EnterpriseAccountingError("EXPENSE_INVOICE_CURRENCY_MISMATCH", 409);
    }
    const calculated = await calculateSupplierItems(tx, organizationId, input.invoiceDate, input.items);
    const subtotal = money(sumDecimals(calculated.map((item) => item.netAmount)));
    const taxTotal = money(sumDecimals(calculated.map((item) => item.taxAmount)));
    const grandTotal = money(sumDecimals(calculated.map((item) => item.totalAmount)));
    if (!grandTotal.greaterThan(0)) throw new EnterpriseAccountingError("SUPPLIER_INVOICE_TOTAL_INVALID", 400);
    const match = await evaluateThreeWayMatch(tx, organizationId, input, calculated, subtotal, taxTotal);
    const invoice = await tx.enterpriseSupplierInvoice.create({
      data: {
        organizationId,
        number: financeReference("BILL"),
        supplierId: input.supplierId,
        businessPartyId: input.businessPartyId || null,
        purchaseId: input.purchaseId || null,
        purchaseReceiptId: input.purchaseReceiptId || null,
        expenseId: input.expenseId || null,
        projectId: input.projectId || null,
        assetId: input.assetId || null,
        invoiceDate: input.invoiceDate,
        dueDate: input.dueDate || null,
        currencyCode: input.currencyCode,
        subtotal,
        taxTotal,
        grandTotal,
        outstandingAmount: grandTotal,
        createdByUserId: actorUserId,
        items: {
          create: calculated.map((item) => ({
            catalogItemId: item.catalogItemId || null,
            description: item.description,
            quantity: item.quantityDecimal,
            unitPrice: item.unitPriceDecimal,
            netAmount: item.netAmount,
            taxCodeId: item.taxCodeId || null,
            taxRateApplied: item.taxRateApplied,
            taxJurisdiction: item.taxJurisdiction,
            taxTemplateVersion: item.taxTemplateVersion,
            taxEvidenceReference: item.taxEvidenceReference || null,
            taxCalculationMode: item.taxCalculationMode || "NET",
            taxRecoveryRequested: item.taxRecoveryRequested,
            taxBreakdownJson: item.taxBreakdown.length ? snapshotCalculatedTaxes(item.taxBreakdown, input.invoiceDate) : Prisma.JsonNull,
            taxAmount: item.taxAmount,
            totalAmount: item.totalAmount,
            expenseAccountId: item.expenseAccountId || null,
            inventoryAccountId: item.inventoryAccountId || null,
            assetAccountId: item.assetAccountId || null,
            clearingAccountId: item.clearingAccountId || null,
            projectId: item.projectId || input.projectId || null,
          })),
        },
        ...(match ? { threeWayMatch: { create: { purchaseId: input.purchaseId || null, purchaseReceiptId: input.purchaseReceiptId || null, quantityVariance: match.quantityVariance, lineMatchJson: match.lineMatchJson, priceVariance: match.priceVariance, taxVariance: match.taxVariance, currencyMatches: true, supplierMatches: true, withinTolerance: match.withinTolerance, status: match.withinTolerance ? "MATCHED" : "VARIANCE", checkedAt: new Date() } } } : {}),
      },
      include: { items: true, threeWayMatch: true },
    });
    if (input.expenseId) await tx.enterpriseExpense.update({ where: { id: input.expenseId }, data: { accountingTreatment: "SUPPLIER_INVOICE_PROJECTION", supplierInvoiceId: invoice.id, updatedByUserId: actorUserId, revision: { increment: 1 } } });
    await publishFinanceEvent(tx, { organizationId, entityType: "EnterpriseSupplierInvoice", entityId: invoice.id, eventType: "SUPPLIER_INVOICE_CREATED", summary: `Supplier invoice ${invoice.number} created`, actorUserId, toStatus: "DRAFT", metadataJson: { total: grandTotal.toFixed(), currency: invoice.currencyCode, matchStatus: invoice.threeWayMatch?.status || null } });
    return invoice;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

export async function transitionSupplierInvoice(
  organizationId: string,
  invoiceId: string,
  actorUserId: string,
  input: { action: "SUBMIT" | "REVIEW" | "APPROVE" | "POST" | "REJECT" | "CANCEL"; reason?: string; revision: number; verifyInputTaxEvidence?: boolean },
) {
  if (input.action === "POST") {
    const initial = await prisma.enterpriseSupplierInvoice.findFirst({ where: { id: invoiceId, organizationId }, include: { threeWayMatch: true } });
    if (!initial) throw new EnterpriseAccountingError("SUPPLIER_INVOICE_NOT_FOUND", 404);
    if (["POSTED", "PARTIALLY_PAID", "PAID"].includes(initial.status)) return initial;
    if (initial.status !== "APPROVED" || initial.revision !== input.revision) throw new EnterpriseAccountingError("SUPPLIER_INVOICE_NOT_APPROVED", 409);
    if (initial.threeWayMatch?.status === "VARIANCE" && !initial.threeWayMatch.overrideReason) throw new EnterpriseAccountingError("THREE_WAY_MATCH_VARIANCE_UNRESOLVED", 409);
    return prisma.$transaction(async (tx) => {
      await tx.$executeRaw(Prisma.sql`SELECT id FROM "EnterpriseSupplierInvoice" WHERE id = ${invoiceId} AND "organizationId" = ${organizationId} FOR UPDATE`);
      const invoice = await tx.enterpriseSupplierInvoice.findFirst({ where: { id: invoiceId, organizationId } });
      if (!invoice) throw new EnterpriseAccountingError("SUPPLIER_INVOICE_NOT_FOUND", 404);
      if (invoice.status !== "APPROVED" || invoice.revision !== input.revision) throw new EnterpriseAccountingError("SUPPLIER_INVOICE_NOT_APPROVED", 409);
      const supplierLines = await tx.enterpriseSupplierInvoiceItem.findMany({ where: { organizationId, supplierInvoiceId: invoice.id }, select: { id: true, taxBreakdownJson: true, taxRecoveryRequested: true, taxAmount: true } });
      if (supplierLines.some((line) => line.taxRecoveryRequested) && !invoice.taxRecoveryVerifiedAt) throw new EnterpriseAccountingError("SUPPLIER_INPUT_TAX_REVIEW_REQUIRED", 409);
      const requiresSupplement = Boolean(invoice.purchaseReceiptId && supplierLines.some(line => !line.taxRecoveryRequested && line.taxAmount.gt(0)));
      const posting = await postBusinessEventTx(tx, organizationId, actorUserId, { postingEvent: "SUPPLIER_INVOICE_POSTED", sourceEntityType: "EnterpriseSupplierInvoice", sourceEntityId: invoice.id }, { supplierInvoiceTransition: true });
      if (requiresSupplement) {
        // Old orphan journals from before this rollout cannot silently become
        // approved invoices. An exact persisted proof must be created by the
        // live posting in this transaction; a completed-batch replay here
        // would imply an inconsistent APPROVED source.
        const proof = await tx.enterpriseInventoryAcquisitionCostSupplement.findFirst({
          where: { organizationId, invoiceJournalEntryId: posting.entry.id, supplierInvoiceItem: { organizationId, supplierInvoiceId: invoice.id } },
          select: { id: true },
        });
        if (posting.idempotent || !proof) throw new EnterpriseAccountingError("SUPPLIER_RETURN_NONRECOVERABLE_COST_RECONCILIATION_REQUIRED", 409);
      } else {
        await recordPostedTaxApplicationsTx(tx, { organizationId, sourceEntityType: "EnterpriseSupplierInvoiceItem", currencyCode: invoice.currencyCode, items: supplierLines });
      }
      const payable = await tx.enterprisePayable.upsert({
        where: { supplierInvoiceId: invoice.id },
        update: {},
        create: { organizationId, supplierInvoiceId: invoice.id, supplierId: invoice.supplierId, businessPartyId: invoice.businessPartyId, currencyCode: invoice.currencyCode, originalAmount: invoice.grandTotal, outstandingAmount: invoice.grandTotal, status: "OPEN", dueDate: invoice.dueDate },
      });
      const updated = await tx.enterpriseSupplierInvoice.update({ where: { id: invoice.id }, data: { status: "POSTED", postedAt: new Date(), revision: { increment: 1 } } });
      if (invoice.expenseId) await tx.enterpriseExpense.update({ where: { id: invoice.expenseId }, data: { accountedAt: new Date(), journalEntryId: posting.entry.id, updatedByUserId: actorUserId, revision: { increment: 1 } } });
      if (invoice.purchaseId) {
        const commitment = await tx.enterpriseBudgetCommitment.findFirst({ where: { organizationId, sourceEntityType: "EnterprisePurchase", sourceEntityId: invoice.purchaseId, status: "ACTIVE" } });
        if (commitment) {
          const remaining = commitment.committedAmount.minus(commitment.realizedAmount).minus(commitment.releasedAmount);
          const realized = Prisma.Decimal.min(Prisma.Decimal.max(remaining, 0), invoice.grandTotal);
          if (realized.greaterThan(0)) await tx.enterpriseBudgetCommitment.update({ where: { id: commitment.id }, data: { realizedAmount: { increment: realized }, status: commitment.realizedAmount.plus(realized).gte(commitment.committedAmount.minus(commitment.releasedAmount)) ? "REALIZED" : commitment.status } });
        }
      }
      await publishFinanceEvent(tx, { organizationId, entityType: "EnterpriseSupplierInvoice", entityId: invoice.id, eventType: "SUPPLIER_INVOICE_POSTED", summary: `Supplier invoice ${invoice.number} posted`, actorUserId, fromStatus: invoice.status, toStatus: "POSTED", metadataJson: { payableId: payable.id, journalEntryId: posting.entry.id } });
      return updated;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, maxWait: 10000, timeout: 30000 }).catch(error => {
      if (error instanceof Prisma.PrismaClientKnownRequestError &&
          (error.code === "P2034" || (error.code === "P2010" && ["40001", "40P01"].includes(String(error.meta?.code))))) {
        throw new EnterpriseAccountingError("SUPPLIER_INVOICE_REVISION_CONFLICT", 409);
      }
      throw error;
    });
  }
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw(Prisma.sql`SELECT id FROM "EnterpriseSupplierInvoice" WHERE id = ${invoiceId} AND "organizationId" = ${organizationId} FOR UPDATE`);
    const invoice = await tx.enterpriseSupplierInvoice.findFirst({ where: { id: invoiceId, organizationId }, include: { threeWayMatch: true } });
    if (!invoice) throw new EnterpriseAccountingError("SUPPLIER_INVOICE_NOT_FOUND", 404);
    if (invoice.revision !== input.revision) throw new EnterpriseAccountingError("SUPPLIER_INVOICE_REVISION_CONFLICT", 409, { currentRevision: invoice.revision });
    const action = input.action as Exclude<typeof input.action, "POST">;
    const transition = {
      SUBMIT: { from: ["DRAFT"], to: "PENDING_REVIEW" },
      REVIEW: { from: ["PENDING_REVIEW"], to: "PENDING_APPROVAL" },
      APPROVE: { from: ["PENDING_APPROVAL"], to: "APPROVED" },
      REJECT: { from: ["PENDING_REVIEW", "PENDING_APPROVAL"], to: "REJECTED" },
      CANCEL: { from: ["DRAFT", "PENDING_REVIEW"], to: "CANCELLED" },
    }[action];
    if (!transition?.from.includes(invoice.status)) throw new EnterpriseAccountingError("SUPPLIER_INVOICE_TRANSITION_INVALID", 409);
    if (action === "REVIEW") {
      assertIndependentActor({ actorUserId, relatedUserIds: [invoice.createdByUserId], errorCode: "SUPPLIER_INVOICE_SELF_REVIEW_FORBIDDEN" });
      const requested = await tx.enterpriseSupplierInvoiceItem.count({ where: { organizationId, supplierInvoiceId: invoice.id, taxRecoveryRequested: true } });
      if (requested && input.verifyInputTaxEvidence !== true) throw new EnterpriseAccountingError("SUPPLIER_INPUT_TAX_PROOF_REVIEW_REQUIRED", 409);
    }
    if (action === "APPROVE") {
      assertIndependentActor({ actorUserId, relatedUserIds: [invoice.createdByUserId, invoice.reviewedByUserId], errorCode: "SUPPLIER_INVOICE_SELF_APPROVAL_FORBIDDEN" });
      if (invoice.threeWayMatch?.status === "VARIANCE" && !invoice.threeWayMatch.overrideReason) throw new EnterpriseAccountingError("THREE_WAY_MATCH_VARIANCE_UNRESOLVED", 409);
    }
    const updated = await tx.enterpriseSupplierInvoice.update({ where: { id: invoice.id }, data: { status: transition.to, reviewedByUserId: action === "REVIEW" ? actorUserId : invoice.reviewedByUserId, taxRecoveryVerifiedAt: action === "REVIEW" && input.verifyInputTaxEvidence === true ? new Date() : invoice.taxRecoveryVerifiedAt, taxRecoveryVerifiedByUserId: action === "REVIEW" && input.verifyInputTaxEvidence === true ? actorUserId : invoice.taxRecoveryVerifiedByUserId, approvedByUserId: action === "APPROVE" ? actorUserId : invoice.approvedByUserId, approvedAt: action === "APPROVE" ? new Date() : invoice.approvedAt, revision: { increment: 1 } } });
    await publishFinanceEvent(tx, { organizationId, entityType: "EnterpriseSupplierInvoice", entityId: invoice.id, eventType: `SUPPLIER_INVOICE_${action}`, summary: `Supplier invoice ${invoice.number}: ${action}`, actorUserId, fromStatus: invoice.status, toStatus: transition.to, metadataJson: input.reason ? { reason: input.reason.slice(0, 500) } : undefined });
    return updated;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

export async function overrideThreeWayMatch(organizationId: string, invoiceId: string, actorUserId: string, input: { reason: string; revision: number }) {
  return prisma.$transaction(async (tx) => {
    const match = await tx.enterpriseThreeWayMatch.findFirst({ where: { organizationId, supplierInvoiceId: invoiceId } });
    if (!match) throw new EnterpriseAccountingError("THREE_WAY_MATCH_NOT_FOUND", 404);
    if (match.revision !== input.revision || match.status !== "VARIANCE") throw new EnterpriseAccountingError("THREE_WAY_MATCH_CONFLICT", 409);
    const updated = await tx.enterpriseThreeWayMatch.update({ where: { id: match.id }, data: { status: "OVERRIDDEN", overrideReason: input.reason, overriddenByUserId: actorUserId, revision: { increment: 1 } } });
    await publishFinanceEvent(tx, { organizationId, entityType: "EnterpriseThreeWayMatch", entityId: match.id, eventType: "THREE_WAY_MATCH_OVERRIDDEN", summary: "Three-way match variance overridden", actorUserId, fromStatus: match.status, toStatus: "OVERRIDDEN", metadataJson: { reason: input.reason.slice(0, 500) } });
    return updated;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

export async function listPayables(organizationId: string, input: { page: number; pageSize: number; search?: string; status?: string }) {
  const where: Prisma.EnterprisePayableWhereInput = { organizationId, ...(input.status ? { status: input.status } : {}), ...(input.search ? { supplierInvoice: { number: { contains: input.search, mode: "insensitive" } } } : {}) };
  const [items, total, openAmount, overdueAmount] = await Promise.all([
    prisma.enterprisePayable.findMany({ where, orderBy: [{ dueDate: "asc" }, { createdAt: "desc" }], skip: (input.page - 1) * input.pageSize, take: input.pageSize, include: { supplierInvoice: { include: { threeWayMatch: true } }, _count: { select: { paymentAllocations: true, allocations: true } } } }),
    prisma.enterprisePayable.count({ where }),
    prisma.enterprisePayable.aggregate({ where: { organizationId, status: "OPEN" }, _sum: { outstandingAmount: true } }),
    prisma.enterprisePayable.aggregate({ where: { organizationId, status: "OPEN", dueDate: { lt: new Date() } }, _sum: { outstandingAmount: true } }),
  ]);
  return { items, pagination: { page: input.page, pageSize: input.pageSize, total, pageCount: Math.max(1, Math.ceil(total / input.pageSize)) }, metrics: { openAmount: openAmount._sum.outstandingAmount || new Prisma.Decimal(0), overdueAmount: overdueAmount._sum.outstandingAmount || new Prisma.Decimal(0) } };
}
