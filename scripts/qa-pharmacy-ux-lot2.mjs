// Pharmacy UX lot 2: a lighter counter sale, a short tab row with a "More" menu,
// action-first dashboards, status colours by state and formatted amounts.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(path, "utf8");
const ui = read("components/enterprise/pharmacy-ui.tsx");
const sales = read("components/enterprise/pharmacy-sales-workspace.tsx");
const prescriptions = read("components/enterprise/pharmacy-prescriptions-workspace.tsx");
const references = read("app/api/enterprise/[organizationId]/pharmacy/sales/references/route.ts");

// Shared helpers use the design system tones, never raw palette colours.
assert.match(ui, /export function pharmacyStatusTone/);
assert.match(ui, /StatusBadge/);
for (const [status, tone] of [["CANCELLED", "danger"], ["REJECTED", "danger"], ["PENDING", "warning"], ["PAID", "success"], ["RECEIVED", "info"]]) {
  assert.match(ui, new RegExp(`${tone.toUpperCase()}_STATUSES = new Set\\(\\[[^\\]]*"${status}"`), `${status} must read as ${tone}`);
}

// 6. Short tab rows: the creation dialog is opened by its button only, other views sit behind "Plus".
for (const [name, source] of [["sales", sales], ["prescriptions", prescriptions]]) {
  assert.match(source, /<PharmacyTabs /, `${name}: tabs go through PharmacyTabs`);
  assert.doesNotMatch(source, /\["new", /, `${name}: no tab duplicates the creation button`);
  assert.match(source, /PharmacyMetricGroup title="À traiter"/, `${name}: action items lead the dashboard`);
  assert.doesNotMatch(source, /function Badge\(/, `${name}: status badges are coloured by state`);
}
assert.match(ui, /english \? "More" : "Plus"/);

// 5. Counter sale: taxes folded away, products told apart, a scan never submits the sale.
assert.match(sales, /<summary[^>]*>Options fiscales/);
assert.match(sales, /event\.key !== "Enter"/);
assert.match(sales, /event\.preventDefault\(\);/);
assert.match(sales, /pharmacySaleReferences\.searchProduct/);
assert.match(references, /dosage: true/);
assert.match(sales, /function referenceTitle\(/);
assert.match(references, /pharmaceuticalForm: true/);
for (const locale of ["fr", "en"]) {
  assert.ok(JSON.parse(read(`locales/${locale}.json`)).pharmacySaleReferences.searchProduct, `${locale}: product search hint`);
}

// 8. Amounts and the sale detail.
assert.match(sales, /formatPharmacyAmount\(sale\.totalAmount/);
for (const term of ["Total", "Payé", "Reste à payer", "Paiement", "Ordonnance", "Validation pharmacien"]) {
  assert.match(sales, new RegExp(`<DetailFact term="${term}"`), `Sale detail shows ${term}`);
}

console.log("OK: Pharmacy UX lot 2 — folded tax options, scan-safe product search, short tab rows, action-first dashboards, state colours and formatted amounts.");
