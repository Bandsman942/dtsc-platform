import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import ts from "typescript";

/** Next.js prefetches a visible `<Link>`: on an API route, that runs the request for nothing. */
function prefetchedApiLinks(name, code) {
  const source = ts.createSourceFile(name, code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const found = [];
  (function walk(node) {
    if ((ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) && node.tagName.getText() === "Link") {
      const attribute = (key) => node.attributes.properties.find((item) => ts.isJsxAttribute(item) && item.name.getText() === key)?.initializer?.getText() || "";
      if (/["'`]\/api\//.test(attribute("href")) && attribute("prefetch") !== "{false}") found.push(`${name}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1}`);
    }
    ts.forEachChild(node, walk);
  })(source);
  return found;
}

for (const [markup, expected] of [
  ["<Link href={`/api/invoices/${id}/pdf`}>a</Link>", 1],
  ['<Link href="/api/export">a</Link>', 1],
  ['<Link href={ready ? "/api/export" : "/billing"} />', 1],
  ['<Link href="/api/export" prefetch={false}>a</Link>', 0],
  ["<a href={`/api/invoices/${id}/pdf`}>a</a>", 0],
  ['<Link href="/billing">a</Link>', 0],
]) assert.equal(prefetchedApiLinks("sample.tsx", `const sample = ${markup};`).length, expected, markup);

const files = ["app", "components"].flatMap((root) => readdirSync(root, { recursive: true }).map((file) => `${root}/${file}`)).filter((file) => file.endsWith(".tsx"));
assert.ok(files.length > 500);
assert.deepEqual(files.flatMap((file) => prefetchedApiLinks(file, readFileSync(file, "utf8"))), [], "use <a> to open an API route");

// Local database dumps come from test services started inside the working copy.
const localData = /\.(rdb|aof|dump|sqlite3?|db)$/i;
const tracked = execFileSync("git", ["ls-files", "-z"], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }).split("\0");
assert.ok(tracked.length > 500);
assert.deepEqual(tracked.filter((file) => localData.test(file) && existsSync(file)), [], "local database file tracked by Git");
assert.match(readFileSync(".gitignore", "utf8"), /^\*\.rdb$/m);
console.log(`QA1326 · no prefetched API link in ${files.length} files, no local database file tracked`);
