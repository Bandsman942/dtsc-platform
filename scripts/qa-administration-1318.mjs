import assert from "node:assert/strict";
import { readConsolePages } from "./lib/console-pages.mjs";
import { readFileSync } from "node:fs";
import { newsletterAttemptKey } from "../lib/mail/newsletter-guard.ts";
import { formatUserDateTime } from "../lib/user-format.ts";

const read = (path) => readFileSync(path, "utf8");
const mail = { subject: "Bonjour", content: "Un contenu" };
assert.equal(newsletterAttemptKey(mail), newsletterAttemptKey({ subject: " Bonjour ", content: "Un contenu ", contentHtml: "" }));
assert.notEqual(newsletterAttemptKey(mail), newsletterAttemptKey({ ...mail, content: "Un autre contenu" }));
assert.notEqual(newsletterAttemptKey({ subject: "a", content: "bc" }), newsletterAttemptKey({ subject: "ab", content: "c" }));
assert.ok(!newsletterAttemptKey(mail).includes("contenu"));

assert.match(formatUserDateTime("2026-12-23T23:30:00.000Z", { locale: "fr", timezone: "Africa/Kinshasa" }), /24\/12\/2026.*00:30/);

// The numbers of a register are counted by the server over every row; the screen only writes them (#1512).
const board = read("components/admin/registers/register-board.tsx");
assert.doesNotMatch(board, /rows\.length\s*[}+]|reduce\(/, "the screen never totals the rows of one page");
const dataset = read("lib/console/console-department.ts");
assert.match(dataset, /count: page\.statusCounts\[value\] \?\? 0/);
assert.match(readConsolePages(), /total=\{dataset\.pagination\.total\}/);
const route = read("app/api/admin/newsletter-broadcast/route.ts");
assert.ok(route.includes("isSameOriginRequest(req)"));
assert.ok(route.indexOf("await rateLimit(newsletterAttemptKey") > 0 && route.indexOf("await rateLimit(newsletterAttemptKey") < route.indexOf("await enqueueNewsletter("), "claim precedes delivery");
const settings = read("components/admin/platform-settings-form.tsx");
assert.equal(settings.match(/consoleFetch\("/g)?.length, 1);
assert.ok(settings.includes("if (saving || !touched.length) return;"));
// Mailings (#1508): the form only opens the check, which shows the message and the number of people. One sending at a time.
const mailing = read("components/admin/mailings/mailing-composer.tsx");
assert.match(mailing, /<form onSubmit=\{check\}/);
const checked = mailing.slice(mailing.indexOf("<Dialog open={checking}"));
assert.equal(mailing.match(/void send\(false\)/g)?.length, 1);
assert.ok(checked.includes("void send(false)") && checked.includes("[people]") && checked.includes("data-mailing-preview"));
assert.ok(mailing.includes("if (running.current) return;"));
assert.equal(mailing.match(/consoleFetch\("/g)?.length, 2);
assert.match(read("components/admin/role-access-matrix.tsx"), /\.catch\(\(\) => null\)/);
assert.doesNotMatch(read("components/admin/console-saas-overview.tsx"), /DateTimeFormat/);
const copy = (language) => JSON.parse(read(`locales/${language}.json`)).console.reliability;
assert.deepEqual(Object.keys(copy("fr")).sort(), Object.keys(copy("en")).sort());
console.log("QA1318 · server totals, mailing guard, visible failures, period and time zone passed");
