import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import ts from "typescript";

// The platform space (#1533): a setting shown does something, the log shows the work of DTSC in words, maintenance stops
// clients and nobody else, and the record of an account says the same thing as the rules that protect the pages.
const require = createRequire(import.meta.url);
const read = (path) => readFileSync(path, "utf8");
const json = (path) => JSON.parse(read(path));
const files = ["app", "lib", "components"].flatMap((root) => readdirSync(root, { recursive: true }).map((file) => `${root}/${file}`)).filter((file) => /\.tsx?$/.test(file)).concat("middleware.ts");
const store = { redis: new Map(), reachable: true, reads: 0, position: null, grants: [], access: null };

const active = (where, row) => row.userId === where.userId;
const prisma = new Proxy({}, { get: (_target, table) => new Proxy({}, { get: (_table, method) => async ({ where } = {}) => {
  if (table === "hrcfoEmployee" && method === "findFirst") return store.position ? { userId: "me", positionCode: store.position } : null;
  if (table === "dtscIndividualPermissionGrant" && method === "findMany") return store.grants.filter((row) => active(where, row));
  return null;
} }) });
const stubs = {
  react: { cache: (reader) => reader },
  "@prisma/client": require("@prisma/client"),
  "server-only": {},
  "@/lib/prisma": { prisma },
  "@/lib/settings": { getAppSettings: async () => ({ adminRoleAccess: store.access }) },
  "@/lib/redis-rest": { redisRestCommand: async ([verb, key, value]) => {
    if (!store.reachable) return { available: false };
    if (verb === "GET") { store.reads += 1; return { available: true, result: store.redis.get(key) ?? null }; }
    if (verb === "SET") store.redis.set(key, value); else store.redis.delete(key);
    return { available: true, result: "OK" };
  } },
};
const loaded = new Map();
function load(path) {
  if (loaded.has(path)) return loaded.get(path).exports;
  const target = { exports: {} };
  loaded.set(path, target);
  const { outputText } = ts.transpileModule(read(path), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } });
  new Function("module", "exports", "require", outputText)(target, target.exports, (id) => {
    if (id in stubs) return stubs[id];
    if (!/^(@\/|\.)/.test(id)) return require(id);
    const file = id.startsWith("@/") ? id.slice(2) : join(dirname(path), id);
    if (file.endsWith(".json")) return json(file);
    return load(existsSync(`${file}.ts`) ? `${file}.ts` : existsSync(`${file}.tsx`) ? `${file}.tsx` : `${file}/index.ts`);
  });
  return target.exports;
}

// 1. Every setting on the screen is read by the application, outside of the screens and the route that write it.
const { PLATFORM_SETTING_GROUPS, PLATFORM_SETTINGS, settingValue } = load("lib/console/platform-settings-catalog.ts");
const writers = /^(app\/admin\/|components\/admin\/|app\/api\/admin\/settings\/|lib\/settings\.ts|lib\/validators|lib\/console\/|lib\/user-guides\/)/;
const readers = files.filter((file) => !writers.test(file)).map(read).join("\n").replace(/^\s*(\/\/|\*|\/\*).*$/gm, "");
for (const { key, kind, label, effect, unit, min, max } of PLATFORM_SETTINGS) {
  const teamLimits = ["defaultDailyMessageLimit", "defaultDailyTokenLimit"].includes(key); // Written in the form that creates an account.
  const text = teamLimits ? read("app/admin/sections/users.tsx") + read("app/api/admin/users/route.ts") : readers;
  assert.match(text, new RegExp(`(?:[sS]ettings|getAppSettings\\(\\)\\))\\??\\.${key}\\b`), `${key}: a setting that nothing reads must leave the screen`);
  for (const words of [label, effect, ...(unit ? [unit] : [])]) assert.ok(words.length === 2 && words.every((word) => word.trim()), key);
  if (kind === "number") assert.ok(min >= 1 && max > min, key);
}
assert.equal(new Set(PLATFORM_SETTINGS.map(({ key }) => key)).size, PLATFORM_SETTINGS.length);
assert.equal(PLATFORM_SETTING_GROUPS.flatMap(({ settings }) => settings).length, PLATFORM_SETTINGS.length);
assert.equal(settingValue("maintenanceMode", true, "fr"), "Activé");
assert.equal(settingValue("signUpOtpExpirationMinutes", 15, "en"), "15 minutes");
// The switches that no code read are gone with their routes.
assert.ok(!existsSync("app/api/admin/feature-flags"));
assert.deepEqual(files.filter((file) => /\b(prisma|tx|db)\.featureFlag\./.test(read(file))), []);

