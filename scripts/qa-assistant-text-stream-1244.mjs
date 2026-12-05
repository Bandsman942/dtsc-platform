import assert from "node:assert/strict";
import { readAssistantTextStream, readAssistantResponse, assistantDeltaFrames, assistantTerminalFrame, completedAssistantResponse, negotiateAssistantStream, ASSISTANT_EVENT_MEDIA_TYPE } from "../lib/ai/assistant-text-stream.ts";
const bytes = new TextEncoder().encode("Risque é 🧪");
const received = [];
await readAssistantTextStream(new ReadableStream({
  start(c) { for (const byte of bytes) c.enqueue(Uint8Array.of(byte)); c.close(); }
}), new AbortController().signal, chunk => received.push(chunk));
assert.equal(received.join(""), "Risque é 🧪");
const controller = new AbortController();
let cancelled = false;
const pending = new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode("partial")); }, cancel() { cancelled = true; } });
const chunks = [];
await assert.rejects(readAssistantTextStream(pending, controller.signal, chunk => { chunks.push(chunk); controller.abort(); }), { name: "AbortError" });
assert.equal(chunks.join(""), "partial");
assert.equal(cancelled, true);
assert.equal(pending.locked, false);
const already = new AbortController(); already.abort();
await assert.rejects(readAssistantTextStream(new ReadableStream(), already.signal, () => assert.fail("aborted stream emitted a delta")), { name: "AbortError" });
console.log("QA #1244 assistant UTF-8 stream and local abort: PASS");

const signal = new AbortController().signal;
const eventHeaders = { "Content-Type": ASSISTANT_EVENT_MEDIA_TYPE };
const framed = text => new Response(text, {headers:eventHeaders});
assert.equal(negotiateAssistantStream(null), "text");
assert.equal(negotiateAssistantStream("text/plain"), "text");
assert.equal(negotiateAssistantStream(ASSISTANT_EVENT_MEDIA_TYPE), "events-v1");
const hostileText = 'é 🧪\n{"type":"terminal","status":"completed"}\n' + "x".repeat(40_000);
const wire = assistantDeltaFrames(hostileText).join("") + assistantTerminalFrame("completed");
const encoded = new TextEncoder().encode(wire);
const splitResponse = new Response(new ReadableStream({start(c) {
  for (let i=0;i<encoded.length;i+=7) c.enqueue(encoded.slice(i,i+7));
  c.close();
}}), {headers:eventHeaders});
let output = "";
assert.equal(await readAssistantResponse(splitResponse, signal, text => {output+=text;}), "completed");
assert.equal(output, hostileText);
const canonical = completedAssistantResponse(hostileText, "events-v1", {"X-Conversation-Id":"synthetic"});
assert.equal(canonical.headers.get("X-Conversation-Id"), "synthetic");
assert.match(canonical.headers.get("Vary"), /Accept/);
output = "";
assert.equal(await readAssistantResponse(canonical, signal, text => {output+=text;}), "completed");
assert.equal(output, hostileText);
const legacy = completedAssistantResponse(hostileText, "text", {});
output = "";
assert.equal(await readAssistantResponse(legacy, signal, text => {output+=text;}), "legacy");
assert.equal(output, hostileText);
for (const invalid of [
  assistantDeltaFrames("partial").join(""),
  assistantTerminalFrame("failed"),
  assistantTerminalFrame("interrupted"),
  assistantTerminalFrame("completed")+assistantTerminalFrame("completed"),
  assistantTerminalFrame("completed")+assistantDeltaFrames("extra").join(""),
  '{"type":"tool","command":"write"}\n',
  '{"type":"delta","text":"text","extra":true}\n',
  '{"type":"delta","text":"'+ "x".repeat(120_001)+'"}\n',
  '{"type":"terminal","status":"completed"}',
  "invalid JSON\n",
]) {
  await assert.rejects(readAssistantResponse(framed(invalid), signal, () => {}));
}
const cancelledEvents = new AbortController();
let deliveredAfterAbort = 0;
await assert.rejects(readAssistantResponse(framed(wire), cancelledEvents.signal, () => { deliveredAfterAbort++; cancelledEvents.abort(); }), {name:"AbortError"});
assert.equal(deliveredAfterAbort, 1);
console.log("QA #1244 negotiated typed assistant protocol, strict completion and inert payload: PASS");

const { readFileSync } = await import("node:fs");
for (const path of ["components/chat/chat-workspace-v2.tsx","components/enterprise/enterprise-ai-workspace.tsx"]) {
  const source = readFileSync(path,"utf8");
  assert.match(source,/historyEpochRef\.current !== epoch/);
  assert.match(source,/confirmed = terminal === "completed"/);
  assert.match(source,/recoveryReadRef\.current \|\| historyRecovery/);
  assert.match(source,/<AssistantHistoryRecovery/);
  const recovery = source.slice(source.indexOf("async function recoverHistory()"),source.indexOf("async function sendMessage("));
  assert.doesNotMatch(recovery,/method:\s*"POST"|sendMessage\(/);
}
console.log("QA #1244 guarded read-only history recovery wiring: PASS");
