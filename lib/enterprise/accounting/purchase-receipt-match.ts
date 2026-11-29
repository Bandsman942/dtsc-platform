import { Prisma } from "@prisma/client";
import { money, sumDecimals } from "@/lib/enterprise/accounting/helpers";
import { exactInventoryQuantity } from "@/lib/enterprise/inventory/quantity-policy";

type PurchaseLine = {
  id: string;
  description: string;
  unit: string | null;
  quantity: Prisma.Decimal;
  lineSubtotal: Prisma.Decimal;
  taxAmount: Prisma.Decimal;
};

type ReceiptLine = { purchaseItemId: string; quantityReceived: Prisma.Decimal };
type InvoiceLine = {
  catalogItemId?: string;
  quantityDecimal: Prisma.Decimal;
  netAmount: Prisma.Decimal;
  taxAmount: Prisma.Decimal;
};

export type PurchaseReceiptMatchDetails = {
  scope: "RECEIPT" | "PURCHASE";
  unmatchedInvoiceLines: number;
  unmatchedReceiptLines: number;
  lines: Array<{
    purchaseItemId: string;
    description: string;
    unit: string | null;
    ordered: string;
    received: string;
    invoiced: string;
    quantityMatches: boolean;
    priceVariance: string;
    taxVariance: string;
  }>;
};

const tolerance = new Prisma.Decimal("0.01");

function prorate(amount: Prisma.Decimal, received: Prisma.Decimal, ordered: Prisma.Decimal) {
  return received.eq(ordered) ? amount : money(exactInventoryQuantity(amount).times(received).div(ordered), 2);
}

/** Quantities are comparable only within the same purchase line. Monetary
 * summaries can be added across lines because the caller checks the currency. */
export function calculatePurchaseReceiptMatch(input: {
  purchaseLines: PurchaseLine[];
  catalogs: Array<{ purchaseItemId: string; catalogItemId: string | null }>;
  receiptLines: ReceiptLine[];
  invoiceLines: InvoiceLine[];
  scope: PurchaseReceiptMatchDetails["scope"];
  subtotal: Prisma.Decimal;
  taxTotal: Prisma.Decimal;
}) {
  const orderedById = new Map(input.purchaseLines.map(line => [line.id, line]));
  const receivedById = new Map<string, Prisma.Decimal>();
  let unmatchedReceiptLines = 0;
  for (const line of input.receiptLines) {
    if (!orderedById.has(line.purchaseItemId)) {
      unmatchedReceiptLines++;
      continue;
    }
    const received = receivedById.get(line.purchaseItemId) ?? exactInventoryQuantity(0);
    receivedById.set(line.purchaseItemId, received.plus(line.quantityReceived));
  }

  const expected = input.purchaseLines.filter(line => input.scope === "PURCHASE" || receivedById.has(line.id));
  const expectedIds = new Set(expected.map(line => line.id));
  const byCatalog = new Map<string, string[]>();
  for (const link of input.catalogs) {
    if (!link.catalogItemId || !expectedIds.has(link.purchaseItemId)) continue;
    const candidates = byCatalog.get(link.catalogItemId) ?? [];
    candidates.push(link.purchaseItemId);
    byCatalog.set(link.catalogItemId, candidates);
  }

  const matched = new Map<string, InvoiceLine[]>();
  let unmatchedInvoiceLines = 0;
  for (const line of input.invoiceLines) {
    // Historical free-text invoices remain comparable when both documents have only one line.
    const candidates = line.catalogItemId
      ? byCatalog.get(line.catalogItemId) ?? []
      : expected.length === 1 && input.invoiceLines.length === 1 ? [expected[0].id] : [];
    if (candidates.length !== 1) {
      unmatchedInvoiceLines++;
      continue;
    }
    const lines = matched.get(candidates[0]) ?? [];
    lines.push(line);
    matched.set(candidates[0], lines);
  }

  const bases: Array<{ net: Prisma.Decimal; tax: Prisma.Decimal }> = [];
  let withinTolerance = expected.length > 0 && !unmatchedInvoiceLines && !unmatchedReceiptLines;
  const lines = expected.map(line => {
    const ordered = line.quantity;
    const received = receivedById.get(line.id) ?? exactInventoryQuantity(0);
    const invoice = matched.get(line.id) ?? [];
    const invoiced = invoice.reduce((total, entry) => total.plus(entry.quantityDecimal), exactInventoryQuantity(0));
    const quantityMatches = ordered.gt(0) && received.gt(0) && received.lte(ordered) && invoiced.eq(received)
      && (input.scope === "RECEIPT" || received.eq(ordered));
    const commercialBasis = input.scope === "PURCHASE" ? ordered : received;
    const net = ordered.gt(0) ? prorate(line.lineSubtotal, commercialBasis, ordered) : money(0);
    const tax = ordered.gt(0) ? prorate(line.taxAmount, commercialBasis, ordered) : money(0);
    bases.push({ net, tax });
    const priceVariance = money(sumDecimals(invoice.map(entry => entry.netAmount)).minus(net));
    const taxVariance = money(sumDecimals(invoice.map(entry => entry.taxAmount)).minus(tax));
    withinTolerance = withinTolerance && quantityMatches && priceVariance.abs().lte(tolerance) && taxVariance.abs().lte(tolerance);
    return {
      purchaseItemId: line.id, description: line.description, unit: line.unit,
      ordered: ordered.toFixed(), received: received.toFixed(), invoiced: invoiced.toFixed(),
      quantityMatches, priceVariance: priceVariance.toFixed(), taxVariance: taxVariance.toFixed(),
    };
  });

  const priceVariance = money(input.subtotal.minus(sumDecimals(bases.map(line => line.net))));
  const taxVariance = money(input.taxTotal.minus(sumDecimals(bases.map(line => line.tax))));
  const quantityVariance = lines.length === 1 && !unmatchedInvoiceLines
    ? exactInventoryQuantity(lines[0].invoiced).minus(lines[0].received)
    : new Prisma.Decimal(0);
  const lineMatchJson: PurchaseReceiptMatchDetails = { scope: input.scope, unmatchedInvoiceLines, unmatchedReceiptLines, lines };
  return {
    quantityVariance, priceVariance, taxVariance, lineMatchJson,
    withinTolerance: withinTolerance && priceVariance.abs().lte(tolerance) && taxVariance.abs().lte(tolerance),
  };
}
