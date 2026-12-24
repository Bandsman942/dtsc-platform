import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import ts from "typescript";
import { notificationCategoryFilterIds, notificationFilterIds, notificationHref, notificationQuickFilterIds, notificationStateFilterIds } from "../lib/notification-filters.ts";

const read = (path) => readFileSync(path, "utf8");
const copies = Object.fromEntries(["fr", "en"].map((locale) => [locale, JSON.parse(read(`locales/experience.${locale}.json`))]));

// 1. Every notification type written by the server has a business label, in both languages (D2-05).
const { outputText } = ts.transpileModule(read("lib/notification-labels.ts"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } });
const labels = {};
new Function("require", "exports", outputText)((name) => {
  assert.equal(name, "@/lib/experience-i18n");
  return { getExperienceCopy: (locale) => copies[locale === "en" ? "en" : "fr"] };
}, labels);
const code = ["app", "lib"].flatMap((root) => readdirSync(root, { recursive: true }).map((file) => `${root}/${file}`)).filter((file) => /\.tsx?$/.test(file));
const writes = /notification\.(?:create|createMany|createManyAndReturn|upsert)\(|\b(?:create\w*Notifications?|notify\w*)\(/g;
const emitted = new Set();
for (const file of code) {
  const source = read(file);
  for (const call of source.matchAll(writes)) for (const [, type] of source.slice(call.index, call.index + 1200).split(/\n\s*\n/)[0].matchAll(/\btype: ?"([A-Z][A-Z_]+)"/g)) emitted.add(type);
}
assert.ok(emitted.size >= 30, `only ${emitted.size} types found: the scan no longer reads the producers`);
for (const type of [...emitted, "ACTIVITY_ISSUE", "MENTION_TASK"]) for (const locale of ["fr", "en"]) {
  const label = labels.knownNotificationTypeLabel(type, locale);
  assert.ok(label, `${type}: add its ${locale} label to notificationCenter.types`);
  assert.doesNotMatch(label, /_|\b[A-Z]{4,}\b/, `${type} (${locale}) reads as a code: ${label}`);
}
for (const type of [...emitted]) assert.ok(Object.hasOwn(copies.fr.notificationCenter.types, type) || /^(?:COO|CALENDAR|LEGAL|PHARMACY|SECURITY|SUBSCRIPTION)/.test(type), `${type} would only read "Entreprise": give it its own label`);
assert.equal(labels.notificationTypeLabel("SOMETHING_NEW", "fr"), copies.fr.notificationCenter.notification, "an unknown type never shows its code");
assert.equal(labels.notificationTypeLabel("toString", "fr"), copies.fr.notificationCenter.notification);
const keys = (value, path = "") => Object.entries(value).flatMap(([key, child]) => typeof child === "object" ? keys(child, `${path}${key}.`) : [`${path}${key}`]);
assert.deepEqual(keys(copies.fr.notificationCenter).sort(), keys(copies.en.notificationCenter).sort());

// 2. The panel offers every filter once, and one function writes the address.
assert.deepEqual([...notificationStateFilterIds], ["all", "unread", "read", "favorites", "archives"]);
assert.deepEqual([...notificationStateFilterIds, ...notificationCategoryFilterIds].sort(), [...notificationFilterIds].sort());
for (const id of notificationQuickFilterIds) assert.ok(notificationStateFilterIds.includes(id), id);
assert.equal(notificationHref({}), "/notifications");
assert.equal(notificationHref({ filter: "mentions", query: "bon & co", from: "2026-12-01", to: "2026-12-24", page: 2 }), "/notifications?filter=mentions&q=bon+%26+co&from=2026-12-01&to=2026-12-24&page=2");

// 3. The main action is an action: never a tab, never a filter. One in the panel, one in the detail.
const files = ["app/notifications/page.tsx", ...readdirSync("components/notifications").map((file) => `components/notifications/${file}`)];
const sources = Object.fromEntries(files.map((file) => [file, read(file)]));
const main = Object.entries(sources).flatMap(([file, source]) => source.split("<Button").slice(1).map((part) => part.split("</Button>")[0]).filter((part) => !/\bvariant=/.test(part)).map((part) => `${file}: ${part.match(/\{copy\.(\w+)\}\s*$/)?.[1]}`));
assert.deepEqual(main.sort(), ["components/notifications/notification-filter-panel.tsx: applyFilters", "components/notifications/notification-list.tsx: open"]);
const shared = read("components/workspace/view-switch.tsx");
assert.match(shared, /bg-dtsc-selected/);
assert.doesNotMatch(shared, /dtsc-action|dtsc-accent|dtsc-blue/, "a selection uses the selection colour");
for (const [file, source] of Object.entries(sources)) {
  assert.doesNotMatch(source, /accent-cyan|"default" ?: ?"outline"|"outline" ?: ?"default"/, file);
  assert.doesNotMatch(source, /formatEnumLabelForLocale\((?:notification|selected|n)\.type/, `${file}: a type goes through notificationTypeLabel`);
}

// 4. The list comes first: no metrics band, dates in the panel, checkboxes on request, deletion behind a menu.
const page = sources["app/notifications/page.tsx"];
const list = sources["components/notifications/notification-list.tsx"];
assert.doesNotMatch(page, /ModuleMetric|type="date"/);
assert.equal(page.match(/<ModuleHeader/g).length, 1, "both views share one header");
assert.match(list, /const \[selecting,setSelecting\]=useState\(false\)/);
assert.match(list, /key:"clear",[^}]*destructive:true[^}]*onSelect:\(\)=>setClearOpen\(true\)/, "clearing still asks first");
assert.match(list, /data-notification-selection[^>]*sticky top-\[var\(--dtsc-app-header-height,0px\)\]/);
assert.match(sources["components/notifications/action-row.tsx"], /<Link[^>]*after:absolute after:inset-0[^>]*>\{title\}<\/Link>/, "the whole line opens the item, and the link bears its name");
console.log(`Notifications #1359: ${emitted.size} types labelled in 2 languages, ${notificationFilterIds.length} filters, main action reserved.`);
