import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

delete process.env.DTSC_CONTACT_EMAIL;
registerHooks({
  resolve: (specifier, context, next) => next(specifier.startsWith("@/") ? new URL(`../${specifier.slice(2)}.ts`, import.meta.url).href : specifier, context),
});
const { defaultDtscIdentity: original, dtscIdentityFields, dtscIdentitySchema, identityForAssistant, identityLocation, identityStructuredData, jsonLd, legalIdentityFields, resolveDtscIdentity, withIdentity } = await import("../lib/identity/dtsc-identity.ts");
const read = (path) => readFileSync(path, "utf8");

// 1. Checks applied to what the Console sends.
assert.deepEqual(dtscIdentitySchema.parse(original), original, "the default identity is valid");
const check = (values) => dtscIdentitySchema.safeParse({ ...original, ...values });
const code = (values) => check(values).error?.issues.map((issue) => issue.message);
for (const field of ["name", "fullName", "sloganFr", "sloganEn", "email", "whatsapp", "website", "city", "countryFr", "countryEn"]) assert.equal(code({ [field]: "  " })[0], "REQUIRED", field);
for (const field of [...legalIdentityFields, "phone", "facebookUrl", "instagramUrl", "xUrl", "linkedinUrl"]) assert.equal(check({ [field]: "  " }).data[field], null, `${field}: empty means not provided`);
assert.deepEqual(code({ email: "contact@" }), ["EMAIL"]);
assert.deepEqual(code({ whatsapp: "0971935917" }), ["PHONE"]);
assert.deepEqual(code({ fullName: "</script><script>" }), ["CHARACTERS"]);
assert.deepEqual(code({ address: "a\nb" }), ["CHARACTERS"]);
assert.deepEqual(code({ website: "javascript:alert(1)" }), ["WEBSITE"]);
assert.equal(check({ website: "https://DTSC.example/" }).data.website, "dtsc.example");
for (const url of ["javascript:alert(1)", "http://facebook.com/a", "https://facebook.com.evil.test/a", "https://evilfacebook.com/a", "https://a@facebook.com/a", "https://facebook.com/"]) assert.deepEqual(code({ facebookUrl: url }), ["LINK"], url);
assert.ok(check({ facebookUrl: "https://web.facebook.com/dtsc" }).success);
assert.ok(!dtscIdentitySchema.safeParse({ ...original, adminRoleAccess: {} }).success, "unknown fields are refused");

// 2. Reading: a missing or damaged value never breaks a public page.
assert.deepEqual(resolveDtscIdentity(null), original);
assert.deepEqual(resolveDtscIdentity({ email: 3, city: "Goma", taxId: null }), { ...original, city: "Goma" });

// 3. Texts and data for search engines follow the identity.
const changed = { ...original, name: "ACME", fullName: "Acme Data", email: "hello@acme.test", city: "Goma", taxId: "A123", address: "1 avenue Test" };
assert.equal(withIdentity("DTSC (Data and Tech Solutions Consulting), basé à Kinshasa, édite DTSC Platform. contact@dtsc-platform.com", changed), "ACME (Acme Data), basé à Goma, édite DTSC Platform. hello@acme.test");
assert.equal(withIdentity("Les tribunaux compétents sont ceux de Kinshasa", changed), "Les tribunaux compétents sont ceux de Kinshasa", "the competent courts are a legal clause, not an address");
assert.deepEqual(withIdentity({ id: "DTSC", rows: [["DTSC"]] }, changed), { id: "DTSC", rows: [["ACME"]] });
const texts = { a: ["DTSC, basé à Kinshasa"], b: null };
assert.deepEqual(withIdentity(texts, original), texts, "the original identity changes no text");
assert.equal(identityLocation(changed, "en"), "Goma, Democratic Republic of the Congo");
const data = identityStructuredData(changed, "fr");
assert.deepEqual([data.taxID, data.address.streetAddress, data.address.addressCountry], ["A123", "1 avenue Test", "CD"]);
assert.ok(!("taxID" in identityStructuredData(original, "fr")));
assert.ok(!jsonLd({ name: "</script>" }).__html.includes("<"));
assert.match(identityForAssistant(changed), /hello@acme\.test/);
assert.doesNotMatch(identityForAssistant(original), /Horaires|Délai/, "a promise nobody typed is never announced");
assert.match(identityForAssistant({ ...changed, hoursFr: "de 8 h à 17 h", replyFr: "dans la journée" }), /Horaires : de 8 h à 17 h\.\nDélai de réponse habituel : dans la journée\./);

