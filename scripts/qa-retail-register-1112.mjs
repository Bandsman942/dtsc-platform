import assert from "node:assert/strict";
import fs from "node:fs";
import { collectRetailRegisterPages, RetailRegisterExportError } from "../lib/enterprise/retail/register-export.ts";
const signal = new AbortController().signal;
const paged = (page, ids, total = 3, size = 2) => ({ items: ids.map(id => ({ id })), pagination: { page, pageSize: size, total, pageCount: Math.max(1, Math.ceil(total / size)) } });
const complete = await collectRetailRegisterPages(async p => p === 1 ? paged(p, ["a", "b"]) : paged(p, ["c"]), signal);
assert.deepEqual(complete.map(r => r.id), ["a", "b", "c"]);
assert.deepEqual(await collectRetailRegisterPages(async p => paged(p, [], 0), signal), []);
const fail = async (fn, code = "INCONSISTENT") => assert.rejects(collectRetailRegisterPages(fn, signal), e => e instanceof RetailRegisterExportError && e.code === code);
await fail(async () => null);
await fail(async p => paged(p, ["a"], 5001), "LIMIT");
await fail(async p => paged(p, ["a"], 3)); // incomplete page
await fail(async p => p === 1 ? paged(p, ["a","b"]) : paged(p, ["b"])); // duplicate
await fail(async p => p === 1 ? paged(p, ["a","b"]) : paged(p, ["c","d"], 4)); // changing total
await fail(async p => ({ ...paged(p, ["a","b"]), pagination: { page: 1, total: 3, pageSize: 2, pageCount: 500 } }));
const controller = new AbortController();
await assert.rejects(collectRetailRegisterPages(async p => { controller.abort(); return paged(p, ["a","b"]); }, controller.signal), { name: "AbortError" });
const read = (p) => fs.readFileSync(new URL("../" + p, import.meta.url), "utf8");
const ui = read("components/enterprise/professional/retail-commercial-workspace.tsx");
for (const key of ["Conditions","Promotions","Returns"]) {
  assert.match(ui, new RegExp("load" + key + ".*?async \\(signal: AbortSignal\\)", "s"));
  assert.match(ui, new RegExp("load" + key + "\\(controller\\.signal\\)"));
  assert.doesNotMatch(ui, new RegExp("await load" + key + "\\(\\)"));
}
for (const key of ["condition", "promotion", "return"]) {
  assert.match(ui, new RegExp("!" + key + "Pending && !" + key + "ReadError \\? <RegisterPager"));
  assert.match(ui, new RegExp(key + "ReadError \\? <RegisterReadError"));
}
assert.match(ui, /exportController\.current \|\| registerUnavailable/);
assert.match(ui, /disabled=\{exporting \|\| loading \|\| registerUnavailable\}/);
assert.match(ui, /collectRetailRegisterPages\(/);
assert.match(ui, /includeCompleteSummary: true/);
assert.match(ui, /bg-dtsc-selected/);
assert.match(ui, /exportController\.current\?\.abort\(\)/);
assert.match(read("app/enterprise-modules/RETAIL_POS/commercial/page.tsx"), /key=\{\x60\$\{user\.id\}:\$\{organizationId\}\x60\}/);
const admin = read("lib/enterprise/retail/commercial-admin.ts");
assert.equal((admin.match(/\{ id: "asc" \}/g) || []).length >= 2, true);
assert.match(read("app/api/enterprise/[organizationId]/retail/returns/route.ts"), /orderBy: \[\{ createdAt: "desc" \}, \{ id: "asc" \}\]/);
console.log("OK: bounded commercial export, incomplete/duplicate/changed pages, cancellation, stable ordering and scoped register wiring.");
