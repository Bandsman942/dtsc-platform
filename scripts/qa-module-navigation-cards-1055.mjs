import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

const read = (path) => readFileSync(path, "utf8");
const standardHub = read("app/modules/page.tsx");
const erpHub = read("app/enterprise-modules/page.tsx");
const grid = read("components/workspace/module-navigation-grid.tsx");
const pos = read("components/enterprise/professional/retail-pos-section-navigation.tsx");
const shell = read("components/layout/app-shell.tsx");
const progress = read("components/layout/navigation-progress.tsx");

// Both canonical hubs have the exact same presentation. Do not change business lists.
for (const [name, source] of [["standard", standardHub], ["ERP", erpHub]]) {
  assert.match(source, /<ModuleNavigationGrid/, `${name}: shared cards missing`);
  assert.match(source, /variant="launcher"/, `${name}: direct launcher missing`);
  assert.doesNotMatch(source, /<BusinessList/, `${name}: old vertical navigation list`);
}
assert.match(standardHub, /listStandardNavigationItems/);
assert.match(standardHub, /standardCodeAllowed/);
assert.match(erpHub, /getEnterpriseNavigationModules\(organizationId, user\.id, user\.locale\)/);
assert.match(erpHub, /getFinanceNavigationSectionCode/);
assert.match(erpHub, /implementationStatus === "BETA"/);
assert.match(grid, /data-enterprise-module-code=\{item\.code\}/);
assert.match(grid, /href=\{item\.href\}/);
assert.match(grid, /item\.icon/);
assert.match(grid, /aria-busy=\{pending\}/);
assert.match(grid, /aria-live="polite"/);
assert.match(grid, /grid-cols-\[minmax\(0,1fr\)\] gap-3 sm:grid-cols-2 xl:grid-cols-3/);
assert.match(grid, /focus-visible:ring-2/);
assert.match(pos, /data-retail-pos-card/);
assert.match(pos, /group flex min-h-28 min-w-0 items-start gap-3/);
assert.match(grid, /group flex min-h-28 min-w-0 items-start gap-3/);
assert.match(shell, /<NavigationProgress locale=\{user\.locale\}/);
assert.match(progress, /document\.addEventListener\("click"/);
assert.match(progress, /url\.origin !== window\.location\.origin/);
assert.match(progress, /window\.setTimeout/);
assert.match(progress, /Retry/);
// A slow route is announced by the shell, for every page. The route-level loading.tsx did it too until #1402.
assert.match(progress, /role="status" aria-live="polite"/);
assert.match(progress, /"Opening workspace…" : "Ouverture de l’espace de travail…"/);
assert.match(progress, /setSlow\(true\), 6000/);
// #1402: with Next 15.5, a loading.tsx above a page leaves some query changes and router.refresh() without effect.
// Before bringing one back, replay the measures of docs/HOTFIX_1402_NEXT_155_NAVIGATION.md on the version in use.
const loadingFiles = readdirSync("app", { recursive: true }).map(String).filter((path) => /(^|\/)loading\.(tsx|ts|jsx|js)$/.test(path));
assert.deepEqual(loadingFiles, [], "no route-level loading file (#1402)");
assert.match(erpHub, /data-erp-module-launcher/);
assert.doesNotMatch(erpHub, /<ModuleSection/);
console.log("PASS #1055: shared direct launcher, retained POS-style cards, canonical RBAC navigation, mobile accessibility and slow-route states");
