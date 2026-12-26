import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import ts from "typescript";
import { consoleStatusTone } from "../components/admin/console-status-tone.ts";

const read = (path) => readFileSync(path, "utf8");
const sources = ["app", "components"].flatMap((root) => readdirSync(root, { recursive: true }).map((file) => `${root}/${file}`)).filter((file) => file.endsWith(".tsx"));
const globals = read("app/globals.css");

// 1. A DTSC colour used by a class must be registered in the theme: otherwise Tailwind produces nothing, silently.
const registered = new Set([...globals.matchAll(/--color-dtsc-([a-z-]+):/g)].map(([, name]) => name));
assert.ok(registered.size >= 12);
assert.doesNotMatch(globals, /\.(bg|text|border)-dtsc-[a-z-]+ \{/, "a hand-written colour class has no hover, focus or opacity form");
const COLOR_CLASS = /(?<![\w-])(?:bg|text|border(?:-[trblxy])?|ring|outline|divide|from|via|to|fill|stroke|decoration|placeholder|caret|accent)-dtsc-([a-z]+(?:-[a-z]+)*)/g;
const literals = (file) => {
  const found = [];
  const source = ts.createSourceFile(file, read(file), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  (function walk(node) {
    if (ts.isStringLiteralLike(node) || ts.isTemplateHead(node) || ts.isTemplateMiddleOrTemplateTail(node)) found.push(node.text);
    ts.forEachChild(node, walk);
  })(source);
  return found;
};
const has = (text, name) => text.split(/\s+/).includes(name);
let checked = 0;
for (const file of sources) {
  for (const text of literals(file)) {
    for (const [value, name] of text.matchAll(COLOR_CLASS)) {
      checked += 1;
      assert.ok(registered.has(name), `${file}: ${value} is not a registered colour`);
    }
    // 2. Text on a filled action or on a bright accent stays readable in both themes.
    assert.ok(!(has(text, "bg-dtsc-blue") && has(text, "text-white")), `${file}: use bg-dtsc-action with text-dtsc-action-text`);
    assert.ok(!(/(^|\s)bg-(cyan|emerald|amber|sky)-(300|400|500)(\s|$)/.test(text) && has(text, "text-[#001736]")), `${file}: use text-dtsc-on-accent`);
  }
}
assert.ok(checked > 5000);

// 3. Administration: shared primitives and 44 px controls.
const consoleFiles = sources.filter((file) => file.startsWith("components/admin/"));
/** Links inside a sentence or a breadcrumb follow the text, and these controls take their size from a shared constant or a card. */
const SIZED_ELSEWHERE = /footerLinkClass|className=\{(summary|className|row|step)\}|\$\{input\}|items-start gap-3 rounded-xl px-3 py-2 text-left|dtsc-card w-\[/;
for (const file of consoleFiles) {
  const code = read(file);
  assert.doesNotMatch(code, /<p className="[^"]*border-dashed/, `${file}: use EmptyState`);
  assert.doesNotMatch(code, /<span className=[^>]*rounded-full[^>]*px-\d[^>]*(emerald|red|amber|cyan|green|rose)-/, `${file}: use StatusBadge`);
  assert.doesNotMatch(code, /function \w*(severity|status|health)ClassName/, `${file}: use consoleStatusTone`);
  const source = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  (function walk(node) {
    if ((ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) && /^(button|Button|a|Link|input|Input|select|summary)$/.test(node.tagName.getText())) {
      const tag = node.getText();
      const name = node.tagName.getText();
      const heights = [...tag.matchAll(/(?<![\w:-])(?:min-h|h|size)-(\d+)\b/g)].map(([, size]) => Number(size));
      const boxless = /type="(checkbox|radio|hidden|file)"/.test(tag);
      const inline = /^(a|Link)$/.test(name) && /underline/.test(tag) && !/px-\d/.test(tag);
      const primitive = /^(Button|Input)$/.test(name) && !heights.length && !/size="sm"/.test(tag);
      if (!boxless && !inline && !primitive && !SIZED_ELSEWHERE.test(tag)) assert.ok(heights.some((size) => size >= 11), `${file}: control under 44 px · ${tag.slice(0, 160)}`);
    }
    ts.forEachChild(node, walk);
  })(source);
}
assert.match(read("components/ui/input.tsx"), /flex h-11 w-full/);

// 4. One tone per status.
for (const [status, tone] of [["ACTIVE", "success"], ["INACTIVE", "neutral"], ["PENDING_PAYMENT", "warning"], ["SUSPENDED", "danger"], ["PAST_DUE", "danger"], ["CANCELED", "neutral"],
  ["HTTP 500", "danger"], ["HTTP 404", "warning"], ["HTTP 200", "success"], ["PARTIAL_OUTAGE", "warning"], ["MAJOR_OUTAGE", "danger"], ["OUT_OF_STOCK", "danger"], ["", "neutral"]]) {
  assert.equal(consoleStatusTone(status), tone, status);
}
console.log(`QA1322 · ${checked} colour classes registered, readable actions, shared primitives and 44 px controls passed`);
