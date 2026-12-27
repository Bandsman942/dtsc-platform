// Pharmacy UX lot 1: every product, batch and prescription stays reachable, the prescription
// form starts empty, and sales cannot be submitted twice or leave the stock without a confirmation.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(path, "utf8");
const products = read("components/enterprise/pharmacy-products-workspace.tsx");
const productsApi = read("app/api/enterprise/[organizationId]/pharmacy/products/route.ts");
const batches = read("components/enterprise/pharmacy-batches-workspace.tsx");
const batchesApi = read("app/api/enterprise/[organizationId]/pharmacy/batches/route.ts");
const prescriptions = read("components/enterprise/pharmacy-prescriptions-workspace.tsx");
const prescriptionsApi = read("app/api/enterprise/[organizationId]/pharmacy/prescriptions/route.ts");
const prescriptionsService = read("lib/pharmacy-prescriptions.ts");
const sales = read("components/enterprise/pharmacy-sales-workspace.tsx");

// 1. Server-side search and paging: no capped client-side catalogue.
for (const [name, source] of [["products", products], ["batches", batches]]) {
  assert.doesNotMatch(source, /pageSize=100/, `${name}: the list must not load a capped first page and filter it locally`);
  assert.doesNotMatch(source, /useSmartList/, `${name}: search must run on the server`);
  assert.match(source, /signal: controller\.signal/, `${name}: stale responses must be aborted`);
}
assert.match(products, /params\.set\("query", debouncedQuery\)/);
assert.match(productsApi, /PRODUCT_LIST_FLAGS/);
assert.match(productsApi, /PRODUCT_LIST_SORTS/);
assert.match(productsApi, /totalUnfiltered/);
assert.match(productsApi, /organizationId,\n\s+\.\.\.\(category/);
assert.match(batches, /params\.set\("effectiveStatus", effectiveStatus\)/);
assert.match(batchesApi, /effectivePharmacyBatchStatus\(batch, now\) === effectiveStatus/);
assert.match(batchesApi, /\{ organizationId, id: \{ in: effectiveIds/);

// 2. Prescriptions: a fresh form every time, and tabs filtered, searched and paged in the database.
assert.match(prescriptions, /function openNewPrescription\(\) \{ setForm\(emptyForm\(dataset\)\); setFormOpen\(true\); \}/);
assert.equal(prescriptions.split("setFormOpen(true)").length - 1, 1, "The prescription form opens only through openNewPrescription, which empties it first");
assert.doesNotMatch(prescriptions, /function filterTab\(/);
assert.match(prescriptions, /view: serverView\(tab\)/);
assert.match(read("components/enterprise/pharmacy-ui.tsx"), /aria-current=\{active === code \? "page" : undefined\}/);
assert.match(prescriptions, /<PharmacyTabs /);
assert.match(prescriptionsApi, /view: url\.searchParams\.get\("view"\)/);
assert.match(prescriptionsService, /PHARMACY_PRESCRIPTION_VIEWS/);
assert.match(prescriptionsService, /skip: \(page - 1\) \* pageSize/);
assert.match(prescriptionsService, /const base = \{ organizationId \}/);
assert.doesNotMatch(prescriptionsService, /prisma\.pharmacySale\.findMany\(\{ where: \{ organizationId \}, select/, "Sales must only be loaded for the prescriptions of the page");

// 3. Sales: one submission at a time, a visible total and removable lines.
assert.match(sales, /if \(saving\) return;/);
assert.match(sales, /disabled=\{saving\}/);
assert.match(sales, /if \(pendingAction\) return;/);
assert.match(sales, /Total estimé du panier/);
assert.match(sales, /function removeLine\(/);

// 4. Sensitive actions ask first through the shared confirmation dialog.
for (const [name, source] of [["products", products], ["prescriptions", prescriptions], ["sales", sales]]) {
  assert.match(source, /confirmSensitiveAction\(/, `${name}: destructive or stock-impacting actions must be confirmed`);
}
assert.match(sales, /actionName === "confirm"/);

console.log("OK: Pharmacy UX lot 1 — server-paged products, batches and prescriptions, fresh prescription form, single sale submission, cart total and confirmed sensitive actions.");
