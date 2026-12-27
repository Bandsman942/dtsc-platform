import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";

registerHooks({
  resolve: (specifier, context, next) => next(specifier.startsWith("@/") ? new URL(`../${specifier.slice(2)}.ts`, import.meta.url).href : specifier, context),
});
const read = (path) => readFileSync(path, "utf8");
const { ACCOUNT_LEGAL_DOCUMENT_VERSION, accountConsentStatement, digestAccountConsentStatement } = await import("../lib/account-consent.ts");
const { accountCopy, accountError, fillAccountCopy } = await import("../lib/public-i18n/account.ts");

// 1. One sentence per language: the pieces on the screen are the text of the proof, with one link to each document.
const sentences = {
  fr: "J’accepte les Conditions d’utilisation et la Politique de confidentialité de DTSC, version du 26 décembre 2026.",
  en: "I accept the DTSC Terms of Use and Privacy Policy, version of 26 December 2026.",
};
assert.equal(ACCOUNT_LEGAL_DOCUMENT_VERSION, "2026-12-26", "New version: check the sentences below and add the former ones to docs/LEGAL_TEXTS.md.");
for (const [locale, prefix] of [["fr", ""], ["en", "/en"]]) {
  const consent = accountConsentStatement(locale);
  assert.equal(consent.text, sentences[locale]);
  assert.equal(consent.parts.map(({ text }) => text).join(""), consent.text);
  assert.deepEqual(consent.parts.flatMap(({ path }) => path || []), [`${prefix}/conditions-utilisation`, `${prefix}/politique-confidentialite`]);
  assert.deepEqual([consent.termsPath, consent.privacyPath, consent.version], [`${prefix}/conditions-utilisation`, `${prefix}/politique-confidentialite`, ACCOUNT_LEGAL_DOCUMENT_VERSION]);
  assert.equal(digestAccountConsentStatement(consent.text), createHash("sha256").update(consent.text, "utf8").digest("hex"));
}

// 2. Former proofs hold only a digest: the documentation keeps every sentence that can explain one.
const doc = read("docs/LEGAL_TEXTS.md");
const recorded = [...doc.matchAll(/^\| `([^`]+)` \| `([0-9a-f]{64})` \|$/gm)];
assert.ok(recorded.length >= 2, "docs/LEGAL_TEXTS.md: former sentences are missing.");
for (const [, sentence, digest] of recorded) assert.equal(digestAccountConsentStatement(sentence), digest, sentence);

// 3. The server refuses a sentence that is not the current one, before the code is sent and before the account is created.
const route = read("app/api/auth/sign-up/route.ts");
const check = route.indexOf("rawBody.legalStatement !== consent.text");
assert.ok(check > 0 && check < route.indexOf("createPendingRegistration({") && check < route.indexOf("tx.user.create"));
const proof = read("lib/account-legal-update.ts");
assert.match(proof, /statementDigest: digestAccountConsentStatement\(consent\.text\)/);
assert.match(proof, /metadataJson: \{ statement: consent\.text,/);
assert.match(route, /accountConsentRecord\.create\(\{ data: consentProof\(createdUser\.id, locale, "ACCOUNT_SIGN_UP"\) \}\)/);
assert.doesNotMatch(route, /accept-language/, "The proof follows the language of the screen.");
assert.doesNotMatch(route, /accountConsentRecord\.(?:update|upsert|delete)/, "A proof is never changed.");

// 4. The four pages use the language that the visitor chose, then the one of the browser.
for (const page of ["sign-in", "sign-up", "forgot-password", "reset-password"]) assert.match(read(`app/auth/${page}/page.tsx`), /getPreferredPublicLocale\(\)/, page);
assert.match(read("app/auth/sign-up/page.tsx"), /consentForScreen\(uiLocale\)/);
assert.match(read("components/auth/auth-form.tsx"), /legalStatement: consent\?\.text/);
assert.match(read("components/auth/legal-consent-field.tsx"), /consent\.parts\.map/);
assert.doesNotMatch(read("components/auth/legal-consent-field.tsx"), /defaultChecked/, "The box is never ticked in advance.");

// 5. Every reason that these APIs give has a message in both languages.
const reasons = new Set(["app/api/auth/sign-up", "app/api/auth/sign-in", "app/api/auth/mfa/challenge", "app/api/auth/reset-password", "app/api/account/legal-consent"]
  .flatMap((path) => [...read(`${path}/route.ts`).matchAll(/(?:reason: |refuse\()"([A-Z_]+)"/g)].map(([, reason]) => reason))
  .concat([...read("lib/otp.ts").matchAll(/reason: "([A-Z_]+)"/g)].map(([, reason]) => reason)));
reasons.delete("PASSWORD_RESET_COMPLETED"); // a success
assert.ok(reasons.size >= 20);
for (const locale of ["fr", "en"]) {
  for (const reason of reasons) assert.notEqual(accountError(locale, reason), accountCopy[locale].errors.generic, `${locale}: ${reason}`);
  for (const unknown of [undefined, "toString", "OTHER"]) assert.equal(accountError(locale, unknown), accountCopy[locale].errors.generic);
}
for (const path of ["app/api/auth/sign-in/route.ts", "app/api/auth/mfa/challenge/route.ts"]) assert.doesNotMatch(read(path), /\{ error: "[^"]+" \}/, `${path}: every refusal gives its reason.`);

// 6. What a person types never becomes a placeholder of the e-mail.
assert.equal(fillAccountCopy("{name} {code} {other}", { name: "{code} $&", code: 123456 }), "{code} $& 123456 {other}");
for (const locale of ["fr", "en"]) {
  assert.match(accountCopy[locale].codeMail.message, /\{name\}[\s\S]*\{code\}[\s\S]*\{minutes\}/);
  assert.match(accountCopy[locale].resetMail.message, /\{name\}[\s\S]*\{minutes\}[\s\S]*\{url\}/);
}

console.log("Sign-up consent #1356: displayed sentence, recorded proof, languages and refusals verified.");
