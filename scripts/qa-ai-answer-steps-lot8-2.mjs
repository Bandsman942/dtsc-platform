#!/usr/bin/env node
// Design 3.0, lot 8 2/4 (lot #1478): visible steps at the head of an answer.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { AI_HARNESS, hasClasses } from "./lib/design-contract.mjs";
import { agentRunSteps, enterpriseAnswerSteps, parseAssistantStep, parseAssistantSteps, publicToolStep, MAX_ASSISTANT_STEPS } from "../lib/ai/assistant-steps.ts";
import { ASSISTANT_EVENT_MEDIA_TYPE, assistantStepFrame, completedAssistantResponse, readAssistantResponse } from "../lib/ai/assistant-text-stream.ts";

const read = (file) => readFileSync(file, "utf8");
const contract = AI_HARNESS.steps;

// 1. A step is a closed record written by the server: no text, no reasoning, nothing else.
assert.deepEqual(parseAssistantStep({ kind: "WEB", status: "done" }), { kind: "WEB", status: "done" });
assert.deepEqual(parseAssistantStep({ kind: "SOURCES", status: "done", count: 3 }), { kind: "SOURCES", status: "done", count: 3 });
for (const invalid of [null, [], "WEB", { kind: "WEB" }, { kind: "THOUGHT", status: "done" }, { kind: "WEB", status: "done", text: "raw reasoning" }, { kind: "WEB", status: "done", count: -1 }, { kind: "WEB", status: "done", count: 1.5 }, { kind: "WEB", status: "thinking" }]) {
  assert.equal(parseAssistantStep(invalid), null, `refused: ${JSON.stringify(invalid)}`);
}
assert.equal(parseAssistantSteps(Array.from({ length: 40 }, () => ({ kind: "TIME", status: "done" }))).length, MAX_ASSISTANT_STEPS, "the list is bounded");
assert.deepEqual(parseAssistantSteps([{ kind: "TIME", status: "done" }, { kind: "x" }]), [{ kind: "TIME", status: "done" }]);
assert.deepEqual(parseAssistantSteps("not a list"), []);
assert.deepEqual(publicToolStep("MCP_TIME_GET_CURRENT_TIME", "SUCCESS"), { kind: "TIME", status: "done" });
assert.deepEqual(publicToolStep("MCP_BRAVE_SEARCH_NEWS", "UNAVAILABLE"), { kind: "NEWS", status: "failed" });
assert.deepEqual(publicToolStep("MCP_BRAVE_SEARCH_WEB", "SUCCESS"), { kind: "WEB", status: "done" });
assert.deepEqual(enterpriseAnswerSteps({ citations: [{}, {}, {}], toolResults: [{}] }), [{ kind: "SOURCES", status: "done", count: 3 }, { kind: "BUSINESS_TOOLS", status: "done", count: 1 }]);
assert.deepEqual(enterpriseAnswerSteps({ citations: null, toolResults: undefined }), []);
// A model that took over is said once, as its own step (#1496).
assert.deepEqual(agentRunSteps([{ kind: "SYSTEM", status: "MODEL_REPLACED" }, { kind: "MODEL", status: "SUCCESS" }]), [{ kind: "MODEL_REPLACED", status: "done" }, { kind: "AGENT_MODEL", status: "done" }]);
assert.deepEqual(agentRunSteps([{ kind: "MODEL", status: "SUCCESS" }, { kind: "TOOL", status: "DENIED" }, { kind: "CONFIRMATION", status: "PENDING" }, { kind: "SYSTEM", status: "FAILED" }]),
  [{ kind: "AGENT_MODEL", status: "done" }, { kind: "AGENT_TOOL", status: "failed" }, { kind: "AGENT_APPROVAL", status: "running" }], "an agent answer shows what its run did, never its system notes");

// 2. Wire: a step frame comes before the text, is strictly read, and never becomes text.
const response = completedAssistantResponse("Réponse", "events-v1", {}, [{ kind: "TIME", status: "done" }]);
const raw = await response.clone().text();
assert.ok(raw.startsWith(assistantStepFrame({ kind: "TIME", status: "done" })), "steps are sent first");
const seen = []; let text = "";
assert.equal(await readAssistantResponse(response, new AbortController().signal, (chunk) => { text += chunk; }, (step) => seen.push(step)), "completed");
assert.equal(text, "Réponse"); assert.deepEqual(seen, [{ kind: "TIME", status: "done" }]);
const forged = new Response(JSON.stringify({ type: "step", step: { kind: "WEB", status: "done", text: "secret" } }) + "\n" + JSON.stringify({ type: "terminal", status: "completed" }) + "\n", { headers: { "Content-Type": ASSISTANT_EVENT_MEDIA_TYPE } });
await assert.rejects(readAssistantResponse(forged, new AbortController().signal, () => undefined, () => undefined), /ASSISTANT_PROTOCOL_INVALID/, "a step that carries text is refused");
const withoutReader = completedAssistantResponse("Texte", "events-v1", {}, [{ kind: "WEB", status: "done" }]);
let plain = "";
assert.equal(await readAssistantResponse(withoutReader, new AbortController().signal, (chunk) => { plain += chunk; }), "completed", "older readers ignore steps");
assert.equal(plain, "Texte");
assert.equal(await completedAssistantResponse("Texte", "text", {}, [{ kind: "WEB", status: "done" }]).text(), "Texte", "the plain text format carries no step");

