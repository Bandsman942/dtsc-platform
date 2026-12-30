#!/usr/bin/env node
// Design 3.0, lot 8 1/4 (#1479, lot #1478): regenerate, edit in place and message versions.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { AI_HARNESS, hasClasses } from "./lib/design-contract.mjs";
import { describeMessageVersions, selectMessageVersion, setMessageVersionAside, versionGroupId, versionMembersWhere } from "../lib/ai/message-versions.ts";

const read = (file) => readFileSync(file, "utf8");
const contract = AI_HARNESS.conversation;

// 1. Behaviour of the versions on an in-memory conversation (same calls as the routes).
function fakeTx(rows) {
  const matches = (row, where) => Object.entries(where).every(([key, value]) => {
    if (key === "OR") return value.some((part) => matches(row, part));
    if (value && typeof value === "object" && !(value instanceof Date)) {
      if ("gte" in value) return row[key].getTime() >= value.gte.getTime();
      if ("in" in value) return value.in.includes(row[key]);
      if ("not" in value) return row[key] !== value.not;
    }
    return (row[key] ?? null) === value;
  });
  const table = {
    findFirst: async ({ where, orderBy }) => {
      const found = rows.filter((row) => matches(row, where));
      if (orderBy?.createdAt === "desc") found.sort((a, b) => b.createdAt - a.createdAt);
      return found[0] ?? null;
    },
    updateMany: async ({ where, data }) => { let count = 0; for (const row of rows) if (matches(row, where)) { Object.assign(row, data); count++; } return { count }; },
  };
  return { message: table, enterpriseAiMessage: table };
}
let clock = 0;
const rows = [];
const add = (id, role, extra = {}) => { const row = { id, role, conversationId: "c1", versionOfId: null, supersededAt: null, supersededBranchOfId: null, deletedAt: null, createdAt: new Date(++clock), ...extra }; rows.push(row); return row; };
const displayed = () => rows.filter((row) => !row.supersededAt).sort((a, b) => a.createdAt - b.createdAt).map((row) => row.id);
const versions = () => describeMessageVersions(rows.filter((row) => !row.supersededAt), rows);
const tx = fakeTx(rows);

const q1 = add("q1", "user"); add("a1", "assistant");
const q2 = add("q2", "user"); const a2 = add("a2", "assistant");
assert.deepEqual(displayed(), ["q1", "a1", "q2", "a2"], "history before this release is displayed as it is");
assert.equal(versions().size, 0, "no navigation without versions");

// Regenerate the last answer: it becomes version 2/2 of that answer.
await setMessageVersionAside(tx, "Message", { conversationId: "c1", message: a2 });
add("a2b", "assistant", { versionOfId: versionGroupId(a2) });
assert.deepEqual(displayed(), ["q1", "a1", "q2", "a2b"]);
assert.deepEqual(versions().get("a2b"), { index: 2, total: 2, previousId: "a2", nextId: null });

// Edit the first question: what followed stays in the previous version.
await setMessageVersionAside(tx, "Message", { conversationId: "c1", message: q1 });
const q1b = add("q1b", "user", { versionOfId: versionGroupId(q1) }); add("a1b", "assistant");
assert.deepEqual(displayed(), ["q1b", "a1b"], "the model only receives the branch of the version shown");
assert.deepEqual(versions().get("q1b"), { index: 2, total: 2, previousId: "q1", nextId: null });

// Back to version 1: its whole branch comes back, including the regenerated answer that was shown.
assert.deepEqual(await selectMessageVersion(tx, "Message", { conversationId: "c1", messageId: "q1" }), { status: "ok" });
assert.deepEqual(displayed(), ["q1", "a1", "q2", "a2b"]);
assert.deepEqual(versions().get("q1"), { index: 1, total: 2, previousId: null, nextId: "q1b" });
assert.deepEqual(versions().get("a2b"), { index: 2, total: 2, previousId: "a2", nextId: null });

// A nested version keeps its own choice; the other branch keeps its own messages.
assert.deepEqual(await selectMessageVersion(tx, "Message", { conversationId: "c1", messageId: "a2" }), { status: "ok" });
assert.deepEqual(displayed(), ["q1", "a1", "q2", "a2"]);
assert.deepEqual(await selectMessageVersion(tx, "Message", { conversationId: "c1", messageId: "q1b" }), { status: "ok" });
assert.deepEqual(displayed(), ["q1b", "a1b"]);
assert.deepEqual(await selectMessageVersion(tx, "Message", { conversationId: "c1", messageId: "q1" }), { status: "ok" });
assert.deepEqual(displayed(), ["q1", "a1", "q2", "a2"], "the nested choice made before is kept");

// A third version, then refusals.
await setMessageVersionAside(tx, "Message", { conversationId: "c1", message: q1 });
add("q1c", "user", { versionOfId: versionGroupId(q1b) }); add("a1c", "assistant");
assert.deepEqual(versions().get("q1c"), { index: 3, total: 3, previousId: "q1b", nextId: null });
assert.deepEqual(await selectMessageVersion(tx, "Message", { conversationId: "c1", messageId: "q1c" }), { status: "displayed" });
assert.deepEqual(await selectMessageVersion(tx, "Message", { conversationId: "c1", messageId: "a1" }), { status: "conflict" }, "a message hidden with another version cannot be shown alone");
assert.deepEqual(await selectMessageVersion(tx, "Message", { conversationId: "c2", messageId: "q1" }), { status: "missing" }, "a version is only read in its own conversation");
assert.equal(versionMembersWhere("c1", [{ id: "x", versionOfId: null }]), null, "no extra read for a thread without versions");
assert.ok(q2 && q1b);

