import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { registerHooks } from "node:module";

registerHooks({
  resolve: (specifier, context, next) => next(specifier.startsWith("@/") ? new URL(`../${specifier.slice(2)}.ts`, import.meta.url).href : specifier, context),
});
const read = (path) => readFileSync(path, "utf8");
const { contactCopy, readContact } = await import("../lib/public-i18n/contact.ts");
const { dataAfricaCopy } = await import("../lib/public-i18n/data-africa.ts");
const { servicesCopy } = await import("../lib/public-i18n/services.ts");
const { servicesForAssistant, serviceNamesForAssistant, ENGLISH_ASSISTANT_GUIDANCE } = await import("../lib/public-assistant-knowledge.ts");
const { publicContactSchema } = await import("../lib/validators.ts");
const { defaultDtscIdentity, identityPromise, identityWhatsappHref } = await import("../lib/identity/dtsc-identity.ts");

// 1. One way to answer is enough: a phone number or an email address, never neither.
for (const value of ["+243 971 935 917", "0971935917", "(+243) 97-193-5917"]) assert.deepEqual(readContact(` ${value} `), { phone: value });
assert.deepEqual(readContact("grace@example.cd"), { email: "grace@example.cd" });
for (const value of ["", "12", "grace", "grace@", "@example.cd", "grace@example", "+243", "0971935917 après 18 h", "1".repeat(16), "javascript:alert(1)"]) assert.equal(readContact(value), null, value);
const message = { name: "QA", subject: "Sujet", message: "Un message de dix lettres." };
for (const [contact, valid] of [[{ phone: "0971935917" }, true], [{ email: "a@b.cd" }, true], [{}, false], [{ email: "", phone: " " }, false], [{ email: "a@b" }, false]]) assert.equal(publicContactSchema.safeParse({ ...message, ...contact }).success, valid, JSON.stringify(contact));
assert.match(read("prisma/schema.prisma"), /model ContactMessage \{\s+id [^\n]+\n\s+name [^\n]+\n\s+email\s+String\?/);
assert.match(read("app/api/public/contact/route.ts"), /replyTo: body\.data\.email \|\| undefined/);

// 2. Hours and reply time: only what DTSC typed, in its own language.
assert.equal(identityPromise(defaultDtscIdentity, "hours", "fr"), null);
const identity = { ...defaultDtscIdentity, replyFr: "dans la journée" };
assert.deepEqual([identityPromise(identity, "reply", "fr"), identityPromise(identity, "reply", "en"), identityPromise({ ...identity, replyEn: "the same day" }, "reply", "en")], [{ text: "dans la journée" }, { text: "dans la journée", lang: "fr" }, { text: "the same day" }]);
for (const copy of Object.values(contactCopy)) assert.doesNotMatch(JSON.stringify(copy), /\b(?:24|48) ?(?:h|heures|hours)\b|sous un jour|within/i, "no promise written by the site");
assert.equal(identityWhatsappHref({ whatsapp: "+243 900 000 001" }, "Bonjour & « test »"), "https://wa.me/243900000001?text=Bonjour%20%26%20%C2%AB%20test%20%C2%BB");

// 3. A sentence between quotes is the client's: it is the one written by hand.
for (const { form } of Object.values(contactCopy)) for (const quote of [form.unsure, form.sector, form.platform]) assert.match(quote, /^(«\u00a0.*\u00a0»|“.*”)$/);

// 4. A figure always has its source, and both languages the same ones.
for (const copy of Object.values(dataAfricaCopy)) {
  assert.ok(copy.figures.length);
  for (const figure of copy.figures) {
    const source = copy.sources.find(({ id }) => id === figure.id);
    assert.ok(source && source.href === figure.href && /^https:\/\/www\.(?:ifc|worldbank)\.org\//.test(source.href), figure.figure);
    assert.match(figure.source, /20\d\d/);
  }
}

// 5. One vocabulary: the assistants describe the services with the words of their pages.
for (const { name, quote } of servicesCopy.fr.items) assert.ok(servicesForAssistant.includes(name) && servicesForAssistant.includes(quote) && serviceNamesForAssistant.includes(name));
for (const { name } of servicesCopy.en.items) assert.ok(ENGLISH_ASSISTANT_GUIDANCE.includes(name));
for (const file of ["lib/openai.ts", "app/api/public/dtsc-agent/route.ts"]) assert.match(read(file), /\$?\{?servicesForAssistant/, file);
const wording = [...readdirSync("lib/public-i18n").map((name) => `lib/public-i18n/${name}`), "lib/dtsc.ts", "lib/public-search.ts", "lib/public-navigation-i18n.ts", "public/offline.html"];
for (const file of wording) assert.doesNotMatch(read(file), /\bleviers?\b|7 digital|digitalis|\bbooster\b|\| Site public/i, file);
assert.doesNotMatch(read("lib/openai.ts"), /levier/i);

// 6. The old look does not come back: no stock photo, no colour of its own, no decoration from the previous site.
const pages = ["app/contact/page.tsx", "app/ressources/page.tsx", "app/ressources/[slug]/page.tsx", "app/data-afrique/page.tsx", "app/documentation/page.tsx", "app/offline/page.tsx", "app/not-found.tsx", "components/public/legal-page.tsx", "components/public/dtsc-agent-widget.tsx", "components/public/publication-engagement.tsx", ...readdirSync("components/public/site").map((name) => `components/public/site/${name}`)];
for (const file of pages) assert.doesNotMatch(read(file), /unsplash|pexels|#[0-9a-f]{6}\b/i, file);
for (const file of ["components/public/info-page.tsx", "components/public/hero-image-carousel.tsx", "components/public/public-scroll-animator.tsx", "lib/public-content.ts"]) assert.equal(existsSync(file), false, file);

// 7. A visitor without an account is never sent to a dashboard.
assert.match(read("app/not-found.tsx"), /host === "public" \|\| \(host === "local" && !cookieStore\.has\(SESSION_COOKIE\)\)/);
console.log(`PASS public relation #1391 — phone or email, sourced figures, ${servicesCopy.fr.items.length} services in one vocabulary, ${pages.length} surfaces.`);
