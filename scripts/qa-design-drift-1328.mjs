import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import ts from "typescript";

const REFERENCE = "docs/DTSC_FRONTEND_DESIGN_SYSTEM.md";
const BASELINE = "config/design-drift-baseline.json";
const read = (path) => readFileSync(path, "utf8");
const list = (root, extension) => readdirSync(root, { recursive: true }).map((file) => `${root}/${file}`).filter((file) => file.endsWith(extension));

// 1. A size default outside a layer beats every Tailwind width class, whatever the component asks for.
/** Every rule of a sheet, with the at-rules around it. */
function cssRules(css) {
  const rules = [];
  const parents = [];
  let start = 0;
  // `@source "…/*.js"` holds a comment opening: these lines go first.
  const text = css.replace(/^@(?:import|source) [^;]*;/gm, "").replace(/\/\*[\s\S]*?\*\//g, "");
  for (let index = 0; index < text.length; index += 1) {
    if (text[index] === ";") { if (!parents.some((parent) => !parent.head.startsWith("@"))) start = index + 1; continue; }
    if (text[index] === "{") {
      parents.push({ head: text.slice(start, index).trim(), body: index + 1 });
      start = index + 1;
    } else if (text[index] === "}") {
      const { head, body } = parents.pop();
      if (!head.startsWith("@")) rules.push({ selector: head, body: text.slice(body, index), parents: parents.map((parent) => parent.head) });
      start = index + 1;
    }
  }
  return rules;
}
/** Generic: the whole application is in scope, and only a tag, `flex` or `grid` names the element. */
function isGeneric(selector) {
  const steps = selector.trim().split(/\s+(?![^(]*\))/);
  const subject = steps.pop();
  if (!steps.every((step) => /^(html|body|\.dark|\[data-dtsc-responsive-root\])$/.test(step))) return false;
  const names = subject.replace(/^:(where|is)\(([\s\S]*)\)$/, "$2").split(",").map((name) => name.trim());
  return names.some((name) => /^[a-z][a-z0-9]*$/.test(name) || /^(\.|\[class~=")(flex|grid)("\])?$/.test(name));
}
const unlayeredSizes = (css) => cssRules(css)
  .filter((rule) => !rule.parents.some((parent) => /^@(layer|keyframes)/.test(parent)))
  .filter((rule) => /(^|[;\s])(min-width|max-width)\s*:/.test(rule.body) && isGeneric(rule.selector))
  .map((rule) => rule.selector.replace(/\s+/g, " "));

for (const [css, expected] of [
  ["[data-dtsc-responsive-root] :where([class~=\"grid\"], [class~=\"flex\"]) { max-width: 100%; }", 1],
  ["[data-dtsc-responsive-root] :where(div, main) { min-width: 0; }", 1],
  ["@media (max-width: 9px) { button { min-width: 0; } }", 1],
  ["@layer base { [data-dtsc-responsive-root] :where(div) { min-width: 0; } }", 0],
  ["[data-dtsc-responsive-root] { max-width: 100%; }", 0],
  ["input { color: red; }", 0],
  ["[data-one-module] header button { min-width: 0; }", 0],
]) assert.equal(unlayeredSizes(css).length, expected, css);

const appSheets = readdirSync("app").filter((file) => file.endsWith(".css")).map((file) => `app/${file}`);
for (const sheet of appSheets) {
  assert.deepEqual(unlayeredSizes(read(sheet)), [], `${sheet}: move this size default to @layer base`);
}

// 2. A dialog gets the width its caller declares.
const dialog = read("components/ui/dialog.tsx");
assert.match(dialog, /!declaresWidth && "sm:max-w-2xl"/, "the default dialog width must not beat the caller's width");

// 3. The documented colours are the delivered colours.
const variable = (name, theme) => {
  const value = (css) => cssRules(css).filter((rule) => rule.selector === theme && !rule.parents.length)
    .map((rule) => rule.body.match(new RegExp(`--dtsc-${name}:\\s*([^;]+);`))?.[1].trim()).filter(Boolean).at(-1);
  return value(read("app/design-system.css")) ?? value(read("app/globals.css"));
};
const reference = read(REFERENCE);
const rows = [...reference.matchAll(/^\| `dtsc-([a-z-]+)` \| `(#[0-9a-f]{6})` \| `(#[0-9a-f]{6})` \|/gm)];
assert.ok(rows.length >= 10, "the colour table is missing from the design system");
for (const [, name, light, dark] of rows) {
  assert.match(read("app/globals.css"), new RegExp(`--color-dtsc-${name}:`), `dtsc-${name} is documented but not registered`);
  assert.deepEqual([variable(name, ":root"), variable(name, ".dark")], [light, dark], `dtsc-${name}: the document and the CSS differ`);
}

// 4. One reference: the other design documents point to it and repeat none of its colours.
const GOVERNED = ["UI_UX_ARCHITECTURE", "RESPONSIVE_UI_CONTRACT", "UX_DENSITY_CONTRACT", "FORM_UX_CONTRACT", "ENTERPRISE_FORM_UX_CONTRACT", "DTSC_PRODUCT_VISUAL_HIERARCHY",
  "DTSC_BRAND_APPLICATION_GUIDE", "STANDARD_MODULE_EXPERIENCE", "STANDARD_MODULE_RESPONSIVE_CONTRACT", "ERP_SECTOR_UX_CONTRACT", "ERP_PROFESSIONAL_MODULE_STANDARD", "WORKSPACE_UI_GENERALIZATION"].map((name) => `docs/${name}.md`);
const anchor = (title) => title.toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu, "").trim().replace(/\s/g, "-");
for (const file of [REFERENCE, ...GOVERNED]) {
  const text = read(file);
  if (file !== REFERENCE) {
    assert.ok(text.includes("DTSC_FRONTEND_DESIGN_SYSTEM.md"), `${file}: point to the design system`);
    assert.doesNotMatch(text, /#[0-9a-fA-F]{6}\b/, `${file}: colours belong to the design system`);
  }
  for (const [, target, hash] of text.matchAll(/\]\((?!https?:)([^)#\s]*)(?:#([^)\s]+))?\)/g)) {
    const path = target ? new URL(target, `file:///${file}`).pathname.slice(1) : file;
    assert.ok(existsSync(path), `${file}: broken link to ${target}`);
    if (hash) assert.ok([...read(path).matchAll(/^#+ (.+)$/gm)].some(([, title]) => anchor(title) === decodeURIComponent(hash)), `${file}: no section #${hash} in ${path}`);
  }
}

// 5. The known deviations only go down.
const HUES = "slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose";
const CLASS_RULES = {
  rawPaletteColors: new RegExp(`^(?:bg|text|border(?:-[trblxy])?|ring|outline|divide|from|via|to|fill|stroke|decoration|placeholder|caret|accent|shadow)-(?:${HUES})-\\d+`),
  hexColors: /^(?:bg|text|border(?:-[trblxy])?|ring|outline|from|via|to|fill|stroke)-\[#/,
  arbitraryRadius: /^rounded(?:-[a-z]+)?-\[/,
  arbitraryShadow: /^shadow-\[/,
  textUnder12px: { test: (utility) => {
    const size = utility.match(/^text-\[(\d*\.?\d+)(rem|px)\]/);
    return Boolean(size) && Number(size[1]) * (size[2] === "rem" ? 16 : 1) < 12;
  } },
  blackWeight: /^font-black$/,
};
/** `dark:hover:!bg-red-300` → `bg-red-300`. A colon inside brackets belongs to the value. */
const withoutVariants = (token) => token.split(/:(?![^[]*\])/).at(-1).replace(/^!/, "");
/** Counts of one file, read from its string literals: comments and variable names do not count. */
function deviations(name, code) {
  const counts = Object.fromEntries([...Object.keys(CLASS_RULES), "nativeSelects"].map((key) => [key, 0]));
  const source = ts.createSourceFile(name, code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  (function walk(node) {
    if (ts.isStringLiteralLike(node) || ts.isTemplateHead(node) || ts.isTemplateMiddleOrTemplateTail(node)) {
      for (const token of node.text.split(/\s+/)) {
        const utility = withoutVariants(token);
        for (const [key, rule] of Object.entries(CLASS_RULES)) if (rule.test(utility)) counts[key] += 1;
      }
    }
    if ((ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) && node.tagName.getText() === "select" && !name.startsWith("components/ui/")) counts.nativeSelects += 1;
    ts.forEachChild(node, walk);
  })(source);
  return counts;
}
const sample = deviations("sample.tsx", 'const a = <select className="text-red-700 dark:hover:bg-red-300/20 text-[0.68rem] text-[0.75rem] rounded-[1.65rem] shadow-[0_1px_2px_red] font-black bg-[#001736] bg-dtsc-blue rounded-xl" />;');
assert.deepEqual(sample, { rawPaletteColors: 2, hexColors: 1, arbitraryRadius: 1, arbitraryShadow: 1, textUnder12px: 1, blackWeight: 1, nativeSelects: 1 });

const files = ["app", "components"].flatMap((root) => list(root, ".tsx"));
assert.ok(files.length > 500);
const totals = {};
for (const file of files) for (const [key, count] of Object.entries(deviations(file, read(file)))) totals[key] = (totals[key] ?? 0) + count;

const baseline = JSON.parse(read(BASELINE));
assert.deepEqual(Object.keys(baseline).sort(), Object.keys(totals).sort(), `${BASELINE}: a counter is missing`);
const raised = Object.entries(totals).filter(([key, count]) => count > baseline[key]).map(([key, count]) => `${key}: ${count}, limit ${baseline[key]}`);
assert.deepEqual(raised, [], `new design deviations. Use the classes of ${REFERENCE}; never raise the limit`);
const lowered = Object.keys(totals).filter((key) => totals[key] < baseline[key]);
if (lowered.length && process.argv.includes("--lower")) writeFileSync(BASELINE, `${JSON.stringify(totals, null, 2)}\n`);
else if (lowered.length) console.log(`QA1328 · deviations went down (${lowered.join(", ")}): run this script with --lower`);
console.log(`QA1328 · ${appSheets.length} sheets, ${rows.length} documented colours, ${GOVERNED.length + 1} documents and ${files.length} files checked`);
