import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
const src = readFileSync("lib/ai/tools/executors/erp.ts", "utf8");
const section = (name, next) => src.slice(src.indexOf("async function " + name + "("), src.indexOf("async function " + next + "("));
const pos = section("retailPos", "mobileMoney");
assert.match(pos, /retailSitesForCapability\(organizationId, context.userId, "VIEW_SALES", tx\)/);
assert.match(pos, /scope\.isolationEnabled \? \{ siteId: \{ in: scope\.siteIds \} \}/);
assert.match(pos, /AND: \[\{ siteId: args\.siteId \}\]/);
assert.match(pos, /currencyCode: args\.currencyCode/);
assert.match(pos, /civilMidnightUtc\(followingCivilDate\(args\.to\), timezone\)/);
assert.match(pos, /findMany\(\{\s*where,/);
assert.match(pos, /const completed = \{ \.\.\.where, status: "COMPLETED" \}/);
assert.match(pos, /groupBy\(\{ where: completed, by: \["currencyCode"\]/);
assert.match(pos, /groupBy\(\{ where: completed, by: \["siteId", "currencyCode"\]/);
assert.match(pos, /aggregateScope: "ALL_FILTERED_ROWS"/);
const mm = section("mobileMoney", "telco");
assert.match(mm, /mobileMoneyOperationReadScope\(tx, organizationId, context.userId\)/);
assert.match(mm, /const where: Prisma.EnterpriseMobileMoneyTransactionWhereInput = \{\s*\.\.\.authorizedScope, occurredAt:/);
assert.match(mm, /findMany\(\{\s*where,/);
assert.match(mm, /const confirmed = \{ \.\.\.where, status: "CONFIRMED" \}/);
assert.match(mm, /groupBy\(\{ where: confirmed, by: \["currencyCode"\]/);
assert.match(mm, /groupBy\(\{ where: confirmed, by: \["currencyCode", "transactionType"\]/);
const telco = section("telco", "retailClose");
assert.match(telco, /retailFinanceReadSiteScope\(organizationId, context.userId, "VIEW_SALES", tx\)/);
assert.match(telco, /organizationId, siteId: \{ in: visibleSites \}, archivedAt: null/);
assert.match(telco, /permittedTenderAccountIds !== null \? \{ tenderFinancialAccountId: \{ in: permittedTenderAccountIds \} \}/);
assert.match(telco, /findMany\(\{\s*where,/);
assert.match(telco, /groupBy\(\{ where: \{ \.\.\.where, status: "SUCCESS" \}, by: \["currencyCode"\]/);
const close = section("retailClose", "runTool");
assert.match(close, /retailFinanceReadSiteScope\(organizationId, context.userId, "CLOSE_CASH", tx\)/);
assert.match(close, /visibleSites !== null \? \{ siteId: \{ in: visibleSites \} \}/);
for (const s of [pos, mm, telco, close]) assert.match(s, /await commonAccess\(context, organizationId,/);
console.log("QA #1246: static Retail AI site-scope wiring and currency/status guards PASS; database/browser tests separate.");

const stock = section("inventory", "hr");
const sites = section("sites", "crmPipeline");
assert.match(stock, /retailInventoryVisibleSites\(organizationId, context.userId\)/);
assert.match(stock, /balances: \{ some: balanceScope \}/);
assert.match(stock, /balances: \{ where: balanceScope/);
assert.match(stock, /where: \{ organizationId, occurredAt: \{ gte: start \}, \.\.\.warehouseScope \}/);
assert.match(stock, /enterpriseInventoryBalance\.groupBy/);
assert.match(stock, /Prisma\.Decimal\.clone\(\{ precision: 48 \}\)/);
assert.match(stock, /quantityAvailable: onHand\.minus\(reserved\)\.toFixed\(\)/);
assert.match(stock, /scope\.isolationEnabled \? null : normalized\.filter/);
assert.match(sites, /retailInventoryVisibleSites\(organizationId, context.userId\)/);
assert.match(sites, /id: \{ in: scope\.siteIds \}/);
assert.match(sites, /siteId: \{ in: scope\.siteIds \}/);
const finance = readFileSync("lib/ai/tools/executors/finance.ts", "utf8");
const accounting = readFileSync("lib/ai/tools/executors/finance-accounting-query.ts", "utf8");
const guard = readFileSync("lib/ai/tools/finance-site-scope.ts", "utf8");
const scopedReceivables = finance.slice(finance.indexOf("async function receivables("), finance.indexOf("async function payables("));
assert.match(scopedReceivables, /visibleSites !== null && !visibleSites.includes\(args.siteId\)/);
assert.match(scopedReceivables, /id: args.siteId, organizationId, status: "ACTIVE", archivedAt: null/);
assert.match(scopedReceivables, /const selectedSites = args.siteId \? \[args.siteId\] : visibleSites/);
assert.match(scopedReceivables, /salesInvoice: \{ organizationId, retailCheckout: \{ is: \{ organizationId, siteId: \{ in: selectedSites \}/);
assert.match(finance, /financialAccountId: \{ in: accountIds \?\? \[\] \}/);
assert.match(finance, /retailInvoiceProposals: \{ some: \{ checkout: \{ siteId: \{ in: visibleSites \}/);
assert.match(finance, /retailInvoiceProposals: \{ every: \{ organizationId, checkout: \{ organizationId, siteId: \{ in: visibleSites \}/);
assert.match(finance, /retailInvoiceReturnRequests: \{ every: \{ organizationId, checkout: \{ organizationId, siteId: \{ in: visibleSites \}/);
assert.match(finance, /retailInvoiceReturnRefundLegs: \{ every: \{ organizationId, financialAccountId:/);
assert.match(finance, /allocations: \{ every: \{ organizationId, payableId: null, receivable:/);
assert.match(finance, /cashSession: \{ is: \{ organizationId, siteId: \{ in: visibleSites \}/);
assert.match(finance, /status: \{ in: \["CONFIRMED", "RECONCILED"\] \}/);
assert.match(finance, /await requireOrganizationWideAiFinanceScope\(organizationId, input.context.userId\)/);
assert.match(accounting, /await requireOrganizationWideAiFinanceScope\(organizationId, context.userId\)/);
assert.match(guard, /if \(visibleSites !== null\) throw new Error\("FINANCE_SITE_SCOPED_READ_NOT_AVAILABLE"\)/);
console.log("QA #1246: static stock/site and finance isolation/precision wiring PASS; runtime proof separate.");

const studio1246 = readFileSync("components/chat/assistant-artifact-studio.tsx", "utf8");
const dialog1246 = readFileSync("components/ui/dialog.tsx", "utf8");
assert.match(studio1246, /presentation="editor" mobileFullscreen/);
assert.match(studio1246, /data-horizontal-rail data-no-group-swipe/);
assert.match(studio1246, /target\.scrollIntoView\(\{ block: "start", behavior: "auto" \}\)/);
for (const id of ["document","versions","presentation","tables","widgets","forms","research","evidence","exports"]) assert.ok(studio1246.includes('data-studio-section="'+id+'"'),id);
assert.match(dialog1246, /mobileFullscreen && isEditorPresentation/);
for (const key of ["studioTitle","studioNavigation","studioDocument","studioPresentation","studioTables","studioVisuals","studioForms"]) {
  for (const locale of ["fr","en"]) assert.ok(JSON.parse(readFileSync("locales/"+locale+".json","utf8")).assistantArtifact[key],locale+":"+key);
}
console.log("QA #1246: Studio navigation and responsive dialog static contract PASS; browser proof separate.");

const cash = finance.slice(finance.indexOf("async function cash("), finance.indexOf("async function bank("));
assert.match(cash, /retailFinanceReadSiteScope\(organizationId, context.userId, "CLOSE_CASH", tx\)/);
assert.match(cash, /visibleSites!==null&&!visibleSites\.includes\(args\.siteId\)/);
assert.match(cash, /organizationId,status:"ACTIVE",archivedAt:null/);
assert.match(cash, /const selectedSites=args\.siteId\?\[args\.siteId\]:visibleSites/);
assert.match(cash, /siteId: \{ in: selectedSites \}/);
assert.match(cash, /if \(selectedSites !== null\)/);
assert.match(cash, /findMany\(\{\s*where,/);
assert.match(cash, /cashSessionSummaries\(tx, organizationId, where\)/);
assert.match(cash, /scope: "AUTHORIZED_SITES", sessions, sessionAnalytics, accounts: null, flow: null/);
assert.match(cash, /RepeatableRead/);
assert.doesNotMatch(cash, /enterpriseCashDiscrepancy\.groupBy/);

const hr = section("hr", "timeAttendance");
assert.match(hr, /baseCompensation: access\.canAdminister, compensationCurrency: access\.canAdminister/);
assert.match(hr, /contracts: .*\.\.\.compensation/);
const time = section("timeAttendance", "payroll");
assert.match(time, /enterpriseAttendance\.findMany\(\{ where: \{ organizationId, \.\.\.attendanceScope/);
assert.match(time, /enterpriseLeaveRequest\.findMany\(\{ where: \{ organizationId, \.\.\.employeeApprovalScope/);
assert.match(time, /enterpriseTimesheet\.findMany\(\{ where: \{ organizationId, \.\.\.employeeApprovalScope/);
const payroll = section("payroll", "projects");
assert.match(payroll, /enterprisePayrollRunReadScope/);
assert.match(payroll, /findMany\(\{\s*where: \{ \.\.\.authorized/);
assert.match(payroll, /count\(\{ where: \{ \.\.\.authorized/);

const scopes = await import("../lib/enterprise/hr-payroll/read-scope.ts");
assert.deepEqual(scopes.enterpriseAttendanceReadScope(false), { employeeId: { in: [] } });
assert.deepEqual(scopes.enterpriseAttendanceReadScope(false, "self"), { employeeId: { in: ["self"] } });
assert.deepEqual(scopes.enterpriseAttendanceReadScope(true, "self"), {});
assert.deepEqual(scopes.enterpriseEmployeeApprovalReadScope({ canManage: false }), { OR: [] });
assert.deepEqual(scopes.enterpriseEmployeeApprovalReadScope({
  canManage: false, selfEmployeeId: "self", approverUserId: "member",
}), { OR: [{ employeeId: "self" }, { approverUserId: "member" }] });
assert.deepEqual(scopes.enterpriseEmployeeApprovalReadScope({ canManage: true }), {});
assert.deepEqual(scopes.enterprisePayrollRunReadScope({ canManage: false }), { OR: [] });
assert.deepEqual(scopes.enterprisePayrollRunReadScope({
  canManage: false, preparerUserId: "member", approverUserId: "member",
}), { OR: [{ preparedByUserId: "member" }, { approverUserId: "member" }] });
assert.deepEqual(scopes.enterprisePayrollRunReadScope({ canManage: true }), {});
console.log("QA #1246: Cash projections and HR read predicates PASS; seeded PostgreSQL proof separate.");

// L3: CRM and sales must aggregate the same tenant/date predicate as details.
const crm = section("crmPipeline", "sales");
const sales = section("sales", "contracts");
for (const scope of [crm, sales]) {
  assert.match(scope, /await commonAccess\(context, organizationId,/);
  assert.match(scope, /organizationId, archivedAt: null/);
  assert.match(scope, /gte: start, lte: end/);
  assert.match(scope, /Prisma.TransactionIsolationLevel.RepeatableRead/);
  assert.match(scope, /aggregateScope: "ALL_FILTERED_ROWS"/);
}
assert.match(crm, /enterpriseOpportunity.findMany\(\{\s*where,/);
assert.match(crm, /enterpriseOpportunity.groupBy\(\{ where, by: \["currency", "status"\]/);
assert.match(crm, /valuedOpportunityCount: group._count.estimatedValue/);
assert.match(crm, /estimatedValue: group.currency \? group._sum.estimatedValue\?\.toFixed\(\) \?\? null : null/);
assert.match(crm, /metricsScope: "ORGANIZATION_ALL_DATES"/);
assert.match(sales, /enterpriseQuote.findMany\(\{\s*where: quoteWhere,/);
assert.match(sales, /enterpriseSalesOrder.findMany\(\{\s*where: orderWhere,/);
assert.match(sales, /enterpriseQuote.groupBy\(\{ where: quoteWhere, by: \["currency", "status"\]/);
assert.match(sales, /enterpriseSalesOrder.groupBy\(\{ where: orderWhere, by: \["currency", "status"\]/);
assert.match(sales, /quoteTotals: commercialAmountTotals\(result.quoteGroups\)/);
assert.match(sales, /orderTotals: commercialAmountTotals\(result.orderGroups\)/);
assert.match(sales, /combineDocumentTypes: false/);
assert.match(sales, /pendingScope: "ORGANIZATION_ALL_DATES"/);
console.log("QA #1246: CRM and sales filtered aggregation static contract PASS; runtime proof separate.");

for (const reader of [crm, sales]) {
  assert.match(reader, /await commercialReadWindow\(tx, organizationId, args, rolling\)/);
  assert.match(reader, /args.currencyCode \? \{ currency: args.currencyCode \}/);
  assert.match(reader, /timezone: result.timezone, currencyCode: args.currencyCode \?\? null/);
}
assert.match(src, /context.session.userId !== context.userId/);

// L1: scoped finance reads and account-reference privacy.
const financeSection = (name, next) => finance.slice(finance.indexOf("async function " + name + "("), finance.indexOf("async function " + next + "("));
const receivableReader = financeSection("receivables", "payables");
const paymentReader = financeSection("payments", "financialAccounts");
for (const reader of [receivableReader, paymentReader]) {
  assert.match(reader, /await prisma.\$transaction\(async tx =>/);
  assert.match(reader, /Prisma.TransactionIsolationLevel.RepeatableRead/);
  assert.match(reader, /aggregateScope: "ALL_FILTERED_ROWS"/);
}
assert.match(receivableReader, /retailFinanceReadSiteScope\(organizationId, context.userId, "VIEW_SALES", tx\)/);
assert.match(receivableReader, /tx.enterpriseReceivable.groupBy\(\{ by: \["currencyCode"\], where,/);
assert.match(receivableReader, /tx.enterpriseReceivable.findMany\(\{\s*where,/);
assert.match(paymentReader, /retailFinanceReadSiteScope\(organizationId, context.userId, "COLLECT_PAYMENT", tx\)/);
assert.match(paymentReader, /tx.enterpriseFinancialAccount.findMany/);
assert.match(paymentReader, /tx.enterprisePayment.groupBy/);
assert.match(paymentReader, /tx.enterprisePayment.findMany/);
assert.match(finance, /maskedReference: maskFinancialReference\(item.maskedReference\)/);
for (const reader of [finance, accounting]) assert.match(reader, /context.session.userId !== context.userId/);

for (const retailReader of [mm, telco]) {
  assert.match(retailReader, /Prisma.TransactionIsolationLevel.RepeatableRead/);
  assert.match(retailReader, /await commercialReadWindow\(tx, organizationId, args, rolling\)/);
  assert.match(retailReader, /args.currencyCode \? \{ currencyCode: args.currencyCode \}/);
  assert.match(retailReader, /aggregateScope: "ALL_FILTERED_ROWS"/);
}
assert.match(mm, /AND: \[\{ cashAccountId: \{ in: requestedAccounts \} \}\]/);
assert.match(telco, /AND: \[\{ tenderFinancialAccountId: \{ in: requestedAccounts \} \}\]/);
assert.match(mm, /excludesFxTransfers: true/);
assert.match(mm, /monetaryMeaning: "PRINCIPAL_NOT_REVENUE"/);

// L3: store-close analytics aggregate only authorized approved variance lines.
assert.match(close, /Prisma.TransactionIsolationLevel.RepeatableRead/);
assert.match(close, /AND: \[\{ siteId: args.siteId \}\]/);
assert.match(close, /lines: \{ some: lineFilter \}/);
assert.match(close, /lines: \{ where: lineFilter/);
assert.match(close, /dailyClose: \{ \.\.\.where, status: "APPROVED" \}/);
assert.match(close, /enterpriseRetailDailyClose.groupBy\(\{ where, by: \["status"\]/);
assert.match(close, /differenceAmount: \{ lt: 0 \}/);
assert.match(close, /differenceAmount: \{ gt: 0 \}/);
assert.match(close, /metric: "SHORTAGE", amount: row._sum.differenceAmount\?\.abs\(\).toFixed\(\)/);
assert.match(close, /metric: "SURPLUS"/);
assert.match(close, /dateConvention: "UTC_REGISTER"/);
assert.match(close, /closingBalancesAreSnapshots: true/);
assert.doesNotMatch(close, /_sum: \{ systemClosingBalance:/);

// L3: canonical, non-additive financial source traces with an explicit executive boundary.
const retailTrace = section("retailFinancialTrace", "runTool");
const canonicalTrace = readFileSync("lib/enterprise/retail/financial-drilldown.ts", "utf8");
assert.match(retailTrace, /await commonAccess\(context, organizationId, "RETAIL_POS"\)/);
assert.match(retailTrace, /resolveEnterpriseModuleAccess\(\{ userId: context.userId, organizationId, moduleCode, action: "read" \}\)/);
assert.match(retailTrace, /if \(requiredAccess.some\(decision => !decision.allowed\)\) throw/);
assert.match(retailTrace, /userId: context.userId, status: "ACTIVE", removedAt: null, role: \{ in: \["OWNER", "ADMIN_ENTREPRISE", "ADMIN_ENTERPRISE"\]/);
assert.match(retailTrace, /if \(!membership\) throw new Error\("RETAIL_TRACE_ACCESS_DENIED"\)/);
assert.match(retailTrace, /where: \{ organizationId, id: args.siteId \}/);
assert.match(retailTrace, /readRetailFinancialTrace\(\{ organizationId, metric, from: start, to: end, siteId: args.siteId, currency: args.currencyCode, page: 1, pageSize: rolling.limit \}, tx\)/);
assert.match(retailTrace, /Prisma.TransactionIsolationLevel.RepeatableRead/);
assert.match(retailTrace, /combineMetrics: false/);
assert.match(canonicalTrace, /db: Pick<Prisma.TransactionClient, "\$queryRaw"> = prisma/);
assert.equal((canonicalTrace.match(/db\.\$queryRaw/g) || []).length, 3);

// L4 Radar is on-demand through the authenticated route, not agent-registered.
const radarCandidate = readFileSync("lib/ai/enterprise-radar.ts", "utf8");
assert.match(radarCandidate, /getEnterpriseAiAccess\(context.session, organizationId, "read"\)/);
assert.match(radarCandidate, /!aiAccess\?\.canUseReadTools/);
assert.match(radarCandidate, /!settings\?\.enabled \|\| !settings.allowReadTools \|\| !radarEnabled\(settings.settingsJson\)/);
assert.doesNotMatch(radarCandidate, /serverVerifiedOptIn/);
const radarRoute = readFileSync("lib/enterprise-ai/radar-http.ts", "utf8");
const radarDispatch = readFileSync("app/api/enterprise/ai/settings/route.ts", "utf8");
assert.match(radarDispatch, /searchParams.get\("feature"\) === "radar"/);
assert.match(radarDispatch, /if \(isRadarRequest\(req\)\) return getRadarSettings\(req\)/);
assert.match(radarDispatch, /if \(isRadarRequest\(req\)\) return patchRadarSettings\(req\)/);
assert.match(radarDispatch, /if \(isRadarRequest\(req\)\) return runRadarAnalysis\(req\)/);
assert.match(radarDispatch, /status: 405/);
assert.equal(existsSync("app/api/enterprise/ai/radar/route.ts"), false);
const radarSettings = readFileSync("lib/enterprise-ai/radar-settings.ts", "utf8");
assert.match(radarSettings, /enabled: z.boolean\(\)/);
assert.match(radarSettings, /enterpriseRadarEnabled === true/);
assert.match(radarRoute, /access\?\.canManageSettings/);
assert.match(radarRoute, /Prisma.TransactionIsolationLevel.Serializable/);
assert.match(radarRoute, /ENTERPRISE_RADAR_OPT_IN_UPDATED/);
assert.match(radarRoute, /ENTERPRISE_RADAR_READ/);
assert.match(radarRoute, /readEnterpriseRadar\(\{ context: \{ session, userId: session.userId, organizationId \}, args: analysis \}\)/);
assert.equal((radarRoute.match(/!isSameOriginRequest\(req\)/g) || []).length, 2);
assert.match(radarCandidate, /context.session.userId !== context.userId/);
assert.match(radarCandidate, /if \(!access.allowed\) throw new EnterpriseDomainError\("RADAR_MODULE_ACCESS_DENIED", 403\)/);
assert.match(radarCandidate, /retailFinanceReadSiteScope\(organizationId, context.userId, "CLOSE_CASH", tx\)/);
assert.match(radarCandidate, /status: "PENDING_QUALIFICATION"/);
assert.match(radarCandidate, /cashSession: \{ organizationId, status: "CLOSED"/);
assert.match(radarCandidate, /retailFinanceReadSiteScope\(organizationId, context.userId, "VIEW_SALES", tx\)/);
assert.match(radarCandidate, /status: "OPEN", outstandingAmount: \{ gt: 0 \}, dueDate: \{ lt: asOf \}/);
assert.match(radarCandidate, /Prisma.TransactionIsolationLevel.RepeatableRead/);
assert.doesNotMatch(radarCandidate, /\.(create|update|delete|upsert)\(/);
for (const path of ["lib/ai/tool-registry.ts", "lib/ai/tools/executors/index.ts", "lib/ai/agent/tools.ts"]) {
  assert.doesNotMatch(readFileSync(path, "utf8"), /@\/lib\/ai\/enterprise-radar/);
}

// L1: match the canonical Core V2 row-level visibility for each reader.
for (const [name, next, helper] of [
  ["tasks", "requests", "enterpriseTaskVisibilityWhere"],
  ["requests", "approvals", "enterpriseRequestVisibilityWhere"],
  ["approvals", "meetings", "enterpriseApprovalVisibilityWhere"],
  ["meetings", "workflows", "enterpriseMeetingVisibilityWhere"],
]) {
  const reader = section(name, next);
  assert.match(reader, /getEnterpriseCoreV2Access\(/);
  assert.ok(reader.includes(helper + "({ organizationId, userId: context.userId, canSeeAll: access.canSeeAll })"));
  assert.doesNotMatch(reader, /where: \{ organizationId, archivedAt: null/);
}
assert.match(radarCandidate, /enterpriseTaskVisibilityWhere\(/);
assert.match(radarCandidate, /enterpriseBudgetVisibilityWhere\(/);
assert.match(radarCandidate, /getBudgetRegisterPositions\(tx, organizationId,/);
assert.match(radarCandidate, /if \(sites !== null\) throw new EnterpriseDomainError\("RADAR_BUDGET_SITE_SCOPE_UNAVAILABLE", 403\)/);
assert.match(radarCandidate, /position.available.isNegative\(\)/);

// L4: the physical threshold cannot be applied to a shop or called sellable stock.
assert.match(radarCandidate, /retailInventoryVisibleSites\(organizationId, context.userId, tx\)/);
assert.match(radarCandidate, /if \(scope.isolationEnabled\) throw new EnterpriseDomainError\("RADAR_STOCK_SITE_THRESHOLD_UNAVAILABLE", 403\)/);
assert.match(radarCandidate, /SUM\(b\."quantityOnHand"\) AS on_hand/);
assert.match(radarCandidate, /i\."minimumQuantity" IS NOT NULL AND COALESCE\(b.on_hand,0\)<=i\."minimumQuantity"/);
assert.match(radarCandidate, /COUNT\(\*\) OVER \(\) AS total/);
assert.match(radarCandidate, /CURRENT_PHYSICAL_REPLENISHMENT_THRESHOLD/);

// Regression #667: expose only explicitly typed and allowlisted Radar failures.
assert.match(radarRoute, /error instanceof EnterpriseDomainError\) return error.code/);
assert.match(radarRoute, /error instanceof EnterpriseRetailError && error.code === "RETAIL_SITE_ACCESS_DENIED"/);
assert.doesNotMatch(radarRoute, /error instanceof Error \? error\.message/);
assert.doesNotMatch(radarRoute, /message\s*:\s*error\.message/);
assert.match(radarSettings, /new EnterpriseDomainError\("RADAR_SETTINGS_INVALID", 409\)/);

// L4: keep mutation candidates unreachable until the exact confirmation preview is supported.
const actionContract = readFileSync("lib/ai/tools/enterprise-action-contract.ts", "utf8");
const actionAdapter = readFileSync("lib/ai/tools/executors/enterprise-actions.ts", "utf8");
assert.match(actionContract, /mode: "MUTATE", requiresConfirmation: true, idempotent: true/);
assert.match(actionContract, /arguments: input/);
assert.match(actionAdapter, /!aiAccess\?\.canUseActionDrafts/);
assert.match(actionAdapter, /!access\?\.canCreate/);
assert.match(actionAdapter, /createEnterpriseTaskInTransaction\(tx, organizationId, context.userId,/);
assert.match(actionAdapter, /assignedToUserId: context.userId/);
assert.match(actionAdapter, /createEnterpriseRequestInTransaction\(tx, organizationId, context.userId,/);
assert.match(actionAdapter, /initialStatus: "DRAFT"/);
for (const path of ["lib/ai/tool-registry.ts", "lib/ai/tools/executors/index.ts", "lib/ai/tools/schemas.ts", "lib/ai/agent/tools.ts"]) {
  assert.doesNotMatch(readFileSync(path, "utf8"), /@\/lib\/ai\/tools\/(?:executors\/enterprise-actions|enterprise-action-contract)/);
}

// L6: specialist presets narrow the existing agent registry; no additional routes.
const profileSrc = readFileSync("lib/ai/agent/intelligence-profiles.ts", "utf8");
const specialistAgent = readFileSync("app/api/enterprise/ai/agent/route.ts", "utf8");
assert.match(profileSrc, /tool.mode === "READ"/);
assert.match(profileSrc, /tool.requiredModuleCodes.every\(module => modules.has\(module\)\)/);
assert.match(profileSrc, /HR: \{[^\n]*toolCodes: \["ERP_HR_AGGREGATES_READ"\]/);
assert.match(specialistAgent, /registry: AI_TOOL_REGISTRY/);
assert.match(specialistAgent, /!specialist && \(preference\?\.useKnowledge/);
assert.match(specialistAgent, /specialist \? undefined : data.content/);
assert.match(specialistAgent, /allowedToolModes: \["READ"\], allowedToolCodes: specialist.allowedToolCodes/);

const hrAggregate = readFileSync("lib/ai/tools/executors/hr-aggregates.ts", "utf8");
assert.match(hrAggregate, /action: "manage"/);
assert.match(hrAggregate, /!ai\?\.canUseReadTools \|\| !access\?\.canAdminister/);
assert.match(hrAggregate, /role: \{ in: adminRoles \}/);
assert.match(hrAggregate, /MIN_COHORT = 5/);
assert.match(hrAggregate, /tx.enterpriseEmployee.count/);
assert.doesNotMatch(hrAggregate, /enterpriseEmployee.findMany|baseCompensation|displayName|employeeNumber/);

assert.match(specialistAgent, /intelligenceProfileCode: data.intelligenceProfile \|\| null/);
assert.match(specialistAgent, /resolveConversationIntelligenceProfile\(conversation.intelligenceProfileCode, data.intelligenceProfile\)/);
assert.match(specialistAgent, /const previousMessages = specialist \? \[\] :/);
assert.match(readFileSync("app/api/enterprise/ai/chat/route.ts", "utf8"), /conversation.intelligenceProfileCode !== null/);
assert.match(readFileSync("lib/ai/agent/resume.ts", "utf8"), /conversation.intelligenceProfileCode !== null/);

// L5: private evidence never crosses the public search or model boundary.
const privateResearch = readFileSync("lib/ai/assistant-private-research-service.ts", "utf8");
assert.match(privateResearch, /isSameOriginRequest\(req\)/);
assert.match(privateResearch, /session.activeContext !== "ORGANIZATION"/);
assert.match(privateResearch, /findAuthorizedArtifactSource\(prisma, session, "enterprise"/);
assert.match(privateResearch, /definition.mode !== "READ"/);
assert.match(privateResearch, /getAiToolInputSchema\(step.toolCode\)/);
assert.match(privateResearch, /executeAiTool\(\{ toolCode: step.toolCode/);
assert.match(privateResearch, /resolveConversationIntelligenceProfile\(conversation.intelligenceProfileCode\)/);
assert.match(privateResearch, /authorizeAiTool\(step.toolCode, context\)/);
assert.doesNotMatch(privateResearch, /routeAiStream|MCP_BRAVE|fetch\(/);
assert.match(readFileSync("app/api/chat/v2/route.ts", "utf8"), /"research-private"\) return runAssistantPrivateResearch\(req\)/);

const privateResearchScope = readFileSync("lib/ai/assistant-private-research-scope.ts", "utf8");
assert.match(privateResearchScope, /retailSitesForCapability\(organizationId, context.userId, "VIEW_SALES", tx\)/);
assert.match(privateResearchScope, /retailFinanceReadSiteScope\(organizationId, context.userId,/);
assert.match(privateResearchScope, /action: "manage"/);
assert.match(privateResearchScope, /TransactionIsolationLevel.RepeatableRead/);
assert.match(privateResearch, /await privateResearchScopeStamp\(context, step.toolCode, step.siteId\) !== step.stamp/);
const publicResearchService = readFileSync("lib/ai/assistant-research-service.ts", "utf8");
assert.match(publicResearchService, /intelligenceProfileCode: null/);
assert.match(publicResearchService, /if\(!intent\|\|!await permitsPublicResearch/);
assert.match(publicResearchService, /&&await permitsPublicResearch\(tx,session,scope/);
