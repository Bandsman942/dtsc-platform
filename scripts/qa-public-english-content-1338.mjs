import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { pathToFileURL } from "node:url";
import ts from "typescript";

const folder = mkdtempSync(join(tmpdir(), "public-wording-"));
process.on("exit", () => rmSync(folder, { recursive: true, force: true }));
const read = (path) => readFileSync(path, "utf8");

// Load a wording module without its imports: icons and the server-only helpers are irrelevant here.
const withoutImports = (path) => read(path).replace(/^import[\s\S]*?;$/gm, "");
async function load(path, extra = "") {
  const source = withoutImports(path);
  const { outputText } = ts.transpileModule(extra + source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } });
  const file = join(folder, `${basename(path, ".ts")}.mjs`);
  writeFileSync(file, outputText);
  return import(pathToFileURL(file).href);
}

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

const icons = [...read("lib/public-site.ts").match(/import \{([\s\S]*?)\} from "lucide-react"/)[1].matchAll(/\b([A-Z]\w+)\b/g)].map(([, name]) => name).filter((name) => name !== "LucideIcon");
globalThis.__dtsc = (await load("lib/dtsc.ts")).dtsc;
const stubs = `const { __dtsc: dtsc } = globalThis; ${icons.map((name) => `const ${name} = "${name}";`).join(" ")}\n`;
const french = await load("lib/public-site.ts", stubs);
globalThis.__publicSite = french;
const english = await load("lib/public-site-en.ts", `const { __dtsc: dtsc } = globalThis; const { publicLongPages, serviceCards, solutionsCards } = globalThis.__publicSite;\n${withoutImports("lib/public-site-wording.ts")}${withoutImports("lib/public-site-company-en.ts")}`);
const longPages = Object.keys(french.publicLongPages);
assert.equal(longPages.length, 5);
for (const key of longPages) compare(`public-site ${key}`, french.publicLongPages[key], english.getPublicLongPage(key, "en"));

globalThis.__publicContent = await load("lib/public-content.ts");
const infoPages = await load("lib/public-content-en.ts", "const { publicPages } = globalThis.__publicContent;\n");
assert.deepEqual(Object.keys(globalThis.__publicContent.publicPages).sort(), ["ai", "bi", "data"]);
for (const key of ["ai", "bi", "data"]) compare(`public-content ${key}`, globalThis.__publicContent.publicPages[key], infoPages.getPublicPage(key, "en"));
for (const key of longPages) for (const image of english.getPublicLongPage(key, "en").heroImages) assert.doesNotMatch(image, /^\/hero-images\//, `${key}: this visual contains French text.`);
assert.equal(english.getPublicLongPage("services", "fr"), french.publicLongPages.services);
assert.deepEqual(problems, []);

// Links from the homepage to a section of the Services page must land on that section.
const home = read("lib/public-i18n/home.ts");
const anchors = new Set(french.publicLongPages.services.deepDives.map((item) => item.id));
const homeAnchors = [...home.matchAll(/"\/services#([\w-]+)"/g)];
assert.equal(homeAnchors.length, 8);
for (const [, anchor] of homeAnchors) assert.ok(anchors.has(anchor), `Homepage link to a missing section: #${anchor}`);
assert.match(read("components/public/corporate-page.tsx"), /id=\{item\.id\}/);
assert.match(read("components/public/public-shell.tsx"), /<PublicSectionTarget \/>/, "Without it, links to a section stay at the top of the page.");

// Visible wording stays in the catalogues, never in the pages or components.
const pages = ["app/page.tsx", ...["services", "solutions", "tarifs", "secteurs", "projets", "a-propos", "contact", "bi-kpi", "ia-entreprise", "data-afrique"].map((name) => `app/${name}/page.tsx`)];
const translated = [...pages, ...["corporate-page", "info-page", "contact-newsletter-section", "dtsc-agent-widget", "hero-image-carousel", "public-language-notice", "public-shell", "home/ledger-carousel", "home/need-finder"].map((name) => `components/public/${name}.tsx`)];
for (const file of translated) {
  const code = read(file).replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, "");
  assert.doesNotMatch(code, /[éèêàçùôî]|=== "en" \? "|>\s*[A-Z][a-z]+ [a-z]+[^<{}]*</, `${file}: visible text must come from lib/public-i18n.`);
}
for (const file of pages) assert.match(read(file), /generateMetadata = [^\n]*publicPageMetadata\([\s\S]*export default async function[\s\S]*getPublicLocale\(\)/, `${file}: title and content must follow the language.`);

// Every public page declares the language of its content. Legal pages: qa-legal-texts-1355.mjs.
for (const file of ["app/page.tsx", "app/tarifs/page.tsx", "app/contact/page.tsx", "components/public/corporate-page.tsx", "components/public/info-page.tsx"]) assert.match(read(file), /<main lang=/, `${file}: language of the content is missing.`);
assert.match(read("components/public/public-shell.tsx"), /<header lang=\{locale\}[\s\S]*<footer lang=\{locale\}/);

// Published offers: every seeded text has an English version, found by its exact French wording.
const catalogue = read("lib/billing/commercial-catalog.ts");
const bootstrap = JSON.parse(read("config/billing-plans.bootstrap.json"));
const { OFFER_TEXTS_EN } = await load("lib/billing/offer-texts-en.ts");
const seeded = [...read("prisma/migrations/20260506113000_billing_maishapay/migration.sql").matchAll(/^  \('\w+', '([^']+)', '\w+', '([^']+)', \d/gm)].flatMap(([, name, description]) => [name, description]);
assert.equal(seeded.length, 8);
for (const text of [...seeded, ...bootstrap.flatMap((plan) => [plan.name, plan.description])]) assert.ok(OFFER_TEXTS_EN[text] && !FRENCH.test(OFFER_TEXTS_EN[text]), `Offer text without an English version: ${text}`);
for (const field of ["aiModeEn", "highlightsEn"]) assert.equal([...catalogue.matchAll(new RegExp(`^    ${field}: ["\\[]`, "gm"))].length, bootstrap.length, `Offers: ${field}`);
assert.match(catalogue, /nameEn: OFFER_TEXTS_EN\[plan\.name\] \?\? null/);
assert.match(catalogue, /descriptionEn: OFFER_TEXTS_EN\[plan\.description\] \?\? null/);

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
console.log(`PASS public English content #1338 — ${catalogues.length} catalogues, ${longPages.length + 3} long pages, offers and language of each page.`);
