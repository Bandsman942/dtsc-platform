import assert from "node:assert/strict";
import { readConsolePages } from "./lib/console-pages.mjs";
import { readFileSync } from "node:fs";

const load = (path) => readFileSync(path, "utf8");
const page = readConsolePages();
const subsection = load("components/admin/console-subsection.tsx");
const fr = JSON.parse(load("locales/fr.json")).console.detailSections;
const en = JSON.parse(load("locales/en.json")).console.detailSections;
const routes = load("lib/console/console-routes.ts");

assert.match(page, /<ConsoleWorkspaceShell/);
assert.match(page, /getConsoleAccessDecision/);
assert.match(page, /canAccessAdminSection/);
assert.doesNotMatch(page, /<Accordion|<AccordionItem/, "legacy wrappers must not surround Console work areas");
assert.match(page, /<ConsoleSubsection id="platform-indicators"/);
for (const id of ["ai-usage", "ai-models", "ai-connectors", "ai-safety", "mailings-broadcast", "mailings-newsletter", "mailings-subscribers", "users-list", "platform-identity", "platform-preferences", "platform-flags", "billing-plans", "billing-manual", "billing-payments", "billing-subscriptions", "security-incidents", "security-traces", "security-access"]) {
  assert.ok(page.includes(`id="${id}"`), `Missing workspace subsection ${id}`);
}
for (const lib of ["ConsoleAiConfigurationPanel", "ConsoleAiPolicyManager", "ConsoleAiMcpPanel", "ConsoleAiKnowledgeSecurityPanel", "ConsoleAiAlertPanel", "AdminSettingsPanel", "DtscIdentityPanel", "FeatureFlagManager", "PublicPublicationsManager", "CreateUserForm", "ClientOrganizationsPanel", "BillingPlanManager", "ManualSubscriptionPaymentsAdmin", "AdminBillingSubscriptions", "TicketBoard", "AdminAuditTables", "PlatformIncidentManager"]) {
  assert.match(page, new RegExp(`<${lib}\\b`), `Functional panel lost: ${lib}`);
}
assert.match(subsection, /scroll-mt-24/);
assert.match(subsection, /getConsoleSectionHref\(section, \{ focus: item\.id \}\)/, "each view keeps its own address");
assert.match(subsection, /<FilterRail label=\{label\}>/);
assert.match(subsection, /active=\{item\.id === active\}/);
// The numbers of the support are the views of the list since #1508: each one opens the tickets it counts.
assert.match(load("components/support/ticket-board-implementation.tsx"), /views\.map\(\(\{ id, count \}\) => <FilterChip key=\{id\} href=/);
assert.match(subsection, /<section id=\{id\}/);
const ids = [...page.matchAll(/<ConsoleSubsection id="([^"]+)"/g)].map((m) => m[1]);
assert.equal(new Set(ids).size, ids.length, "subsection anchors must be unique per rendering branch");
for (const [name, dict] of [["FR", fr], ["EN", en]]) {
  for (const key of ["platformIndicators", "aiUsage", "aiModels", "aiConnectors", "aiSafety", "createUser", "mailingsBroadcast", "mailingsNewsletter", "mailingsSubscribers", "userList", "platformIdentity", "platformIdentityText", "platformPreferences", "platformFlags", "billingPlans", "billingManual", "billingPayments", "billingSubscriptions", "incidents", "auditLogs", "securityAccess"]) {
    assert.ok(typeof dict[key] === "string" && dict[key].trim(), `${name} missing ${key}`);
  }
}
assert.match(routes, /"module-maturity"/, "maturity remains separate");
console.log("DTSC Console SaaS workspace rendering contract: PASS");
