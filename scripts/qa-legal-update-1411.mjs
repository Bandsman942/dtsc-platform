import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";

registerHooks({
  resolve: (specifier, context, next) => next(specifier.startsWith("@/") ? new URL(`../${specifier.slice(2)}.ts`, import.meta.url).href : specifier, context),
});
const read = (path) => readFileSync(path, "utf8");
const { ACCOUNT_LEGAL_DOCUMENT_VERSION } = await import("../lib/account-consent.ts");
const { legalChanges } = await import("../lib/legal/changes.ts");

// 1. The version in force says what it changes, in both languages.
assert.equal(legalChanges[0].version, ACCOUNT_LEGAL_DOCUMENT_VERSION, "lib/legal/changes.ts: say what the new version changes.");
const versions = legalChanges.map(({ version }) => version);
assert.deepEqual(versions, [...new Set(versions)].sort().reverse());
for (const change of legalChanges) {
  assert.ok(change.fr.length && change.fr.length <= 3 && change.fr.length === change.en.length, `${change.version}: one to three points, the same in both languages.`);
  assert.doesNotMatch(change.en.join(" "), /[éèêàçùôî]/);
}

// 2. A proof is added, once per version, with the sentence that was on the screen.
const route = read("app/api/account/legal-consent/route.ts");
const post = route.slice(route.indexOf("export async function POST"));
const order = ["isSameOriginRequest(req)", "getSession()", "rateLimit(", "legalConsent !== true", "legalStatement !== accountConsentStatement(locale).text", "accountConsentRecord.create("].map((step) => post.indexOf(step));
assert.ok(order.every((position, index) => position > (order[index - 1] ?? -1)), order.join());
assert.doesNotMatch(route, /accountConsentRecord\.(?:update|upsert|delete)/);
assert.match(post, /"P2002"/);
assert.match(post, /consentProof\(session\.userId/, "Only for the account of the session.");

// 3. The notice informs and never blocks.
const notice = read("components/auth/legal-update-notice.tsx");
assert.match(notice, /useState\(false\);\s*const \[error/, "The box is never ticked in advance.");
assert.match(notice, /onClose=\{close\}/);
assert.match(notice, /\{copy\.later\}/);
assert.match(read("components/layout/app-shell.tsx"), /<LegalUpdateNotice \/>/);
assert.match(read("app/settings/page.tsx"), /<LegalTextsSettings state=\{legalState\}/);

console.log("Legal update #1411: changes, proof and notice verified.");
