import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { registerHooks } from "node:module";

registerHooks({
  resolve: (specifier, context, next) => next(specifier.startsWith("@/") ? new URL(`../${specifier.slice(2)}.ts`, import.meta.url).href : specifier, context),
});
const read = (path) => readFileSync(path, "utf8");
const load = (path) => import(`../${path}`);

// Same keys, same number of items and same links in both languages.
function shape(value, path = "") {
  if (Array.isArray(value)) return [`${path}[${value.length}]`, ...value.flatMap((item, index) => shape(item, `${path}[${index}]`))];
  if (value && typeof value === "object") return Object.keys(value).sort().flatMap((key) => shape(value[key], `${path}.${key}`));
  return /\.(href|id|tone)$/.test(path) ? [`${path}=${value}`] : [path];
}
const strings = (value, path = "") => {
  if (typeof value === "string") return [[path, value]];
  if (value && typeof value === "object") return Object.entries(value).flatMap(([key, item]) => strings(item, `${path}.${key}`));
  return [];
};

// "LA" in capitals is the Legal Advisor. French words that never appear in English text; "Data", "Solutions" or "Services" are the same in both languages.
const FRENCH = /[éèêëàâçùûôîïœ«»]|(?<![\w/#-])(?:le|la|les|des|du|une|et|ou|pour|par|sur|dans|avec|vos|votre|nos|notre|est|sont|qui|aux|vous|nous|levier|leviers|numériques?|entreprise|entreprises|secteur|secteurs|données|métier)(?![\w-])/i;
const problems = [];
function compare(name, fr, en) {
  assert.deepEqual(shape(en), shape(fr), `${name}: the French and English versions must have the same structure and links.`);
  for (const [path, text] of strings(en)) {
    if (/\.(href|id|icon|heroImage|tone|openGraphLocale)|heroImages|sources|keywords/.test(path)) continue;
    if (!text.trim()) problems.push(`${name}.en${path}: empty text`);
    else if (FRENCH.test(text.replace(/\/[a-z-]+|\bLA\b/g, ""))) problems.push(`${name}.en${path}: French text « ${text.slice(0, 80)} »`);
  }
}

const catalogues = readdirSync("lib/public-i18n").filter((file) => file.endsWith(".ts"));
assert.ok(catalogues.length >= 10);
for (const file of catalogues) {
  const wordings = Object.entries(await load(`lib/public-i18n/${file}`)).filter(([, value]) => value?.fr && value?.en);
  assert.ok(wordings.length, `${file}: French and English versions expected.`);
  for (const [name, wording] of wordings) compare(`${file} ${name}`, wording.fr, wording.en);
}

assert.deepEqual(problems, []);

assert.match(read("components/public/public-shell.tsx"), /<PublicSectionTarget \/>/, "Without it, links to a section stay at the top of the page.");

// Visible wording stays in the catalogues, never in the pages or components.
const pages = ["app/page.tsx", ...["services", "dtsc-platform", "tarifs", "secteurs", "projets", "a-propos", "contact", "data-afrique", "ressources"].map((name) => `app/${name}/page.tsx`)];
const translated = [...pages, "app/services/[slug]/page.tsx", "app/ressources/[slug]/page.tsx", "app/offline/page.tsx", ...["dtsc-agent-widget", "publication-engagement", "public-language-notice", "public-shell", "home/ledger-carousel", "home/need-finder", "site/offer-tabs", "site/service-facts", "site/service-sample", "site/sector-finder", "site/project-list", "site/project-ideas", "site/team", "site/page-photo", "site/contact-form", "site/newsletter-form", "site/reading-header"].map((name) => `components/public/${name}.tsx`)];
for (const file of translated) {
  const code = read(file).replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, "");
  assert.doesNotMatch(code, /[éèêàçùôî]|=== "en" \? "|>\s*[A-Z][a-z]+ [a-z]+[^<{}]*</, `${file}: visible text must come from lib/public-i18n.`);
}
for (const file of pages) assert.match(read(file), /generateMetadata = [^\n]*publicPageMetadata\([\s\S]*export default async function[\s\S]*getPublicLocale\(\)/, `${file}: title and content must follow the language.`);
assert.match(read("app/services/[slug]/page.tsx"), /publicPageMetadata\(servicePath\(id\), \{ fr: wording\("fr"\), en: wording\("en"\) \}\)[\s\S]*getPublicLocale\(\)/);

// Every public page declares the language of its content. Legal pages: qa-legal-texts-1355.mjs.
for (const file of ["app/page.tsx", "app/services/page.tsx", "app/services/[slug]/page.tsx", "app/dtsc-platform/page.tsx", "app/tarifs/page.tsx", "app/contact/page.tsx", "app/secteurs/page.tsx", "app/projets/page.tsx", "app/a-propos/page.tsx", "app/data-afrique/page.tsx", "app/ressources/page.tsx", "app/ressources/[slug]/page.tsx"]) assert.match(read(file), /<main lang=/, `${file}: language of the content is missing.`);
assert.match(read("components/public/public-shell.tsx"), /<header lang=\{locale\}[\s\S]*<footer lang=\{locale\}/);

// Published offers: every seeded offer has its English texts. Offers written before #1339 receive theirs from the migration.
const catalogue = read("lib/billing/commercial-catalog.ts");
const bootstrap = JSON.parse(read("config/billing-plans.bootstrap.json"));
const backfill = Object.fromEntries([...read("prisma/migrations/20261226170000_billing_offer_english/migration.sql").matchAll(/WHEN '([^']+)' THEN '([^']+)'/g)].map(([, french, english]) => [french, english]));
const seeded = [...read("prisma/migrations/20260506113000_billing_maishapay/migration.sql").matchAll(/^  \('\w+', '([^']+)', '\w+', '([^']+)', \d/gm)].flatMap(([, name, description]) => [name, description]);
assert.equal(seeded.length, 8);
for (const text of [...seeded, ...bootstrap.flatMap((plan) => [plan.name, plan.description])]) assert.ok(backfill[text] && !FRENCH.test(backfill[text]), `Offer text without an English version: ${text}`);
for (const plan of bootstrap) assert.deepEqual([plan.nameEn, plan.descriptionEn], [backfill[plan.name], backfill[plan.description]], `${plan.id}: a new database and an existing one must show the same English.`);
for (const field of ["aiModeEn", "highlightsEn"]) assert.equal([...catalogue.matchAll(new RegExp(`^    ${field}: ["\\[]`, "gm"))].length, bootstrap.length, `Offers: ${field}`);
assert.match(catalogue, /nameEn: plan\.nameEn,\n\s*descriptionEn: plan\.descriptionEn,/);

const { formatPublicNumber, formatStorage } = await load("lib/public-i18n/pricing.ts");
assert.equal(formatPublicNumber(120000, "en"), "120,000");
assert.match(formatPublicNumber(120000, "fr"), /^120\s000$/);
assert.equal(formatStorage(10240, "en"), "10 GB");
assert.equal(formatStorage(500, "fr"), "500 Mo");

const route = read("app/api/public/dtsc-agent/route.ts");
assert.match(route, /publicAssistantCopy\[locale\]\.replies/);
assert.match(route, /locale === "en" \? ENGLISH_ASSISTANT_GUIDANCE/);
assert.doesNotMatch(route, /reply: "/, "Fixed assistant answers must come from the catalogue.");
assert.ok(read("app/sitemap.ts").includes('path: "/tarifs"'));
console.log(`PASS public English content #1338 — ${catalogues.length} catalogues, offers and language of each page.`);
