#!/usr/bin/env node
// Design 3.0, AI harness 3/3 (#1472, lot #1463): agent panel, copilot, result panel and chart palette.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { AI_HARNESS } from "./lib/design-contract.mjs";

const read = (file) => readFileSync(file, "utf8");
const contract = AI_HARNESS.agent;
const panel = read(contract.panel);
const [dock, copilot] = contract.modes.map(read);
const studio = read("components/chat/assistant-artifact-studio.tsx");
const dialog = read("components/ui/dialog.tsx");
const rich = read("components/chat/assistant-rich-content.tsx");
const sheet = read("app/design-system.css");
const theme = read("app/globals.css");
const fr = JSON.parse(read("locales/fr.json")).aiHarness;
const en = JSON.parse(read("locales/en.json")).aiHarness;

// 1. One agent panel: a word for each state, budget, steps and Stop.
for (const [name, cls] of Object.entries(contract.classes)) assert.ok(panel.includes(cls), `agent panel: ${name} (${cls}) is missing`);
for (const key of new Set(Object.values(contract.states))) {
  assert.ok(fr[key] && en[key], `state ${key} is translated in both languages`);
  assert.match(panel, new RegExp(`key: "${key}"`), `the panel names the state ${key}`);
}
assert.deepEqual([fr.agentWaiting, fr.agentRunning, fr.agentRetrying, fr.agentReady, fr.agentDone, fr.agentFailed, fr.agentStopped, fr.agentBudget, fr.toApprove],
  ["En attente", "En cours", "Nouvel essai", "Prêt à reprendre", "Terminé", "Échec", "Arrêté", "Budget atteint", "À valider"], "the state words of the design notebook");
assert.ok(fr.tokens.includes("jetons") && !/\bt\b|tokens/.test(fr.tokens), "tokens are « jetons » in French");
assert.match(panel, /<StatusBadge tone=\{badge\.tone\}>\{stateLabel\}<\/StatusBadge>/, "a state is never a colour alone");
assert.match(panel, /<ToolCallRow key=\{step\.id\}/, "one tool call row per step");
assert.match(panel, /data-agent-stop/, "Stop stays in the panel header");
assert.match(panel, /role="progressbar"/);
assert.match(panel, /aria-live="polite"/, "each change of state is announced in words");
assert.match(panel, /if \(terminal && !wasTerminal\.current\) setOpen\(false\)/, "the steps fold once the run ends");
assert.doesNotMatch(panel, AI_HARNESS.retiredText);
assert.doesNotMatch(panel, AI_HARNESS.thread.retiredLook);

// 2. The three agent modes use it.
assert.match(dock, /<AgentRunPanel /, "general and enterprise agents use the shared panel");
assert.doesNotMatch(dock, contract.retiredLook, "no ambers, roses, small text or native list left in the agent");
assert.match(dock, /<SelectTrigger data-agent-intelligence-profile/, "the enterprise profile uses the shared selector");
assert.match(dock, /translate\(locale, "aiHarness\.retry"\)/, "a failed run offers Retry");
assert.match(dock, /translate\(locale, "aiHarness\.viewResult"\)/, "a finished run leads to its result");
assert.match(dock, /budgetExplanation\(snapshot\.budgetReason, en\)/, "a budget stop says why");
assert.match(copilot, /<AgentRunPanel /, "the collaborators' copilot uses the shared panel");
assert.match(copilot, /<section data-collaboration-copilot /, "the copilot opens in the page");
assert.doesNotMatch(copilot, /<Dialog\s+open=\{aiOpen\}/, "the copilot no longer blocks the conversation");
assert.match(copilot, /response\.headers\.get\("X-AI-Agent-Run-Id"\)/, "the copilot follows its own run");
assert.match(copilot, /\/api\/ai\/agent\/runs\/\$\{encodeURIComponent\(agentRunId\)\}`/, "steps come from the existing run API");
assert.match(copilot, /\/api\/ai\/agent\/runs\/\$\{encodeURIComponent\(agentRunId\)\}\/cancel/, "Stop cancels the run on the server");
assert.match(copilot, /signal: controller\.signal/, "Stop also ends the stream");
assert.match(copilot, /event\.key === "Escape"/, "Escape closes the copilot");

// 3. The result panel.
assert.match(studio, /presentation="panel" mobileFullscreen/, "the Studio is the result panel");
assert.ok(dialog.includes(contract.resultPanel), "the panel opens on the right from 1024 px");

// 4. The chart palette: six tokens, at least 3 against the surface in both themes.
const luminance = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => { const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
const [light, dark] = [sheet.slice(0, sheet.indexOf(".dark {")), sheet.slice(sheet.indexOf(".dark {"))];
const token = (css, name) => css.match(new RegExp(`--dtsc-${name}:\\s*(#[0-9a-f]{6})`))?.[1];
for (const [label, css] of [["light", light], ["dark", dark]]) {
  const surface = token(css, "surface");
  for (let i = 1; i <= contract.chartTokens; i += 1) {
    const color = token(css, `chart-${i}`);
    assert.ok(color, `--dtsc-chart-${i} is defined in the ${label} theme`);
    assert.ok(contrast(color, surface) >= contract.chartMinContrast, `--dtsc-chart-${i} (${label}) reaches ${contract.chartMinContrast} against the surface`);
    assert.ok(theme.includes(`--color-dtsc-chart-${i}: var(--dtsc-chart-${i});`), `dtsc-chart-${i} is registered`);
  }
}
assert.match(rich, /const colors = ASSISTANT_CHART_COLORS;/, "rich answers draw with the chart tokens");
assert.doesNotMatch(rich, /#[0-9a-fA-F]{6}\b/, "no hexadecimal colour left in rich answers");

console.log("QA1472 · one agent panel for three modes, copilot in the page, result panel and a measured chart palette");
