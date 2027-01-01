import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(path, "utf8");
const json = (path) => JSON.parse(read(path));
const statusesFr = json("locales/internal-admin-status.fr.json");
const statusesEn = json("locales/internal-admin-status.en.json");
const fieldCopyEn = json("locales/internal-admin-field-copy.en.json");
const systemCopyEn = json("locales/internal-admin-system-copy.en.json");

assert.deepEqual(Object.keys(statusesFr).sort(), Object.keys(statusesEn).sort(), "Status catalog must have FR/EN parity");
for (const catalog of [statusesFr, statusesEn, fieldCopyEn, systemCopyEn]) {
  for (const [key, value] of Object.entries(catalog)) assert.ok(typeof value === "string" && value.trim(), `Missing translation for ${key}`);
}

const builderSource = read("lib/admin-operations.ts");
const sourceCopy = new Set([...builderSource.matchAll(/(?:\blabel|\bdescription|\bplaceholder|\bhelperText):\s*"([^"\n]*)"/g)].map((match) => match[1]));
// The label of a coded choice is the second argument of its helper: forgotten by this check until #1512.
for (const [, label] of builderSource.matchAll(/selectField\("[^"]+", "([^"]+)"/g)) sourceCopy.add(label);
const datasetCopy = new Set([...builderSource.matchAll(/\bid:\s*"[^"]+",\s*label:\s*"([^"]+)",\s*description:\s*"([^"]+)"/g)].flatMap((match) => [match[1], match[2]]));
const missingFieldCopy = [...sourceCopy].filter((value) => (!datasetCopy.has(value) || builderSource.includes(`", "${value}"`)) && !Object.hasOwn(fieldCopyEn, value));
assert.deepEqual(missingFieldCopy, [], "Every static field label, placeholder and helper must have an explicit English copy");
assert.deepEqual(Object.keys(fieldCopyEn).filter((key) => !builderSource.includes(`"${key}"`)), [], "Field catalog and builder labels must stay in sync");

const summarySource = read("lib/console/console-department-summary.ts");
const treasurySource = read("components/admin/internal-treasury.tsx");
const systemLiteralCopy = new Set([...[...`${summarySource}\n${treasurySource}`.matchAll(/(?:\btitle|\blabel|\bdescription|\bdetail):\s*"([^"\n]+)"/g)].map((match) => match[1]),
  ...[...summarySource.matchAll(/chart\("([^"]+)"/g)].map((match) => match[1]), "Tâches filtrées", "Tâches du jour"]);
const missingSystemCopy = [...systemLiteralCopy].filter((value) => !Object.hasOwn(systemCopyEn, value) && !Object.hasOwn(fieldCopyEn, value));
assert.deepEqual(missingSystemCopy, [], "Every static CEO, legal and treasury label must have English copy");

const dataset = read("lib/console/console-department.ts");
assert.match(dataset, /translateInternalAdminFieldCopy\(locale, text\)/);
assert.match(dataset, /option\.label === formatEnumLabel\(option\.value\)/);
assert.match(dataset, /translateInternalAdminStatus/);
assert.match(read("components/admin/department-summary.tsx"), /translateInternalAdminSystemCopy/);
assert.match(treasurySource, /translateInternalAdminAccountType\(locale, account\.accountType\)/);
assert.match(read("lib/i18n.ts"), /translateInternalAdminAccountType\(locale/);
assert.match(read("components/admin/hrcfo-invoice-list.tsx"), /translateInternalAdminStatus/);
// Every state and every coded choice of a form reads in both languages.
const codes = new Set([...builderSource.matchAll(/\[((?:"[A-Z][A-Z0-9_]+"(?:, )?)+)\]/g)].flatMap((match) => JSON.parse(`[${match[1]}]`)));
assert.deepEqual([...codes].filter((code) => !Object.hasOwn(statusesFr, code)), [], "Codes without words");

console.log(`Internal registers FR/EN: PASS (${Object.keys(statusesFr).length} codes, ${Object.keys(fieldCopyEn).length} field strings, ${systemLiteralCopy.size} summary strings)`);
