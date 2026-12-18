import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { readFileSync } from "node:fs";
import { estimateChatContextInput, chatContextFit, chatContextNear, filterChatContextModels, isProviderContextError } from "../lib/ai/chat-context-budget.ts";
import { chatHistoryBucket, globalChatHistoryState, GLOBAL_CHAT_HISTORY_LIMIT, GLOBAL_CHAT_HISTORY_WARNING, GLOBAL_CHAT_HISTORY_MAX_BYTES } from "../lib/ai/chat-history-window.ts";
assert.equal(globalChatHistoryState(0), "available");
assert.equal(globalChatHistoryState(GLOBAL_CHAT_HISTORY_WARNING - 1), "available");
assert.equal(globalChatHistoryState(GLOBAL_CHAT_HISTORY_WARNING), "near");
assert.equal(globalChatHistoryState(GLOBAL_CHAT_HISTORY_LIMIT - 1), "near");
assert.equal(globalChatHistoryState(GLOBAL_CHAT_HISTORY_LIMIT), "full");
assert.equal(globalChatHistoryState(GLOBAL_CHAT_HISTORY_LIMIT + 1), "full");
assert.equal(GLOBAL_CHAT_HISTORY_MAX_BYTES, 4 * 1024 * 1024);
assert.equal(chatHistoryBucket("2026-12-17T23:30:00Z", new Date("2026-12-18T01:00:00Z"), "Africa/Kinshasa", false).key, "today");
assert.equal(chatHistoryBucket("2026-12-17T10:00:00Z", new Date("2026-12-18T01:00:00Z"), "Africa/Kinshasa", false).key, "yesterday");
const basic = estimateChatContextInput({instructions: "test", messages: []});
assert.ok(estimateChatContextInput({instructions: "test", messages: [{content: "é".repeat(100)}]}) > basic);
assert.ok(estimateChatContextInput({instructions: "test", messages: [], tools: [{name:"test",description:"x".repeat(1000)}]}) > basic);
assert.deepEqual(chatContextFit(500, {}), {fits: true, known: false, required: null});
assert.equal(chatContextFit(500, {contextWindow: 1024}).fits, true);
assert.equal(chatContextFit(1000, {contextWindow: 1024}).fits, false);
assert.equal(chatContextFit(1000, {contextWindow: 1024, maximumOutputTokens: 16}).fits, true);
assert.equal(chatContextNear(500, {}), null);
assert.equal(chatContextNear(600, {contextWindow: 1024}), false);
assert.equal(chatContextNear(700, {contextWindow: 1024}), true);
assert.equal(chatContextNear(1000, {contextWindow: 1024}), false); // saturation uses the separate full notice
assert.equal(chatContextNear(700, {contextWindow: 4096}), false); // Auto-selected wider model
assert.equal(chatContextNear(700, {contextWindow: 1024, maximumOutputTokens: 16}), false);
assert.equal(isProviderContextError("context_length_exceeded"), true);
assert.equal(isProviderContextError("billing_hard_limit_reached", "rate_limit_exceeded", "invalid_request_error"), false);
const read = path => readFileSync(path, "utf8");
const personal = read("components/chat/chat-workspace-v2.tsx");
const dock = read("components/chat/ai-agent-run-dock.tsx");
const writer = read("lib/ai/chat-history-write.ts");
for (const route of ["app/api/chat/v2/route.ts", "app/api/chat/agent/route.ts"]) {
  assert.match(read(route), /appendGlobalChatPrompt/);
  assert.match(read(route), /CONVERSATION_HISTORY_FULL/);
}
assert.match(writer, /FOR UPDATE/);
assert.match(writer, /"userId" =/);
assert.match(writer, /"organizationId" IS NOT DISTINCT FROM/);
assert.match(writer, /history\.length > GLOBAL_CHAT_HISTORY_LIMIT/);
assert.match(personal, /data-chat-history-limit/);
assert.match(personal, /createConversation\(prepareContinuation\(\)\)/);
assert.match(personal, /setDraftForScope\(body\.conversation\.id, continuationDraft\)/);
assert.match(personal, /data-chat-mode-switch/);
assert.match(personal, /selectedConversationId=\{activeConversationId\}/);
assert.match(dock, /inline \? selectedConversationId : conversationId/);
assert.match(dock, /onRefreshHistory\?\.\(nextConversationId\)/);
assert.match(dock, /inline && otherConversation/);
assert.match(personal, /history: "1", filter/);
assert.match(personal, /historyRequestRef\.current\?\.abort\(\)/);
const historyApi = read("app/api/conversations/route.ts");
assert.match(historyApi, /m\."conversationId" = c\.id/);
assert.ok(historyApi.includes("LIMIT ${pageSize + 1} OFFSET ${offset}"));
assert.match(historyApi, /c\."organizationId" IS NOT DISTINCT FROM/);
assert.match(writer, /noticeCode: null/);
assert.match(writer, /persistGlobalChatContextNotice/);
assert.match(read("prisma/schema.prisma"), /noticeCode\s+String\?/);
assert.match(read("app/api/chat/v2/route.ts"), /X-DTSC-Context-Limit/);
assert.match(read("lib/ai/agent/resume.ts"), /metadata\?\.sourceMessageId/);
assert.match(read("app/api/chat/agent/route.ts"), /sourceMessageId: appended\.promptId/);
const rankedWindows = [{ code: "default-small", contextWindow: 1024 }, { code: "wide", contextWindow: 4096 }];
assert.deepEqual(filterChatContextModels(rankedWindows, 1500), { available: [rankedWindows[1]], rejected: false });
assert.deepEqual(filterChatContextModels(rankedWindows, 1500, "default-small"), { available: [rankedWindows[1]], rejected: true });
assert.deepEqual(filterChatContextModels(rankedWindows, 5000), { available: [], rejected: true });
assert.deepEqual(filterChatContextModels([], 5000), { available: [], rejected: false });
const orchestrator = read("lib/ai/orchestrator.ts");
assert.match(orchestrator, /requestedModel \? getAiModelDefinition\(request\.requestedModel\) : null/);
assert.match(orchestrator, /filterChatContextModels\(policyAvailable, estimatedInput, requested\?\.code\)/);
assert.match(personal, /noticeCode === MODEL_CONTEXT_NOTICE/);
assert.match(personal, /contextWindowNear === true/);
assert.match(personal, /historyState === "full"/);
assert.match(orchestrator, /chatContextNear\(estimatedInput, model\)/);
assert.match(read("app/api/chat/v2/route.ts"), /contextWindowNear: completed \? routed\.contextWindowNear/);
assert.match(read("app/api/chat/agent/route.ts"), /result\.contextWindowNear/);
assert.match(read("lib/ai/agent/resume.ts"), /result\.contextWindowNear/);
assert.match(personal, /setRenameTarget\(conversation\)/);
assert.match(personal, /setDeleteTarget\(conversation\)/);
assert.match(personal, /activeConversationIdRef\.current === id/);
const thinking = read("components/chat/assistant-thinking-indicator.tsx");
assert.match(thinking, /role="status" aria-live="polite" aria-atomic="true"/);
assert.match(thinking, /aria-hidden="true"/);
assert.equal((thinking.match(/motion-safe:animate-pulse/g) || []).length, 3);
assert.match(thinking, /translate\(locale, "assistantRich.thinking"\)/);
assert.match(personal, /isStreaming && chatMessage\.localOnly && chatMessage\.id === thinkingMessageId && !chatMessage\.content\.trim\(\)/);
assert.match(personal, /setThinkingMessageId\(null\);\s+setIsStreaming\(false\)/);
assert.match(personal, /if \(chunk\.trim\(\)\) setThinkingMessageId\(null\)/);
assert.match(personal, /showSendingStatus=\{!thinkingMessageId\}/);
assert.match(read("components/chat/assistant-conversation-ui.tsx"), /showSendingStatus = true/);
assert.match(dock, /inline && variant === "chatbot" && awaitingResponse && snapshot\?\.status !== "WAITING_CONFIRMATION"/);
assert.equal((dock.match(/if \(chunk\.trim\(\)\) setAwaitingResponse\(false\)/g) || []).length, 2);
console.log("PASS #1306: context estimate, error codes, history boundary and integrated agent source contracts (not browser or DB E2E)");

