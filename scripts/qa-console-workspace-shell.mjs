import assert from "node:assert/strict";
import { readConsolePages } from "./lib/console-pages.mjs";
import { readFileSync } from "node:fs";
import path from "node:path";

const root = process.cwd();
const read = (name) => readFileSync(path.join(root, name), "utf8");
const page = readConsolePages();
const shell = read("components/admin/console-workspace-shell.tsx");
const nav = read("components/admin/console-section-header.tsx");
const productNav = read("components/workspace/product-section-navigation.tsx");
const routes = read("lib/console/console-routes.ts");
const maturity = read("app/admin/module-maturity/page.tsx");
const fr = JSON.parse(read("locales/fr.json"));
const en = JSON.parse(read("locales/en.json"));

assert.match(page, /<ConsoleWorkspaceShell/);
assert.match(page, /navigation=\{navigation\}/);
assert.match(page, /buildConsoleNavigation\(allowedMap, activeSection/);
assert.match(page, /getConsoleAccessDecision/);
assert.match(page, /canAccessAdminSection/);
assert.doesNotMatch(page, /<ConsoleSectionHeader|<nav className="hidden min-w-0 grid-cols|<section className="dtsc-panel/);
assert.match(shell, /<ModuleWorkspace/);
assert.match(shell, /<ModuleContent/);
assert.match(shell, /getSupportUrl\(\)/);
assert.match(nav, /locale: "fr" \| "en"/);
assert.match(nav, /title=\{activeLabel\}/);
assert.match(nav, /activeDescription/);
assert.match(nav, /tabs=\{siblings\}/);
assert.doesNotMatch(nav, /<style jsx global>|dtsc-private-main|const locale = sections\.some/);
assert.match(productNav, /useFloatingAction/);
assert.match(routes, /"module-maturity"/);
assert.match(maturity, /listCommercialMaturityCards/);
for (const translations of [fr, en]) {
  for (const key of ["tabs", "spaces", "location", "resources", "guide", "support", "access"]) {
    assert.ok(translations.console.workspace[key], `missing console.workspace.${key}`);
  }
}
console.log("Console workspace shell structural contract: PASS");
import "./qa-console-internal-workspaces.mjs";
