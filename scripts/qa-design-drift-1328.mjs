import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import ts from "typescript";
import { AI_HARNESS, DESIGN, cssRules, designColor, designRgb, hasClasses } from "./lib/design-contract.mjs";

const REFERENCE = "docs/DTSC_FRONTEND_DESIGN_SYSTEM.md";
const BASELINE = "config/design-drift-baseline.json";
const read = (path) => readFileSync(path, "utf8");
const list = (root, extension) => readdirSync(root, { recursive: true }).map((file) => `${root}/${file}`).filter((file) => file.endsWith(extension));

// 1. A size default outside a layer beats every Tailwind width class, whatever the component asks for.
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
const reference = read(REFERENCE);
const rows = [...reference.matchAll(/^\| `dtsc-([a-z-]+)` \| `(#[0-9a-f]{6})` \| `(#[0-9a-f]{6})` \|/gm)];
assert.ok(rows.length >= 24, "the colour table is missing from the design system");
for (const [, name, light, dark] of rows) {
  assert.match(read("app/globals.css"), new RegExp(`--color-dtsc-${name}:`), `dtsc-${name} is documented but not registered`);
  assert.deepEqual([designColor(name), designColor(name, "dark")], [light, dark], `dtsc-${name}: the document and the CSS differ`);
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

// 5. The tests share one description of the components, and it matches them.
assert.ok(hasClasses('className="b a c"', "a b") && !hasClasses('"a" "b"', "a b"), "classes must sit in one class string");
assert.match(designRgb("action"), /^rgb\(\d+, \d+, \d+\)$/);
const shared = ["components/workspace", "components/ui", "components/dtsc", "components/enterprise/professional"].flatMap((root) => list(root, ".tsx")).map(read).join("\n");
for (const [role, classes] of Object.entries(DESIGN)) assert.ok(hasClasses(shared, classes), `scripts/lib/design-contract.mjs: no component carries ${role}`);

// 6. The known deviations only go down.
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

// The AI harnesses (#1463) are counted apart: their cyan accent is gone, and the other deviations only go down.
const CYAN = /(?:^|[-[(&_:])cyan-\d/;
const cyanCount = (name, code) => {
  let count = 0;
  const source = ts.createSourceFile(name, code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  (function walk(node) {
    if (ts.isStringLiteralLike(node) || ts.isTemplateHead(node) || ts.isTemplateMiddleOrTemplateTail(node)) count += node.text.split(/\s+/).filter((token) => CYAN.test(withoutVariants(token)) || CYAN.test(token)).length;
    ts.forEachChild(node, walk);
  })(source);
  return count;
};
assert.equal(cyanCount("sample.tsx", 'const a = "bg-cyan-500/10 dark:text-cyan-300 [&_a]:text-cyan-700 text-dtsc-cyan bg-dtsc-page";'), 3);
for (const file of AI_HARNESS.files) assert.ok(existsSync(file), `scripts/lib/design-contract.mjs: ${file} is listed as an AI harness file but does not exist`);
totals.aiHarnessCyan = 0;
for (const [key, name] of [["hexColors", "aiHarnessHex"], ["blackWeight", "aiHarnessBlackWeight"], ["textUnder12px", "aiHarnessTextUnder12px"]]) totals[name] = 0;
for (const file of AI_HARNESS.files) {
  const code = read(file);
  const counts = deviations(file, code);
  totals.aiHarnessCyan += cyanCount(file, code);
  totals.aiHarnessHex += counts.hexColors;
  totals.aiHarnessBlackWeight += counts.blackWeight;
  totals.aiHarnessTextUnder12px += counts.textUnder12px;
}

/** Component classes repeated in a test: each one is a failure waiting for the next design change. */
const VISUAL_CLASS = /(?<![\w-])(?:font-(?:black|extrabold|bold)|rounded-(?:lg|xl|2xl|3xl|\\?\[)|shadow-(?:sm|md|lg|xl|2xl|\\?\[)|text-\\?\[[\d.\\]+(?:rem|px)|border-l-\\?\[|tracking-\\?\[|ring-cyan-|border-cyan-)|\brgb\(\d/;
const SCANNERS = /qa-(design-drift-1328|design-foundation-1336|design-tokens-1322|shared-components-1340|text-contrast-1324)\.mjs$|\/lib\//;
totals.visualClassesInTests = 0;
for (const file of ["scripts", "tests"].flatMap((root) => list(root, ".mjs")).filter((name) => !SCANNERS.test(name))) {
  const source = ts.createSourceFile(file, read(file), ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  (function walk(node) {
    if ((ts.isStringLiteralLike(node) || ts.isTemplateHead(node) || ts.isTemplateMiddleOrTemplateTail(node) || node.kind === ts.SyntaxKind.RegularExpressionLiteral)
      && node.getText().length < 400 && VISUAL_CLASS.test(node.getText())) totals.visualClassesInTests += 1;
    ts.forEachChild(node, walk);
  })(source);
}

const baseline = JSON.parse(read(BASELINE));
assert.deepEqual(Object.keys(baseline).sort(), Object.keys(totals).sort(), `${BASELINE}: a counter is missing`);
const raised = Object.entries(totals).filter(([key, count]) => count > baseline[key]).map(([key, count]) => `${key}: ${count}, limit ${baseline[key]}`);
assert.deepEqual(raised, [], `new design deviations. Use the classes of ${REFERENCE}; never raise the limit`);
const lowered = Object.keys(totals).filter((key) => totals[key] < baseline[key]);
if (lowered.length && process.argv.includes("--lower")) writeFileSync(BASELINE, `${JSON.stringify(totals, null, 2)}\n`);
else if (lowered.length) console.log(`QA1328 · deviations went down (${lowered.join(", ")}): run this script with --lower`);
console.log(`QA1328 · ${appSheets.length} sheets, ${rows.length} documented colours, ${GOVERNED.length + 1} documents and ${files.length} files checked`);
