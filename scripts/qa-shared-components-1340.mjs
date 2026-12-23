import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import ts from "typescript";
import { DESIGN, RETIRED_RAIL, contrast, cssRules, designColor, hasClasses } from "./lib/design-contract.mjs";

const read = (path) => readFileSync(path, "utf8");
const files = ["app", "components"].flatMap((root) => readdirSync(root, { recursive: true }).map((file) => `${root}/${file}`)).filter((file) => file.endsWith(".tsx")).sort();
assert.ok(files.length > 500);

// 1. The edge of a field is visible wherever a field can be placed, and every native field receives it.
for (const theme of ["light", "dark"]) for (const back of ["page", "surface", "soft"]) {
  const ratio = contrast(designColor("control-border", theme), designColor(back, theme));
  assert.ok(ratio >= 3, `${theme}: field edge on ${back} is ${ratio.toFixed(2)}, 3 expected`);
}
const fieldRule = cssRules(read("app/globals.css")).find((rule) => rule.parents.join() === "@layer base" && /^:where\(input/.test(rule.selector));
assert.ok(fieldRule, "app/globals.css: the field edge belongs to @layer base");
const targets = fieldRule.selector.slice(":where(".length, -1).split(/,\s*(?![^()]*\))/);
assert.deepEqual(targets, ['input:not([type="checkbox"], [type="radio"], [type="range"])', "select", "textarea", '[data-slot="select-trigger"]']);
for (const name of ["--dtsc-border", "--border"]) assert.ok(fieldRule.body.includes(`${name}: var(--dtsc-control-border);`), `field edge: ${name}`);

// 2. One main action. A control never paints its own navy: it disappears on a dark surface.
const CONTROL = /^(Button|button|a|Link|summary)$/;
const PAINTED = /(?<![\w:-])bg-(?:\[#(?:002b5b|001736)\]|dtsc-navy)(?![\w/-])/;
function paintedControls(name, code) {
  const found = [];
  const source = ts.createSourceFile(name, code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  (function walk(node) {
    if ((ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) && CONTROL.test(node.tagName.getText())) {
      const value = node.attributes.properties.find((property) => property.name?.getText() === "className")?.initializer?.getText() ?? "";
      if (PAINTED.test(value)) found.push(`${name}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1}`);
    }
    ts.forEachChild(node, walk);
  })(source);
  return found;
}
assert.equal(paintedControls("a.tsx", 'const a = <><Button className="bg-[#002b5b] text-white" /><a className={cn("x", on ? "bg-[#001736]" : "")} /></>;').length, 2);
assert.equal(paintedControls("a.tsx", 'const a = <><Button className="hover:bg-[#001736]" /><button className="bg-[#001736]/75" /><section className="bg-[#001736]" /></>;').length, 0);
assert.deepEqual(files.flatMap((file) => paintedControls(file, read(file))), [], "use Button, or bg-dtsc-action with text-dtsc-action-text");

// 3. The shared components follow the seven text styles: no capitals, no heavy weight, no size of their own.
const SHARED = [
  ...["module-workspace", "module-metrics", "business-list", "business-detail", "status-badge", "empty-state", "product-section-navigation"].map((name) => `components/workspace/${name}.tsx`),
  ...["button", "input", "reference-select", "dialog", "list-controls", "form-field"].map((name) => `components/ui/${name}.tsx`),
];
const LOUD = /(?<![\w-])(?:uppercase|font-(?:bold|extrabold|black)|tracking-[\w[-]+|text-\[[\d.]+(?:rem|px)\]|shadow-\[|rounded-\[)/;
assert.ok(["sm:uppercase", "font-black", "text-[0.66rem]", "tracking-[0.1em]", "shadow-[0_1px_red]"].every((name) => LOUD.test(name)) && !LOUD.test("text-meta font-medium shadow-sheet rounded-sheet"));
for (const file of SHARED) assert.equal(read(file).match(LOUD)?.[0], undefined, `${file}: use the text styles, radii and shadows of the design system`);
assert.ok(hasClasses(read("components/ui/button.tsx"), DESIGN.mainAction));
for (const file of ["components/ui/input.tsx", "components/ui/reference-select.tsx"]) assert.ok(hasClasses(read(file), DESIGN.field), file);
assert.ok(hasClasses(read("components/workspace/module-metrics.tsx"), DESIGN.metricValue));
assert.deepEqual(files.filter((file) => RETIRED_RAIL.test(read(file))), [], "a title needs no coloured rail");

// 4. A dialog takes the height of its content.
assert.doesNotMatch(read("components/ui/dialog.tsx"), /(?<![\w])(?:[a-z]+:)?min-h-\[min\(/);
console.log(`QA1340 · field edge, one main action in ${files.length} files, ${SHARED.length} shared components on the text styles`);
