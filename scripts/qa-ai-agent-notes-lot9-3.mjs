#!/usr/bin/env node
// Design 3.0, lot 9 3/5 (lot #1509): the person writes while the agent works; questions wait their turn in the discussion.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { AI_HARNESS, hasClasses } from "./lib/design-contract.mjs";
import {
  AGENT_NOTE_ACCEPTING_STATUSES,
  AGENT_NOTE_LIMITS,
  acceptsAgentNotes,
  agentNoteView,
  agentNotesMessage,
  cleanAgentNote,
} from "../lib/ai/agent/run-notes.ts";

const read = (file) => readFileSync(file, "utf8");
const contract = AI_HARNESS.writeWhileWorking;

// 1. A message: the person's own words, bounded; accepted while the agent works or waits for an approval.
assert.equal(cleanAgentNote("   "), null);
assert.equal(cleanAgentNote("x".repeat(AGENT_NOTE_LIMITS.content + 1)), null);
assert.equal(cleanAgentNote("  Garde seulement le dépôt de Gombe. "), "Garde seulement le dépôt de Gombe.");
assert.equal(AGENT_NOTE_LIMITS.pendingPerRun, 5);
for (const status of ["PENDING", "RUNNING", "RETRYING", "WAITING_CONFIRMATION", "READY_TO_RESUME"]) assert.ok(acceptsAgentNotes(status), status);
for (const status of ["WAITING_INPUT", "COMPLETED", "FAILED", "CANCELLED", "BUDGET_EXHAUSTED"]) assert.ok(!acceptsAgentNotes(status), `${status}: no new message`);
assert.deepEqual([...AGENT_NOTE_ACCEPTING_STATUSES].sort(), ["PENDING", "READY_TO_RESUME", "RETRYING", "RUNNING", "WAITING_CONFIRMATION"]);
const at = new Date("2027-01-01T09:00:00Z");
assert.equal(agentNoteView({ id: "n", content: "a", status: "PENDING", createdAt: at }, "RUNNING").status, "PENDING");
assert.equal(agentNoteView({ id: "n", content: "a", status: "PENDING", createdAt: at }, "COMPLETED").status, "UNREAD", "a run that ended gives an unread message back");
assert.equal(agentNoteView({ id: "n", content: "a", status: "READ", createdAt: at }, "COMPLETED").status, "READ");
const message = agentNotesMessage([{ content: "Ajoute le mois de décembre" }, { content: "En dollars" }], "fr");
assert.match(message, /^Messages que j’ai écrits pendant ton travail :\n- Ajoute le mois de décembre\n- En dollars\n/);
assert.match(agentNotesMessage([{ content: "In dollars" }], "en"), /^A message I wrote while you were working:/);

// 2. The loop reads waiting messages before each step, as the person's own message, and records it.
const runtime = read("lib/ai/agent/runtime.ts");
const loop = runtime.slice(runtime.indexOf("        while (true) {"));
const claim = loop.indexOf("claimAiAgentRunNotes(");
assert.ok(claim > 0 && claim < loop.indexOf("routeAiStream("), "read before the next model turn");
assert.ok(loop.indexOf("isAiAgentCancellationRequested") < claim, "a stopped run reads nothing");
assert.match(loop, /messages\.push\(\{ role: "user", content: agentNotesMessage\(notes, input\.locale\) \}\)/);
assert.match(loop, /kind: "NOTE", status: "READ"/);
const persistence = read("lib/ai/agent/persistence.ts");
const claimFn = persistence.slice(persistence.indexOf("export async function claimAiAgentRunNotes"), persistence.indexOf("/** Messages of a run, oldest first"));
assert.match(claimFn, /UPDATE "AiAgentRunNote"[\s\S]*WHERE "runId" = \$\{input\.runId\} AND "status" = 'PENDING'[\s\S]*RETURNING/, "one statement marks them read and returns their words");
const addFn = persistence.slice(persistence.indexOf("export async function addAiAgentRunNote"), persistence.indexOf("export async function updateAiAgentRunNote"));
assert.match(addFn, /prisma\.\$transaction/);
assert.match(addFn, /userId: input\.userId, organizationId: input\.organizationId, status: \{ in: \[\.\.\.AGENT_NOTE_ACCEPTING_STATUSES\] \}, cancelRequestedAt: null/, "the person's own run, while it accepts messages");
assert.match(addFn, /AGENT_NOTE_LIMIT/);
for (const name of ["updateAiAgentRunNote", "removeAiAgentRunNote"]) {
  const fn = persistence.slice(persistence.indexOf(`export async function ${name}`));
  assert.match(fn.slice(0, 600), /status: "PENDING", run: \{ userId: input\.userId, organizationId: input\.organizationId \}/, `${name}: only a message not read yet, of the person's own run`);
}
const resume = read("lib/ai/agent/resume.ts");
assert.match(resume, /listReadAiAgentRunNotes\(run\.id\)/, "a resumed run keeps what it already read");

