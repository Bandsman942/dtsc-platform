import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { AI_HARNESS, hasClasses } from "./lib/design-contract.mjs";

// Design 3.0, lot 7 (#1463), AI harness 1/3: one shell, one rail and the 3.0 colours for the general and the enterprise assistant.
const read = (path) => readFileSync(path, "utf8");
const shell = read(AI_HARNESS.shell);
const general = read("components/chat/chat-workspace-v2.tsx");
const enterprise = read("components/enterprise/enterprise-ai-workspace.tsx");
const conversation = read("components/chat/assistant-conversation-ui.tsx");
const immersive = read("components/chat/assistant-immersive-workspace-shell.tsx");
const styles = read("app/assistant-design2.css");

// 1. One shell. Each harness only fills it: neither draws its own split, rail, sheet or thread header.
for (const [name, code] of [["general", general], ["enterprise", enterprise]]) {
  for (const part of ["<AssistantShell ", "<ConversationRail ", "<ConversationRailGroup ", "<ConversationRailRow ", "<ThreadHeader "]) assert.ok(code.includes(part), `${name}: ${part.trim()} comes from components/chat/assistant-shell.tsx`);
  assert.doesNotMatch(code, /data-ai-conversation-design2|data-assistant-history-pane|createPortal|lg:grid-cols-\[minmax\(260px/, `${name}: the split and the phone sheet belong to the shell`);
  assert.doesNotMatch(code, /<AssistantThreadBackButton/, `${name}: the phone return sits in the shared thread header`);
  assert.ok(code.includes("<AssistantEmptyState "), `${name}: one empty state for both assistants`);
}
assert.ok(general.includes("<AssistantModeSwitch "), "general: Discussion / Agent is a ViewSwitch");
assert.doesNotMatch(general, /bg-slate-900|bg-slate-100/, "general: the mode switch uses the selection role");
for (const part of ["<AssistantRailSection ", "<ModuleHeader ", "MODULE_REFRESH_EVENT"]) assert.ok(enterprise.includes(part), `enterprise: ${part.trim()} replaces its own header, sections and refresh`);
assert.doesNotMatch(enterprise, /data-enterprise-ai-welcome|data-enterprise-ai-sidebar|PanelLeftClose[^]*<header data-enterprise-ai-module-header/, "enterprise: no home-made welcome, rail or header left");
assert.equal((enterprise.match(/<RefreshCw /g) || []).length, 1, "enterprise: the header refresh is the module one; the rail keeps a single phone shortcut");

// 2. The shell carries the 3.0 classes of the contract.
for (const [role, classes] of Object.entries(AI_HARNESS.classes)) {
  const source = role === "companyMark" ? enterprise : role === "linkInAnswer" ? read("components/chat/assistant-markdown.tsx") : shell;
  assert.ok(hasClasses(source, classes), `scripts/lib/design-contract.mjs: ${role} (${classes}) is missing`);
}
assert.ok(shell.includes("<FilterChip ") && shell.includes("<FilterRail "), "the rail filters are FilterChip, never painted as the main action");
assert.ok(shell.includes("<ViewSwitch "), "the mode switch is a ViewSwitch");
assert.equal((shell.match(/<Button type="button" className=/g) || []).length, 1, "New conversation is the only main action of the rail");
assert.doesNotMatch(shell, AI_HARNESS.retiredText, "the shell uses the 3.0 text styles: 12 px or more, weight 600 at most, no capitals");
for (const [, , target] of shell.matchAll(/<(button|input)\b[^>]*className="([^"]*)"/g)) assert.ok(/(?:min-h-11|h-11)/.test(target), `every target of the shell is 44 px high: ${target}`);
assert.doesNotMatch(enterprise, /#002b5b|bg-\[#/, "enterprise: the company mark uses the company accent");

assert.match(shell, /data-assistant-rail-sheet\s+className="fixed inset-0 z-\[1000\]/, "the phone sheet sits on the dialog layer, above the floating action hub (z-[950]), so its close button is never covered");

// 3. The phone shell no longer reaches into the markup with fragile selectors.
assert.doesNotMatch(immersive, /section\.relative\.grid|section:not\(\.relative\)/, "assistant-immersive-workspace-shell: no selector on the internal markup");
assert.doesNotMatch(styles, /data-enterprise-ai-sidebar|font-size:\s*\.6/, "assistant-design2.css: no rule for the removed enterprise rail");

// 4. The legacy Chatbot workspace is gone; nothing imports it.
assert.ok(!existsSync("components/chat/chat-workspace.tsx"), "components/chat/chat-workspace.tsx stays removed");
assert.doesNotMatch(read("app/chat/page.tsx"), /chat-workspace"/);

// 5. Every word of the shell is in both catalogues.
const catalogue = (locale) => JSON.parse(read(`locales/${locale}.json`)).aiHarness;
const [fr, en] = [catalogue("fr"), catalogue("en")];
assert.deepEqual(Object.keys(fr).sort(), Object.keys(en).sort(), "aiHarness: the same keys in French and English");
for (const [, key] of shell.matchAll(/t\(locale, "([a-zA-Z]+)"\)/g)) assert.ok(fr[key]?.trim() && en[key]?.trim(), `aiHarness.${key} is translated`);
assert.equal(fr.conversations, "Conversations");
assert.match(fr.closeConversations, /^Fermer les conversations$/);

console.log(`QA1463 · AI harness 1/3: one shell, one rail, ${AI_HARNESS.files.length} harness files without cyan`);
