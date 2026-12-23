import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import ts from "typescript";
import { nextMenuIndex } from "../lib/menu-keyboard.ts";

const labels = ["Ouvrir", "Éditer", "Exporter", "Supprimer"];
for (const [key, current, expected] of [
  ["ArrowDown", -1, 0], ["ArrowDown", 3, 0], ["ArrowUp", 0, 3], ["ArrowUp", -1, 3], ["ArrowUp", 2, 1],
  ["Home", 2, 0], ["End", 0, 3], ["e", 0, 1], ["e", 1, 2], ["E", 2, 1], ["s", 0, 3], ["z", 0, null], [" ", 0, null], ["Enter", 0, null],
]) assert.equal(nextMenuIndex(key, current, labels), expected, `${key} from ${current}`);
assert.equal(nextMenuIndex("ArrowDown", -1, []), null);

/**
 * A `<details>` whose panel floats over the page is a menu: it stays open after Escape, a click elsewhere
 * or a choice, and can leave the screen. `ActionMenu` handles all of it.
 */
function floatingDetails(name, code) {
  const source = ts.createSourceFile(name, code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const found = [];
  const classes = (element) => element.attributes.properties.find((item) => ts.isJsxAttribute(item) && item.name.getText() === "className")?.initializer?.getText() || "";
  (function walk(node) {
    if (ts.isJsxElement(node) && node.openingElement.tagName.getText() === "details") {
      const floating = node.children.some((child) => ts.isJsxElement(child) && /(^|[\s"'`])absolute([\s"'`]|$)/.test(classes(child.openingElement)));
      if (floating || /dtsc-overflow-trigger/.test(node.children.map((child) => ts.isJsxElement(child) ? classes(child.openingElement) : "").join(" "))) found.push(`${name}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1}`);
    }
    ts.forEachChild(node, walk);
  })(source);
  return found;
}
assert.equal(floatingDetails("a.tsx", 'const a = <details className="relative"><summary>x</summary><div className="absolute right-0">y</div></details>;').length, 1);
assert.equal(floatingDetails("a.tsx", 'const a = <details><summary className="dtsc-overflow-trigger">x</summary><a href="/b">y</a></details>;').length, 1);
assert.equal(floatingDetails("a.tsx", 'const a = <details><summary>x</summary><div className="mt-2">y</div></details>;').length, 0);

const files = ["app", "components"].flatMap((root) => readdirSync(root, { recursive: true }).map((file) => `${root}/${file}`)).filter((file) => file.endsWith(".tsx"));
assert.ok(files.length > 500);
// The mobile module header is bound to its row and closes by itself: Escape, outside press and link choice.
const found = files.filter((file) => file !== "components/workspace/module-workspace.tsx").flatMap((file) => floatingDetails(file, readFileSync(file, "utf8")));
assert.deepEqual(found, [], "Use ActionMenu for a menu of actions.");

const read = (path) => readFileSync(path, "utf8");
for (const path of ["components/ui/action-menu.tsx", "components/layout/product-navigation-menu.tsx", "components/floating-actions/floating-action-hub.tsx"]) {
  const code = read(path);
  for (const token of ["moveMenuFocus(event, menuRef.current)", '"Escape"', '"pointerdown"', "stopImmediatePropagation", 'aria-haspopup="menu"']) assert.ok(code.includes(token), `${path}: ${token}`);
}
assert.doesNotMatch(read("components/ui/action-menu.tsx"), /visibility: /, "An item that is still becoming visible refuses the focus: hide the unplaced menu with opacity.");
const zone = read("components/ui/timezone-combobox.tsx");
assert.ok(zone.includes("event.nativeEvent.stopImmediatePropagation()"), "Escape in the list must not close the dialog around it.");
assert.doesNotMatch(zone, /setSelected\(""\)/, "Typing must not erase the saved time zone.");
console.log("PASS action menus #1331 — shared keyboard, no floating <details>, time zone kept.");
