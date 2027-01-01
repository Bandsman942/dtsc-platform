import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import ts from "typescript";

// #1426: the six spaces, old addresses, default views and the common search. The real modules run for every role.
const read = (path) => readFileSync(path, "utf8");
const DTSC = "dtsc-internal";
let store;
const table = (name, row) => ({ findMany: async (args) => { store.queries.push(name); assert.ok(args.take <= 6, `${name}: bounded`); assert.ok(args.select && !("passwordHash" in args.select), `${name}: named columns`); return Array.from({ length: 6 }, (_, i) => ({ ...row, id: `${name}-${i}` })); } });
const prisma = {
  user: { ...table("user", { name: "Claire", email: "claire@example.test", status: "ACTIVE" }), findUnique: async () => ({ id: "me", role: store.session.role, status: "ACTIVE" }) },
  organization: table("organization", { name: "École Mokili", status: "ACTIVE", city: "Kinshasa", country: null }),
  supportTicket: table("supportTicket", { subject: "Panne", status: "OPEN", user: { name: "Claire" } }),
  contactMessage: table("contactMessage", { name: "Joel", companyName: null, subject: "Devis" }),
  publicPublication: table("publicPublication", { title: "Guide", published: true }),
  hrcfoEmployee: { findFirst: async () => null },
  dtscIndividualPermissionGrant: { findMany: async () => store.grants },
};
const stubs = {
  react: {},
  "@prisma/client": { UserRole: { ADMIN: "ADMIN", MANAGER: "MANAGER", SUPPORT: "SUPPORT", CLIENT: "CLIENT" }, UserStatus: { ACTIVE: "ACTIVE" }, Prisma: {} },
  "@/lib/prisma": { prisma },
  "@/lib/auth": { getSession: async () => store.session },
  "@/lib/settings": { getAppSettings: async () => ({ adminRoleAccess: store.roleAccess }) },
  "@/lib/organizations": { DTSC_INTERNAL_ORGANIZATION_ID: DTSC, isDtscInternalSession: (session) => session?.activeOrganizationId === DTSC },
};
const loaded = new Map();
function load(path) {
  if (loaded.has(path)) return loaded.get(path).exports;
  const target = { exports: {} };
  loaded.set(path, target);
  const { outputText } = ts.transpileModule(read(path), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } });
  new Function("module", "exports", "require", outputText)(target, target.exports, (id) => {
    if (id in stubs) return stubs[id];
    assert.ok(id.startsWith("@/"), `${path}: unexpected dependency ${id}`);
    const file = id.slice(2);
    if (file.endsWith(".json")) return JSON.parse(read(file));
    return load(existsSync(`${file}.ts`) ? `${file}.ts` : `${file}.tsx`);
  });
  return target.exports;
}
const reset = (role, extra = {}) => { store = { session: role ? { userId: "me", role, activeOrganizationId: DTSC } : null, roleAccess: null, grants: [], queries: [], ...extra }; };
const refusal = (permissionCode) => ({ userId: "me", permissionCode, effect: "DENY", revokedAt: null, validFrom: new Date(0), validUntil: null });

const routes = load("lib/console/console-routes.ts");
const navigation = load("lib/console/console-navigation.ts");
const views = load("lib/console/console-depth-registry.ts");
const { parseAdminRoleAccess } = load("lib/admin-access.ts");
const search = load("lib/console/registers/search.ts");
const fr = JSON.parse(read("locales/fr.json")).console;
const en = JSON.parse(read("locales/en.json")).console;

// 1. Six spaces; each section is in one of them, once, with a name in both languages.
const spaces = routes.CONSOLE_SECTION_GROUPS.map((space) => space.id);
assert.deepEqual(spaces, ["todo", "clients", "messages", "site", "team", "platform"]);
assert.deepEqual(routes.CONSOLE_SECTION_GROUPS.map((space) => space.labelFr), ["À traiter", "Clients", "Messages et support", "Site public", "Équipe DTSC", "Plateforme"]);
const placed = Object.values(routes.CONSOLE_SPACE_SECTIONS).flat();
assert.deepEqual([...placed].sort(), [...routes.CONSOLE_SECTION_IDS].sort());
assert.equal(new Set(placed).size, placed.length);
for (const id of placed) for (const copy of [fr, en]) assert.ok(copy.sections[id].label && copy.sections[id].description, id);
for (const id of ["hr-cfo", "sco", "coo", "ceo", "mpo", "cto", "legal"]) assert.doesNotMatch(fr.sections[id].label, /\b(HR|CFO|SCO|COO|CEO|MPO|CTO|LA)\b/, "a line of work has a name, its position is in the description");

// 2. Old addresses: groups, aliases and filters without a view.
for (const [old, space] of [["governance", "todo"], ["customers", "clients"], ["identity", "platform"], ["engagement", "site"], ["platform", "platform"], ["internal", "team"], ["TEAM", "team"]]) assert.equal(routes.resolveConsoleSpace(old), space, old);
for (const value of ["", null, "unknown", "constructor", "__proto__"]) assert.equal(routes.resolveConsoleSpace(value), null, String(value));
for (const [alias, section] of Object.entries(routes.CONSOLE_SECTION_ALIASES)) assert.equal(routes.resolveConsoleSection(alias).section, section, alias);
for (const [section, params, view] of [
  ["subscriptions", {}, "billing-subscriptions"], ["subscriptions", { paymentStatus: "FAILED" }, "billing-payments"], ["subscriptions", { from: "2026-01-01" }, "billing-payments"],
  ["subscriptions", { focus: "billing-plans", paymentStatus: "PAID" }, "billing-plans"], ["subscriptions", { status: "ATTENTION" }, "billing-subscriptions"],
  ["security-audit", { source: "WEBHOOK" }, "security-traces"], ["security-audit", { incidents: "open" }, "security-incidents"],
  ["users", { focus: "nothing" }, "users-list"], ["public-site", {}, null], ["overview", {}, null], ["platform-settings", {}, "platform-preferences"],
]) assert.equal(views.resolveConsoleView(section, params), view, `${section} ${JSON.stringify(params)}`);

