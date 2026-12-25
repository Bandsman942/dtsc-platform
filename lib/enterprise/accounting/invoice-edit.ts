import { Prisma } from "@prisma/client";
import { EnterpriseAccountingError } from "@/lib/enterprise/accounting/errors";
import { prisma } from "@/lib/prisma";

/** Nothing was issued, posted or approved yet: the author can still correct the invoice. */
export const INVOICE_EDITABLE_STATUSES: readonly string[] = ["DRAFT", "REJECTED"];

/** Two people, or two windows, saved at the same time: the second one is told, nothing is overwritten. */
export function concurrentEditError(error: unknown, code: string) {
  const serialization = error instanceof Prisma.PrismaClientKnownRequestError
    && (error.code === "P2034" || (error.code === "P2010" && ["40001", "40P01"].includes(String(error.meta?.code))));
  return serialization ? new EnterpriseAccountingError(code, 409) : error;
}

/**
 * The invoices that another module wrote with its own lines: a till sale, a dispensation, a care act, a game session. Their
 * amounts follow that module, so Finance never rewrites them.
 */
export async function salesInvoicesManagedElsewhere(db: Prisma.TransactionClient, organizationId: string, invoiceIds: string[]) {
  if (!invoiceIds.length) return new Set<string>();
  const args = { where: { organizationId, salesInvoiceId: { in: invoiceIds } }, select: { salesInvoiceId: true } } as const;
  const links = await Promise.all([
    db.enterpriseRetailInvoiceCheckout.findMany(args),
    db.enterpriseRetailDirectCheckoutAttempt.findMany(args),
    db.pharmacySalesExtension.findMany(args),
    db.pharmacyInvoiceExtension.findMany(args),
    db.healthBillingExtension.findMany(args),
    db.healthInvoicePayerComponent.findMany(args),
    db.enterpriseGamingCheckout.findMany(args),
    db.enterpriseGamingTournamentRegistration.findMany(args),
  ]);
  return new Set(links.flat().map((link) => link.salesInvoiceId).filter((id): id is string => Boolean(id)));
}

/** Finance cancels what Finance wrote, and only its author does: a till sale or a care act is cancelled in its own module. */
export async function assertSalesInvoiceCancellable(organizationId: string, invoiceId: string, actorUserId: string) {
  const invoice = await prisma.enterpriseSalesInvoice.findFirst({ where: { id: invoiceId, organizationId }, select: { createdByUserId: true } });
  if (!invoice) throw new EnterpriseAccountingError("SALES_INVOICE_NOT_FOUND", 404);
  if (invoice.createdByUserId !== actorUserId) throw new EnterpriseAccountingError("SALES_INVOICE_CANCEL_ACTOR_FORBIDDEN", 403);
  if ((await salesInvoicesManagedElsewhere(prisma, organizationId, [invoiceId])).size) throw new EnterpriseAccountingError("INVOICE_MANAGED_BY_SOURCE", 409);
}

type Reference = { id: string; label: string; businessPartyId?: string | null };
type StoredLine = {
  id: string; catalogItemId: string | null; description: string; quantity: Prisma.Decimal; unitPrice: Prisma.Decimal; discountAmount?: Prisma.Decimal;
  taxCodeId: string | null; taxCalculationMode: string; taxEvidenceReference: string | null; taxBreakdownJson: Prisma.JsonValue; taxRecoveryRequested?: boolean;
  revenueAccountId?: string | null; expenseAccountId?: string | null; inventoryAccountId?: string | null; assetAccountId?: string | null; clearingAccountId?: string | null; projectId: string | null;
};
type StoredInvoice = {
  id: string; revision: number; invoiceDate: Date; dueDate: Date | null; currencyCode: string; projectId: string | null; businessPartyId: string | null;
  paymentTerms?: string | null; notes?: string | null; salesOrderId?: string | null; fulfillmentId?: string | null; contractId?: string | null;
  supplierId?: string; purchaseId?: string | null; purchaseReceiptId?: string | null; expenseId?: string | null; assetId?: string | null;
  items: StoredLine[];
};

const nameOf = (row: { legalName: string; displayName: string | null }) => row.displayName || row.legalName;
/** The taxes of a line in the order they were applied: the first one is the line's own code. */
function appliedTaxIds(line: StoredLine) {
  const applied = Array.isArray(line.taxBreakdownJson) ? line.taxBreakdownJson as Array<{ taxCodeId?: string; applicationOrder?: number }> : [];
  return [...applied].sort((left, right) => (left.applicationOrder || 0) - (right.applicationOrder || 0)).map((entry) => entry.taxCodeId).filter((id): id is string => Boolean(id));
}

/**
 * What the form needs to show an invoice as it was saved, names included. A document that is closed or archived since then
 * would not be in the lists of the form: without its name here, saving would drop the link without a word.
 */
