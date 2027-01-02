import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = (path) => readFileSync(path, "utf8");
let count = 0;
function check(path, ...tokens) {
  const text = read(path);
  for (const token of tokens) { assert.ok(text.includes(token), `${path}: missing ${token}`); count++; }
  if (path.endsWith(".tsx")) { assert.ok(text.startsWith('"use client"') || !text.includes('"use client"'), `${path}: broken client directive`); count++; }
}
const root = "components/enterprise/";
const ops = ["tasks", "requests", "approvals", "meetings"];
for (const name of ops) {
  // #1513: the list first, the figures became its filters. The period, the status and the export belong to the shared register.
  // #1530: so do the meetings.
  check(`${root}core-v2/enterprise-${name}-workspace.tsx`, "<HrRegister<", "quick={", "statuses={", "columns }");
  check(`app/api/enterprise/[organizationId]/${name}/route.ts`, "financeBusinessDateRange", "organizationId", "civilRange");
}
// #1532: the workflows and their runs are two more registers: the views replaced the figures.
check(`${root}core-v2/enterprise-workflows-workspace.tsx`, "<HrRegister<DefinitionRow", "<HrRegister<RunRow", "statuses={", "columns: runColumns", "count: stopped");
check("app/api/enterprise/[organizationId]/workflow-runs/route.ts", "isCivilDate(from)", "dayRange(url.searchParams, clock.timezone)", "readableRuns(organizationId, session.userId, access)", "AND: [readable, ...scope, ...filters");
check("lib/enterprise/workflows/run-record.ts", "sourceEntityType: { in: permittedEntityTypes }", "listReadableWorkflowEntityTypes(userId, organizationId)");
// What each list exports: its own columns, through the shared tools of the register.
check(`${root}professional/hr-register.tsx`, "<ErpDesign2RegisterTools", "columns={kind.columns}", "onDateChange", "onStatusChange");
for (const [name, ...columns] of [["tasks", "assignee", "priority"], ["requests", "requester"], ["approvals", "status"], ["meetings", "where", "organizer", "accepted"]]) check(`${root}core-v2/enterprise-${name}-workspace.tsx`, ...columns.map((column) => `{ key: "${column}", labelFr:`));
check(`${root}professional/hr-design2-tools.tsx`, "ErpDesign2RegisterTools", "contracts", "attendance", "timesheets", "payroll-runs", "payroll-periods");
for (const [component, route] of [
  ["enterprise-time-attendance-workspace.tsx", "leave-requests"],
  ["enterprise-payroll-operations-workspace.tsx", "payroll-runs"],
]) {
  // #1431: the list first, the figures became its filters: both modules draw the same register.
  check(`${root}professional/${component === "enterprise-time-attendance-workspace.tsx" ? "time-views.tsx" : component}`, "<HrRegister<", "quick={[");
  check(`app/api/enterprise/[organizationId]/${route}/route.ts`, "financeBusinessDateRange", "organizationId");
}
check(`${root}professional/hr-register.tsx`, "HrDesign2Tools", "folded={{", "statusTotals", "FilterChip", "dateFrom", "dateTo");
// #1416: the contracts are a view of their module, list first: the figures became its filters.
check(`${root}professional/hr-contracts-view.tsx`, 'HrDesign2Tools kind="contracts"', "folded={{", "statusTotals", "FilterChip", "dateFrom", "dateTo");
check("app/api/enterprise/[organizationId]/employment-contracts/route.ts", "financeBusinessDateRange", "organizationId", "statusTotals");
for (const name of ["work-schedules", "attendance", "timesheets", "payroll-periods"]) {
  check(`app/api/enterprise/[organizationId]/${name}/route.ts`, "financeBusinessDateRange", "businessPeriod.from", "organizationId", "statusTotals");
}
check(`${root}enterprise-activities-module.tsx`, "ErpDesign2Metric", "EnterpriseRequestsPanel", "organizationName={organization.name}");
check(`${root}enterprise-activities-panels.tsx`, "ErpDesign2RegisterTools", "useEnterpriseV2Collection", "activity-requests", "onStatusChange", "onDateChange");
check("app/api/enterprise/[organizationId]/activity-requests/route.ts", "requireEnterpriseMembership", "canUseFeature", "financeBusinessDateRange", "projectEnterpriseActivityRequestWorkflows", "organizationId", "createdById", "assignedToUserId");
check(`${root}enterprise-module-workspace.tsx`, "<EnterpriseTasksWorkspace {...daily} {...people} />", "<EnterpriseRequestsWorkspace {...daily} {...people} />", "<EnterpriseApprovalsWorkspace {...daily} />", "<EnterpriseMeetingsWorkspace {...daily} {...people} />", "<EnterpriseWorkflowsWorkspace organizationId={organizationId} organizationName={organizationName}", "organizationName={organizationName}");
// #1532: each of these modules is its own screen now, as dense as it was.
for (const name of ["meetings", "workflows", "reports"]) check(`${root}core-v2/enterprise-${name}-workspace.tsx`, '<ModuleWorkspace density="compact">');
check(`${root}professional/finance-design2-controls.tsx`, "total > 1000", "downloadProfessionalXlsx", "downloadProfessionalPdf");
const e2e = read("docs/OWNER_E2E_1203_OPERATIONS_HR_ACTIVITIES_DESIGN2.md");
assert.match(e2e, /NON EXÉCUTÉ|NOT_EXECUTED/); assert.match(e2e, /320|360/); count += 2;
console.log("PASS", count, "checks — operations, HR and enterprise activities Design 2.0 #1203");
