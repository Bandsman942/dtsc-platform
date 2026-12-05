import assert from "node:assert/strict";
import { readAssistantTextStream } from "../lib/ai/assistant-text-stream.ts";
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
