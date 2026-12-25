import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { readFileSync } from "node:fs";

registerHooks({
  resolve: (specifier, context, next) => next(specifier.startsWith("@/") ? new URL(`../${specifier.slice(2)}.ts`, import.meta.url).href : specifier, context),
});
const { englishMissing, issueCodes, kinshasaToday, publicSiteContent, readSiteItems, siteItemSchemas, siteLimits, siteSections, siteSectionSchemas } = await import("../lib/public-content/site-content.ts");
const { defaultRegisters } = await import("../lib/public-content/default-registers.ts");
const { lastKnown } = await import("../lib/public-content/last-known.ts");
const { publicHomeCopy } = await import("../lib/public-i18n/home.ts");
const read = (path) => readFileSync(path, "utf8");
const codes = (section, value) => issueCodes(siteSectionSchemas[section].safeParse(value).error?.issues ?? []);
const plain = (value) => JSON.parse(JSON.stringify(value));

const image = "/api/public/publication-images/publications/qa-user/11111111-1111-4111-8111-111111111111.webp?v=1";
const logo = { id: "a", visible: true, kind: "client", name: "QA A", image, link: "https://example.com/", agreedOn: "2026-01-02" };
const testimonial = { id: "t", visible: true, quoteFr: "Texte", quoteEn: null, person: "QA", roleFr: "Gérante", roleEn: null, company: "QA", photo: null, agreedOn: "2026-01-02" };
const question = { id: "q", visible: true, page: "home", questionFr: "Combien ?", questionEn: "How much?", answerFr: "Une ligne.\n\nUne autre.", answerEn: "One line." };
const everything = (values) => ({ ...Object.fromEntries(siteSections.map((section) => [section, []])), registers: defaultRegisters, ...values });

// 1. Before the first change, the site shows exactly the registers written in the code, and no other section.
assert.deepEqual(codes("registers", defaultRegisters), {});
for (const locale of ["fr", "en"]) {
  const content = publicSiteContent(everything(), locale);
  assert.deepEqual(plain(content.registers), plain(publicHomeCopy[locale].ledger.pages), `${locale}: same registers, figures written the English way`);
  assert.deepEqual([content.clients, content.partners, content.testimonials, content.questions, content.services], [[], [], [], { home: [], platform: [], pricing: [], contact: [] }, {}], "nothing is invented");
}

// 2. No logo and no testimonial without a written agreement; a hidden one can wait for it.
assert.deepEqual(codes("logos", [{ ...logo, agreedOn: "" }]), { "0.agreedOn": "AGREEMENT" });
assert.deepEqual(codes("logos", [{ ...logo, image: null }]), { "0.image": "IMAGE_REQUIRED" });
assert.deepEqual(codes("testimonials", [{ ...testimonial, agreedOn: null }]), { "0.agreedOn": "AGREEMENT" });
assert.deepEqual(codes("logos", [{ ...logo, visible: false, image: null, agreedOn: null }]), {});
const tomorrow = new Date(Date.parse(kinshasaToday()) + 86_400_000).toISOString().slice(0, 10);
assert.deepEqual(codes("logos", [{ ...logo, agreedOn: tomorrow }]), { "0.agreedOn": "DATE_FUTURE" });
assert.deepEqual(codes("logos", [{ ...logo, agreedOn: "2026-02-30" }]), { "0.agreedOn": "DATE" });

// 3. What the Console sends is checked again by the server.
for (const link of ["javascript:alert(1)", "http://example.com", "https://a@example.com/", "https://localhost/", "https://example.com/<b>"]) assert.deepEqual(codes("logos", [{ ...logo, link }]), { "0.link": "LINK" }, link);
for (const value of ["https://example.com/a.webp", "/api/public/publication-images/publications/../x.webp", image.replace(".webp", ".svg"), "data:image/png;base64,AAAA"]) assert.deepEqual(codes("logos", [{ ...logo, image: value }]), { "0.image": "IMAGE" }, value);
assert.deepEqual(codes("questions", [{ ...question, answerFr: "<script>" }]), { "0.answerFr": "CHARACTERS" });
assert.deepEqual(codes("questions", [question, question]), { "": "ID" });
assert.ok(!siteItemSchemas.logos.safeParse({ ...logo, note: "x" }).success, "unknown fields are refused");
const [cash] = defaultRegisters;
assert.deepEqual(codes("registers", [{ ...cash, visible: false }]), { "": "ONE_REGISTER" });
assert.deepEqual(codes("registers", [{ ...cash, until: "2027-01-31" }]), { "": "ONE_REGISTER" }, "the home page never waits for a date");
assert.deepEqual(codes("registers", [cash, { ...cash, id: "b", from: "2027-02-01", until: "2027-01-01" }]), { "1.until": "DATE_ORDER" });
assert.deepEqual(codes("registers", Array.from({ length: 6 }, (_, index) => ({ ...cash, id: `r${index}` }))), { "": "TOO_MANY_VISIBLE" });
assert.deepEqual(codes("testimonials", Array.from({ length: 4 }, (_, index) => ({ ...testimonial, id: `t${index}` }))), { "": "TOO_MANY_VISIBLE" });