// 3. Menu, tabs and search follow the same rights as the page, for each role and for a personal refusal.
const sourceOf = { organizations: "organization", users: "user", support: "supportTicket", "site-messages": "contactMessage", content: "publicPublication" };
let checked = 0;
async function profile(name, role, extra) {
  reset(role, extra);
  const allowed = await navigation.getConsoleSectionAccess({ id: "me", role }, parseAdminRoleAccess(store.roleAccess));
  const menu = navigation.buildConsoleNavigation(allowed, "overview", "fr");
  assert.deepEqual(menu.sections.map((section) => section.id).sort(), [...allowed].filter(([, open]) => open).map(([id]) => id).sort(), name);
  for (const space of menu.spaces) {
    const first = routes.CONSOLE_SPACE_SECTIONS[space.id].find((id) => allowed.get(id));
    assert.equal(space.href, routes.getConsoleSectionHref(first), `${name}: a space opens on a section the person can read`);
  }
  for (const space of spaces) assert.equal(menu.spaces.some((item) => item.id === space), routes.CONSOLE_SPACE_SECTIONS[space].some((id) => allowed.get(id)), `${name}: ${space}`);
  store.queries = [];
  const response = await search.GET(new Request("https://dtsc.test/search?search=mo&locale=fr"));
  if (!menu.sections.length) { assert.equal(response.status, 403, name); assert.deepEqual(store.queries, []); checked += 1; return allowed; }
  const body = await response.json();
  const open = Object.keys(sourceOf).filter((id) => allowed.get(id));
  assert.deepEqual([...store.queries].sort(), open.map((id) => sourceOf[id]).sort(), `${name}: no query for a closed section`);
  assert.deepEqual(body.groups.map((group) => group.section).sort(), [...open].sort(), name);
  for (const group of body.groups) { assert.equal(group.results.length, 5); assert.ok(group.more.includes("search=mo")); for (const result of group.results) assert.ok(result.href.startsWith(`/admin/${group.section}?`), result.href); }
  for (const section of body.sections) assert.equal(allowed.get(section.id), true, `${name}: ${section.id}`);
  checked += 1;
  return allowed;
}
const admin = await profile("administrator", "ADMIN");
assert.equal([...admin.values()].every(Boolean), true, "an administrator opens every section");
await profile("manager", "MANAGER");
await profile("support", "SUPPORT");
const client = await profile("client", "CLIENT");
assert.equal([...client.values()].some(Boolean), false, "a client opens none");
const refused = await profile("refused manager", "MANAGER", { grants: [refusal("console.capability.console_support_read"), refusal("admin.section.activity.read")] });
assert.equal(refused.get("support"), false);

// 4. A short text reads nothing; without an internal session the search is closed.
reset("ADMIN");
assert.deepEqual(await (await search.GET(new Request("https://dtsc.test/search?search=m"))).json(), { sections: [], groups: [] });
assert.deepEqual(store.queries, []);
const byName = await (await search.GET(new Request("https://dtsc.test/search?search=reglages"))).json();
assert.deepEqual(byName.sections.map((section) => section.id), ["platform-settings"], "accents do not matter in the name of a section");
reset(null);
assert.equal((await search.GET(new Request("https://dtsc.test/search?search=mo"))).status, 401);
reset("ADMIN");
store.session.activeOrganizationId = "client-company";
assert.equal((await search.GET(new Request("https://dtsc.test/search?search=mo"))).status, 403);

// 5. Screens: the menu is in the sidebar and at the bottom of a phone, and one file serves each section.
const shell = read("components/layout/app-shell.tsx");
for (const part of ["<ConsoleSpacesMenu navigation={consoleNavigation} />", "<ConsoleSpacesBar navigation={consoleNavigation} />", "<ConsoleSearchHost />"]) assert.ok(shell.includes(part), part);
for (const page of ["app/admin/console-page.tsx", "app/admin/module-maturity/page.tsx", "app/admin/cto/scalability/page.tsx", "app/admin/content/preview/[id]/page.tsx"]) assert.ok(read(page).includes("consoleNavigation={"), page);
const page = read("app/admin/console-page.tsx");
for (const id of placed) assert.match(page, new RegExp(`\\n  "?${id}"?: (\\(\\) => |department)`), `${id}: one file`);
assert.doesNotMatch(page, /from "@\/components\/admin\/(?!console-identity-dialog|console-workspace-shell)/, "a section is loaded when it opens");
const css = read("components/admin/console-section-tabs.tsx") + read("components/admin/console-spaces-nav.tsx") + read("components/admin/console-server-pagination.tsx") + read("components/admin/console-list-tools.tsx");
assert.doesNotMatch(css, /dtsc-action/, "the open tab never looks like the main action");

console.log(`Console spaces #1426: ${placed.length} sections in ${spaces.length} spaces, ${checked} profiles, old addresses, views and search verified.`);