export async function invoiceEditContext(organizationId: string, invoice: StoredInvoice, locale: "fr" | "en") {
  const one = async (id: string | null | undefined, read: (id: string) => Promise<Reference | null>) => id ? await read(id) || { id, label: "—" } : null;
  const where = (id: string) => ({ id, organizationId });
  const catalogIds = [...new Set(invoice.items.map((line) => line.catalogItemId).filter((id): id is string => Boolean(id)))];
  const accountIds = [...new Set(invoice.items.map((line) => line.expenseAccountId).filter((id): id is string => Boolean(id)))];
  const titled = (row: { id: string; reference: string; title: string } | null) => row && { id: row.id, label: `${row.reference} · ${row.title}` };
  const coded = (row: { id: string; code: string; name: string }) => ({ id: row.id, label: `${row.code} · ${row.name}` });
  const [customer, supplier, salesOrder, fulfillment, contract, purchase, purchaseReceipt, expense, asset, project, catalogItems, accounts] = await Promise.all([
    invoice.supplierId ? null : one(invoice.businessPartyId, async (id) => { const row = await prisma.enterpriseBusinessParty.findFirst({ where: where(id), select: { id: true, code: true, legalName: true, displayName: true } }); return row && { id: row.id, label: `${row.code || ""} ${nameOf(row)}`.trim(), businessPartyId: row.id }; }),
    one(invoice.supplierId, async (id) => { const row = await prisma.enterpriseSupplier.findFirst({ where: where(id), select: { id: true, legalName: true, displayName: true } }); return row && { id: row.id, label: nameOf(row), businessPartyId: invoice.businessPartyId }; }),
    one(invoice.salesOrderId, async (id) => titled(await prisma.enterpriseSalesOrder.findFirst({ where: where(id), select: { id: true, reference: true, title: true } }))),
    one(invoice.fulfillmentId, async (id) => { const row = await prisma.enterpriseFulfillment.findFirst({ where: where(id), select: { id: true, reference: true } }); return row && { id: row.id, label: row.reference }; }),
    one(invoice.contractId, async (id) => titled(await prisma.enterpriseContract.findFirst({ where: where(id), select: { id: true, reference: true, title: true } }))),
    one(invoice.purchaseId, async (id) => titled(await prisma.enterprisePurchase.findFirst({ where: where(id), select: { id: true, reference: true, title: true } }))),
    one(invoice.purchaseReceiptId, async (id) => { const row = await prisma.enterprisePurchaseReceipt.findFirst({ where: where(id), select: { id: true, reference: true } }); return row && { id: row.id, label: row.reference }; }),
    one(invoice.expenseId, async (id) => titled(await prisma.enterpriseExpense.findFirst({ where: where(id), select: { id: true, reference: true, title: true } }))),
    one(invoice.assetId, async (id) => { const row = await prisma.enterpriseAsset.findFirst({ where: where(id), select: { id: true, code: true, name: true } }); return row && coded(row); }),
    one(invoice.projectId, async (id) => { const row = await prisma.enterpriseProject.findFirst({ where: where(id), select: { id: true, reference: true, name: true } }); return row && { id: row.id, label: `${row.reference} · ${row.name}` }; }),
    catalogIds.length ? prisma.enterpriseCatalogItem.findMany({ where: { organizationId, id: { in: catalogIds } }, select: { id: true, code: true, name: true } }) : [],
    accountIds.length ? prisma.enterpriseLedgerAccount.findMany({ where: { organizationId, id: { in: accountIds } }, select: { id: true, code: true, nameFr: true, nameEn: true } }) : [],
  ]);
  const catalog = new Map(catalogItems.map((item) => [item.id, coded(item)]));
  const ledger = new Map(accounts.map((account) => [account.id, { id: account.id, label: `${account.code} · ${locale === "en" ? account.nameEn : account.nameFr}` }]));
  return {
    id: invoice.id, revision: invoice.revision, invoiceDate: invoice.invoiceDate, dueDate: invoice.dueDate, currencyCode: invoice.currencyCode,
    paymentTerms: invoice.paymentTerms || "", notes: invoice.notes || "",
    references: { customer, supplier, salesOrder, fulfillment, contract, purchase, purchaseReceipt, expense, asset, project },
    items: invoice.items.map((line) => {
      const taxIds = appliedTaxIds(line);
      const taxCodeId = line.taxCodeId || "";
      return {
        id: line.id, description: line.description, quantity: line.quantity.toFixed(), unitPrice: line.unitPrice.toFixed(), discountAmount: line.discountAmount?.toFixed() ?? "0",
        catalogItem: line.catalogItemId ? catalog.get(line.catalogItemId) || { id: line.catalogItemId, label: "—" } : null,
        expenseAccount: line.expenseAccountId ? ledger.get(line.expenseAccountId) || { id: line.expenseAccountId, label: "—" } : null,
        taxCodeId, additionalTaxCodeIds: taxIds.filter((id) => id !== taxCodeId),
        taxCalculationMode: line.taxCalculationMode === "SEQUENTIAL" ? "SEQUENTIAL" as const : "NET" as const,
        taxEvidenceReference: line.taxEvidenceReference || "", taxRecoveryRequested: line.taxRecoveryRequested === true,
        // Not in the form, and still part of the line: sent back as they are.
        kept: {
          ...(line.revenueAccountId ? { revenueAccountId: line.revenueAccountId } : {}),
          ...(line.inventoryAccountId ? { inventoryAccountId: line.inventoryAccountId } : {}),
          ...(line.assetAccountId ? { assetAccountId: line.assetAccountId } : {}),
          ...(line.clearingAccountId ? { clearingAccountId: line.clearingAccountId } : {}),
          ...(line.projectId && line.projectId !== invoice.projectId ? { projectId: line.projectId } : {}),
        },
      };
    }),
  };
}

export type InvoiceEditContext = Awaited<ReturnType<typeof invoiceEditContext>>;