// 2. Base: an additive migration and the same three columns on both tables.
const schema = read("prisma/schema.prisma");
const migrations = readdirSync("prisma/migrations").filter((name) => name.endsWith("_assistant_message_versions"));
assert.equal(migrations.length, 1, "one migration for the versions");
const migration = read(`prisma/migrations/${migrations[0]}/migration.sql`);
for (const table of ["Message", "EnterpriseAiMessage"]) {
  const model = schema.slice(schema.indexOf(`model ${table} {`), schema.indexOf("\n}", schema.indexOf(`model ${table} {`)));
  for (const field of ["versionOfId", "supersededAt", "supersededBranchOfId"]) assert.match(model, new RegExp(`\\b${field}\\b`), `${table}.${field}`);
  assert.match(model, /@@index\(\[conversationId, supersededAt, createdAt\]\)/, `${table} reads its displayed branch by index`);
  assert.match(migration, new RegExp(`ALTER TABLE "${table}" ADD COLUMN`), `${table} columns are added`);
}
assert.doesNotMatch(migration, /DROP |UPDATE "|DELETE FROM|NOT NULL/, "the migration changes no existing data");

// 3. Server: displayed branch only, version actions, daily limit, retired silent rewrite.
const chat = read("app/api/chat/v2/route.ts");
const historyWrite = read("lib/ai/chat-history-write.ts");
const conversation = read("app/api/conversations/[id]/route.ts");
const enterpriseChat = read("app/api/enterprise/ai/chat/route.ts");
const enterpriseMessage = read("app/api/enterprise/ai/messages/[id]/route.ts");
const enterpriseList = read("app/api/enterprise/ai/conversations/route.ts");
assert.match(chat, /regenerateMessageId/); assert.match(chat, /editMessageId: body\.data\.editMessageId/);
assert.match(chat, /versionOfId: \{ not: null \}/, "a regeneration counts in the daily limit");
assert.equal((chat.match(/prisma\.message\.create\(/g) || []).length, 0, "every answer goes through createGlobalChatAnswer");
assert.match(historyWrite, /noticeCode: null, \.\.\.displayedMessage/, "the model receives the displayed branch");
assert.match(historyWrite, /setMessageVersionAside\(tx, "Message"/);
assert.match(conversation, /action === "select-version"/); assert.match(conversation, /CONVERSATION_ARCHIVED/);
assert.match(conversation, /where: displayedMessage/);
assert.match(enterpriseChat, /data\.useTools \|\| data\.intelligenceProfile/, "agent mode keeps Retry and Continue");
assert.match(enterpriseChat, /supersededAt: null,/); assert.match(enterpriseChat, /setMessageVersionAside\(tx, "EnterpriseAiMessage"/);
assert.match(enterpriseMessage, /status: 410/, "the silent rewrite of a sent question is retired explicitly");
assert.doesNotMatch(enterpriseMessage, /content: data\.content, editedAt/);
assert.match(enterpriseList, /version: versions\.get\(message\.id\)/);
for (const file of ["app/api/enterprise/ai/agent/route.ts", "lib/ai/agent/resume.ts", "app/api/chat/route.ts", "app/api/enterprise/ai/conversations/[id]/share/route.ts"]) {
  assert.match(read(file), /supersededAt: null/, `${file} ignores versions that are not displayed`);
}

// 4. Interface: the same components in both assistants, translated, no « Réutiliser ».
const ui = read("components/chat/assistant-conversation-ui.tsx");
assert.match(ui, /export function AssistantVersionSwitcher/); assert.match(ui, /export function AssistantInlineEdit/);
assert.match(ui, new RegExp(contract.markers.versions)); assert.match(ui, new RegExp(contract.markers.inlineEdit));
assert.match(ui, /event\.key === "Escape"/, "Escape cancels the edit");
for (const [name, cls] of Object.entries(contract.classes)) assert.ok(hasClasses(ui, cls), `conversation: ${name} (${cls}) is missing`);
for (const file of contract.assistants) {
  const source = read(file);
  for (const marker of [contract.markers.edit, contract.markers.regenerate]) assert.match(source, new RegExp(marker), `${file}: ${marker}`);
  assert.match(source, /<AssistantVersionSwitcher /); assert.match(source, /<AssistantInlineEdit /);
  assert.match(source, /select-version/);
  assert.doesNotMatch(source, contract.retired, `${file}: « Réutiliser » and the silent rewrite are gone`);
  assert.doesNotMatch(source, AI_HARNESS.thread.retiredLook);
}
assert.doesNotMatch(ui, contract.retired);
for (const locale of ["fr", "en"]) {
  const dictionary = JSON.parse(read(`locales/${locale}.json`));
  for (const key of contract.keys) assert.ok(dictionary.aiHarness[key]?.trim(), `aiHarness.${key} in ${locale}`);
  assert.equal(dictionary.assistantRich.reusePrompt, undefined, `assistantRich.reusePrompt is retired in ${locale}`);
}
assert.equal(JSON.parse(read("locales/fr.json")).aiHarness.regenerate, "Régénérer");
console.log("QA #1479 message versions: regenerate, edit in place, « ‹ 2/3 › », displayed branch only, additive migration: PASS");
