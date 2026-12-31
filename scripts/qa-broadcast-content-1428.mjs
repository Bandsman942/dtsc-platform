import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(path, "utf8");
const worker = read("lib/mail/admin-broadcast-worker.ts");
const content = read("lib/mail/sent-content.ts");
const summary = read("lib/mail/broadcast-summary.ts");
const history = read("components/admin/mailings/broadcast-history.tsx");

// 1. "Sent" and "erased" are one write; a sent row is never claimed again.
assert.match(worker, /processingStatus: "PROCESSED",[^}]*payloadJson: Prisma\.DbNull/);
assert.match(worker, /"processingStatus" IN \('PENDING', 'FAILED'\)/);
assert.doesNotMatch(content + summary, /DELETE FROM "EnterpriseDomainEvent"|enterpriseDomainEvent\.delete/, "The row and its key prevent a second broadcast.");

// 2. The message waits for the last delivery that may still need it. Only the subject and a number stay.
assert.match(content, /NOT EXISTS \([\s\S]*?"processingStatus" <> 'PROCESSED'\s+AND d\."payloadJson" IS NOT NULL/);
assert.match(content, /jsonb_build_object\('subject', p\."payloadJson"->'subject', 'recipients', p\."payloadJson"->'recipients', 'kind', p\."payloadJson"->'kind'\)/);
assert.match(content, /'DEAD' AND "updatedAt" < /);

// 3. The nightly cleaning runs with the notifications, behind the same switch, and proves itself with numbers.
const route = read("app/api/internal/workflows/process/route.ts");
const branch = route.slice(route.indexOf('get("notificationRetention")'), route.indexOf('get("meetingReminders")'));
assert.ok(branch.indexOf("NOTIFICATION_RETENTION_CRON_ENABLED") > 0 && branch.indexOf("NOTIFICATION_RETENTION_CRON_ENABLED") < branch.indexOf("eraseUsedMailContent()"));
assert.match(content, /const erased = \{ deliveries, broadcasts, signUps \};[\s\S]*metadata: erased/);

// 4. The summary never reads an address, and sending again touches only what never left.
assert.doesNotMatch(summary + history, /recipientEmail|recipientName/);
const retry = summary.slice(summary.indexOf("export async function retryFailedBroadcast"));
assert.match(retry, /"processingStatus" = 'DEAD' AND "payloadJson" IS NOT NULL/);
const patch = read("app/api/admin/broadcast/route.ts").split("export async function PATCH")[1];
assert.ok(patch.indexOf('requireConsoleWrite(req, "ADMINISTRATOR", { identity: "BROADCAST" })') < patch.indexOf("retryFailedBroadcast("));

// 5. The name replaces {user} in the subject as well, and the delay shown is the delay applied.
assert.match(worker, /subject: personalizeUserToken\(master\.subject/);
assert.match(read("lib/mail/admin-broadcast-queue.ts"), /\.test\(`\$\{title\} \$\{body\}/);
const [, days] = read("lib/mail/broadcast-constants.ts").match(/FAILED_BROADCAST_CONTENT_DAYS = (\d+)/);
assert.ok(history.includes(`les garde ${days} jours`));

// 6. Every sentence of the list exists in English.
const english = JSON.parse(read("locales/console-admin-copy.en.json"));
for (const [, sentence] of history.matchAll(/tr\("([^"]+)"/g)) assert.ok(english[sentence], sentence);

console.log("Broadcast content #1428: one write, kept only to send again, nightly cleaning and summary without addresses verified.");
