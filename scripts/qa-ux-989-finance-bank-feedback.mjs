import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";
import { confirmedFinanceWrite } from "../lib/enterprise/accounting/confirmed-finance-write.ts";

const collectionPath = "components/enterprise/professional/use-operational-finance-collection.ts";
const bankPath = "components/enterprise/professional/enterprise-finance-cash-bank-reconciliation-base.tsx";

function execute(file, extras = {}) {
  const exports = {};
  const compiled = ts.transpileModule(readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  vm.runInNewContext(compiled, { exports, Error, Date, Number, JSON, URLSearchParams, ...extras }, { filename: file });
  return exports;
}

const shared = execute("components/enterprise/professional/finance-professional-workspace-shared.tsx", { require: () => ({}) });
const compliance = execute("components/enterprise/professional/finance-compliance-errors.ts");
const ui = execute("components/enterprise/professional/finance-professional-ui.ts", { require: () => compliance });

function collectionWith(fetchImpl) {
  return execute(collectionPath, {
    fetch: fetchImpl,
    require: (moduleName) => moduleName.includes("finance-professional-workspace-shared")
      ? { FinanceApiError: shared.FinanceApiError }
      : {},
  });
}

for (const status of [400, 401, 403, 409, 422, 429, 500]) {
  const collection = collectionWith(async () => ({
    ok: false,
    status,
    json: async () => ({ error: "FINANCE_COLLECTION_READ_FAILED", message: "SQL private tenant record", details: { private: "never displayed" } }),
  }));
  await assert.rejects(collection.fetchOperationalFinanceJson("/api/test"), (error) => {
    assert.equal(error.name, "FinanceApiError");
    assert.equal(error.status, status);
    assert.equal(error.code, "FINANCE_COLLECTION_READ_FAILED");
    assert.equal(error.clientMessage, null, "GET read must not expose backend text as client message");
    for (const locale of ["fr", "en"]) {
      const rendered = ui.safeFinanceError(error, locale === "en" ? "Unable to load bank data." : "Impossible de charger les données bancaires.", locale);
      assert.doesNotMatch(rendered, /SQL|private tenant record|FINANCE_COLLECTION_READ_FAILED/);
    }
    return true;
  });
}

const known = collectionWith(async () => ({ ok: false, status: 409, json: async () => ({ error: "CASH_SESSION_CONFLICT" }) }));
await assert.rejects(known.fetchOperationalFinanceJson("/api/test"), (error) =>
  error.code === "CASH_SESSION_CONFLICT" && error.status === 409 && /cash|caisse/i.test(ui.safeFinanceError(error, "", "fr")),
  "known Finance business reason must keep priority");

const network = collectionWith(async () => { throw new TypeError("internal network address and credentials"); });
await assert.rejects(network.fetchOperationalFinanceJson("/api/test"), (error) =>
  error.name === "FinanceApiError" && error.code === "FINANCE_READ_NETWORK_UNAVAILABLE" && error.status === 0 && error.clientMessage === null);

const invalidJson = collectionWith(async () => ({ ok: true, status: 200, json: async () => { throw new SyntaxError("bad JSON"); } }));
await assert.rejects(invalidJson.fetchOperationalFinanceJson("/api/test"), (error) =>
  error.name === "FinanceApiError" && error.code === "FINANCE_RESPONSE_INVALID" && error.status === 200);

const found = collectionWith(async (url) => {
  assert.match(url, /recordId=record-123/);
  return { ok: true, status: 200, json: async () => ({ items: [{ id: "record-123" }] }) };
});
assert.equal((await found.fetchOperationalFinanceRecord("/api/records", "record-123"))?.id, "record-123");

const abortedController = new AbortController();
abortedController.abort();
const aborted = collectionWith(async () => { throw new Error("abort requested"); });
await assert.rejects(aborted.fetchOperationalFinanceJson("/api/test", { signal: abortedController.signal }), (error) =>
  error.name !== "FinanceApiError", "an aborted query must not be presented as a network failure");

const collectionSource = readFileSync(collectionPath, "utf8");
assert.match(collectionSource, /if \(controller\.signal\.aborted\) return;/);
assert.match(collectionSource, /if \(!controller\.signal\.aborted\) setLoading\(false\)/);
assert.match(collectionSource, /locale === "en" \? "This Finance view could not be loaded\."/);

const bank = readFileSync(bankPath, "utf8");
const errorCalls = bank.split("\n").filter((line) => line.includes("safeFinanceError("));
assert.ok(errorCalls.length >= 5, "bank/reconciliation failures use safe Finance messages");
for (const line of errorCalls) assert.match(line, /, locale\)/, "active locale must reach every bank/reconciliation error path");
assert.match(bank, /fetchOperationalFinanceJson\(url/);
assert.match(bank, /confirmedFinanceWrite\(write, refresh\)/);
assert.match(bank, /"matchingFailed", \(\) => refreshWrittenRecord\(record.id\)/);
assert.match(bank, /matchId \? \(\) => refreshWrittenRecord\(record.id\) : undefined/);
assert.match(bank, /refreshFailed\) setRefreshWarning/);
assert.match(bank, /closeDetail\(\);\s*throw error;/);
assert.match(bank, /id: String\(attempt\)/, "repeated feedback uses a separate notice per write");
assert.match(collectionSource, /if \(source !== endpoint\)/, "new tenant/source cannot see old rows");
let writes = 0, reads = 0;
const rejected = new Error("HTTP refusal");
await assert.rejects(confirmedFinanceWrite(async () => { writes++; throw rejected; }, async () => { reads++; }), error => error === rejected);
assert.deepEqual([writes, reads], [1, 0], "A refused write is never refreshed or reported as saved.");
assert.deepEqual(await confirmedFinanceWrite(async () => { writes++; }, async () => { reads++; throw Error("GET failed"); }), {refreshFailed:true});
assert.deepEqual([writes, reads], [2, 1], "Confirmed write with failed GET is not submitted again.");
assert.deepEqual(await confirmedFinanceWrite(async () => { writes++; }, async () => { reads++; }), {refreshFailed:false});
assert.deepEqual([writes, reads], [3, 2]);
console.log("OK #989: typed Finance reads, stable tenant scope, locale, and write/refresh separation.");
