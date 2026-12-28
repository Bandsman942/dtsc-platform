import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { offerText } from "../lib/billing/offer-text.ts";

const read = (path) => readFileSync(path, "utf8");

// 1. One rule for the words of an offer. French stands in for a missing translation, and is declared as French.
const offer = { name: "Essentiel", nameEn: "Essential", description: "Pour commencer.", descriptionEn: "To begin." };
assert.deepEqual(offerText(offer, "fr"), { name: "Essentiel", nameLang: undefined, description: "Pour commencer.", descriptionLang: undefined });
assert.deepEqual(offerText(offer, "en"), { name: "Essential", nameLang: undefined, description: "To begin.", descriptionLang: undefined });
for (const missing of [null, "", undefined]) assert.deepEqual(offerText({ ...offer, nameEn: missing }, "en"), { name: "Essentiel", nameLang: "fr", description: "To begin.", descriptionLang: undefined });
assert.equal(existsSync("lib/billing/offer-texts-en.ts"), false, "The English of an offer lives in the Console, never in the code.");

// 2. The offer and each of its versions hold both languages. The migration only adds.
const schema = read("prisma/schema.prisma");
for (const model of ["BillingPlan", "BillingPlanVersion"]) {
  const block = schema.slice(schema.indexOf(`model ${model} {`)).split("\n}")[0];
  assert.match(block, /nameEn\s+String\?/, model);
  assert.match(block, /descriptionEn\s+String\?/, model);
}
const migration = read("prisma/migrations/20261226170000_billing_offer_english/migration.sql");
assert.doesNotMatch(migration, /\b(DROP|DELETE|TRUNCATE|NOT NULL)\b/);
assert.match(migration, /v\."retiredAt" IS NULL AND v\."name" = p\."name" AND v\."description" = p\."description"/, "A past version is never rewritten.");

// 3. Writing: silence keeps the English text, an empty field removes it. Version and audit keep the four texts.
const route = read("app/api/admin/billing-plans/[id]/route.ts");
assert.match(route, /nameEn === undefined \? current\.nameEn : parsed\.data\.nameEn \|\| null/);
assert.match(route, /descriptionEn === undefined \? current\.descriptionEn : parsed\.data\.descriptionEn \|\| null/);
const four = (row) => `name: ${row}.name, nameEn: ${row}.nameEn, description: ${row}.description, descriptionEn: ${row}.descriptionEn`;
for (const [row, count] of [["current", 2], ["next", 1], ["updated", 1]]) assert.equal(route.split(four(row)).length - 1, count, `billing-plans: the four texts of ${row}`);

// 4. Reading: every surface asks offerText, none shows the French name by itself.
for (const file of ["app/tarifs/page.tsx", "app/billing/page.tsx", "lib/account/personal-workspace.ts", "lib/console/console-billing.ts", "lib/console/console-organizations.ts", "lib/console/console-payments.ts", "lib/console/console-client-record.ts", "lib/console/console-ai-configuration.ts", "lib/console/registers/subscription-history.ts", "components/admin/manual-subscription-payments-admin.tsx"]) assert.match(read(file), /\bofferText\(/, file);
const billing = read("app/billing/page.tsx");
assert.doesNotMatch(billing, /\{[\w.?]*(plan|offer)\??\.name[ }]|positioningFr|\.capabilityLabel/, "Subscription: an offer or a level shown in French only.");
for (const file of ["components/billing/billing-plans.tsx", "components/billing/organization-billing-plans.tsx"]) assert.match(read(file), /lang=\{plan\.nameLang\}[\s\S]*lang=\{plan\.descriptionLang\}/, file);

// 5. The assistant knows both names and is told which one to use.
const catalogue = read("lib/billing/commercial-catalog.ts");
assert.match(catalogue, /Nom en anglais: \$\{offer\.nameEn\}/);
assert.match(catalogue, /Dans une réponse en anglais, cite une offre par son nom en anglais\./);
const revision = catalogue.slice(catalogue.indexOf("const revisionInput"), catalogue.indexOf("const revision = createHash"));
assert.match(revision, /nameEn: offer\.nameEn[\s\S]*descriptionEn: offer\.descriptionEn/, "A new translation must refresh what the assistant has in memory.");

// 6. The Console: both languages side by side, a missing translation is seen, a stale one is questioned.
const manager = read("components/admin/billing-plan-manager.tsx");
for (const text of ["Textes en français", "Textes en anglais", "Anglais manquant", "Vérifiez que le texte anglais dit toujours la même chose.", "Historique des versions"]) assert.ok(manager.includes(text), text);
assert.doesNotMatch(manager, /aiModeFr/, "The English Console showed the role of the assistant in French.");
console.log("PASS offers in French and English #1339 — one rule, history, audit, assistant and Console.");
