import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { compile } from "tailwindcss";
import ts from "typescript";
import { readableTextOn } from "../lib/readable-text.ts";
import { cn } from "../lib/utils.ts";
import { contrast, cssRules, designColor } from "./lib/design-contract.mjs";

const read = (path) => readFileSync(path, "utf8");
const list = (root, extension) => readdirSync(root, { recursive: true }).map((file) => `${root}/${file}`).filter((file) => file.endsWith(extension)).sort();
const globals = read("app/globals.css");

// 1. One value per role: the DTSC variables live in one sheet, and a DTSC class is declared once.
const sheets = list("app", ".css");
const topRules = (file) => cssRules(read(file)).filter((rule) => !rule.parents.some((parent) => /^@(media|supports|keyframes)/.test(parent)));
for (const file of sheets.filter((name) => name !== "app/design-system.css")) {
  for (const rule of topRules(file).filter(({ selector }) => /^(:root|\.dark|html\[data-dtsc-product)/.test(selector) && !selector.includes(" "))) {
    assert.doesNotMatch(rule.body, /--dtsc-(?!desktop|mobile|private|dialog|floating)[a-z-]+:/, `${file}: ${rule.selector} declares a DTSC value`);
  }
}
const owners = new Map();
for (const file of sheets) for (const { selector } of topRules(file)) {
  if (!/^\.dtsc-[a-z-]+(:[a-z-]+)?$/.test(selector)) continue;
  if (owners.has(selector) && owners.get(selector) !== file) assert.fail(`${selector} is declared in ${owners.get(selector)} and ${file}`);
  owners.set(selector, file);
}
assert.ok(owners.size > 30);
const shadcn = topRules("app/globals.css").filter(({ selector }) => selector === ":root")[0].body.match(/--[a-z0-9-]+:[^;]+;/g).filter((line) => !/^--(radius|chart-)/.test(line));
assert.ok(shadcn.length >= 26);
for (const line of shadcn) assert.match(line, /: var\(--dtsc-[a-z-]+\);$/, `${line} must point to a DTSC role`);
for (const line of topRules("app/globals.css").filter(({ selector }) => selector === ".dark")[0].body.match(/--[a-z0-9-]+:/g)) assert.match(line, /^--chart-/, `.dark ${line} repeats a role`);
assert.doesNotMatch([...list("app", ".tsx"), ...list("components", ".tsx"), ...sheets].map(read).join("\n"), /--dtsc-product-accent|--dtsc-brand-secondary/, "one accent, one action");

// 2. Every text role is readable on every background it can meet, in both themes.
const measured = [];
const reaches = (minimum, front, back, theme) => {
  const ratio = contrast(designColor(front, theme), designColor(back, theme));
  measured.push(ratio);
  assert.ok(ratio >= minimum, `${theme}: ${front} on ${back} is ${ratio.toFixed(2)}, ${minimum} expected`);
};
for (const theme of ["light", "dark"]) {
  for (const text of ["ink", "muted", "blue", "success", "warning", "danger", "info"]) for (const back of ["page", "surface", "soft", "selected"]) reaches(4.5, text, back, theme);
  for (const state of ["success", "warning", "danger", "info"]) for (const text of [state, "ink", "muted"]) reaches(4.5, text, `${state}-soft`, theme);
  for (const fill of ["action", "action-hover"]) { reaches(4.5, "action-text", fill, theme); reaches(3, fill, "surface", theme); reaches(3, fill, "page", theme); }
  reaches(4.5, "accent-text", "accent", theme);
  assert.ok(contrast("#ffffff", designColor("danger-fill", theme)) >= 4.5);
  // The ring is the same everywhere, fixed dark panels included.
  for (const back of ["page", "surface", "soft", "selected"]) reaches(3, "focus", back, theme);
  for (const panel of ["#001736", "#002b5b", "#06111f", "#071427"]) assert.ok(contrast(designColor("focus", theme), panel) >= 3, `focus on ${panel}`);
}

// 3. The roles are classes, and `cn` keeps a text style next to a text colour.
const theme = globals.match(/@theme inline \{[\s\S]*?\n\}/)[0];
const NAMED = ["bg-dtsc-success-soft", "text-dtsc-success", "border-dtsc-warning/25", "bg-dtsc-danger-soft", "text-dtsc-info", "bg-dtsc-selected", "ring-dtsc-focus", "bg-dtsc-accent", "text-dtsc-accent-text",
  "rounded-control", "rounded-group", "rounded-sheet", "shadow-floating", "shadow-sheet", "duration-control", "duration-sheet",
  "text-display", "text-title", "text-heading", "text-lead", "text-body", "text-meta", "text-caption"];
const css = (await compile(`${theme}\n@tailwind utilities;`)).build(NAMED);
for (const name of NAMED) assert.ok(css.includes(`.${name.replace("/", "\\/")} {`), `${name} produces no style`);
const sizes = [...theme.matchAll(/--text-[a-z]+: ([\d.]+)rem;/g)].map(([, size]) => Number(size) * 16);
assert.deepEqual(sizes, [28, 20, 17, 16, 15, 13, 12]);
for (const style of ["display", "title", "heading", "lead", "body", "meta", "caption"]) assert.equal(cn("text-sm text-dtsc-ink", `text-${style}`), `text-dtsc-ink text-${style}`);
assert.equal(cn("rounded-xl shadow-lg", "rounded-group shadow-floating"), "rounded-group shadow-floating");

// 4. One focus ring. A colour written by hand after a focus variant is refused.
const files = ["app", "components"].flatMap((root) => [...list(root, ".tsx"), ...list(root, ".ts")]);
const focusColours = (code) => [...code.matchAll(/(?<![\w-])((?:[a-z0-9-]+(?:\[[^\]\s]*\])?:)+)(?:ring|border|outline)-([a-z]+(?:-[a-z0-9]+)+(?:\/\d+)?|ring|white|black|\[#[^\]]+\])/g)]
  .filter(([, variants, colour]) => variants.includes("focus") && !/^(dtsc-focus|offset-.*)$/.test(colour)).map(([value]) => value);
assert.deepEqual(focusColours("focus-visible:ring-2 focus-visible:ring-dtsc-focus focus-visible:ring-offset-2 focus-visible:outline-none hover:border-cyan-400"), []);
assert.deepEqual(focusColours("focus-visible:ring-cyan-400/60 dark:focus:border-sky-500"), ["focus-visible:ring-cyan-400/60", "dark:focus:border-sky-500"]);
let rings = 0;
for (const file of files) {
  const code = read(file);
  rings += code.split("-dtsc-focus").length - 1;
  assert.deepEqual(focusColours(code), [], `${file}: use dtsc-focus`);
  // 5. The accent marks. It is never the background of white text: a company can choose a pale one.
  assert.doesNotMatch(code, /bg-dtsc-accent(?![\w-])[^"`]*text-white|text-white[^"`]*bg-dtsc-accent(?![\w-])/, `${file}: use text-dtsc-accent-text, or bg-dtsc-action for a button`);
}
assert.ok(rings >= 290);
for (let step = 0; step < 4096; step += 1) {
  const hex = `#${[step >> 8, (step >> 4) & 15, step & 15].map((digit) => digit.toString(16).repeat(2)).join("")}`;
  assert.ok(contrast(readableTextOn(hex), hex) >= 4.5, hex);
}

// 6. Statuses use the roles, in the badge and in the messages, and each tone stays distinct.
const classes = (file, key) => {
  const found = {};
  (function walk(node) {
    if (ts.isPropertyAssignment(node) && /^(neutral|info|success|warning|danger|error)$/.test(node.name.getText())) found[node.name.getText()] = node.initializer.getText();
    ts.forEachChild(node, walk);
  })(ts.createSourceFile(file, read(file).slice(read(file).indexOf(key)), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX));
  return found;
};
const badge = classes("components/workspace/status-badge.tsx", "const toneClasses");
const toastSource = read("components/ui/toast-provider.tsx");
for (const role of ["info", "success", "warning", "danger"]) {
  assert.ok(badge[role].includes(`bg-dtsc-${role}-soft text-dtsc-${role}"`), `badge ${role}`);
  assert.ok(toastSource.includes(`bg-dtsc-${role}-soft"`) && toastSource.includes(`titleClassName: "text-dtsc-${role}"`), `message ${role}`);
}

// 7. The browser and the installed app start on the colours of the page.
assert.ok(read("app/layout.tsx").includes(`color: "${designColor("page")}"`) && read("app/layout.tsx").includes(`color: "${designColor("page", "dark")}"`));
assert.ok(read("app/manifest.webmanifest/route.ts").includes(`theme_color: "${designColor("accent")}"`) && read("app/manifest.webmanifest/route.ts").includes(`background_color: "${designColor("page", "dark")}"`));
console.log(`QA1336 · ${measured.length} contrasts (lowest ${Math.min(...measured).toFixed(2)}), ${NAMED.length} roles as classes, ${rings} focus rings on one colour, ${owners.size} classes declared once`);
