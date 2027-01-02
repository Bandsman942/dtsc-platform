import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const read = (path) => readFileSync(path, "utf8");
const walk = (folder) => readdirSync(folder, { withFileTypes: true }).flatMap((entry) => entry.isDirectory() ? walk(join(folder, entry.name)) : /\.tsx?$/.test(entry.name) ? [join(folder, entry.name)] : []);
const retention = read("lib/notification-retention.ts");
const worker = read("app/api/internal/workflows/process/route.ts");
const sources = ["app", "lib", "components"].flatMap(walk).map((path) => [path, read(path)]);

// 1. The duration is applied every night, and only once the owner has turned it on in Production.
assert.deepEqual(JSON.parse(read("vercel.json")).crons.filter(({ path }) => path.includes("notificationRetention")), [{ path: "/api/internal/workflows/process?notificationRetention=1", schedule: "41 1 * * *" }]);
const branch = worker.slice(worker.indexOf('get("notificationRetention")'), worker.indexOf('get("meetingReminders")'));
const order = ["authorize(request)", 'isSharedCronDispatchPaused(request, "NOTIFICATION_RETENTION_CRON_ENABLED")', "applyNotificationRetention()"].map((step) => branch.indexOf(step));
assert.ok(order[0] > 0 && order[0] < order[1] && order[1] < order[2], "Authentication, then the switch, then the erasure.");
assert.match(retention, /VERCEL_ENV !== "production" \|\| process\.env\.NOTIFICATION_RETENTION_CRON_ENABLED === "true"/, "The screens and the worker read the same switch.");
assert.match(read("env.example"), /^NOTIFICATION_RETENTION_CRON_ENABLED=false$/m);

// 2. A wrong duration never empties the table, and the bounds are those of the form.
const run = retention.slice(retention.indexOf("export async function applyNotificationRetention"));
assert.ok(run.indexOf("if (!usable(retentionDays)) throw") > 0 && run.indexOf("if (!usable(retentionDays)) throw") < run.indexOf("DELETE FROM"));
const [, min, max] = read("lib/validators.ts").match(/notificationRetentionDays: z\.coerce\.number\(\)\.int\(\)\.min\((\d+)\)\.max\((\d+)\)/);
assert.match(retention, new RegExp(`MIN_NOTIFICATION_RETENTION_DAYS = ${min};`));
assert.match(retention, new RegExp(`MAX_NOTIFICATION_RETENTION_DAYS = ${max};`));

// 3. The proof is written with the erasure, with numbers only.
assert.match(run, /\$transaction\([\s\S]*DELETE FROM[\s\S]*tx\.auditLog\.create\([\s\S]*metadata: \{ erased: rows, retentionDays \}/);

// 4. Every screen and counter follows the same rule. A new reader must too.
const readers = sources.filter(([path, text]) => path !== "lib/notification-retention.ts" && /(?:prisma|tx|db)\.notification\.(?:count|findMany)\(/.test(text)).map(([path]) => path).sort();
assert.deepEqual(readers, ["app/api/notifications/foreground/route.ts", "app/api/notifications/route.ts", "app/notifications/page.tsx", "app/api/notifications/unread-count/route.ts", "app/profile/page.tsx", "components/layout/app-shell.tsx", "lib/account/personal-workspace.ts"].sort(), "New reader of notifications: apply keptNotifications(), then add it here.");
// app/api/notifications/route.ts only changes or deletes what the person selected.
for (const path of readers.filter((path) => path !== "app/api/notifications/route.ts")) assert.match(read(path), /keptNotifications\(\)|keptNotificationWhere\(/, path);
assert.equal(sources.filter(([, text]) => /notificationRetentionDays \* 86400000|getDate\(\) - settings\.notificationRetentionDays/.test(text)).length, 0, "The duration is computed in one place.");

// 5. A reminder already sent never leaves again: its delivery row outlives the notification.
assert.match(read("lib/push/queue.ts"), /idempotencyKey: `platform:web-push:\$\{notificationId\}`/);
assert.match(read("prisma/enterprise-workflow-engine.prisma"), /model EnterpriseDomainEvent \{[\s\S]*?@@unique\(\[idempotencyKey\]\)/);
for (const [path, text] of sources) assert.doesNotMatch(text, /enterpriseDomainEvent\.delete|DELETE FROM "EnterpriseDomainEvent"/, `${path}: this row is what prevents a second delivery.`);

// 6. The number is announced before a shorter duration is saved.
const panel = read("components/admin/platform-settings-form.tsx");
assert.ok(panel.indexOf("await confirmShorterRetention(") > 0 && panel.indexOf("await confirmShorterRetention(") < panel.indexOf('method: "PATCH"'));
const settings = read("app/api/admin/settings/route.ts");
const get = settings.slice(settings.indexOf("export async function GET"), settings.indexOf("export async function PATCH"));
assert.ok(get.indexOf("requireConsoleCapability(") > 0 && get.indexOf("requireConsoleCapability(") < get.indexOf("countExpiredNotifications("));

// 7. Every text exists in both languages, with the same values.
const values = (text) => (text || "").match(/\{\w+\}/g);
for (const [file, group] of [["", (copy) => copy.console.notificationRetention], ["experience.", ({ notificationCenter: { retentionNote, retentionHidden } }) => ({ retentionNote, retentionHidden })]]) {
  const [fr, en] = ["fr", "en"].map((locale) => group(JSON.parse(read(`locales/${file}${locale}.json`))));
  assert.deepEqual(Object.keys(en), Object.keys(fr));
  for (const key of Object.keys(fr)) assert.deepEqual(values(en[key]), values(fr[key]), key);
}

console.log("Notification retention #1414: rule, switch, bounds, readers, delivery rows and announcement verified.");
