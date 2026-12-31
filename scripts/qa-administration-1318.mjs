import assert from "node:assert/strict";
import { readConsolePages } from "./lib/console-pages.mjs";
import { readFileSync } from "node:fs";
import { summarizeRegister, sumRegisters, taskExecution } from "../lib/console/register-totals.ts";
import { newsletterAttemptKey } from "../lib/mail/newsletter-guard.ts";
import { formatUserDateTime } from "../lib/user-format.ts";

const read = (path) => readFileSync(path, "utf8");
const rows = [{ status: "ACTIVE", count: 180 }, { status: "BLOCKED", count: 7 }, { status: "ARCHIVED", count: 13 }];
assert.deepEqual(summarizeRegister(rows), { total: 200, active: 187, attention: 7 });
assert.deepEqual(summarizeRegister([]), { total: 0, active: 0, attention: 0 });
assert.deepEqual(sumRegisters({ a: summarizeRegister(rows), payrolls: { total: 9, active: 9, attention: 9 } }, ["a", "missing"]),
  { total: 200, active: 187, attention: 7 }, "only displayed registers are counted");
assert.equal(taskExecution(undefined), null);
assert.equal(taskExecution([]), null, "no task is not 0 %");
assert.equal(taskExecution([{ status: "COMPLETED", count: 1 }, { status: "VALIDATED", count: 1 }, { status: "TODO", count: 1 }]), 67);

const mail = { subject: "Bonjour", content: "Un contenu" };
assert.equal(newsletterAttemptKey(mail), newsletterAttemptKey({ subject: " Bonjour ", content: "Un contenu ", contentHtml: "" }));
assert.notEqual(newsletterAttemptKey(mail), newsletterAttemptKey({ ...mail, content: "Un autre contenu" }));
assert.notEqual(newsletterAttemptKey({ subject: "a", content: "bc" }), newsletterAttemptKey({ subject: "ab", content: "c" }));
assert.ok(!newsletterAttemptKey(mail).includes("contenu"));

assert.match(formatUserDateTime("2026-12-23T23:30:00.000Z", { locale: "fr", timezone: "Africa/Kinshasa" }), /24\/12\/2026.*00:30/);

const panel = read("components/admin/operations-admin-panel.tsx");
assert.doesNotMatch(panel, /aperçu|dataset\.records|reduce\(/, "register header never totals loaded rows in the browser");
const page = readConsolePages();
assert.equal(page.match(/<OperationsAdminPanel totals=\{data\.registerTotals\}/g)?.length, 7);
const route = read("app/api/admin/newsletter-broadcast/route.ts");
assert.ok(route.includes("isSameOriginRequest(req)"));
assert.ok(route.indexOf("await rateLimit(newsletterAttemptKey") > 0 && route.indexOf("await rateLimit(newsletterAttemptKey") < route.indexOf("await enqueueNewsletter("), "claim precedes delivery");
const settings = read("components/admin/admin-settings-panel.tsx");
assert.equal(settings.match(/consoleFetch\("/g)?.length, 1);
assert.ok(settings.includes("if (settingsSubmitting) return;"));
// Mailings (#1508): the form only opens the check, which shows the message and the number of people. One sending at a time.
const mailing = read("components/admin/mailings/mailing-composer.tsx");
assert.match(mailing, /<form onSubmit=\{check\}/);
const checked = mailing.slice(mailing.indexOf("<Dialog open={checking}"));
assert.equal(mailing.match(/void send\(false\)/g)?.length, 1);
assert.ok(checked.includes("void send(false)") && checked.includes("[people]") && checked.includes("data-mailing-preview"));
assert.ok(mailing.includes("if (running.current) return;"));
assert.equal(mailing.match(/consoleFetch\("/g)?.length, 2);
assert.match(read("components/admin/admin-access-panel.tsx"), /\.catch\(\(\) => null\)/);
assert.doesNotMatch(read("components/admin/console-saas-overview.tsx"), /DateTimeFormat/);
const copy = (language) => JSON.parse(read(`locales/${language}.json`)).console.reliability;
assert.deepEqual(Object.keys(copy("fr")).sort(), Object.keys(copy("en")).sort());
console.log("QA1318 · server totals, mailing guard, visible failures, period and time zone passed");
