import fs from "node:fs";

const failures = [];
const read = (path) => fs.readFileSync(path, "utf8");
const expect = (condition, message) => { if (!condition) failures.push(message); };

const workspace = read("lib/account/personal-workspace.ts");
const load = read("scripts/load/scale7-staged-certification.js");
const report = read("scripts/load/build-scale7-certification-report.mjs");

const dashboardPage = read("app/dashboard/page.tsx");
const usageQuery = workspace.slice(workspace.indexOf("async function getWorkspaceBillingUsageSnapshot"), workspace.indexOf("function resolveContext"));
expect((usageQuery.match(/FROM "UsageLog"/g) ?? []).length === 1 &&
  usageQuery.includes('COUNT(*)::int AS "usedMessagesToday"') &&
  usageQuery.includes('COALESCE(SUM("totalTokens"), 0)::float8 AS "usedTokensToday"') &&
  usageQuery.includes('"organizationId" IS NOT DISTINCT FROM') &&
  usageQuery.includes('"createdAt" >='),
"message and token totals share one exact, tenant-scoped usage scan");
expect(/const \[user, context\] = await Promise\.all\(\[\s*requireUser\(session\),\s*resolveDashboardContext\(session\),\s*\]\);\s*if \(!context\) redirect/.test(dashboardPage),
"dashboard overlaps independent authorization reads but waits for both before rendering");
const agenda = dashboardPage.slice(dashboardPage.indexOf("async function AgendaSections"), dashboardPage.indexOf("export default async function DashboardPage"));
expect(agenda.indexOf("await Promise.all") < agenda.indexOf("await canUseInternalCalendarFeature") &&
  agenda.indexOf("await canUseInternalCalendarFeature") < agenda.indexOf("prisma.internalCalendarEvent.findMany") &&
  agenda.includes("calendarOwnedOrAcceptedWhere(calendar)") &&
  agenda.includes("getDashboardMeetings(session, organizationId, now)") &&
  agenda.includes("getDashboardConversations(session)"),
"calendar retains its visibility gate while independent agenda workloads overlap");

const independentIndex = workspace.indexOf("const independentWorkspaceReads = Promise.all([");
const membershipAwaitIndex = workspace.indexOf("const membershipRows = await membershipRowsPromise;");
const notificationIndex = workspace.indexOf("const notificationWhere = buildVisibleNotificationWhereForSession");
const notificationFetchIndex = workspace.indexOf("prisma.notification.count({ where: { ...notificationWhere, readAt: null, archivedAt: null } })");

expect(independentIndex >= 0, "Independent Dashboard workspace reads must be grouped explicitly.");
expect(membershipAwaitIndex > independentIndex, "Independent workspace reads must start before waiting for memberships.");
expect(notificationIndex > membershipAwaitIndex, "Notification scope must still be built only after memberships resolve.");
expect(notificationFetchIndex > notificationIndex, "Notification reads must remain scoped by resolved memberships.");

for (const token of [
  "listUserIdentityLinksForWorkspace(user.id)",
  "prisma.supportTicket.count",
  "prisma.supportTicket.findMany",
  "prisma.conversation.findMany",
  "getWorkspaceBillingUsageSnapshot",
  "getOrganizationWorkspaceCommercialSummary",
]) {
  expect(workspace.includes(token), `Workspace read missing after parallelization: ${token}`);
}

for (const threshold of [
  'http_req_duration: ["p(95)<1000", "p(99)<2000"]',
  '"http_req_duration{workload:dashboard-read}": ["p(95)<1000", `p(99)<${dashboardP99LimitMs}`]',
  '"http_req_duration{workload:enterprise-read}": ["p(95)<1000", "p(99)<2000"]',
  '"http_req_duration{workload:shop-read}": ["p(95)<1000", "p(99)<2000"]',
  '"http_req_duration{workload:collaboration-read}": ["p(95)<1000", "p(99)<2000"]',
]) {
  expect(load.includes(threshold), `SCALE-7 SLO changed unexpectedly: ${threshold}`);
}
expect(report.includes("infrastructure.maxIdleInTransaction != null && infrastructure.maxIdleInTransaction === 0"), "Strict zero idle-in-transaction gate must remain unchanged.");

if (failures.length) {
  console.error("SCALE-7I QA failed:\n- " + failures.join("\n- "));
  process.exit(1);
}

console.log("PASS SCALE-7I: independent Dashboard workspace reads overlap without changing visibility, SLOs, or idle gate.");