/* Execute both real adapter transports against strictly local synthetic responses.
 * No provider key, remote fetch, real model inference, or product configuration. */
const aliasHooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "@/lib/env") return { url: "data:text/javascript,export%20const%20env%3D%7B%7D", shortCircuit: true };
    if (specifier.startsWith("@/")) return nextResolve(new URL("../" + specifier.slice(2) + ".ts", import.meta.url).href, context);
    return nextResolve(specifier, context);
  },
});
const apiKeyName = "QA1306_SYNTHETIC_PROVIDER_KEY";
const previousKey = process.env[apiKeyName];
const originalFetch = globalThis.fetch;
try {
  process.env[apiKeyName] = "qa1306-fake-key";
  const adapters = [
    { path: "/responses", run: (await import("../lib/ai/providers/openai-responses.ts")).createOpenAiResponsesEventStream,
      delta: { type: "response.output_text.delta", delta: "QA" }, event: { type: "response.failed", response: { error: { code: "context_length_exceeded" } } } },
    { path: "/chat/completions", run: (await import("../lib/ai/providers/openrouter-chat-completions.ts")).createOpenRouterChatCompletionsEventStream,
      delta: { choices: [{ delta: { content: "QA" } }] }, event: { error: { code: "context_length_exceeded" } } },
  ];
  for (const {path, run, delta, event} of adapters) {
    const origin = "https://qa1306-provider.example.test";
    const input = { provider: {baseUrl: origin, code: "QA1306", apiKeyEnv: apiKeyName},
      model: {code: "qa1306", providerModelId: "qa1306", capabilities: {}}, instructions: "Synthetic QA only", messages: [] };
    const replyWith = (build) => async (url, init) => {
      assert.equal(url, origin + path);
      assert.equal(init.method, "POST");
      assert.equal(JSON.parse(init.body).stream, true);
      return build();
    };
    for (const [status, reasonCode] of [[400, "CONTEXT_TOO_LARGE"], [429, "RATE_LIMITED"]]) {
      globalThis.fetch = replyWith(() => Response.json({error: { code: status === 400 ? "context_length_exceeded" : "rate_limit_exceeded" }}, {status}));
      await assert.rejects(run(input), error => error.reasonCode === reasonCode);
    }
    globalThis.fetch = replyWith(() => {
      const first = "data: " + JSON.stringify(delta) + "\r\n\r\n";
      const wire = first + "data: " + JSON.stringify(event) + "\r\n\r\n";
      const bytes = new TextEncoder().encode(wire);
      return new Response(new ReadableStream({
        start(controller) {
          controller.enqueue(bytes.slice(0, first.length - 1));
          controller.enqueue(bytes.slice(first.length - 1));
          controller.close();
        }
      }), {headers: {"content-type": "text/event-stream"}});
    });
    const reader = (await run(input)).getReader();
    const seen = [];
    for (let step = await reader.read(); !step.done; step = await reader.read()) seen.push(step.value);
    assert.ok(seen.some(entry => entry.type === "ERROR" && entry.reasonCode === "CONTEXT_TOO_LARGE"), path + " SSE must report context exhaustion");
  }
  console.log("QA1306: OpenAI and OpenRouter adapter HTTP/SSE context and quota contracts passed (synthetic transport)");
} finally {
  globalThis.fetch = originalFetch;
  if (previousKey === undefined) delete process.env[apiKeyName];
  else process.env[apiKeyName] = previousKey;
  aliasHooks.deregister();
}
