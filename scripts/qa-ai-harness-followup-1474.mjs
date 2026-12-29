#!/usr/bin/env node
// Design 3.0, AI harness follow-up (#1474, lot #1463): compact agent composer and rich Studio editor.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { AI_HARNESS } from "./lib/design-contract.mjs";
import { markdownToRichDocument, richDocumentToMarkdown, roundTripsExactly } from "../lib/ai/assistant-rich-markdown.ts";

const read = (file) => readFileSync(file, "utf8");
const contract = AI_HARNESS.followup;
const dock = read("components/chat/ai-agent-run-dock.tsx");
const editor = read(contract.richEditor);
const studio = read("components/chat/assistant-artifact-studio.tsx");
const fr = JSON.parse(read("locales/fr.json")).aiHarness;
const en = JSON.parse(read("locales/en.json")).aiHarness;
let checks = 0;
const ok = (value, message) => { assert.ok(value, message); checks++; };
const eq = (a, b, message) => { assert.equal(a, b, message); checks++; };

// 1. Agent mode leaves the screen to the conversation.
ok(dock.includes(contract.composer), "the inline goal sits in a composer card like the chat");
ok(dock.includes('data-agent-composer') && dock.includes('rows={1}') && dock.includes("Math.min(node.scrollHeight, 160)"), "the goal starts on one line and grows to 160 px");
ok(/data-agent-start aria-label=\{copy\("start"\)\}/.test(dock) && dock.includes('className="h-11 w-11 shrink-0 rounded-full"'), "inline start is a 44 px round button with a name");
ok(dock.includes('inline ? "sr-only"'), "the inline goal label stays for screen readers only");
ok(dock.includes("(!inline || !prompt.trim())") && dock.includes("data-agent-suggestions"), "suggestions show only while the inline goal is empty");
ok(dock.includes("data-agent-safety") && dock.includes('translate(locale, "aiHarness.agentSafety")') && dock.includes("{!inline ? <div className=\"rounded-control border border-dtsc-border bg-dtsc-page p-3"), "the safety note is one folded line inline, the full box stays in the window");
ok(dock.includes("const inlineBody =") && dock.includes(contract.inlineBodyMax) && !contract.retiredInline.test(dock), "the run area appears only when there is something to follow, capped at 45 % of the height");
ok(dock.includes("Vérifier mes applications") && dock.includes('href="/ai/apps"'), "app suggestions keep their place");
for (const key of ["agentSafety", "agentSafetyMore", "agentSuggestions"]) ok(fr[key] && en[key] && fr[key] !== en[key], `aiHarness.${key} is translated`);

// 2. The Studio opens on a rich editor and keeps Source and visual blocks.
ok(studio.includes('useState<"rich"|"source"|"blocks">("rich")'), "the Studio opens in the rich editor");
ok(studio.includes("<AssistantRichDocument") && studio.includes("limit={ARTIFACT_CONTENT_LIMIT}"), "the rich editor writes the document under its size limit");
ok(studio.includes('{editorMode==="source"?<div data-artifact-format-toolbar') && studio.includes('previewOpen&&editorMode==="source"'), "the Markdown toolbar and preview belong to Source");
for (const mode of contract.editorModes) ok(studio.includes(`"${mode}"`), `editor mode ${mode}`);
for (const key of ["editorRich", "editorSource", "editorBlocks", "editorMode"]) ok(fr[key] && en[key], `aiHarness.${key}`);
ok(editor.includes(contract.richShell) && editor.includes('role="toolbar"') && editor.includes('"aria-multiline": "true"'), "rich editor shell, named toolbar and multiline text box");
for (const action of contract.richActions) ok(editor.includes(`key: "${action}"`), `rich action ${action}`);
ok(editor.includes('className={cn("h-11 w-11 shrink-0"') && editor.includes("aria-pressed"), "44 px toolbar buttons that say when they are on");
ok(!contract.retiredLook.test(editor), "the rich editor uses only design 3.0 roles");
ok(editor.includes("underline: false") && editor.includes("transformPastedHTML: sanitizeRichHtml"), "no mark without Markdown, pasted HTML is cleaned");
ok(editor.includes('contenteditable: "false"') && editor.includes("preservedLabel"), "kept blocks are read-only and named");
for (const key of Object.keys(fr).filter((key) => key.startsWith("rich"))) ok(en[key], `aiHarness.${key} in English`);

// 3. Markdown goes in and comes out unchanged.
const exact = [
  "## Nouveautés DTSC Platform\n\n**Version en cours : v1.66.3** — publication confirmée le **25 décembre 2026**.\n\n---\n\n### 1. Performance et fiabilité\n\n- Chaque page lit la session **une seule fois** par affichage.\n- Lien [Support](https://example.test/support) et `code`.",
  "# Titre\n\nUn paragraphe\nsur deux lignes.\n\n1. Un\n2. Deux\n   - sous _liste_\n3. Trois\n\n> Citation **forte**\n> suite",
  "```js\nconst a = 1;\n```\n\n```dtsc-widget\n{\"kind\":\"bar\",\"data\":[1,2]}\n```\n\n| A | B |\n|---|---|\n| 1 | 2 |\n\n<div>html</div>\n\n![schéma](https://example.test/a.png)",
  "Fin ~~barré~~ et _italique_ et **gras _imbriqué_** et snake_case et 2 * 3.",
  "3. trois\n4. quatre",
  "",
];
for (const doc of exact) ok(roundTripsExactly(doc), "round trip: " + JSON.stringify(doc.slice(0, 40)));
const kept = markdownToRichDocument(exact[2]).content.filter((node) => node.type === "preservedBlock").map((node) => node.attrs.source);
eq(kept.length, 4, "widget, table, HTML and image are kept verbatim");
ok(kept[0].startsWith("```dtsc-widget") && kept[1].startsWith("| A |"), "kept blocks hold their exact source");
for (const doc of ["* étoile\n+ plus", "*a* et __b__", "Titre\n\n\n\nsuite", "1) un"]) {
  const once = richDocumentToMarkdown(markdownToRichDocument(doc));
  eq(richDocumentToMarkdown(markdownToRichDocument(once)), once, "normalised Markdown is stable: " + JSON.stringify(doc));
}
eq(richDocumentToMarkdown({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "# pas un titre" }] }] }), "\\# pas un titre", "text that looks like Markdown is escaped");
eq(richDocumentToMarkdown({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "a ", marks: [{ type: "bold" }] }, { type: "text", text: "b", marks: [{ type: "bold" }, { type: "italic" }] }] }] }), "**a _b_**", "nested marks stay nested");

console.log(`QA #1474 AI harness follow-up: ${checks} checks passed (compact agent composer, rich Studio editor, lossless Markdown).`);
