import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { existsSync, readFileSync } from "node:fs";

registerHooks({
  resolve: (specifier, context, next) => next(specifier.startsWith("@/") ? new URL(`../${specifier.slice(2)}.ts`, import.meta.url).href : specifier, context),
});
const { servicesCopy } = await import("../lib/public-i18n/services.ts");
const { platformCopy } = await import("../lib/public-i18n/platform.ts");
const { publicHomeCopy } = await import("../lib/public-i18n/home.ts");
const { serviceIds, servicePath } = await import("../lib/public-urls.ts");
const { issueCodes, publicSiteContent, siteSections, siteSectionSchemas } = await import("../lib/public-content/site-content.ts");
const { defaultRegisters } = await import("../lib/public-content/default-registers.ts");
const read = (path) => readFileSync(path, "utf8");

// 1. Seven services, one page each, in the same order everywhere. The home page repeats their sentence, never another one.
for (const locale of ["fr", "en"]) {
  const { items } = servicesCopy[locale];
  assert.deepEqual(items.map(({ id }) => id), serviceIds, locale);
  assert.equal(new Set(items.map(({ description }) => description)).size, items.length, "each page has its own description for search engines");
  for (const item of items) {
    assert.match(item.quote, /^(«\u00a0.*\u00a0»|“.*”)$/, item.id);
    assert.ok(item.description.length <= 170, `${locale} ${item.id}: description of ${item.description.length} characters`);
    assert.deepEqual([item.receive.length, item.changes.length, item.sample.rows.length, item.tasks.length, item.questions.length], [4, 3, 4, 4, 2], item.id);
  }
  const needs = publicHomeCopy[locale].needs.items;
  for (const item of items) assert.ok(needs.some((need) => need.quote === item.quote && need.href === servicePath(item.id)), `${locale}: the home page leads to ${item.id}`);
  // The only total of the samples is right.
  const figure = (row) => Number(row.cells[1].replace(/\D/g, ""));
  const [a, b, c, total] = items[0].sample.rows;
  assert.equal(figure(total), figure(a) + figure(b) + figure(c), `${locale}: total of the sample`);
}

// 2. A usual time, a starting price and a real example come from the Console only.
const facts = { id: "f", visible: true, service: "training", delayFr: "Deux semaines", delayEn: null, priceFr: null, priceEn: null, exampleFr: "Un.\n\nDeux.", exampleEn: "One." };
const codes = (value) => issueCodes(siteSectionSchemas.services.safeParse(value).error?.issues ?? []);
assert.deepEqual(codes([facts]), {});
assert.deepEqual(codes([{ ...facts, delayFr: " ", exampleFr: null }]), { "0.delayFr": "ONE_FACT" });
assert.deepEqual(codes([{ ...facts, visible: false, delayFr: null, exampleFr: null }]), {}, "a draft can wait");
assert.deepEqual(codes([facts, { ...facts, id: "g" }]), { "1.service": "SERVICE_TWICE" });
assert.ok(!siteSectionSchemas.services.safeParse([{ ...facts, service: "unknown" }]).success);
const shown = (items, locale) => publicSiteContent({ ...Object.fromEntries(siteSections.map((section) => [section, []])), registers: defaultRegisters, services: items }, locale).services;
assert.deepEqual(shown([{ ...facts, visible: false }], "fr"), {});
assert.deepEqual(shown([facts], "fr"), { training: { id: "f", delay: "Deux semaines", price: null, example: ["Un.", "Deux."] } });
assert.equal(shown([facts], "en").training.lang, "fr", "a missing translation shows the French text, declared as French");
assert.match(read("app/services/[slug]/page.tsx"), /\{facts \? <ServiceFacts /, "Nothing is shown while DTSC has entered nothing.");

// 3. The words of a client, not those of the trade.
const JARGON = /\bleviers?\b|\bworkflows?\b|\bKPIs?\b|\breporting\b|\btenant\b|\bRBAC\b|canonique|canonical|\bPOC\b|\bscalab|\bbooster\b|digitalis|\bquotas?\b|\bbackend\b/i;
for (const file of ["services", "platform", "pricing"]) assert.doesNotMatch(read(`lib/public-i18n/${file}.ts`), JARGON, file);
// A price is written once, in the billing catalogue.
assert.doesNotMatch(read("lib/public-i18n/pricing.ts") + read("lib/public-i18n/platform.ts"), /\d[\s\u00a0]*(?:USD|\$)|\$\d/);
assert.match(read("app/tarifs/page.tsx"), /export const dynamic = "force-dynamic";/);

// 4. Real screens, in both languages, announced as an example.
for (const locale of ["fr", "en"]) {
  for (const screen of ["dashboard", "stock"]) assert.ok(existsSync(`public/brand/dtsc-platform-${screen}-${locale}.webp`), `${screen} ${locale}`);
  assert.match(platformCopy[locale].screens.caption, /exemple|sample/);
}

// 5. Links already shared toward a section of the old Services page still land on the right service.
for (const anchor of ["data-bi", "intelligence-artificielle", "solutions-digitales", "audit-optimisation", "formations", "marketing-digital", "imprimerie-numerique"]) assert.ok(read("app/services/page.tsx").includes(`"${anchor}"`), anchor);
for (const file of ["lib/public-search.ts", "components/public/public-links.ts", "app/sitemap.ts"]) assert.doesNotMatch(read(file), /"\/(?:solutions|bi-kpi|ia-entreprise)"/, `${file}: address of a page that no longer exists`);
console.log(`PASS public offer #1383 — ${serviceIds.length} services in 2 languages, facts entered in the Console, DTSC Platform and prices.`);