// 2. Every action that the Console or the DTSC team writes has a sentence in both languages.
const { AUDIT_ACTIONS, AUDIT_TOPICS, auditLabel, auditTopicActions, auditTopicOf, dtscAuditRows, isAuditTopic, searchAuditActions } = load("lib/console/audit-catalog.ts");
const named = new Set(AUDIT_ACTIONS);
const written = new Map();
const computed = [];
for (const file of files) {
  const source = read(file);
  if (!/writeAuditLog|auditLog\.create/.test(source)) continue;
  const literals = (node) => ts.isStringLiteralLike(node) ? [node.text] : ts.isParenthesizedExpression(node) ? literals(node.expression)
    : ts.isConditionalExpression(node) ? [...literals(node.whenTrue), ...literals(node.whenFalse)] : (computed.push(`${file}: ${node.getText()}`), []);
  const find = (node) => {
    if (ts.isPropertyAssignment(node) && node.name.getText() === "metadata") return;
    if (ts.isPropertyAssignment(node) && node.name.getText() === "action") { for (const action of literals(node.initializer)) written.set(action, [...(written.get(action) ?? []), file]); return; }
    ts.forEachChild(node, find);
  };
  const visit = (node) => {
    if (ts.isCallExpression(node) && /writeAuditLog$|auditLog\.create(Many)?$/.test(node.expression.getText())) node.arguments.forEach(find);
    ts.forEachChild(node, visit);
  };
  visit(ts.createSourceFile(file, source, ts.ScriptTarget.ES2022, true));
}
const DTSC_WORK = /^(app\/api\/(admin|activities|work|operations|support|contact|newsletter|public|auth)\/|lib\/console\/|lib\/admin-api\.ts)/;
const silent = new Set(["ORGANIZATION_CONTEXT_LOGIN"]); // A sign-in to a company: 1,300 lines that say nothing to DTSC.
let dtscActions = 0;
for (const [action, places] of written) {
  const mine = places.filter((file) => DTSC_WORK.test(file));
  if (!mine.length || silent.has(action)) continue;
  dtscActions += 1;
  assert.ok(named.has(action), `${action} (${mine[0]}): this action needs its sentence in lib/console/audit-catalog.ts`);
}
assert.ok(dtscActions > 100);
// The names worked out by the code, from the lists that build them.
const list = (path, start) => [...read(path).split(start)[1].split("]")[0].matchAll(/"([A-Z_]+)"/g)].map(([, value]) => value);
for (const type of list("app/api/activities/status-transitions/[entityType]/[id]/route.ts", "const supportedTypes")) assert.ok(named.has(`${type}_STATUS_CHANGED_FROM_ACTIVITIES`), type);
for (const [, type] of read("app/api/activities/collaborator-workflows/route.ts").matchAll(/(?:legalResult\(|entityType: )"([A-Z_]+)"/g)) assert.ok(named.has(`${type}_CREATED_FROM_ACTIVITIES`), type);
for (const [file, name] of [["app/api/admin/broadcast/route.ts", "CONSOLE_BROADCAST_QUEUED"], ["app/api/admin/newsletter-broadcast/route.ts", "CONSOLE_NEWSLETTER_QUEUED"]]) assert.ok(computed.some((line) => line.startsWith(file)) && named.has(name), name);
for (const action of AUDIT_ACTIONS) {
  const [fr, en] = ["fr", "en"].map((locale) => auditLabel(action, locale));
  assert.ok(fr && en && !/[A-Z]{3,}_|_/.test(fr + en), `${action}: no technical code in a sentence`);
  assert.ok(auditTopicOf(action) in AUDIT_TOPICS);
}
assert.equal(AUDIT_ACTIONS.length, Object.keys(AUDIT_TOPICS).reduce((total, topic) => total + auditTopicActions(topic).length, 0), "an action belongs to one topic");
assert.ok(!isAuditTopic("constructor") && !isAuditTopic("__proto__") && isAuditTopic("accounts"));
assert.ok(searchAuditActions("role modifie", "fr").includes("CONSOLE_USER_ROLE_UPDATED"));
assert.equal(auditLabel("PHARMACY_SALE_CREATED", "fr"), null);

// 3. What a client company does in its own space never reaches the log of DTSC.
const COMPANY_WORK = /^(app\/api\/(enterprise|company|collaborators|documents|toolbox|announcements)\/|lib\/(enterprise|pharmacy|health|insurance|retail|announcements|calendar)[-/])/;
for (const [action, places] of written) if (named.has(action) && action !== "AUTH_CRITICAL_MUTATION_STEPUP_DENIED") assert.deepEqual(places.filter((file) => COMPANY_WORK.test(file)), [], action);
assert.deepEqual(AUDIT_ACTIONS.filter((action) => /^(ENTERPRISE|PHARMACY|HEALTH|INSURANCE|TAILORING|collaboration|announcement|CLIENT_ACTIVITY|INTERNAL_CALENDAR|KNOWLEDGE|COMPANY)[_.]/.test(action)), []);
// A blocked sensitive action has one name everywhere: the record it was about tells whose it is.
assert.deepEqual(dtscAuditRows(["A"]), { action: { in: ["A"] }, NOT: { entity: { startsWith: "Enterprise" } } });
for (const place of written.get("AUTH_CRITICAL_MUTATION_STEPUP_DENIED").filter((file) => file.startsWith("app/api/enterprise/"))) {
  for (const [, entity] of read(place).matchAll(/AUTH_CRITICAL_MUTATION_STEPUP_DENIED"[\s\S]{0,120}?entity: "(\w+)"/g)) assert.match(entity, /^Enterprise/, place);
}
const { consoleAuditWhere } = load("lib/console/console-audit.ts");
for (const input of [{}, { topic: "team" }, { topic: "constructor" }, { search: "PHARMACY_SALE_CREATED" }, { organizationId: "client" }, { result: "FAILED" }]) {
  const where = consoleAuditWhere(input);
  assert.ok(where.action.in.length && where.action.in.every((action) => named.has(action)) && where.NOT.entity.startsWith === "Enterprise", JSON.stringify(input));
}
for (const path of ["lib/console/console-overview.ts", "app/api/admin/exports/audit/handler.ts"]) for (const [, where] of read(path).matchAll(/auditLog\.findMany\(\{ where: (.{0,90})/g)) assert.match(where + read(path), /dtscAuditRows\(/, path);
assert.match(read("lib/console/console-audit.ts"), /auditLog\.findFirst\(\{ where: \{ id, \.\.\.dtscAuditRows\(\) \}/, "a line of a client company cannot be opened by its number");

// 4. Maintenance: a client cannot save, DTSC works, and a failing store never stops anyone.
const maintenance = () => { loaded.delete("lib/maintenance.ts"); return load("lib/maintenance.ts"); };
const client = { staff: false, signedIn: true };
const visitor = { staff: false, signedIn: false };
assert.equal(await maintenance().maintenanceRefuses("/api/chat", client), false);
assert.equal(await maintenance().publishMaintenance(true), true);
for (const [path, who, refused] of [
  ["/api/chat", client, true], ["/api/enterprise/org/payments", client, true], ["/api/billing/checkout", client, true], ["/api/documents", client, true],
  ["/api/auth/sign-in", client, false], ["/api/auth/sign-in", visitor, false], ["/api/auth/sign-up", visitor, true], ["/api/auth/sign-up/verify", visitor, true], ["/api/account/profile", client, false], ["/api/support/tickets", client, false],
  ["/api/billing/maishapay/callback", visitor, false], ["/api/billing/maishapay/callback", client, false], ["/api/internal/jobs", visitor, false], ["/api/webhooks/zoho/outgoing-mail", visitor, false], ["/api/supportive", client, true],
  ["/api/chat", { staff: true, signedIn: true }, false], ["/api/enterprise/org/payments", { staff: true, signedIn: true }, false],
]) assert.equal(await maintenance().maintenanceRefuses(path, who), refused, `${path} ${JSON.stringify(who)}`);
const server = maintenance();
store.reads = 0;
for (let i = 0; i < 20; i += 1) await server.maintenanceRefuses("/api/chat", client);
assert.equal(store.reads, 1, "one question to the store for many requests");
store.reachable = false;
assert.equal(await maintenance().maintenanceRefuses("/api/chat", client), false);
assert.equal(await maintenance().publishMaintenance(true), false);
assert.equal(await maintenance().readMaintenanceBlock(), null);
store.reachable = true;
await maintenance().publishMaintenance(false);
assert.equal(await maintenance().maintenanceRefuses("/api/chat", client), false);
const settingsRoute = read("app/api/admin/settings/route.ts");
const patch = settingsRoute.slice(settingsRoute.indexOf("export async function PATCH"));
assert.ok(patch.indexOf("publishMaintenance(") > 0 && patch.indexOf("publishMaintenance(") < patch.indexOf("prisma.$transaction("), "the block is in place before the setting says so");
assert.match(patch, /MAINTENANCE_UNAVAILABLE/);
assert.match(read("middleware.ts"), /isMutatingApiRequest && await maintenanceRefuses\(/);
assert.match(read("components/layout/app-shell.tsx"), /<MaintenanceBanner/);

// 5. The record of an account gives the level that the pages apply, and the rule it comes from.
const { explainConsoleRights, getConsoleSectionAccess, canManageConsoleSection } = load("lib/console/console-navigation.ts");
const { CONSOLE_SECTION_IDS } = load("lib/console/console-routes.ts");
const { adminSectionPermission, adminSectionManagePermission } = load("lib/dtsc-individual-permissions.ts");
const { adminBlocks } = load("lib/admin-access.ts");
const { CONSOLE_CAPABILITIES, consoleCapabilityPermission } = load("lib/console/console-capabilities.ts");
const grant = (permissionCode, effect) => ({ userId: "me", permissionCode, effect, validFrom: new Date(Date.now() - 1000), validUntil: null });
const everything = adminBlocks.map(({ id }) => id);
const cases = [
  ["ADMIN", {}, { users: ["manage", "ADMIN"], access: ["manage", "ADMIN"], ceo: ["manage", "ADMIN"] }],
  ["CLIENT", { access: { MANAGER: everything, SUPPORT: everything }, grants: [grant(consoleCapabilityPermission(CONSOLE_CAPABILITIES.USERS_MANAGE), "ALLOW")] }, { users: ["none", null], overview: ["none", null] }],
  ["MANAGER", { access: { MANAGER: everything, SUPPORT: [] } }, { access: ["none", "NONE"], coo: ["none", "NONE"] }],
  ["MANAGER", { access: { MANAGER: everything, SUPPORT: [] }, position: "COO" }, { coo: ["manage", "POST"], cto: ["none", "NONE"] }],
  ["SUPPORT", { access: { MANAGER: [], SUPPORT: [] }, grants: [grant(adminSectionManagePermission("coo"), "ALLOW")] }, { coo: ["manage", "PERSONAL"] }],
  ["MANAGER", { access: { MANAGER: everything, SUPPORT: [] }, position: "COO", grants: [grant(adminSectionPermission("coo"), "DENY")] }, { coo: ["none", "REFUSED"] }],
  ["MANAGER", { access: { MANAGER: everything, SUPPORT: [] }, grants: [grant(consoleCapabilityPermission(CONSOLE_CAPABILITIES.SECURITY_READ), "ALLOW")] }, { "security-audit": [null, "PERSONAL"] }],
];
for (const [role, setup, expected] of cases) {
  Object.assign(store, { position: null, grants: [], access: null }, setup);
  const user = { id: "me", role };
  const [rights, open] = [await explainConsoleRights(user, store.access), await getConsoleSectionAccess(user, store.access)];
  assert.deepEqual(rights.map(({ section }) => section).sort(), [...CONSOLE_SECTION_IDS].sort());
  for (const { section, level, origin } of rights) {
    assert.equal(level !== "none", open.get(section) === true, `${role} ${section}`);
    if (role !== "ADMIN" || section !== "access") assert.equal(level === "manage", open.get(section) === true && await canManageConsoleSection(user, section, store.access), `${role} ${section}`);
    const [wantedLevel, wantedOrigin] = expected[section] ?? [];
    if (wantedLevel) assert.equal(level, wantedLevel, `${role} ${section}`);
    if (wantedOrigin) assert.equal(origin, wantedOrigin, `${role} ${section}`);
  }
}

// 6. Nothing technical on the AI screens: no table, no code, no permission name.
for (const file of readdirSync("components/admin").filter((name) => /^console-ai-.*\.tsx$/.test(name))) {
  const source = ts.createSourceFile(file, read(`components/admin/${file}`), ts.ScriptTarget.ES2022, true, ts.ScriptKind.TSX);
  const visit = (node) => {
    if (ts.isCallExpression(node) && node.expression.getText() === "t") for (const word of node.arguments.filter(ts.isStringLiteralLike)) assert.doesNotMatch(word.text, /\b[A-Z]{2,}_[A-Z_]+\b|\b(Ai|Billing)[A-Z]\w+|[a-z]+\(\)|\bCAG\b|\bRAG\b|\bbinding/i, file);
    if (ts.isJsxText(node)) assert.doesNotMatch(node.text, /\b(Ai[A-Z]\w+|SERVER_LIMITS|BillingPlan)\b/, file);
    ts.forEachChild(node, visit);
  };
  visit(source);
}
const { aiWord } = load("lib/console/ai-words.ts");
for (const code of ["FAST", "BALANCED", "REASONING", "LONG_CONTEXT", "TOOLS", "VISION", "PREMIUM", "OPENAI", "OPENROUTER", "maxSteps", "maxToolCalls", "maxTokens", "maxEstimatedCost", "maxDurationMs"]) for (const locale of ["fr", "en"]) assert.notEqual(aiWord(code, locale), code, code);

console.log(`Console platform #1533: ${PLATFORM_SETTINGS.length} settings read, ${AUDIT_ACTIONS.length} actions named, maintenance and ${cases.length} accounts verified.`);