// 3. Server: the routes send and keep their steps.
const stream = read("lib/ai/stream.ts");
assert.match(stream, /for \(const step of steps\) controller\.enqueue\(encoder\.encode\(assistantStepFrame\(step\)\)\)/);
const chat = read("app/api/chat/v2/route.ts");
assert.match(chat, /publicToolStep\(publicMcpAnswer\.toolCode, publicMcpAnswer\.status\)/); assert.match(chat, /steps: answerSteps/); assert.match(chat, /stepsJson: answerSteps/);
assert.match(read("app/api/enterprise/ai/chat/route.ts"), /steps: \[\.\.\.attachmentSteps, \.\.\.replacedModelStep, \.\.\.enterpriseAnswerSteps\(\{ citations: knowledge\.citations, toolResults \}\)\]/);
for (const file of ["app/api/chat/agent/route.ts", "app/api/enterprise/ai/agent/route.ts", "lib/ai/agent/resume.ts"]) assert.match(read(file), /stepsJson: agentSteps/, `${file}: the final answer keeps the agent steps`);
assert.match(read("app/api/enterprise/ai/conversations/route.ts"), /steps: message\.stepsJson/);
const migration = readdirSync("prisma/migrations").find((name) => name.endsWith("_assistant_message_steps"));
assert.ok(migration, "one migration for the steps");
const sql = read(`prisma/migrations/${migration}/migration.sql`);
assert.match(sql, /ALTER TABLE "Message" ADD COLUMN\s+"stepsJson" JSONB;/); assert.match(sql, /ALTER TABLE "EnterpriseAiMessage" ADD COLUMN\s+"stepsJson" JSONB;/);
assert.doesNotMatch(sql, /DROP |UPDATE "|DELETE FROM|NOT NULL/);

// 4. Interface: one block, open while the answer is written, folded after, no extra announcement.
const ui = read(contract.block);
const block = ui.slice(ui.indexOf("export function AssistantStepsBlock"), ui.indexOf("export type ApprovalPreviewField"));
assert.match(block, /aria-expanded=\{open\}/); assert.match(block, /hidden=\{!open\}/); assert.match(block, new RegExp(contract.marker));
assert.match(block, /if \(live\) setOpen\(true\);\s*else if \(wasLive\.current\) setOpen\(false\);/, "open while working, folded at the end");
assert.doesNotMatch(block, /aria-live|role="status"/, "« Réponse en cours » and « Réponse terminée » stay the only announcements");
assert.match(block, /<ToolCallRow /, "each step is a tool call row");
for (const [name, cls] of Object.entries(contract.classes)) assert.ok(hasClasses(ui, cls), `steps: ${name} (${cls})`);
assert.match(read("components/chat/assistant-conversation-ui.tsx"), /\{steps \? <div className="mt-2 min-w-0">\{steps\}<\/div> : null\}/, "the block sits at the head of the answer");
const [general, enterprise] = AI_HARNESS.conversation.assistants.map(read);
for (const source of [general, enterprise]) { assert.match(source, /<AssistantStepsBlock /); assert.match(source, /readAssistantResponse\(response, controller\.signal, chunk =>[\s\S]*?\}, step => setMessages/); }
assert.match(general, /onViewDetail=\{agentSteps \? \(\) => setMode\("agent"\) : undefined\}/, "an agent answer links to the agent panel");
assert.doesNotMatch(enterprise, contract.retired, "the after-the-fact tool line is gone");
for (const locale of ["fr", "en"]) {
  const dictionary = JSON.parse(read(`locales/${locale}.json`)).aiHarness;
  for (const key of contract.keys) assert.ok(dictionary[key]?.trim(), `aiHarness.${key} in ${locale}`);
}
assert.equal(JSON.parse(read("locales/fr.json")).aiHarness.stepTime, "Heure certifiée");
console.log("QA lot 8 2/4 answer steps: strict server-written steps, wire order, stored steps, folding block, FR/EN: PASS");
