import assert from "node:assert/strict";
import { readConsolePages } from "./lib/console-pages.mjs";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";

registerHooks({
  resolve: (specifier, context, next) => next(specifier.startsWith("@/") ? new URL(`../${specifier.slice(2)}.ts`, import.meta.url).href : specifier, context),
});
const read = (path) => readFileSync(path, "utf8");
const { contactMessageActionSchema, contactMessageView, EMAIL_STALE_MS, emailErrorOf, emailUnsent, replyWays, visitorPhone } = await import("../lib/contact-messages/contact-message.ts");

// 1. An email that did not leave is always seen. One being sent, or never measured, raises no false alarm.
const now = Date.parse("2026-12-25T12:00:00Z");
const tried = (ms) => new Date(now - ms);
for (const [state, unsent] of [
  [{ emailStatus: "FAILED", emailTriedAt: tried(0) }, true], [{ emailStatus: "SENT", emailTriedAt: tried(0) }, false], [{ emailStatus: null, emailTriedAt: null }, false],
  [{ emailStatus: "PENDING", emailTriedAt: tried(1000) }, false], [{ emailStatus: "PENDING", emailTriedAt: tried(EMAIL_STALE_MS + 1) }, true], [{ emailStatus: "PENDING", emailTriedAt: null }, true],
]) assert.equal(emailUnsent(state, now), unsent, JSON.stringify(state));
for (const [reason, code] of [["ZOHO_MAIL_WEBHOOK_URL is not configured", "NOT_CONFIGURED"], ["Zoho webhook failed with status 401: secret", "REFUSED"], ["fetch failed", "UNREACHABLE"], [undefined, "UNREACHABLE"]]) assert.equal(emailErrorOf(reason), code, reason);

// 2. A call or a WhatsApp message reaches the number that was typed. A doubtful number opens no WhatsApp.
for (const [typed, digits] of [["+243 971 935 917", "243971935917"], ["(+243) 97-193-5917", "243971935917"], ["0971935917", "243971935917"], ["971935917", "243971935917"], ["243971935917", "243971935917"], ["00 32 470 12 34 56", "32470123456"], ["+32 470 12 34 56", "32470123456"], ["0470123456", null], ["12345", null], ["+12", null], ["", null], [null, null]]) assert.equal(visitorPhone(typed), digits, String(typed));
const person = { name: "Grâce", email: "grace@example.cd", phone: "0971935917", subject: "Caisse & stock", source: "landing-contact" };
const ways = replyWays(person);
assert.deepEqual(ways.map(({ kind }) => kind), ["phone", "whatsapp", "email"]);
assert.equal(ways[0].href, "tel:+243971935917");
assert.equal(new URL(ways[1].href).searchParams.get("text"), "Bonjour Grâce, ici DTSC. Vous nous avez écrit : « Caisse & stock ».");
assert.match(ways[2].href, /^mailto:grace@example\.cd\?subject=Votre%20message%20%C3%A0%20DTSC%20%3A%20Caisse%20%26%20stock&body=/);
assert.match(decodeURIComponent(replyWays({ ...person, source: "landing-contact-en" })[1].href), /Hello Grâce, this is DTSC/);
assert.match(replyWays({ ...person, phone: null, email: "a?bcc=x@example.cd" })[0].href, /^mailto:a%3Fbcc%3Dx@example\.cd\?subject=/, "an address adds no recipient");
assert.deepEqual(replyWays({ ...person, email: null, phone: "0470123456" }).map(({ kind, href }) => [kind, href]), [["phone", "tel:0470123456"]]);
assert.deepEqual(replyWays({ ...person, email: null, phone: null }), []);

// 3. The screen opens on what waits, and a change is always one of the four known ones.
assert.deepEqual([undefined, "handled", "unsent", "all", "x"].map(contactMessageView), ["new", "handled", "unsent", "all", "new"]);
for (const [input, valid] of [
  [{ action: "HANDLE", id: "a" }, true], [{ action: "HANDLE", id: "a", note: "x".repeat(501) }, false], [{ action: "REOPEN", id: "" }, false], [{ action: "RESEND", id: "a" }, true],
  [{ action: "HANDLE_ALL" }, false], [{ action: "HANDLE_ALL", before: "2026-12-25T12:00:00.000Z" }, true], [{ action: "DELETE", id: "a" }, false],
]) assert.equal(contactMessageActionSchema.safeParse(input).success, valid, JSON.stringify(input));

// 4. The visitor never learns how the email went, and the message is saved before any sending.
const contact = read("app/api/public/contact/route.ts");
assert.match(contact, /contactMessage\.create\([\s\S]*emailStatus: "PENDING"[\s\S]*after\(\(\) => deliverContactMessage\(contactMessage\)/);
for (const file of ["app/api/public/contact/route.ts", "app/api/public/newsletter/route.ts"]) {
  assert.match(read(file), /NextResponse\.json\(\{ ok: true \}\)/, file);
  assert.doesNotMatch(read(file), /json\(\{ ok: true, zoho/, file);
}
const deliver = read("lib/contact-messages/deliver.ts");
assert.ok(deliver.indexOf("sendZohoMailWebhook(mail)") < deliver.indexOf("sendZohoOutboundMail({ ...mail"), "second path after the first");
assert.match(deliver, /deliveryMode: "direct"/);
assert.match(read("lib/ai/tools/executors/private-actions.ts"), /await recordContactDelivery\(contactMessage, mail\)[\s\S]*if \(!mail\.sent\) throw/);

// 5. Administrators only, for the page as for each change. No new route.
const page = readConsolePages();
assert.match(page, /id === "access" \|\| id === "site-messages" \|\| id === "mailings"\) \{ allowedMap\.set\(id, user\.role === UserRole\.ADMIN\)/);
const route = read("app/api/admin/newsletter-subscribers/route.ts");
assert.match(route.slice(route.indexOf("export async function POST")), /requireConsoleWrite\(req, CONSOLE_CAPABILITIES\.USERS_MANAGE\)[\s\S]*role !== UserRole\.ADMIN\) return answer\(\{ error: "Forbidden" \}, 403\)[\s\S]*safeParse/);

// 6. Additive migration: nothing removed, earlier messages say that their delivery was not measured.
const migration = read("prisma/migrations/20261225210000_contact_message_follow_up/migration.sql");
assert.doesNotMatch(migration, /\b(DROP|DELETE|UPDATE|ALTER COLUMN)\b/);
assert.match(migration, /"emailStatus" TEXT,/);
console.log("PASS site messages #1393 — deliveries seen, three ways to answer, administrators only, additive migration.");
