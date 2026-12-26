import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";

const read = (path) => readFileSync(path, "utf8");
const retention = read("lib/enterprise-ai/retention.ts");
const worker = read("app/api/internal/workflows/process/route.ts");
const settings = read("app/api/enterprise/ai/settings/route.ts");
const workspace = read("components/enterprise/enterprise-ai-workspace.tsx");

// 1. The duration chosen by the company is applied every night, and only once the owner has turned it on in Production.
assert.match(retention, /COALESCE\(s\."retentionDays", \$\{DEFAULT_RETENTION_DAYS\}::int\)/);
assert.deepEqual(JSON.parse(read("vercel.json")).crons.filter(({ path }) => path.includes("aiRetention")), [{ path: "/api/internal/workflows/process?aiRetention=1", schedule: "23 1 * * *" }]);
const branch = worker.slice(worker.indexOf('get("aiRetention")'), worker.indexOf('get("meetingReminders")'));
assert.ok(branch.indexOf("authorize(request)") > 0 && branch.indexOf("authorize(request)") < branch.indexOf('isSharedCronDispatchPaused(request, "ENTERPRISE_AI_RETENTION_CRON_ENABLED")'));
assert.ok(branch.indexOf("isSharedCronDispatchPaused") < branch.indexOf("applyEnterpriseAiRetention()"));
assert.match(retention, /VERCEL_ENV !== "production" \|\| process\.env\.ENTERPRISE_AI_RETENTION_CRON_ENABLED === "true"/, "The screen and the worker read the same switch.");
assert.match(read("env.example"), /^ENTERPRISE_AI_RETENTION_CRON_ENABLED=false$/m);

// 2. A conversation in use is never erased, and the copies without foreign key leave with the conversation.
assert.match(retention, /NOT EXISTS \(\s*SELECT 1 FROM "EnterpriseAiMessage"/);
assert.match(retention, /FOR UPDATE OF c SKIP LOCKED/);
const erase = retention.slice(retention.indexOf("async function eraseConversations"), retention.indexOf("async function eraseDeletedMessages"));
const last = erase.indexOf("enterpriseAiConversation.deleteMany");
for (const copy of ["enterpriseAiMessageFeedback", "enterpriseAiConversationPreference", "enterpriseAiToolCall", "aiToolConfirmation", "aiToolExecution", "aiAgentStep", "aiAgentRun"]) {
  const position = erase.indexOf(`tx.${copy}.`);
  assert.ok(position > 0 && position < last, `${copy}: its content must leave before the conversation.`);
}
assert.match(erase, /toolMode: \{ in: \["READ", "PREPARE"\] \}/, "The receipt of an operation in the ERP stays.");
// A new table that points to a conversation without a foreign key must be handled here too.
const schema = readdirSync("prisma").filter((name) => name.endsWith(".prisma")).map((name) => read(`prisma/${name}`)).join("\n");
const loose = [...schema.matchAll(/^model (\w+) \{([\s\S]*?)^\}/gm)].filter(([, , body]) => /^\s+(enterpriseConversationId|conversationId)\s/m.test(body)).map(([, name]) => name).sort();
assert.deepEqual(loose, ["AiAgentRun", "AiModelCall", "AiToolConfirmation", "AiToolExecution", "ChatConversationPreference", "EnterpriseAiConversationPreference", "EnterpriseAiMessage", "EnterpriseAiToolCall", "EnterpriseAiUsage", "Message", "UsageLog"], "New link to a conversation: decide what the retention does with it, then add it here.");

// 3. The proof is written in the same transaction, with numbers only.
assert.equal((retention.match(/await writeProof\(tx, tally\)/g) || []).length, 2);
const proof = retention.slice(retention.indexOf("async function writeProof"), retention.indexOf("async function eraseConversations"));
assert.doesNotMatch(proof, /title|content|userId/);

// 4. The number is announced before a shorter duration is saved, to the people who manage the settings only.
assert.match(settings, /access\.canManageSettings \? await retentionState/);
assert.match(settings, /before: \{ retentionDays: previous\?\.retentionDays \?\? null \}, after: \{ retentionDays: settings\.retentionDays \}/);
assert.match(workspace, /settings\.retentionDays < savedSettings\.retentionDays[\s\S]{0,700}setRetentionChange\([\s\S]{0,300}await savePolicy\(\)/);

// 5. Every text exists in both languages, with the same values.
const copies = ["fr", "en"].map((locale) => JSON.parse(read(`locales/${locale}.json`)).enterpriseAiShell);
const keys = Object.keys(copies[0]).filter((key) => /^retention|^(conversation|message)Delete/.test(key));
assert.ok(keys.length >= 18);
for (const key of keys) assert.deepEqual((copies[1][key] || "").match(/\{\w+\}/g), copies[0][key].match(/\{\w+\}/g), key);

// 6. One duration only: the unused one of the company settings does not come back.
assert.doesNotMatch(read("lib/validators.ts"), /retentionDays: z\.coerce\.number\(\)\.int\(\)\.min\(30\)/);

console.log("Enterprise assistant retention #1361: rule, switch, copies, proof and announcements verified.");
