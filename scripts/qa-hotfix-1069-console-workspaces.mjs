import assert from "node:assert/strict";
import { readConsolePages } from "./lib/console-pages.mjs";
import { readFileSync } from "node:fs";
const read = (path) => readFileSync(path, "utf8");
const page = readConsolePages();
const shell = read("components/admin/console-workspace-shell.tsx");
const header = read("components/admin/console-section-header.tsx");
const routes = read("lib/console/console-routes.ts");
const depth = read("lib/console/console-depth-registry.ts");
const views = read("components/admin/console-subsection.tsx");
const tools = read("components/admin/console-list-tools.tsx");
const saved = read("components/admin/console-saved-views.tsx");
const pagination = read("components/admin/console-server-pagination.tsx");

// The navigation holds only the sections the server opened; qa-console-spaces-1426.mjs runs it for every role.
assert.match(routes, /CONSOLE_SECTION_GROUPS/);
assert.match(routes, /CONSOLE_SECTION_GROUP\b/);
assert.match(page, /const visibleSections = CONSOLE_SECTION_GROUPS\.flatMap[^\n]*\.filter\(\(id\) => allowedMap\.get\(id\)\)/);
assert.match(page, /getConsoleAccessDecision/);
assert.match(page, /canAccessAdminSection/);
assert.match(page, /navigation=\{navigation\}/);
assert.match(page, /focus=\{view\}/);
assert.match(page, /\["users-create", "users-newsletter"\]\.includes/);
assert.match(page, /!canManage/);
assert.match(shell, /ConsoleSectionHeader/);
assert.match(shell, /data-console-focused-workspace/);
assert.match(shell, /min-h-\[calc\(100dvh-20rem\)\]/);
// Where the person is, and the way back up.
assert.match(header, /data-console-breadcrumb/);
assert.match(header, /data-console-depth-back/);
assert.match(header, /getConsoleSectionHref/);
assert.match(header, /aria-label=/);
// Views of a section: canonical addresses only.
assert.match(depth, /CONSOLE_SUBSECTION_REGISTRY/);
assert.match(depth, /\.includes\(normalized\)/);
assert.match(views, /<ConsoleActiveView active=\{active\}>/);
assert.match(readFileSync("components/admin/console-active-view.tsx", "utf8"), /data-console-views/);
assert.match(views, /\{ focus: item\.id \}/);
// Search and filters: a shareable address, read by the server.
assert.match(tools, /role="search"/);
assert.match(tools, /const PAGE_KEYS = \["page"/);
assert.match(tools, /params\.delete\(key\)/);
assert.match(tools, /router\.replace/);
assert.match(tools, /ConsoleSavedViewsDialog/);
assert.match(tools, /ListTools/);
assert.match(saved, /dtsc:console-filters:v1:/);
assert.match(saved, /SAFE_KEYS/);
assert.match(saved, /window\.localStorage/);
assert.match(saved, /MAX_VIEWS = 8/);
assert.match(pagination, /data-console-server-pagination/);
assert.match(pagination, /Math\.max\(1, pagination\.page - 2\)/);
assert.match(pagination, /pagination\.totalPages/);
assert.match(pagination, /if \(focus\) params\.set\("focus", focus\)/);
assert.match(pagination, /aria-current/);
for (const id of ["ai-models", "ai-connectors", "ai-safety", "users-create", "users-list", "billing-plans", "billing-manual", "billing-subscriptions", "security-incidents", "security-traces"]) {
  assert(depth.includes(`"${id}"`), `Missing console view ${id}`);
}
console.log("PASS #1069: gated navigation, views with their own address, way back, filters and server paging");
