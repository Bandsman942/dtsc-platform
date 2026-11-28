import assert from "node:assert/strict";
import { Prisma } from "@prisma/client";
import { workflowTestLoader } from "./lib/workflow-test-loader.mjs";

const load = workflowTestLoader({ "@/lib/enterprise/workflows/domain-events": {} });
const { calculatePurchaseReceiptMatch: match } = load("@/lib/enterprise/accounting/purchase-receipt-match");
const d = value => new Prisma.Decimal(value);
const order = (id, unit, quantity, net, tax = "0") => ({
  id, description: id, unit, quantity: d(quantity), lineSubtotal: d(net), taxAmount: d(tax),
});
const receipt = (purchaseItemId, quantity) => ({ purchaseItemId, quantityReceived: d(quantity) });
const invoice = (catalogItemId, quantity, net, tax = "0") => ({
  catalogItemId, quantityDecimal: d(quantity), netAmount: d(net), taxAmount: d(tax),
});
function check(purchaseLines, receiptLines, invoiceLines, scope = "PURCHASE", catalogs = undefined) {
  return match({
    purchaseLines, receiptLines, invoiceLines, scope,
    catalogs: catalogs ?? purchaseLines.map(line => ({ purchaseItemId: line.id, catalogItemId: line.id })),
    subtotal: invoiceLines.reduce((sum, line) => sum.plus(line.netAmount), d(0)),
    taxTotal: invoiceLines.reduce((sum, line) => sum.plus(line.taxAmount), d(0)),
  });
}

const a = order("a", "L", "10", "200", "32");
const b = order("b", "pc", "10", "100", "16");
const full = [receipt("a", "10"), receipt("b", "10")];
assert.equal(check([a, b], full, [invoice("a", "10", "200", "32"), invoice("b", "10", "100", "16")]).withinTolerance, true);

const offset = check([a, b], full, [invoice("a", "9", "200", "32"), invoice("b", "11", "100", "16")]);
assert.equal(offset.withinTolerance, false);
assert.deepEqual(offset.lineMatchJson.lines.map(line => [line.unit, line.received, line.invoiced, line.quantityMatches]), [
  ["L", "10", "9", false], ["pc", "10", "11", false],
]);
assert.equal(offset.quantityVariance.toFixed(), "0", "Unlike units do not produce a document-wide quantity difference");
assert.equal(check([a, b], full, [invoice("a", "10", "190", "32"), invoice("b", "10", "110", "16")]).withinTolerance, false);

const selected = check([a, b], [receipt("a", "4")], [invoice("a", "4", "80", "12.8")], "RECEIPT");
assert.equal(selected.withinTolerance, true);
assert.deepEqual(selected.lineMatchJson.lines.map(line => [line.purchaseItemId, line.ordered, line.received]), [["a", "10", "4"]]);
assert.equal(check([a, b], [receipt("a", "4")], [invoice("a", "4", "80", "12.8")]).withinTolerance, false);
const micro = check([a], [receipt("a", "4")], [invoice(undefined, "3.999999", "80", "12.8")], "RECEIPT", []);
assert.equal(micro.quantityVariance.toFixed(), "-0.000001");
assert.equal(micro.withinTolerance, false);
assert.equal(check([a], [receipt("a", "4")], [invoice(undefined, "4", "80", "12.8")], "RECEIPT", []).withinTolerance, true);

const ambiguous = [{ purchaseItemId: "a", catalogItemId: "shared" }, { purchaseItemId: "b", catalogItemId: "shared" }];
assert.equal(check([a, b], full, [invoice("shared", "20", "300", "48")], "PURCHASE", ambiguous).lineMatchJson.unmatchedInvoiceLines, 1);
assert.equal(check([a, b], [receipt("a", "4")], [invoice("shared", "4", "80", "12.8")], "RECEIPT", ambiguous).withinTolerance, true);
assert.equal(check([a], [receipt("a", "10"), receipt("foreign", "4")], [invoice("a", "10", "200", "32")]).withinTolerance, false);
assert.equal(check([a], [receipt("a", "10")], [invoice("foreign", "10", "200", "32")]).withinTolerance, false);
console.log("PASS #1228: supplier invoice comparison uses the selected receipt, exact quantities and per-line price, tax and product evidence.");
