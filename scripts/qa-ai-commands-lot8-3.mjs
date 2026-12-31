#!/usr/bin/env node
// Design 3.0, lot 8 3/4 (lot #1478): « / » commands, style and length from the input, clickable citations.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { AI_HARNESS, hasClasses } from "./lib/design-contract.mjs";
import { ASSISTANT_COMMAND_GROUPS, assistantCommandQuery, filterAssistantCommands } from "../lib/ai/assistant-commands.ts";

const read = (file) => readFileSync(file, "utf8");
const contract = AI_HARNESS.commands;

// 1. The menu opens on « / » at the start of a one-line input, filters by words without accents, keeps the groups in order.
assert.equal(assistantCommandQuery("/"), ""); assert.equal(assistantCommandQuery("/sty"), "sty"); assert.equal(assistantCommandQuery("bonjour /sty"), null);
assert.equal(assistantCommandQuery("/style\nsuite"), null, "a multi-line draft is a message, not a command");
assert.deepEqual(ASSISTANT_COMMAND_GROUPS, contract.groups);
const noop = () => undefined;
const commands = [
  { key: "memory-note", group: "memory", label: "Insérer ma note de mémoire", onSelect: noop },
  { key: "style-DIRECT", group: "style", label: "Style : Direct", onSelect: noop },
  { key: "mode-agent", group: "modes", label: "Mode Agent", onSelect: noop },
  { key: "length-SHORT", group: "style", label: "Longueur : Courte", onSelect: noop },
  { key: "docs", group: "sources", label: "Documents personnels", onSelect: noop },
];
assert.deepEqual(filterAssistantCommands(commands, "").map((command) => command.key), ["mode-agent", "docs", "style-DIRECT", "length-SHORT", "memory-note"], "modes, sources, style, memory");
assert.deepEqual(filterAssistantCommands(commands, "memoire").map((command) => command.key), ["memory-note"], "accents are ignored");
assert.deepEqual(filterAssistantCommands(commands, "COURTE").map((command) => command.key), ["length-SHORT"]);
assert.deepEqual(filterAssistantCommands(commands, "zzz"), []);

// 2. Composer: combobox and listbox, arrows, Enter, Escape; a command never sends.
const ui = read(contract.composer);
const composer = ui.slice(ui.indexOf("export function AssistantComposer"), ui.indexOf("const AUTOMATIC_MODEL"));
for (const attribute of ['role={commands?.length ? "combobox" : undefined}', 'aria-autocomplete={commands?.length ? "list" : undefined}', "aria-expanded={commands?.length ? menuOpen : undefined}", "aria-activedescendant=", 'role="listbox"', 'role="option"', "aria-selected={index === highlighted}"]) {
  assert.ok(composer.includes(attribute), `composer: ${attribute}`);
}
assert.match(composer, /event\.key === "ArrowDown" \|\| event\.key === "ArrowUp"/);
assert.match(composer, /event\.key === "Escape"\) \{ event\.preventDefault\(\); event\.stopPropagation\(\); setDismissedFor\(value\)/, "Escape closes the menu, not the answer");
const runCommand = composer.slice(composer.indexOf("function runCommand"), composer.indexOf("const commandItems"));
assert.doesNotMatch(runCommand, /requestSubmit|onSubmit/, "a command never sends");
assert.match(composer, /\.\.\.commandItems,/, "the same choices stay in the « + » menu for touch screens");
for (const [name, cls] of Object.entries(contract.classes)) {
  const source = name === "citation" ? read("components/enterprise/enterprise-ai-workspace.tsx") : ui;
  assert.ok(hasClasses(source, cls), `commands: ${name} (${cls})`);
}

// 3. Both assistants list the four groups; style and length are saved as conversation settings.
const builder = read(contract.builder);
assert.match(builder, /group: "modes" as const/); assert.match(builder, /group: "sources" as const/); assert.match(builder, /group: "style" as const/); assert.match(builder, /group: "memory" as const/);
assert.match(builder, /keepsInput: true/, "a memory note fills the input as a template");
for (const file of AI_HARNESS.conversation.assistants) {
  const source = read(file);
  assert.match(source, /commands=\{composerCommands\} onCommandsOpen=\{\(\) => void memoryTemplates\.load\(\)\}/, `${file}: the « / » menu`);
  assert.match(source, /responseStyle/); assert.match(source, /responseLength/);
}

// 4. Settings: the shared selector, translated styles; no native list left in the dialog.
const dialog = ui.slice(ui.indexOf("export function AssistantConversationSettingsDialog"), ui.indexOf("export function AssistantHistoryRecovery"));
assert.doesNotMatch(dialog, contract.retired, "no native list, « Executive » is translated");
assert.equal((dialog.match(/<AssistantSettingSelect /g) || []).length, 4, "model, style, length and reasoning in the shared selector");
assert.match(ui, /<SelectTrigger data-assistant-setting-select/);

// 5. Citations open their source in Sources at the cited page.
const enterprise = read("components/enterprise/enterprise-ai-workspace.tsx");
assert.match(enterprise, /data-enterprise-ai-citation /); assert.match(enterprise, /onClick=\{\(\) => openCitation\(citation\)\}/);
assert.match(enterprise, /navigate\("sources"\)/); assert.match(enterprise, /scrollIntoView\(\{ block: "center"/); assert.match(enterprise, /data-enterprise-ai-cited-place/);
assert.match(enterprise, /aiHarness\.citationPage/);

for (const locale of ["fr", "en"]) {
  const dictionary = JSON.parse(read(`locales/${locale}.json`)).aiHarness;
  for (const key of contract.keys) assert.ok(dictionary[key]?.trim(), `aiHarness.${key} in ${locale}`);
}
assert.equal(JSON.parse(read("locales/fr.json")).aiHarness.styleExecutive, "Synthèse pour la direction");
console.log("QA lot 8 3/4 commands: « / » combobox and listbox, four groups, never sends, shared selector, clickable citations, FR/EN: PASS");
