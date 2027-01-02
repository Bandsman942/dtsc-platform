import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { workflowTestLoader } from "./lib/workflow-test-loader.mjs";

// Runs ONLY against an isolated local PostgreSQL *test* database.
const database = new URL(process.env.DATABASE_URL || "postgresql://invalid");
assert.ok(["localhost", "127.0.0.1", "::1"].includes(database.hostname) && /test/i.test(database.pathname), "Requires a local PostgreSQL *test* database");
const prisma = new PrismaClient();
const org = `qa1532-${randomUUID()}`;
const id = (name) => `${org}-${name}`;
let registry;
// The engine, its adapters, the rights, the reports and the notices are the real ones. Only the subscription and the push are fixtures.
const load = workflowTestLoader({
  "@/lib/prisma": { prisma },
  "@/lib/billing/entitlements": { canUseFeature: async () => ({ allowed: true }), getOrganizationEntitlements: async () => ({ businessSubtypeCode: null, modules: registry.map((module) => ({ id: module.code, moduleCode: module.code, isEnabled: true, allowed: true, message: "Test subscription" })) }) },
  "@/lib/zoho-mail": { sendZohoOutboundMail: async () => { throw new Error("No mail is sent by a test"); } },
});
registry = load("@/lib/enterprise/module-registry").ENTERPRISE_MODULE_REGISTRY;
const engine = load("@/lib/enterprise/workflows/engine"), definitions = load("@/lib/enterprise/workflows/definitions"), { resolveWorkflowRights } = load("@/lib/enterprise/workflows/access");
const { presentRuns, readableRuns, RUN_ROW, stoppedRunIds } = load("@/lib/enterprise/workflows/run-record");
const { generateEnterpriseReport, transitionEnterpriseReport } = load("@/lib/enterprise/finance/report-service"), reports = load("@/lib/enterprise/finance/report-record"), { reportFigures } = load("@/lib/enterprise/finance/report-figures");
const { enterpriseReportVisibilityWhere } = load("@/lib/enterprise/finance/access");
const { FINANCE_REPORT_GENERATION_EVENT_TYPE } = load("@/lib/enterprise/bulk-jobs/constants");
const schedules = load("@/lib/enterprise/reporting/schedule-service");
const told = async (type) => (await prisma.notification.findMany({ where: { organizationId: org, type }, orderBy: [{ createdAt: "asc" }, { userId: "asc" }] })).map((notice) => ({ ...notice, userId: notice.userId.slice(org.length + 1) }));

