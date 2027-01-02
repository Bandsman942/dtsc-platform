import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { readConsolePages } from "./lib/console-pages.mjs";

// The seven lines of work share one page since #1512: views in the address, a list, and the record beside it.
const read = (file) => readFileSync(file, "utf8");
const consolePage = readConsolePages();
const page = read("app/admin/sections/department.tsx");
const fullscreen = read("components/admin/internal-full-screen-surface.tsx");

assert.match(page, /DEPARTMENT_VIEWS\[section\]/);
for (const component of ["ConsoleViews", "ConsoleSubsection", "ConsoleListTools", "ConsoleServerPagination", "RegisterBoard", "PayrollWorkflowPanel", "HrcfoInvoiceList", "InternalTreasury", "DepartmentFigures"]) assert.match(page, new RegExp(`<${component}\\b`), component);
for (const [component, file] of [["PayrollWorkflowPanel", "payroll-workflow-panel"], ["PayrollApprovalPanel", "payroll-approval-panel"], ["WorkSubmissionReviewPanel", "work-submission-review-panel"]]) {
  const source = read(`components/admin/${file}.tsx`);
  assert.match(source, /embedded\s*=\s*false/);
  assert.match(source, /!embedded\s*\?/);
  assert.match(page, new RegExp(`<${component}\\b[^>]* embedded(?:\\s|\\/|>)`), `missing embedded mode for ${component}`);
  for (const requirement of ["InternalFullScreenSurface", "ListControls", 'type="date"', "<FilterRail inPage", "active={status === value}"]) assert.ok(source.includes(requirement), `${file} missing: ${requirement}`);
}
for (const requirement of ["data-dtsc-invoice-detail", "ContextActions", "ListControls", 'type="date"', "<FilterRail inPage"]) assert.ok(read("components/admin/hrcfo-invoice-list.tsx").includes(requirement), requirement);
assert.match(consolePage, /getConsoleAccessDecision/);
assert.match(consolePage, /canAccessAdminSection/);
// The views that decide or show money are offered to the people who may use them, and only to them.
assert.match(page, /const readsInvoices = section === "hr-cfo" && await can\(CONSOLE_CAPABILITIES\.HR_CFO_INVOICES_READ\)/);
assert.match(page, /panel === "invoices" \? readsInvoices : panel === "payroll" \? holdsPost : panel === "payroll-approvals" \|\| panel === "work-approvals" \? canManage && holdsPost : panel === "sla" \? managesSla : true/);
assert.match(page, /const role = section === "ceo" \? "CEO" : "COO";/);
assert.match(page, /approverRole=\{role\}/);
assert.match(page, /reviewerRole=\{role\}/);
assert.match(read("components/workspace/view-switch.tsx"), /aria-pressed=\{removeLabel \? undefined : active\}/);
assert.match(fullscreen, /aria-modal="true"/);
assert.match(fullscreen, /containModalTab/);
assert.match(fullscreen, /safe-area-inset-bottom/);
for (const layer of [970, 980, 990]) assert.ok(fullscreen.includes(`z-[${layer}]`), `full-screen layer ${layer} must outrank global floating actions while staying below dialogs`);
assert.match(read("components/admin/console-section-header.tsx"), /<ModuleHeader\s+compact/, "one compact header for every section, departments included");
const [fr, en] = ["fr", "en"].map((locale) => JSON.parse(read(`locales/${locale}.json`)).console.team);
assert.deepEqual(Object.keys(fr).sort(), Object.keys(en).sort());
for (const [, key] of page.matchAll(/"console\.team\.(\w+)"/g)) assert.ok(fr[key] && en[key], key);
console.log("DTSC internal department workspace contract: PASS");