// 4. A page receives what it shows, and nothing else.
const shown = publicSiteContent(everything({
  registers: [cash, { ...cash, id: "old", until: "2026-01-01" }, { ...cash, id: "next", from: "2099-01-01" }, { ...cash, id: "now", from: "2026-06-01", until: "2026-06-30" }],
  logos: [logo, { ...logo, id: "p", kind: "partner" }, { ...logo, id: "h", visible: false }],
  testimonials: [testimonial, { ...testimonial, id: "h", visible: false }], questions: [question, { ...question, id: "p", page: "pricing", questionEn: null }],
}), "en", "2026-06-30");
assert.deepEqual(shown.registers.map(({ id }) => id), [cash.id, "now"]);
assert.deepEqual(shown.clients, [{ id: "a", name: "QA A", image, link: "https://example.com/" }]);
assert.deepEqual([shown.partners.length, shown.testimonials.length], [1, 1]);
assert.doesNotMatch(JSON.stringify(shown), /agreedOn|2026-01-02|visible/, "agreement dates stay in the Console");
assert.deepEqual(shown.questions, { home: [{ id: "q", question: "How much?", answer: ["One line."] }], platform: [], pricing: [{ id: "p", lang: "fr", question: "Combien ?", answer: ["Une ligne.", "Une autre."] }], contact: [] }, "a missing translation shows the French text, declared as French");
assert.deepEqual([englishMissing(testimonial), englishMissing(question), englishMissing(cash), englishMissing({ ...cash, columnsEn: ["a", "b", "c", null] })], [true, false, false, true]);
assert.deepEqual(readSiteItems("logos", [logo, { id: "damaged" }, null]).map(({ id }) => id), ["a"], "one damaged item does not hide the others");
assert.deepEqual(readSiteItems("logos", { a: 1 }), []);

// 5. Database down: the last content read stays, then the fallback.
const silent = console.error; console.error = () => {};
let answer = async () => "read";
const get = lastKnown("qa", () => answer(), () => "fallback");
const failing = async () => { throw new Error("down"); };
answer = failing; assert.equal(await get(), "fallback");
answer = async () => "read"; assert.equal(await get(), "read");
answer = failing; assert.equal(await get(), "read");
console.error = silent;

// 6. The route: origin, permission, checks, revision, then the change with its history.
const file = read("app/api/admin/publications/route.ts");
const route = file.slice(file.indexOf("export async function PUT"));
const order = ["isSameOriginRequest(req)", "CONSOLE_CAPABILITIES.CONTENT_MANAGE", "siteContentRequestSchema.safeParse", "siteSectionSchemas[section].safeParse", "!== revision) return conflict()", "prisma.$transaction", "tx.platformSettingHistory.create", "writeAuditLog({"].map((step) => route.indexOf(step));
assert.ok(order.every((position, index) => position > (order[index - 1] ?? 0)), String(order));
assert.match(file, /reason: z\.string\(\)\.trim\(\)\.min\(3\)/);
assert.match(route, /updateMany\(\{ where: \{ section, revision \}/);

// 7. An empty section leaves no title behind, a moving one can be stopped.
for (const [path, guard] of [["components/public/site/logo-strip.tsx", "if (!logos.length) return null"], ["components/public/site/testimonials.tsx", "if (!items.length) return null"], ["components/public/site/public-questions.tsx", "if (!items.length) return null"]]) assert.ok(read(path).includes(guard), path);
assert.match(read("components/public/site/logo-strip.tsx"), /copy\.pause/);
const css = read("app/public-site.css");
assert.match(css.slice(css.indexOf("prefers-reduced-motion")), /\.dtsc-strip-track \{ width: auto; animation: none; \}/);
// The preview draws the components of the site, not a copy of them.
for (const name of ["LedgerCarousel", "LogoStrip", "Testimonials", "PublicQuestions"]) assert.match(read("components/admin/site-content/site-preview.tsx"), new RegExp(`import \\{ ${name} \\} from "@/components/public/`));
assert.doesNotMatch(read("components/admin/site-content/site-content-editor.tsx"), /import .*site-preview"/, "the typefaces of the site load with the preview only");
console.log(`PASS public site content #1379 — ${siteSections.length} sections, ${Object.values(siteLimits).reduce((sum, { stored }) => sum + stored, 0)} items at most, ${defaultRegisters.length} sample registers unchanged.`);
