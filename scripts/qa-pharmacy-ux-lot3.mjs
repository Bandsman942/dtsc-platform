// Pharmacy UX lot 3: help that opens by touch and keyboard, local dates, the pharmacy's own currencies,
// and a reason before asking a prescriber for information.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(path, "utf8");
const ui = read("components/enterprise/pharmacy-ui.tsx");
const sales = read("components/enterprise/pharmacy-sales-workspace.tsx");
const salesService = read("lib/pharmacy-sales.ts");
const prescriptions = read("components/enterprise/pharmacy-prescriptions-workspace.tsx");
const products = read("components/enterprise/pharmacy-products-workspace.tsx");
const productsApi = read("app/api/enterprise/[organizationId]/pharmacy/products/route.ts");

// 10. Help is a real button outside the label, and only where a help text exists.
assert.match(ui, /export function PharmacyFieldHelp/);
assert.match(ui, /aria-expanded=\{open\}/);
assert.match(ui, /\{help \? </);
for (const [name, source] of [["sales", sales], ["prescriptions", prescriptions]]) {
  assert.match(source, /<PharmacyFieldHelp /, `${name}: fields use the accessible help`);
  assert.doesNotMatch(source, /<span title=\{/, `${name}: no hover-only help`);
}
assert.doesNotMatch(prescriptions, /pour compléter le suivi de l'ordonnance/, "No generic help text on every prescription field");

// 13. Today's date: the organization's business day for sales, the local clock elsewhere.
assert.match(salesService, /businessDate = formatEnterpriseBusinessDate\(new Date\(\), businessContext\.timezone\)/);
assert.match(sales, /saleDate: data\?\.businessDate \|\| pharmacyLocalDate\(\)/);
for (const file of ["sales", "prescriptions", "cash", "purchases", "receipts", "stock"]) {
  assert.doesNotMatch(read(`components/enterprise/pharmacy-${file}-workspace.tsx`), /new Date\(\)\.toISOString\(\)\.slice\(0, 10\)/, `${file}: no UTC "today"`);
}

// 12. Currencies come from the pharmacy.
assert.match(salesService, /pharmacyCurrencyRate\.findMany\(\{ where: \{ organizationId, active: true \}/);
assert.match(sales, /function saleCurrencyOptions\(/);
assert.match(productsApi, /defaultCurrency: setting\?\.currency/);
assert.match(products, /emptyForm\(defaultCurrency\)/);

// 14. A request for information carries its reason.
assert.match(prescriptions, /disabled=\{!reason\.trim\(\)\} onClick=\{\(\) => void action\(item, "request-info"/);

console.log("OK: Pharmacy UX lot 3 — accessible field help, business/local dates, pharmacy currencies and a reason before requesting information.");