// 4. One source: no page writes the identity again.
const files = (directory) => readdirSync(directory, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile() && /\.tsx?$/.test(entry.name)).map((entry) => join(entry.parentPath, entry.name));
const identityValue = /\bdtsc\.(?:name|fullName|slogan|sloganEn|website|email|whatsapp)\b/;
const written = /971 ?935 ?917|contact@dtsc-platform\.com|Data and Tech Solutions Consulting/;
const allowed = new Map([
  ["lib/dtsc.ts", "defaults"], ["lib/identity/dtsc-identity.ts", "defaults"], ["lib/env.ts", "mailbox"], ["lib/zoho-mail.ts", "mailbox"], ["components/brand/dtsc-logo.tsx", "short form of the original name on phones"], ["lib/push/config.ts", "push contact for browser vendors"],
  ["lib/default-admin.ts", "account of the owner"], ["lib/private-chat-actions.ts", "words typed by a user"], ["lib/public-i18n/assistant.ts", "withIdentity"],
  ["lib/public-i18n/about.ts", "withIdentity"], ["lib/legal/terms-fr.ts", "withIdentity"], ["lib/legal/terms-en.ts", "withIdentity"],
]);
const copies = ["app", "components", "lib"].flatMap(files).filter((file) => !allowed.has(file) && !file.startsWith("lib/user-guides/") && (identityValue.test(read(file)) || written.test(read(file))));
assert.deepEqual(copies, [], "Read the identity with getDtscIdentity() instead of writing it again.");
for (const [file, call] of [
  ["app/api/public/dtsc-agent/route.ts", "withIdentity(publicAssistantCopy[locale].replies, identity)"],
  ["app/a-propos/page.tsx", "withIdentity(aboutCopy[locale], identity)"], ["components/public/legal-page.tsx", "withIdentity(legalDocuments[page][locale], identity)"],
]) assert.ok(read(file).includes(call), `${file}: ${call}`);
assert.equal(read("lib/zoho-mail.ts").match(/\bdtsc\.\w+/g).join(), "dtsc.email", "only the mailbox keeps the technical address");
for (const file of ["app", "components"].flatMap(files)) for (const [, script] of read(file).matchAll(/type="application\/ld\+json"([\s\S]*?)\/>/g)) assert.match(script, /jsonLd\(|\\\\u003c/, `${file}: escape structured data`);

// 5. Change: permission, reason, history, conflict.
const settingsRoute = read("app/api/admin/settings/route.ts");
const route = settingsRoute.slice(settingsRoute.indexOf("export async function PUT"));
const order = ["isSameOriginRequest(req)", "CONSOLE_CAPABILITIES.SETTINGS_MANAGE", "identityRequestSchema.safeParse", "!== revision) return conflict()", "prisma.$transaction", "tx.platformSettingHistory.create", "writeAuditLog({"].map((step) => route.indexOf(step));
assert.ok(order.every((position, index) => position > (order[index - 1] ?? 0)), "origin, permission, validation, revision, then change with its history");
assert.match(settingsRoute, /reason: z\.string\(\)\.trim\(\)\.min\(3\)/);
assert.match(route, /updateMany\(\{ where: \{ id: "global", revision \}/);
const panel = read("components/admin/dtsc-identity-panel.tsx");
for (const field of dtscIdentityFields) assert.match(panel, new RegExp(`name: "${field}"`), `${field} can be edited`);
const english = JSON.parse(read("locales/console-admin-copy.en.json"));
for (const [, source] of [...panel.matchAll(/tr\("([^"]+)"/g), ...panel.matchAll(/^  [A-Z_]+: "([^"]+)",$/gm)]) assert.ok(english[source], `English missing: ${source}`);
assert.match(read("app/api/public/contact/route.ts"), /const \{ fullName, sloganFr, email, whatsapp, website \}/, "only public contacts");
const worker = read("public/sw.js");
assert.match(worker, /refreshIdentity\(\)\.catch/);
for (const field of ["fullName", "slogan", "email", "whatsapp", "website"]) assert.ok(read("public/offline.html").includes(`<span data-identity="${field}">`), field);
console.log(`PASS DTSC identity #1365 — ${dtscIdentityFields.length} fields, one source, ${legalIdentityFields.length} legal details never shown when empty.`);