try {
  await prisma.organization.create({ data: { id: org, name: org, status: "ACTIVE", organizationType: "CLIENT", country: "CD", timezone: "Africa/Kinshasa", sectorCode: "PHARMACY" } });
  // Reports and Workflows are not in the common base (#1564): whoever reads them has a position that gives them.
  const reader = await prisma.enterprisePosition.create({ data: { organizationId: org, positionCode: "READER", labelFr: "Lecture", labelEn: "Reading", hierarchyLevel: 1, permissionsJson: ["enterprise.reports.view", "enterprise.workflows.view"] } });
  for (const [name, role] of [["boss", "OWNER"], ["chief", "ADMIN_ENTREPRISE"], ["clerk", "MEMBER"], ["other", "MEMBER"]]) {
    await prisma.user.create({ data: { id: id(name), email: `${id(name)}@example.test`, name, passwordHash: "not-a-login", locale: name === "chief" ? "en" : "fr" } });
    await prisma.organizationMember.create({ data: { organizationId: org, userId: id(name), role, status: "ACTIVE", joinedAt: new Date(), ...(role === "MEMBER" ? { positionId: reader.id, positionCode: reader.positionCode } : {}) } });
  }
  const department = await prisma.enterpriseDepartment.create({ data: { organizationId: org, departmentCode: "D", labelFr: "Caisse", labelEn: "Till" } });

  // 1. A workflow that nobody can go on with: the head of the department is missing.
  const definition = await definitions.createWorkflowFromTemplate(org, id("boss"), "EXPENSE_APPROVAL", "fr");
  await definitions.publishWorkflowVersion(org, definition.id, definition.versions[0].id, id("boss"));
  const expense = await prisma.enterpriseExpense.create({ data: { organizationId: org, title: "Réparation confidentielle", reference: "DEP-1", departmentId: department.id, createdByUserId: id("boss"), requestedByUserId: id("boss"), expenseDate: new Date(), amount: "120", currency: "USD" } });
  const started = await engine.startWorkflowRun({ organizationId: org, workflowDefinitionId: definition.id, sourceEntityType: "EnterpriseExpense", sourceEntityId: expense.id, startedByUserId: id("boss"), triggerType: "MANUAL" });
  const runOf = () => prisma.enterpriseWorkflowRun.findUniqueOrThrow({ where: { id: started.id }, include: RUN_ROW });
  const view = async (name) => { const rights = await resolveWorkflowRights(id(name), org); const readable = await readableRuns(org, id(name), rights); const rows = await prisma.enterpriseWorkflowRun.findMany({ where: readable, include: RUN_ROW }); return { ids: await stoppedRunIds(readable), rows: await presentRuns(org, rows, id(name), rights) }; };
  assert.equal((await runOf()).status, "BLOCKED");

  // 2. Whoever can act is told, once, in their language: neither the expense nor the reason.
  const first = await told("WORKFLOW");
  assert.deepEqual(first.map(({ userId, title, body }) => [userId, title, body]).sort(), [["boss", "Un workflow s’est arrêté", definition.name], ["chief", "A workflow has stopped", definition.name]]);
  assert.ok(first.every((notice) => notice.targetUrl === `/enterprise-modules/WORKFLOWS?run=${started.id}` && !/confidentielle|DEP-1|120/.test(JSON.stringify(notice))));

  // 3. It is the first thing that is read, by its record's name, with what can be done. Someone else sees nothing of it.
  const boss = await view("boss"), stranger = await view("other");
  assert.deepEqual([boss.ids, boss.rows[0].title, boss.rows[0].reference, boss.rows[0].actions], [[started.id], "Réparation confidentielle", "DEP-1", ["RETRY", "CANCEL"]]);
  assert.deepEqual([stranger.ids, stranger.rows], [[], []]);

  // 4. Tried again without anything being corrected: it stops again, and keeps its reason.
  await engine.retryWorkflowStep(started.id, id("boss"), "Encore");
  const again = await runOf();
  assert.deepEqual([again.status, again.failureCode], ["BLOCKED", "WORKFLOW_ASSIGNEE_NOT_FOUND"]);

  // 5. The cause is corrected: it goes on from where it stopped, and it leaves what has to be dealt with.
  await prisma.enterpriseDepartment.update({ where: { id: department.id }, data: { responsibleUserId: id("chief") } });
  await engine.retryWorkflowStep(started.id, id("boss"), "Responsable nommé");
  const after = await view("boss");
  assert.deepEqual([(await runOf()).status, after.ids, after.rows[0].waitsFor, after.rows[0].actions], ["WAITING_APPROVAL", [], "chief", ["CANCEL"]]);
  assert.equal(await prisma.enterpriseApproval.count({ where: { organizationId: org, targetEntityId: expense.id, status: "PENDING" } }), 1, "asked once");

  // 6. The last day of a period counts until its last minute, at the hour of the company: it used to count until its first one.
  const supplier = await prisma.enterpriseSupplier.create({ data: { organizationId: org, legalName: "Fournisseur", normalizedName: org, status: "ACTIVE", createdByUserId: id("boss") } });
  for (const [reference, createdAt, totalAmount, status] of [["A-1", "2026-11-30T22:59:00Z", "1000", "APPROVED"], ["A-2", "2026-11-30T23:30:00Z", "10", "APPROVED"], ["A-3", "2026-12-31T22:30:00Z", "20.55", "APPROVED"], ["A-4", "2026-12-15T10:00:00Z", "5", "CANCELLED"], ["A-5", "2026-12-31T23:30:00Z", "2000", "APPROVED"]])
    await prisma.enterprisePurchase.create({ data: { organizationId: org, reference, title: reference, supplierId: supplier.id, status, totalAmount, currency: "USD", createdByUserId: id("boss"), requestedByUserId: id("boss"), createdAt: new Date(createdAt) } });
  const december = { reportType: "PROCUREMENT_SUMMARY", title: "Achats de décembre", description: "", periodStart: "2026-12-01", periodEnd: "2026-12-31", currency: "", departmentId: "", supplierId: "", budgetId: "", category: "" };
  const report = await generateEnterpriseReport(org, id("chief"), december, { calculationVersion: 2 });
  const [figures] = reportFigures(report.snapshotJson).currencies;
  assert.deepEqual([figures.currency, figures.purchases.amount, figures.purchases.dropped, figures.purchases.count], ["USD", 35.55, 5, 3]);

  // 7. Before it is published, a report is read by its author and by whoever manages reports: another member does not see it (#1557).
  const canOpen = async (name, reportId) => { const canSeeAll = ["boss", "chief"].includes(name); return Boolean(await prisma.enterpriseReport.findFirst({ where: { AND: [{ id: reportId }, enterpriseReportVisibilityWhere({ organizationId: org, userId: id(name), canSeeAll, limits: await reports.reportLimits(org, id(name), canSeeAll) })] } })); };
  const readBy = async (reportId) => { const names = []; for (const name of ["boss", "chief", "clerk", "other"]) if (await canOpen(name, reportId)) names.push(name); return names; };
  assert.deepEqual(await readBy(report.id), ["boss", "chief"]);
  // Once published, everyone who has access to reports reads it, and is told once. Whoever left the company is not, nor whoever has no position that gives Reports.
  await prisma.user.create({ data: { id: id("plain"), email: `${id("plain")}@example.test`, name: "plain", passwordHash: "not-a-login" } });
  await prisma.organizationMember.create({ data: { organizationId: org, userId: id("plain"), role: "MEMBER", status: "ACTIVE", joinedAt: new Date() } });
  await prisma.user.create({ data: { id: id("gone"), email: `${id("gone")}@example.test`, name: "gone", passwordHash: "not-a-login" } });
  await prisma.organizationMember.create({ data: { organizationId: org, userId: id("gone"), role: "MEMBER", status: "ACTIVE", joinedAt: new Date(), removedAt: new Date() } });
  await transitionEnterpriseReport(org, report.id, id("boss"), { action: "PUBLISH", revision: report.revision });
  const published = await prisma.enterpriseReport.findUniqueOrThrow({ where: { id: report.id } });
  await reports.tellReportPublished(published, id("boss"));
  await reports.tellReportPublished(published, id("boss"));
  assert.deepEqual(await readBy(report.id), ["boss", "chief", "clerk", "other"]);
  const readers = await told("ENTERPRISE_REPORT");
  assert.deepEqual(readers.map(({ userId, title, body }) => [userId, title, body]).sort(), [["chief", "Report published", "Open it to read it."], ["clerk", "Rapport publié", "Ouvrez la fiche pour la consulter."], ["other", "Rapport publié", "Ouvrez la fiche pour la consulter."]]);

  // The money of the shops stays with whoever may read it (#1392): a person limited to a shop opens what is about that shop.
  const [matonge, gombe] = await Promise.all(["MATONGE", "GOMBE"].map((code) => prisma.enterpriseSite.create({ data: { organizationId: org, code, name: code, siteType: "STORE", createdByUserId: id("boss") } })));
  await prisma.enterpriseRetailSiteAssignment.create({ data: { organizationId: org, siteId: matonge.id, userId: id("other"), roleCode: "MANAGER", permissionsJson: ["CLOSE_CASH"], createdByUserId: id("boss") } });
  const shopReport = (reportType, siteId) => prisma.enterpriseReport.create({ data: { organizationId: org, reference: randomUUID(), title: reportType, reportType, status: "PUBLISHED", generatedByUserId: id("boss"), generatedAt: new Date(), filtersJson: { siteId }, snapshotJson: {} } });
  const [every, hers, another, costs] = [await shopReport("RETAIL_EXECUTIVE", null), await shopReport("RETAIL_EXECUTIVE", matonge.id), await shopReport("RETAIL_EXECUTIVE", gombe.id), await shopReport("RETAIL_COGS_RECONCILIATION", null)];
  assert.deepEqual([await canOpen("other", every.id), await canOpen("other", hers.id), await canOpen("other", another.id), await canOpen("other", costs.id), await canOpen("other", report.id)], [false, true, false, false, true]);
  assert.deepEqual([await canOpen("clerk", every.id), await canOpen("boss", every.id)], [true, true]);
  // Nobody is told about a report that they could not open.
  await reports.tellReportPublished(every, id("boss"));
  assert.deepEqual((await told("ENTERPRISE_REPORT")).filter((notice) => notice.targetUrl.includes(every.id)).map(({ userId }) => userId).sort(), ["chief", "clerk"]);
  // Filed, it leaves every list.
  await prisma.enterpriseReport.update({ where: { id: hers.id }, data: { archivedAt: new Date() } });
  assert.deepEqual(await readBy(hers.id), []);

  // 8. What is being prepared is told to its author alone, from any device. A failure stays until the same report is asked for again.
  const ask = (name, processingStatus, minutes, extra = {}) => prisma.enterpriseDomainEvent.create({ data: { organizationId: org, eventType: FINANCE_REPORT_GENERATION_EVENT_TYPE, entityType: "EnterpriseReport", entityId: randomUUID(), idempotencyKey: randomUUID(), processingStatus, createdAt: new Date(Date.now() - minutes * 60_000), payloadJson: { actorUserId: id(name), input: { ...december, ...extra } }, ...(processingStatus === "DEAD" ? { lastError: "REPORT_NO_DATA" } : {}) } });
  await ask("chief", "DEAD", 30, { periodEnd: "2026-12-30" }); await ask("chief", "DEAD", 20, { reportType: "EXPENSE_SUMMARY" }); await ask("chief", "PENDING", 1);
  const waiting = await reports.reportsInPreparation(org, id("chief"));
  assert.deepEqual(waiting.map((item) => [item.reportType, item.failed, item.failure]), [["PROCUREMENT_SUMMARY", false, null], ["EXPENSE_SUMMARY", true, "NO_DATA"]]);
  assert.deepEqual(await reports.reportsInPreparation(org, id("boss")), []);

  // 9. A programmed report that cannot be made once is told to whoever programmed it, and is made the next time.
  const schedule = await schedules.createEnterpriseReportSchedule(org, id("chief"), { name: "Achats chaque jour", reportType: "PROCUREMENT_SUMMARY", reportTitle: "Achats", reportDescription: "", frequency: "DAILY", timeZone: "Africa/Kinshasa", hour: 7, minute: 0, dayOfWeek: null, dayOfMonth: null, filters: { periodMode: "LAST_7_DAYS", periodStart: "", periodEnd: "", currency: "", departmentId: "", supplierId: "", budgetId: "", category: "" }, deliveryChannels: ["ARCHIVE"], recipientEmails: [] });
  const due = new Date("2026-12-28T06:00:00Z");
  await prisma.enterpriseReportSchedule.update({ where: { id: schedule.id }, data: { nextRunAt: due } });
  await schedules.processEnterpriseReportSchedules({ batchSize: 50 });
  const line = await prisma.enterpriseReportScheduleRun.findFirstOrThrow({ where: { organizationId: org, scheduleId: schedule.id, dueAt: due } });
  const job = await prisma.enterpriseDomainEvent.findUniqueOrThrow({ where: { id: line.generationEventId } });
  assert.deepEqual([job.payloadJson.input.periodStart, job.payloadJson.input.periodEnd], ["2026-12-21", "2026-12-27"], "seven whole days, up to the day before");
  await prisma.enterpriseDomainEvent.update({ where: { id: job.id }, data: { processingStatus: "DEAD", lastError: "REPORT_NO_DATA" } });
  await schedules.processEnterpriseReportSchedules({ batchSize: 50 });
  await schedules.processEnterpriseReportSchedules({ batchSize: 50 });
  const warned = (await told("ENTERPRISE_REPORT")).filter((notice) => notice.targetUrl.endsWith("?tab=SCHEDULED"));
  assert.deepEqual(warned.map(({ userId, title, body }) => [userId, title, body]), [["chief", "A scheduled report could not be prepared", "Achats chaque jour"]]);
  const [shown] = await schedules.presentReportSchedules(org);
  assert.ok(new Date(shown.nextRunAt) > due);
  assert.deepEqual(shown.runs.filter((run) => run.id === line.id).map((run) => [run.status, run.failure]), [["FAILED", "NO_DATA"]]);
  console.log("Reports and workflows #1532 on PostgreSQL: stops, notices, retries, periods, readers and schedules hold.");
} finally {
  await prisma.organization.deleteMany({ where: { id: org } }).catch(() => {});
  await prisma.user.deleteMany({ where: { id: { startsWith: org } } }).catch(() => {});
  await prisma.$disconnect();
}
