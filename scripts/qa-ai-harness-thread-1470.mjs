#!/usr/bin/env node
// Design 3.0, AI harness 2/3 (#1470, lot #1463): thread, composer, tools and approvals.
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { AI_HARNESS } from "./lib/design-contract.mjs";

const read = (file) => readFileSync(file, "utf8");
const ui = read(AI_HARNESS.thread.ui);
const conversation = read(AI_HARNESS.thread.conversation);
const approvals = read(AI_HARNESS.thread.approvals);
const history = read("components/chat/ai-tool-action-history.tsx");
const chat = read("components/chat/chat-workspace-v2.tsx");
const enterprise = read("components/enterprise/enterprise-ai-workspace.tsx");
const agent = read("components/chat/ai-agent-run-dock.tsx");
const shell = read("components/chat/assistant-immersive-workspace-shell.tsx");
const fr = JSON.parse(read("locales/fr.json")).aiHarness;
const en = JSON.parse(read("locales/en.json")).aiHarness;

// The floating confirmations are gone, and nothing imports them again.
const sources = (root) => readdirSync(root).flatMap((name) => {
  const file = path.join(root, name);
  return statSync(file).isDirectory() ? sources(file) : /\.(tsx?|mjs)$/.test(name) ? [file] : [];
});
for (const retired of AI_HARNESS.thread.retired) {
  assert.ok(!existsSync(retired), `${retired} is replaced by the approval card in the thread`);
  const name = path.basename(retired, ".tsx");
  for (const file of [...sources("components"), ...sources("app"), ...sources("lib")]) {
    assert.ok(!read(file).includes(name), `${file} still imports ${name}`);
  }
}
assert.doesNotMatch(shell, /ConfirmationBridge|z-\[970\]/, "no confirmation floats over the enterprise assistant");

// Every reference class of the thread is drawn by the shared components.
const thread = ui + conversation;
for (const key of Object.keys(AI_HARNESS.thread.classes)) {
  assert.ok(thread.includes(AI_HARNESS.thread.classes[key]), `thread class ${key} is missing`);
}
for (const [name, source] of [["thread ui", ui], ["conversation ui", conversation], ["approvals", approvals], ["action history", history]]) {
  assert.doesNotMatch(source, AI_HARNESS.retiredText, `${name}: text under 12 px, weight above 600, capitals or letter spacing`);
  assert.doesNotMatch(source, AI_HARNESS.thread.retiredLook, `${name}: navy bubble, raw shadow, raw radius or gradient`);
}

// Messages: named articles, no bubble for the answer, actions of 44 px.
assert.match(conversation, /data-assistant-message="user" aria-label=\{t\("you"\)\}/);
assert.match(conversation, /data-assistant-message="assistant" aria-label=\{author \|\| t\("assistant"\)\}/);
assert.match(conversation, /sm:group-hover:opacity-100 sm:group-focus-within:opacity-100/);
for (const workspace of [chat, enterprise]) {
  assert.match(workspace, /<AssistantThreadLog /, "the thread is one log");
  assert.match(workspace, /<AssistantMessage key=\{chatMessage\.id\} locale=\{locale\}/);
  assert.match(workspace, /<AssistantMessageAction label=\{translate\(locale, "aiHarness\.copy"\)\}/);
  assert.doesNotMatch(workspace, /className=\{?"?[^"]*rounded-full p-2/, "message actions are 44 px");
  assert.match(workspace, /<PendingApprovalsLink /, "the header leads to the waiting approvals");
  assert.match(workspace, /<AssistantChoiceField name="projectId"/, "rename uses the shared selector");
  assert.match(workspace, /<AssistantChoiceField name="groupId" required/, "share uses the shared selector");
  assert.doesNotMatch(workspace, /<select name="(projectId|groupId)"/);
}
assert.doesNotMatch(chat, /<select/, "no native list left in the general assistant");
assert.match(ui, /role="log" aria-live="off"/, "the answer is never read word by word");
assert.match(ui, /role="status" aria-live="polite"/);
assert.ok(fr.responding === "Réponse en cours" && fr.responded === "Réponse terminée");

// Composer: one card, « + » menu, model menu, Send replaced by Stop, Escape stops.
assert.match(conversation, /COMPOSER_MAX_HEIGHT = 240/);
assert.match(conversation, /translate\(lang, "enterpriseAiShell\.composerTools"\)/);
assert.match(conversation, /key: "connected-apps", label: t\("connectedApps"\)[^}]*href: "\/ai\/apps"/);
assert.match(conversation, /label=\{`\$\{t\("modelSettings"\)\}/);
assert.match(conversation, /event\.key === "Escape" && stopping/);
assert.match(conversation, /aria-label=\{t\("send"\)\}/);
assert.match(conversation, /aria-label=\{t\("stop"\)\}/);
assert.match(conversation, /<ContextChip key=\{chip\.key\}.*onRemove=\{chip\.onClick\}/, "an active context is a chip with its removal");
assert.doesNotMatch(conversation, /aria-label="Assistant settings"|aria-label="Applications connectées"/, "composer names are translated");
assert.ok(fr.connectedApps === "Applications connectées" && en.connectedApps === "Connected applications");
assert.ok(fr.assistantSettings && en.assistantSettings === "Assistant settings");
assert.match(ui, /aria-label=\{t\(locale, "removeContext"\)\.replace\("\{label\}", label\)\}/);

// Tool calls and approvals.
assert.match(ui, /export function ToolCallRow/);
assert.match(ui, /<StatusBadge tone="warning">\{t\(locale, "toApprove"\)\}<\/StatusBadge>/);
assert.match(ui, /disabled=\{busy \|\| Boolean\(incompleteReason\)\}/, "an incomplete preview cannot be approved");
assert.doesNotMatch(ui.slice(ui.indexOf("export function ApprovalCard"), ui.indexOf("export function ApprovalOutcomeRow")), /type="submit"/, "Approve is never the Enter key default");
assert.match(ui, /t\(locale, "approvedAt"\)\.replace\("\{time\}", time\)/);
assert.ok(fr.approvedAt === "Validé à {time}" && fr.rejected === "Refusé" && fr.toApprove === "À valider");
assert.match(approvals, /!item\.turnId\?\.startsWith\("artifact-action:"\)/, "Studio actions are approved in the Studio");
assert.match(approvals, /a\.createdAt\.localeCompare\(b\.createdAt\)/, "oldest approval first");
assert.match(approvals, /TICKET_NOT_CONFIRMED/);
assert.match(approvals, /EMAIL_NOT_CONFIRMED/);
assert.match(approvals, /scope === "enterprise" \? runIdFromTurnId\(item\.turnId\) : null/, "only the enterprise assistant resumes its agent");
assert.match(chat, /<AssistantApprovals scope="chatbot"/);
assert.match(enterprise, /<AssistantApprovals scope="enterprise"/);
// Lot 9 1/5: the agent shows the shared decision, which draws the same card.
assert.match(agent, /<ApprovalDecision /, "the agent's approval uses the same card");
assert.match(approvals, /<ApprovalCard /, "the shared decision draws the approval card");
assert.doesNotMatch(agent, /amber-400\/35/, "the agent's amber insert is gone");
assert.match(history, /<ToolCallRow /, "verified actions are tool call rows");
// Lot 8 3/4: the numbered citation chips become buttons that open their source.
assert.match(enterprise, /data-enterprise-ai-citation [\s\S]*?\$\{index \+ 1\}\. \$\{title\}/, "citations are numbered chips that open their source");

console.log("QA1470 · thread, composer, tool calls and approvals follow the 3.0 harness contract");