// 3. Routes: same origin, session, rate limit, membership, Zod, logs; the words are never logged.
for (const file of [contract.notesRoute, contract.noteRoute]) {
  const route = read(file);
  for (const control of ["isSameOriginRequest", "getSession()", "await rateLimit", "requireActiveOrganizationMembership", "bodySchema.safeParse", "cleanAgentNote", "writeAuditLog", "writeApiLog"]) {
    if (file === contract.noteRoute && control === "bodySchema.safeParse") continue;
    assert.ok(route.includes(control), `${file}: ${control}`);
  }
  assert.ok(route.indexOf("isSameOriginRequest") < route.indexOf("getSession()") && route.indexOf("getSession()") < route.indexOf("await rateLimit"), `${file}: origin, session, then the rate limit`);
  assert.doesNotMatch(route, /metadata: \{[^}]*content[,: }]/, `${file}: the message itself is never logged`);
}
assert.match(read(contract.noteRoute), /export async function PATCH[\s\S]*export async function DELETE/);
const runRoute = read("app/api/ai/agent/runs/[id]/route.ts");
assert.match(runRoute, /notes: notes\.map\(\(note\) => agentNoteView\(note, run\.status\)\)/);
assert.match(runRoute, /acceptsNotes: acceptsAgentNotes\(run\.status\) && !run\.cancelRequestedAt/);

// 4. Base: one additive table; enterprise retention removes the messages with the conversation.
const migration = read(contract.migration);
assert.match(migration, /CREATE TABLE "AiAgentRunNote"/);
assert.match(migration, /FOREIGN KEY \("runId"\) REFERENCES "AiAgentRun"\("id"\) ON DELETE CASCADE/);
assert.doesNotMatch(migration, /DROP|ALTER COLUMN/);
const retention = read("lib/enterprise-ai/retention.ts");
const erase = retention.slice(retention.indexOf("async function eraseConversations"), retention.indexOf("async function eraseDeletedMessages"));
assert.ok(erase.indexOf("tx.aiAgentRunNote.deleteMany") > 0 && erase.indexOf("tx.aiAgentRunNote.deleteMany") < erase.indexOf("enterpriseAiConversation.deleteMany"), "the messages leave before the conversation");

// 5. Agent interface: the goal input writes to the working agent; each message says where it stands.
const panel = read(AI_HARNESS.agent.panel);
assert.match(panel, /export function AgentNotes/);
for (const marker of contract.markers) assert.ok(panel.includes(marker) || read(contract.composer).includes(marker), marker);
for (const [name, cls] of Object.entries(contract.classes)) assert.ok(hasClasses(name === "queue" ? read(contract.composer) : panel, cls), `${name} (${cls})`);
const dock = read("components/chat/ai-agent-run-dock.tsx");
assert.match(dock, /const canWriteNote = Boolean\(isActive && runId && snapshot\?\.acceptsNotes\)/);
assert.match(dock, /disabled=\{\(isActive && !canWriteNote\) \|\| noteBusy\}/, "the input stays open while the agent works");
assert.match(dock, /<AgentNotes /);
const copilot = read("components/chat/VoiceConversationComposer.tsx");
assert.match(copilot, /<AgentNotes [^>]*composer/, "the copilot writes from its panel");

// 6. Discussion: a question typed during an answer waits, editable and removable; stopping pauses the queue.
const hook = read(contract.queueHook);
assert.match(hook, /QUEUED_QUESTIONS_MAX = 3/);
assert.doesNotMatch(hook, /fetch\(|localStorage|sessionStorage/, "the queue lives in the page only");
for (const file of contract.discussions) {
  const source = read(file);
  assert.match(source, /useQueuedQuestions\(/, `${file}: the queue`);
  assert.match(source, /queue\.add\(/, `${file}: typing during an answer queues the question`);
  assert.match(source, /onStop=\{\(\) => \{ queue\.pause\(\); requestRef\.current\?\.abort\(\); \}\}/, `${file}: stopping pauses the queue`);
  assert.match(source, /queue=\{\{ items: queue\.items, paused: queue\.paused, full: queue\.full, onEdit: queue\.edit, onRemove: queue\.remove, onSendNow: queue\.resume \}\}/, `${file}: the queue is shown`);
  assert.match(source, /queueNoFiles/, `${file}: files are never queued`);
}
const composer = read(contract.composer);
assert.match(composer, /data-assistant-queue-add/);
assert.match(composer, /<QueuedQuestions /);

// 7. Texts.
const fr = JSON.parse(read("locales/fr.json")).aiHarness;
const en = JSON.parse(read("locales/en.json")).aiHarness;
for (const key of contract.keys) assert.ok(fr[key] && en[key], `aiHarness.${key}`);
assert.equal(fr.agentNotePending, "Sera pris à l’étape suivante", "the words of the design notebook");
for (const key of contract.keys) assert.doesNotMatch(fr[key], /AGENT_NOTE|PENDING|READ\b/, `${key}: no raw code`);

console.log("qa-ai-agent-notes-lot9-3: OK");
