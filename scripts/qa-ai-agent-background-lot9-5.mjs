#!/usr/bin/env node
// Design 3.0, lot 9 5/5 (#1554, lot #1509): the agent goes on once the page closes, in its simple version:
// no service, no environment variable, no package, no migration.
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { AI_HARNESS, hasClasses } from "./lib/design-contract.mjs";

const read = (file) => readFileSync(file, "utf8");
const contract = AI_HARNESS.agentBackground;

// 1. Closing the page no longer cancels the run: the loop lives with the request, within its own limit.
const background = read(contract.contract);
assert.match(background, /import \{ after \} from "next\/server";/, "the platform's own after() keeps the function alive");
assert.match(background, /after\(\(\) => work\)/);
assert.doesNotMatch(background, /process\.env|@vercel\/|workflow/, "no variable, service or package");
const runtime = read(contract.runtime);
assert.doesNotMatch(runtime, /reasonCode: "CLIENT_DISCONNECTED"/, "a closed page never marks the run cancelled");
assert.match(runtime, /addEventListener\("abort", \(\) => \{ clientGone = true; \}, \{ once: true \}\)/, "the connection only says the page closed");
assert.match(runtime, /cancel\(\) \{\n\s+\/\/ The page closed: the run goes on\. Stop is the only cancellation \(lot 9 5\/5\)\.\n\s+clientGone = true;\n\s+\},/);
assert.match(runtime, /keepAgentRunAlive\(work\);/);
assert.match(runtime, /\} finally \{\n\s+\/\/ Release any provider stream still open, then let the function end\.\n\s+controllerAbort\.abort\(\);\n\s+endWork\(\);/);
assert.match(runtime, /isAiAgentCancellationRequested\(input\.runId\)/, "Stop stays the only cancellation");
const finish = runtime.slice(runtime.indexOf("const finish = async"), runtime.indexOf("\n      };", runtime.indexOf("const finish = async")));
assert.ok(finish.indexOf("input.onFinished") < finish.indexOf("if (clientGone)"), "the answer is saved before anything else");
assert.match(finish, /notifyAgentRunEnded\(\{ runId: input\.runId, userId: input\.userId, organizationId: input\.organizationId, status: result\.status, locale: input\.locale \}\)/);
assert.match(finish, /try \{\n\s+if \(result\.content\) controller\.enqueue/, "a write to a closed page never fails the run");

// 2. The end notice: only for a page left, once per run and state, in the person's language, to their conversation.
assert.match(background, /idempotencyKey: `ai-agent-run:\$\{input\.runId\}:\$\{input\.status\}`/);
assert.match(background, /where: \{ id: input\.runId, userId: input\.userId \}/);
assert.match(background, /type: "AI_AGENT"/);
for (const status of ["COMPLETED", "WAITING_CONFIRMATION", "WAITING_INPUT", "BUDGET_EXHAUSTED", "FAILED"]) assert.match(background, new RegExp(`  ${status}: \\["`), status);
assert.doesNotMatch(background, / CANCELLED: \[/, "a run the person stopped sends no notice");
assert.match(background, /\/chat\?conversationId=\$\{encodeURIComponent\(run\.conversationId\)\}/);
assert.match(background, /\/enterprise-modules\/AI_ASSISTANT\?conversationId=\$\{encodeURIComponent\(run\.enterpriseConversationId\)\}/);
for (const lang of ["fr", "en"]) assert.ok(JSON.parse(read(`locales/experience.${lang}.json`)).notificationCenter.types.AI_AGENT, `notice type ${lang}`);

// 3. « Travaux »: the person's runs of the last 24 hours, in the active space, read only.
const work = read(contract.workList);
const active = read(contract.activeRoute);
assert.match(active, /if \(new URL\(req\.url\)\.searchParams\.get\("view"\) === "work"\) \{\n\s+const runs = await listAgentWork\(\{ userId: session\.userId, organizationId, variant \}\);/, "the list is behind the recovery route's own session, space and membership checks");
assert.ok(active.indexOf("requireActiveOrganizationMembership") < active.indexOf("listAgentWork({"), "checks come first");
assert.ok(!existsSync("app/api/ai/agent/runs/route.ts"), "no new route: the route budget holds");
assert.match(work, /const WORK_WINDOW_MS = 24 \* 60 \* 60 \* 1000;/);
assert.match(work, /userId: session\.userId,\n\s+organizationId,/);
assert.match(active, /return NextResponse\.json\(\{ runs \}, \{ headers: \{ "Cache-Control": "private, no-store" \} \}\);/);
assert.match(work, /take: 8,/);
assert.match(work, /organizationId: organizationId as string, userId: session\.userId/, "an enterprise title belongs to the person");
assert.match(work, /where: \{ id: \{ in: conversationIds \}, userId: session\.userId \}/);
assert.doesNotMatch(work + active, /export async function (POST|PUT|PATCH|DELETE)|\.update\(|\.create\(/, "the list changes nothing");
assert.doesNotMatch(work, /promptJson|messages|metadataJson|pendingQuestionJson/, "the list shows no request content");
// The reload recovery keeps its rule: it never assumes an HTTP stream survived.
assert.doesNotMatch(active, /status: \{ in: \[[^\]]*"RUNNING"/);

// A run the server stopped mid-way reads as stopped after the function's own limit, in the list and the follow-up.
assert.match(background, /export const AGENT_RUN_STALE_MS = 6 \* 60 \* 1000;/);
assert.match(background, /run\.status === "RUNNING" && now - run\.updatedAt\.getTime\(\) > AGENT_RUN_STALE_MS\) return \{ status: "FAILED", reasonCode: "SERVER_INTERRUPTED" \}/);
assert.match(work, /const shown = agentRunShownState\(row\);/);
const runRoute = read("app/api/ai/agent/runs/[id]/route.ts");
assert.match(runRoute, /const shown = agentRunShownState\(run\);/);
assert.match(runRoute, /status: shown\.status,/);
assert.doesNotMatch(runRoute, /prisma\.aiAgentRun\.update/, "reading never rewrites a run");

// 4. The panel: a hint while it works, the limit in minutes, the cost at the end, the list in both modes.
const panel = read(contract.panel);
assert.match(panel, /export function agentDurationLimit/);
assert.match(panel, /export function agentCostLabel/);
assert.match(panel, /style: "currency", currency: "USD"/);
assert.match(panel, /\{active && run \? <p data-agent-background-hint/);
assert.match(panel, /\{terminal && run\.estimatedCost !== undefined \? <p data-agent-run-cost/);
assert.match(panel, /export function AgentWorkList/);
assert.ok(hasClasses(panel, contract.classes.workList), "the list is a group of the 3.0 harness");
for (const marker of contract.markers) assert.ok(panel.includes(marker) || read(contract.dock).includes(marker), marker);
assert.doesNotMatch(panel.slice(panel.indexOf("export function AgentWorkList")), /\{run\.id\}<|\{run\.status\}</, "no identifier or raw state in the list");
const dock = read(contract.dock);
assert.match(dock, /fetch\(`\/api\/ai\/agent\/runs\/active\?variant=\$\{variant\}&view=work`/);
assert.match(dock, /<AgentWorkList locale=\{locale\} runs=\{workRuns\} currentRunId=\{runId \|\| null\} onOpen=\{followRun\} \/>/);
assert.match(dock, /maxDurationMs: snapshot\.limits\.maxDurationMs,\n\s+estimatedCost: snapshot\.usage\.estimatedCost,/);
const follow = dock.slice(dock.indexOf("const followRun = useCallback"), dock.indexOf("}, [busy, onOpenConversation]);"));
assert.doesNotMatch(follow, /fetch\(|startAgent|method: "POST"/, "following a run replays nothing");
assert.match(dock, /if \(inline && conversationId\) void onRefreshHistory\?\.\(conversationId\);/, "a run followed again shows its saved answer");

// 5. FR and EN, the same keys.
const fr = JSON.parse(read("locales/fr.json")).aiHarness;
const en = JSON.parse(read("locales/en.json")).aiHarness;
for (const key of contract.keys) {
  assert.ok(fr[key] && en[key], key);
  assert.doesNotMatch(fr[key] + en[key], /CLIENT_DISCONNECTED|RUNNING|COMPLETED/, key);
}

// 6. No new service, variable, package or migration in this sub-lot.
const vercel = JSON.parse(read("vercel.json"));
assert.ok(!vercel.crons?.some((entry) => /agent/i.test(entry.path)), "no new background job");
assert.ok(!existsSync("app/api/internal/ai-agent"), "no new worker route");
assert.ok(!readdirSync("prisma/migrations").some((name) => /agent_background|agent_checkpoint/.test(name)), "no migration");
const pkg = JSON.parse(read("package.json"));
assert.ok(!pkg.dependencies?.workflow && !pkg.dependencies?.["@vercel/queue"], "no package");

console.log("qa-ai-agent-background-lot9-5: OK");
