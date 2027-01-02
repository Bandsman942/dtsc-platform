import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { pathToFileURL } from "node:url";
import ts from "typescript";

/** Version of the texts and their digest. A changed text needs both languages, a new version and a new digest. */
const RELEASE = { version: "2027-01-04", digest: "6920a4b0abbddabb" };

const folder = mkdtempSync(join(tmpdir(), "legal-texts-"));
process.on("exit", () => rmSync(folder, { recursive: true, force: true }));
const read = (path) => readFileSync(path, "utf8");
async function load(path, extra = "") {
  const source = extra + read(path).replace(/^import[\s\S]*?;$/gm, "");
  const file = join(folder, `${basename(path, ".ts")}.mjs`);
  writeFileSync(file, ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText);
  return import(pathToFileURL(file).href);
}

const { laws } = await load("lib/legal/references.ts");
const pages = ["terms", "privacy", "cookies"];
const documents = {};
for (const page of pages) for (const locale of ["fr", "en"]) documents[`${page}-${locale}`] = Object.values(await load(`lib/legal/${page}-${locale}.ts`))[0];

const strings = (value, path = "") => typeof value === "string" ? [[path, value]] : value && typeof value === "object" ? Object.entries(value).flatMap(([key, item]) => strings(item, `${path}.${key}`)) : [];
const FRENCH = /[éèêëàâçùûôîïœ«»]|(?<![\w/#-])(?:le|la|les|des|du|une|et|ou|pour|par|sur|dans|avec|vos|votre|nos|notre|est|sont|qui|aux|vous|nous|données|entreprise)(?![\w-])/i;
const problems = [];

// 1. Both languages say the same thing: same articles, same rows, same laws, same numbers.
for (const page of pages) {
  const [fr, en] = [documents[`${page}-fr`], documents[`${page}-en`]];
  assert.deepEqual(strings(en).map(([path]) => path), strings(fr).map(([path]) => path), `${page}: both languages need the same articles, points and rows.`);
  assert.deepEqual(en.sections.map((section) => section.id), fr.sections.map((section) => section.id), `${page}: a link to an article must work in both languages.`);
  assert.equal(new Set(fr.sections.map((section) => section.id)).size, fr.sections.length);
  const french = new Map(strings(fr));
  for (const [path, text] of strings(en)) {
    const numbers = (value) => value.match(/\d+/g) ?? [];
    assert.deepEqual(numbers(text), numbers(french.get(path)), `${page}${path}: the numbers differ between the two languages.`);
    if (/\.(id|law|type)$/.test(path)) assert.equal(text, french.get(path));
    else if (FRENCH.test(text)) problems.push(`${page}-en${path}: « ${text.slice(0, 80)} »`);
  }
  for (const section of fr.sections) {
    assert.ok(section.summary.length <= 130, `${page} ${section.id}: the summary is one short sentence.`);
    assert.ok(section.references.length, `${page} ${section.id}: each article quotes the law it applies.`);
    for (const { law } of section.references) assert.ok(laws[law], `${page} ${section.id}: unknown law ${law}`);
    for (const block of section.blocks) if (block.type === "table") for (const row of block.rows) assert.equal(row.length, block.head.length, `${page} ${section.id}: incomplete row « ${row[0]} »`);
  }
  assert.ok(fr.sections.some((section) => section.references.some(({ law }) => law === "digitalCode")));
}
assert.deepEqual(problems, [], "French text in the English version.");
for (const [key, law] of Object.entries(laws)) {
  assert.match(law.href, /^https:\/\//, key);
  assert.ok(law.fr.name && law.en.name && law.fr.purpose && law.en.purpose, key);
}
// The articles quoted belong to Books I to III of the Digital Code, which end at article 270.
for (const [name, document] of Object.entries(documents)) for (const section of document.sections) for (const { law, articles } of section.references) if (law === "digitalCode") {
  const numbers = articles.match(/\d+/g).map(Number);
  assert.ok(numbers.every((number, index) => number >= 1 && number <= 270 && (index === 0 || number > numbers[index - 1])), `${name} ${section.id}: articles in ascending order, « ${articles} »`);
}

// 2. The texts describe what the code does.
const files = (directory) => readdirSync(directory, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile() && /\.tsx?$/.test(entry.name)).map((entry) => join(entry.parentPath, entry.name));
const code = [...["app", "components", "lib"].flatMap(files).filter((file) => !/lib\/legal\//.test(file)), "middleware.ts"].map((file) => [file, read(file)]);
const cookies = new Set();
for (const [, source] of code) {
  if (!/cookies\.set\(|cookies\(\)\)\.set\(|[sS]tore\.set\(|document\.cookie = /.test(source)) continue;
  for (const [, name] of source.matchAll(/document\.cookie = `([\w-]+)=/g)) cookies.add(name);
  for (const [, name] of source.matchAll(/const COOKIE = "([^"]+)"/g)) cookies.add(name);
  for (const [, constant] of source.matchAll(/\.set\((\w*COOKIE)\b/g)) if (constant !== "COOKIE") {
    const name = code.map(([, text]) => text.match(new RegExp(`${constant} = "([^"]+)"`))?.[1]).find(Boolean);
    assert.ok(name, `Cookie name not found: ${constant}`);
    cookies.add(name);
  }
}
if (/"dtsc_companies_"/.test(read("app/company/page.tsx"))) cookies.add("dtsc_companies_…");
const listed = documents["cookies-fr"].sections.find((section) => section.id === "liste").blocks.find((block) => block.type === "table").rows.map(([name]) => name);
assert.deepEqual([...cookies].sort(), [...listed].sort(), "The cookie policy must list exactly the cookies set by the code.");

const all = strings(documents["privacy-fr"]).map(([, text]) => text).join("\n");
const facts = [
  ["lib/session-config.ts", /SESSION_ABSOLUTE_MAX_AGE_SECONDS = 30 \* 24 \* 60 \* 60/, "Session: 30 days"],
  ["lib/session-config.ts", /SESSION_DEFAULT_IDLE_TIMEOUT_MINUTES[^=]*= 30;/, "Idle time: 30 minutes"],
  ["lib/auth/known-browser.ts", /MAX_AGE = 180 \* 24 \* 60 \* 60/, "Recognized browser: 180 days"],
  ["lib/auth/step-up.ts", /FIVE_MINUTES = 5 \* 60;/, "Identity check: 5 minutes"],
  ["lib/auth/mfa-challenge.ts", /FIVE_MINUTES = 5 \* 60 \* 1000/, "Two-factor sign-in: 5 minutes"],
  ["app/api/enterprise/[organizationId]/retail/active-customer/route.ts", /maxAge: 8 \* 60 \* 60/, "Retail customer: 8 hours"],
  ["components/auth/auth-form.tsx", /minLength=\{12\}/, "Password: 12 characters"],
  ["lib/enterprise-ai/validators.ts", /const retentionDays = z\.coerce\.number\(\)\.int\(\)\.min\(30\)\.max\(3650\);/, "Company assistant: 30 to 3650 days"],
  ["prisma/schema.prisma", /model EnterpriseAiSetting \{[^}]*retentionDays +Int +@default\(365\)/, "Company assistant: 365 days by default"],
  ["lib/enterprise-ai/retention.ts", /DELETED_CONTENT_DAYS = 29;/, "Company assistant: deleted content erased within 30 days"],
  ["lib/ai/providers/openai-responses.ts", /store: false/, "OpenAI: answers not stored"],
  ["lib/ai/catalog.ts", /code: "OPENAI",(?:(?!\n};)[\s\S])*?backup: true,/, "OpenAI: answers as a backup"],
  ["lib/ai/embeddings.ts", /providerCode: "OPENAI",/, "Documents of an assistant: prepared by OpenAI"],
  ["lib/ai/mcp/public-knowledge-brave.ts", /https:\/\/api\.search\.brave\.com/, "Web search: Brave Search"],
  ["lib/ai/assistant-attachment-contract.ts", /pendingHours: 24,/, "Attached file never sent: 24 hours"],
  ["lib/data-retention.ts", /apiLogRetentionDays: 90,\s+apiLogAnonymizeAfterDays: 30,/, "Technical logs: 90 days, shortened after 30"],
  ["lib/settings.ts", /notificationRetentionDays: 60,/, "Notifications: 60 days by default"],
  ["lib/notification-retention.ts", /MAX_NOTIFICATION_RETENTION_DAYS = 365;/, "Notifications: 365 days at most"],
  ["lib/ai/providers/openrouter-chat-completions.ts", /data_collection: "deny", zdr: true/, "OpenRouter: no retention, no collection"],
];
for (const [file, pattern, fact] of facts) assert.match(read(file), pattern, `${fact}: the code changed, correct lib/legal in both languages.`);
assert.match(all, /180 jours/);
// Every service that receives content from the assistants is named (#1505).
const providers = documents["privacy-fr"].sections.find((section) => section.id === "prestataires").blocks.find((block) => block.type === "table").rows.map(([name]) => name);
for (const name of ["OpenRouter", "OpenAI", "Brave Search"]) assert.ok(providers.includes(name), `${name} is missing from the providers.`);
const brave = read("lib/ai/mcp/public-knowledge-brave.ts");
assert.deepEqual([...brave.matchAll(/url\.searchParams\.set\("([^"]+)"/g)].map(([, name]) => name).filter((name) => /user|mail|account|organization|name|ip/i.test(name)), [], "The policy says that a web search carries neither name nor account.");

// Documents, partners and health insurance (#1562): who receives what. A change in the code changes the policy.
const { isKnowledgePreparationRefused, KNOWLEDGE_SUBJECTS } = await load("lib/enterprise-ai/knowledge-classification.ts", read("lib/ai/data-sensitivity.ts"));
for (const moduleCode of KNOWLEDGE_SUBJECTS) {
  for (const confidentiality of ["INTERNAL", "CONFIDENTIAL", "MANAGERS_ONLY"]) {
    assert.equal(isKnowledgePreparationRefused({ confidentiality, sectorCode: "COMMERCE_RETAIL", moduleCode }), moduleCode !== "", `The policy says that a document about ${moduleCode || "a general subject"} is ${moduleCode ? "refused" : "sent"}.`);
    for (const sectorCode of ["HEALTH_CARE", "PHARMACY"]) assert.equal(isKnowledgePreparationRefused({ confidentiality, sectorCode, moduleCode }), true, "Healthcare and pharmacy: public documents only.");
  }
  assert.equal(isKnowledgePreparationRefused({ confidentiality: "PUBLIC", sectorCode: "HEALTH_CARE", moduleCode }), false, "A public document is accepted.");
}
assert.match(read("lib/rag.ts"), /const PERSONAL_DOCUMENT = \["INTERNAL"\]/, "The policy says that personal documents are not sorted.");
const { PARTNER_API_SCOPES } = await load("lib/partner-api/scopes.ts");
assert.deepEqual([...PARTNER_API_SCOPES], ["partner:read", "pharmacy.catalog:read", "pharmacy.stock:read", "health.appointment-slots:read"], "Partners read something else: say it in the policy.");
const insurance = read("lib/enterprise/health-insurance-connectors/registry.ts");
assert.deepEqual([...insurance.matchAll(/^  code: "([^"]+)"/gm)].map(([, code]) => code), ["HIRMS_HSL"], "Another insurer receives data: name it in the policy.");
assert.match(read("lib/enterprise/health-insurance-connectors/service.ts"), /memberLastFour: data\.memberNumber\.slice\(-4\)/, "The policy says that only the last four digits are kept.");
for (const locale of ["fr", "en"]) for (const [id, expected] of [["sensibles", /MSO \/ HIRMS/], ["ia", /(?:refuse un document|refuses a document)/], ["acces", /(?:logiciel partenaire|[Pp]artner software)/]]) {
  assert.match(JSON.stringify(documents[`privacy-${locale}`].sections.find((section) => section.id === id)), expected, `privacy-${locale}: ${id}`);
}

// Help from DTSC (#1552): who reads, what, for how long and who decides. The agreement, the subjects and the label are those of the code.
const assistance = await load("lib/assistance/catalog.ts");
assert.equal(Math.max(...assistance.ASSISTANCE_HOURS), 24, "The policy says 24 hours at most.");
assert.deepEqual(assistance.ASSISTANCE_SUBJECT_CODES, ["settings", "sales", "purchases", "stock", "finance"], "A new subject changes what a person from DTSC can see: say it in the policy.");
assert.deepEqual(assistance.subjectsForCompany({ sectorCode: "COMMERCE_RETAIL", sensitiveModules: true }), ["settings"], "The policy says that patient files and prescriptions stay closed.");
const access = read("lib/assistance/access.ts");
assert.match(access, /findFirst\(\{ where: \{ id, requestedById: userId \}/, "Only the person named in the request reads.");
assert.match(access, /export async function answerAssistance\([\s\S]*?if \(await isDtscAccount\(userId\)\) return refuse\("DTSC_CANNOT_ANSWER"\)/, "The company agrees, never DTSC.");
assert.doesNotMatch(read("lib/assistance/reading.ts"), /\.(?:create|createMany|update|updateMany|upsert|delete|deleteMany)\(/, "The policy says that this person cannot change anything.");
const label = read("components/enterprise/enterprise-admin-panels.tsx").match(/fromDtsc \? <StatusBadge[^>]*>\{english \? "([^"]+)" : "([^"]+)"\}/);
assert.ok(label, "The label of a DTSC account in the list of team members was not found.");
for (const [locale, quoted] of [["en", `“${label[1]}”`], ["fr", `« ${label[2]} »`]]) {
  const who = documents[`privacy-${locale}`].sections.find((section) => section.id === "acces");
  assert.ok(JSON.stringify(who).includes(quoted), `${locale}: the policy quotes the label ${quoted}.`);
}
const visit = read("prisma/schema.prisma").match(/model SiteVisit \{[\s\S]*?\n\}/)[0];
assert.doesNotMatch(visit, /ipAddress|userId|visitorId/, "The policies say that a visit is recorded without identifying the visitor.");

// 3. Page, version recorded at sign-up and identity.
const page = read("components/public/legal-page.tsx");
assert.match(read("lib/account-consent.ts"), new RegExp(`ACCOUNT_LEGAL_DOCUMENT_VERSION = "${RELEASE.version}"`), "The version accepted at sign-up is the one of the published texts.");
assert.match(page, /ACCOUNT_LEGAL_DOCUMENT_VERSION/);
assert.match(page, /<LegalTranslationNotice \/>/, "The English version must say which version applies.");
assert.doesNotMatch(page.replace(/\/\*[\s\S]*?\*\//g, ""), /[éèêàçùôî]|font-(?:bold|extrabold|black)|#[0-9a-f]{3,6}\b/i, "Visible text comes from the catalogue; weight 600 at most, colors from the design system.");
for (const [path, key] of [["conditions-utilisation", "terms"], ["politique-confidentialite", "privacy"], ["politique-cookies", "cookies"]]) assert.match(read(`app/${path}/page.tsx`), new RegExp(`<LegalPage page="${key}" locale=\\{await getPublicLocale\\(\\)\\} />`));
assert.match(page, /rows\.filter\(\(\[, value\]\) => value\)/, "A legal detail that DTSC has not provided is not displayed.");

const digest = createHash("sha256").update(JSON.stringify([documents, laws])).digest("hex").slice(0, 16);
assert.equal(digest, RELEASE.digest, "A legal text changed: update both languages, ACCOUNT_LEGAL_DOCUMENT_VERSION, then RELEASE here. The owner reviews it before publication.");
console.log(`PASS legal texts #1355 — ${pages.map((name) => documents[`${name}-fr`].sections.length).join(" + ")} articles in two languages, ${cookies.size} cookies, ${Object.keys(laws).length} laws.`);
