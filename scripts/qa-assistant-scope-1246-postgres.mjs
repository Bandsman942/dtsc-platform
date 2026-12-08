import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Prisma, PrismaClient } from "@prisma/client";
import { workflowTestLoader } from "./lib/workflow-test-loader.mjs";

const database = new URL(process.env.DATABASE_URL || "postgresql://invalid/invalid");
if (process.env.CI !== "true" || !["localhost", "127.0.0.1"].includes(database.hostname) || database.pathname !== "/dtsc_quality_test") {
  throw new Error("The Cash reader proof requires the disposable Quality PostgreSQL database.");
}

const prisma = new PrismaClient();
const rollback = new Error("ROLL_BACK_FIXTURE");
let reader = null;
let radarModuleAllowed = true;
let radarAiAllowed = true;
let actionAiAllowed = true;
let unavailableAuditProjections = 0;
const load = workflowTestLoader({
  "@/lib/prisma": {
    prisma: {
      $queryRaw: (...args) => reader.$queryRaw(...args),
      $executeRaw: (...args) => reader.$executeRaw(...args),
      enterpriseAiToolCall: {
        create: async () => {
          unavailableAuditProjections++;
          throw new Error("QA_AUDIT_PROJECTION_UNAVAILABLE");
        },
      },
      $transaction: async (callback, options) => {
        assert.equal(options.isolationLevel, Prisma.TransactionIsolationLevel.RepeatableRead);
        assert.ok(reader);
        return callback(reader);
      },
    },
  },
  // Fixture-only registration; real gateway, confirmation and persistence.
  "@/lib/ai/tool-registry": { getAiToolDefinition: code => enterpriseActionDefinitions.find(def => def.code === code) },
  "@/lib/ai/tools/schemas": {
    getAiToolInputSchema: code => enterpriseActionInputs[code],
    getAiToolOutputSchema: code => enterpriseActionInputs[code] ? enterpriseActionOutput : undefined,
  },
  "@/lib/ai/tools/executors": {
    getAiToolExecutor: code => enterpriseActionInputs[code] ? ({ args, context }) => executeEnterpriseActionCandidate(code, args, context) : undefined,
  },
  "@/lib/enterprise/accounting/finance-readiness-service": {},
  "@/lib/enterprise-ai/access": { getEnterpriseAiAccess: async () => ({ canUseReadTools: radarAiAllowed, canUseActionDrafts: actionAiAllowed, planCode: "BUSINESS" }) },
  "@/lib/enterprise/accounting/inventory-historical-valuation": {},
  "@/lib/enterprise-sector-templates": {
    requireEnterpriseMembership: async (session, organizationId) => reader.organizationMember.findFirst({ where: { organizationId, userId: session.userId, status: "ACTIVE", removedAt: null } }),
  },
  "@/lib/enterprise/module-access": {
    resolveEnterpriseModuleAccess: async ({ moduleCode, action, organizationId, userId }) => {
      assert.ok(["FINANCE_CASH", "FINANCE_RECEIVABLES", "TASKS_OPERATIONS", "FINANCE_BUDGETS", "INVENTORY_LOGISTICS", "INTERNAL_REQUESTS", "HUMAN_RESOURCES", "RETAIL_POS", "MOBILE_MONEY_AGENCY", "TELCO_TOPUPS", "RETAIL_DAILY_CLOSE"].includes(moduleCode));
      assert.ok(["read", "write", "manage"].includes(action));
      if (action === "write" || action === "manage") {
        const member = await reader.organizationMember.findFirst({ where: { organizationId, userId, status: "ACTIVE", removedAt: null } });
        return { allowed: Boolean(member?.role === "OWNER" && actionAiAllowed), message: "QA module write decision" };
      }
      return { allowed: radarModuleAllowed };
    },
    resolveEnterpriseModuleCapabilities: async ({ organizationId, userId }) => {
      const member = await reader.organizationMember.findFirst({ where: { organizationId, userId, status: "ACTIVE", removedAt: null } });
      const admin = member?.role === "OWNER";
      return { canRead: radarModuleAllowed && Boolean(member), canApprove: admin, canManage: admin, canSubmit: admin, canWrite: false, canCreate: admin };
    },
  },
  "@/lib/enterprise/workflows/domain-events": {},
  // Not invoked by these five Retail/Finance readers.
  "@/lib/enterprise/hr-payroll/self-service": {},
});
const { runFinanceReadToolData } = load("@/lib/ai/tools/executors/finance");
const { ERP_AI_TOOL_EXECUTORS } = load("@/lib/ai/tools/executors/erp");
const { ERP_AI_TOOL_INPUT_SCHEMAS } = load("@/lib/ai/tools/erp-contract");
const { readEnterpriseRadar, enterpriseRadarRuleSchema } = load("@/lib/ai/enterprise-radar");
const { readHrAggregate } = load("@/lib/ai/tools/executors/hr-aggregates");
const { privateResearchInput, privateResearchEvidence } = load("@/lib/ai/assistant-private-research-contract");
const { privateResearchScopeStamp } = load("@/lib/ai/assistant-private-research-scope");
const privatePlan = { scope: "enterprise", messageId: "qa", privateOnly: true, steps: [{ toolCode: "FINANCE_RECEIVABLES_READ", filters: {} }] };
assert.equal(privateResearchInput.safeParse(privatePlan).success, true);
for (const invalid of [{ ...privatePlan, scope: "personal" }, { ...privatePlan, privateOnly: false }, { ...privatePlan, organizationId: "other" }, { ...privatePlan, steps: [{ toolCode: "MCP_BRAVE_SEARCH_WEB", filters: {} }] }, { ...privatePlan, steps: [{ toolCode: "ERP_HR_AGGREGATES_READ", filters: { employeeId: "other" } }] }, { ...privatePlan, steps: [...privatePlan.steps, ...privatePlan.steps] }]) assert.equal(privateResearchInput.safeParse(invalid).success, false);
assert.equal(privateResearchEvidence("FINANCE_RECEIVABLES_READ", { toolName: "ERP_HR_AGGREGATES_READ", status: "AVAILABLE", asOf: new Date().toISOString(), data: {} }), null);
assert.equal(ERP_AI_TOOL_INPUT_SCHEMAS.ERP_HR_AGGREGATES_READ.safeParse({}).success, true);
for (const args of [{ employeeId: "other" }, { departmentId: "A" }, { periodDays: 30 }, { limit: 1 }]) {
  assert.equal(ERP_AI_TOOL_INPUT_SCHEMAS.ERP_HR_AGGREGATES_READ.safeParse(args).success, false);
}
const { radarEnabled, radarSettingsInput, radarSettingsWithOptIn } = load("@/lib/enterprise-ai/radar-settings");
const { enterpriseActionInputs, enterpriseActionDefinitions, enterpriseActionPreview, enterpriseActionOutput } = load("@/lib/ai/tools/enterprise-action-contract");
const { prepareEnterpriseAction, executeEnterpriseActionCandidate } = load("@/lib/ai/tools/executors/enterprise-actions");
const { executeAiTool } = load("@/lib/ai/tools/execute");
const { confirmAiToolConfirmation, getPendingAiToolConfirmation } = load("@/lib/ai/tools/confirmation");
const actionArgs = { title: "Review Radar alert", description: "Review the source evidence before taking a decision.", priority: "HIGH", dueAt: "2026-12-31T12:00:00+01:00" };
assert.equal(enterpriseActionInputs.ERP_TASK_CREATE.safeParse(actionArgs).success, true);
for (const extra of [{ organizationId: "other" }, { assignedToUserId: "other" }, { sourceEntityId: "other" }, { dueAt: "tomorrow" }, { priority: "UNKNOWN" }]) {
  assert.equal(enterpriseActionInputs.ERP_TASK_CREATE.safeParse({ ...actionArgs, ...extra }).success, false);
}
assert.equal(enterpriseActionInputs.ERP_INTERNAL_REQUEST_DRAFT_CREATE.safeParse({ ...actionArgs, requestType: "PURCHASE_REQUEST" }).success, false);
assert.ok(enterpriseActionDefinitions.every(def => def.mode === "MUTATE" && def.requiresConfirmation && def.idempotent));
assert.deepEqual(enterpriseActionPreview("ERP_TASK_CREATE", actionArgs).arguments, actionArgs);
assert.equal(radarEnabled(null), false);
assert.equal(radarEnabled({ enterpriseRadarEnabled: "true" }), false);
assert.equal(radarSettingsInput.safeParse({ organizationId: "org", enabled: "false" }).success, false);
assert.equal(radarSettingsInput.safeParse({ organizationId: "org", enabled: true, userId: "other" }).success, false);
assert.deepEqual(radarSettingsWithOptIn({ unrelated: { preserve: true } }, true), { unrelated: { preserve: true }, enterpriseRadarEnabled: true });
assert.throws(() => radarSettingsWithOptIn([], true), /RADAR_SETTINGS_INVALID/);
assert.equal(enterpriseRadarRuleSchema.safeParse({ rule: "CASH_PENDING_QUALIFICATION", limit: 1 }).success, true);
assert.equal(enterpriseRadarRuleSchema.safeParse({ rule: "OVERDUE_RECEIVABLES", limit: 26 }).success, false);
assert.equal(enterpriseRadarRuleSchema.safeParse({ rule: "OVERDUE_RECEIVABLES", optIn: true }).success, false);

const traceSchema = ERP_AI_TOOL_INPUT_SCHEMAS.ERP_RETAIL_FINANCIAL_TRACE_READ;
for (const metric of ["posSales", "invoices", "financeCollections", "postedSalesRevenue", "mobileMoneyCommission", "telcoMargin"]) {
  assert.equal(traceSchema.safeParse({ metric, siteId: "store-A", currencyCode: "USD", from: "2026-01-01", to: "2026-01-31", limit: 1 }).success, true);
}
for (const invalid of [{}, { metric: "totalRevenue" }, { metric: ["posSales", "invoices"] }, { metric: "posSales", from: "2026-01-01" }, { metric: "posSales", currencyCode: "usd" }, { metric: "posSales", siteId: "../foreign" }]) {
  assert.equal(traceSchema.safeParse(invalid).success, false);
}
const posSchema = ERP_AI_TOOL_INPUT_SCHEMAS.ERP_RETAIL_POS_READ;
assert.equal(posSchema.safeParse({ siteId: "store-A", from: "2026-01-01", to: "2026-01-31", currencyCode: "CDF" }).success, true);
for (const invalid of [
  { from: "2026-01-01" },
  { from: "2026-02-29", to: "2026-03-01" },
  { from: "2026-01-01", to: "2027-01-02" },
  { from: "2026-01-01", to: "2026-01-02", periodDays: 7 },
  { currencyCode: "cdf" },
]) assert.equal(posSchema.safeParse(invalid).success, false);
for (const tool of ["ERP_MOBILE_MONEY_READ", "ERP_TELCO_READ", "ERP_RETAIL_CLOSE_READ"]) {
  const schema = ERP_AI_TOOL_INPUT_SCHEMAS[tool];
  assert.equal(schema.safeParse({ siteId: "store-A", currencyCode: "CDF", from: "2026-01-01", to: "2026-01-31", limit: 1 }).success, true);
  for (const invalid of [{ siteId: "../store" }, { currencyCode: "cdf" }, { from: "2026-01-01" }, { from: "2026-02-30", to: "2026-03-01" }, { from: "2026-01-01", to: "2027-01-02" }, { from: "2026-01-01", to: "2026-01-31", periodDays: 30 }]) {
    assert.equal(schema.safeParse(invalid).success, false, tool);
  }
}
for (const tool of ["ERP_CRM_PIPELINE_READ", "ERP_SALES_READ"]) {
  const schema = ERP_AI_TOOL_INPUT_SCHEMAS[tool];
  assert.equal(schema.safeParse({ from: "2026-01-01", to: "2026-01-31", currencyCode: "CDF", limit: 1 }).success, true);
  assert.equal(schema.safeParse({ periodDays: 30, currencyCode: "USD" }).success, true);
  for (const invalid of [
    { from: "2026-01-01" }, { from: "2026-02-30", to: "2026-03-01" },
    { from: "2026-02-01", to: "2026-01-01" }, { from: "2026-01-01", to: "2027-01-02" },
    { from: "2026-01-01", to: "2026-01-31", periodDays: 30 },
    { currencyCode: "cdf" }, { siteId: "store-A" },
  ]) assert.equal(schema.safeParse(invalid).success, false, tool);
}

try {
  await prisma.$transaction(async tx => {
    reader = tx;
    const tag = randomUUID();
    const user = await tx.user.create({
      data: { name: "QA cash reader", email: `qa-cash-${tag}@example.test`, passwordHash: "disabled-test-fixture" },
    });
    const own = await tx.organization.create({ data: { name: "QA Retail", slug: `qa-retail-${tag}`, status: "ACTIVE" } });
    const foreign = await tx.organization.create({ data: { name: "QA foreign", slug: `qa-foreign-${tag}`, status: "ACTIVE" } });
    const membership = await tx.organizationMember.create({
      data: { organizationId: own.id, userId: user.id, role: "MEMBER", status: "ACTIVE" },
    });
    const shop = await tx.enterpriseSite.create({
      data: { organizationId: own.id, code: "A", name: "Shop A", siteType: "SHOP", createdByUserId: user.id },
    });
    const otherShop = await tx.enterpriseSite.create({
      data: { organizationId: own.id, code: "B", name: "Shop B", siteType: "SHOP", createdByUserId: user.id },
    });
    const foreignShop = await tx.enterpriseSite.create({
      data: { organizationId: foreign.id, code: "F", name: "Foreign shop", siteType: "SHOP", createdByUserId: user.id },
    });
    const grant = await tx.enterpriseRetailSiteAssignment.create({
      data: { organizationId: own.id, userId: user.id, siteId: shop.id, roleCode: "CASHIER", createdByUserId: user.id },
    });

    async function seedSession({ organizationId, siteId, number, currencyCode, amount, openedAt, discrepancyAmount }) {
      const chart = await tx.enterpriseChartOfAccounts.create({
        data: { organizationId, code: number, nameFr: number, nameEn: number, createdByUserId: user.id },
      });
      const ledger = await tx.enterpriseLedgerAccount.create({
        data: { organizationId, chartId: chart.id, code: number, nameFr: number, nameEn: number, accountType: "ASSET" },
      });
      const account = await tx.enterpriseFinancialAccount.create({
        data: { organizationId, ledgerAccountId: ledger.id, siteId, code: number, name: number, currencyCode, accountType: "CASH", operationalBalance: amount, maskedReference: "QA-123456789" },
      });
      const session = await tx.enterpriseCashSession.create({
        data: { organizationId, financialAccountId: account.id, siteId, number, cashierUserId: user.id, openingAmount: 0, openedAt, status: "CLOSED", discrepancyAmount },
      });
      if (discrepancyAmount != null) {
        await tx.enterpriseCashDiscrepancy.create({ data: { organizationId, cashSessionId: session.id, amount: discrepancyAmount, reason: "QA variance", status: "PENDING_QUALIFICATION", createdByUserId: user.id } });
      }
      await tx.enterpriseCashMovement.create({
        data: { organizationId, cashSessionId: session.id, movementType: "PAYMENT", direction: "INBOUND", currencyCode, amount, createdByUserId: user.id },
      });
    }

    const openedAt = new Date(Date.now() - 60_000);
    await seedSession({ organizationId: own.id, siteId: shop.id, number: "A-CDF", currencyCode: "CDF", amount: "5.000001", openedAt, discrepancyAmount: "-0.000001" });
    await seedSession({ organizationId: own.id, siteId: shop.id, number: "A-USD", currencyCode: "USD", amount: "12.345678", openedAt, discrepancyAmount: "0.000004" });
    await seedSession({ organizationId: own.id, siteId: otherShop.id, number: "B-CDF", currencyCode: "CDF", amount: "99", openedAt });
    await seedSession({ organizationId: own.id, siteId: null, number: "UNASSIGNED", currencyCode: "CDF", amount: "555", openedAt });
    await seedSession({ organizationId: foreign.id, siteId: foreignShop.id, number: "FOREIGN", currencyCode: "CDF", amount: "999", openedAt });
    await seedSession({ organizationId: own.id, siteId: shop.id, number: "OUTSIDE-PERIOD", currencyCode: "CDF", amount: "777", openedAt: new Date(Date.now() - 10 * 86_400_000) });

    const run = (organizationId = own.id) => runFinanceReadToolData({
      toolName: "FINANCE_CASH_READ",
      context: { organizationId, userId: user.id, session: { userId: user.id, activeOrganizationId: organizationId, activeContext: "ORGANIZATION" } },
      args: { periodDays: 2, limit: 1 },
    });
    const cash = await run();
    assert.equal(cash.data.scope, "AUTHORIZED_SITES");
    assert.equal(cash.data.accounts, null);
    assert.equal(cash.data.flow, null);
    assert.equal(cash.data.sessions.length, 1);
    assert.match(cash.data.sessions[0].number, /^A-/);
    assert.equal(cash.data.sessionAnalytics.metrics.total, 2);
    const totals = new Map(cash.data.sessionAnalytics.totals.map(row => [`${row.currencyCode}:${row.metric}`, row.amount]));
    assert.equal(totals.get("CDF:inbound"), "5.000001");
    assert.equal(totals.get("USD:inbound"), "12.345678");
    assert.equal(totals.get("CDF:cashClosingShortage"), "0.000001");
    assert.equal(totals.get("USD:cashClosingSurplus"), "0.000004");

    // Exercise the internal Radar against actual PostgreSQL, with only the
    // module entitlement decision substituted. Scope and data remain real.
    const context = { organizationId: own.id, userId: user.id, session: { userId: user.id, activeOrganizationId: own.id, activeContext: "ORGANIZATION" } };
    const radar = (rule, options = {}) => readEnterpriseRadar({ context, args: { rule, limit: 1 }, ...options });
    await tx.enterpriseAiSetting.create({ data: { organizationId: own.id, settingsJson: { unrelated: true } } });
    await assert.rejects(radar("CASH_PENDING_QUALIFICATION"), /RADAR_OPT_IN_REQUIRED/);
    await tx.enterpriseAiSetting.update({ where: { organizationId: own.id }, data: { settingsJson: radarSettingsWithOptIn({ unrelated: true }, true) } });
    radarAiAllowed = false;
    await assert.rejects(radar("CASH_PENDING_QUALIFICATION"), /RADAR_AI_ACCESS_DENIED/);
    radarAiAllowed = true;
    await tx.enterpriseAiSetting.update({ where: { organizationId: own.id }, data: { allowReadTools: false } });
    await assert.rejects(radar("CASH_PENDING_QUALIFICATION"), /RADAR_OPT_IN_REQUIRED/);
    await tx.enterpriseAiSetting.update({ where: { organizationId: own.id }, data: { allowReadTools: true } });
    await assert.rejects(radar("CASH_PENDING_QUALIFICATION", { context: { ...context, userId: "wrong-actor" } }), /ORGANIZATION_CONTEXT_REQUIRED/);
    radarModuleAllowed = false;
    await assert.rejects(radar("CASH_PENDING_QUALIFICATION"), /RADAR_MODULE_ACCESS_DENIED/);
    radarModuleAllowed = true;
    await assert.rejects(prepareEnterpriseAction("ERP_TASK_CREATE", actionArgs, context), /ENTERPRISE_ACTION_CREATE_DENIED/);
    const cashRadar = await radar("CASH_PENDING_QUALIFICATION");
    assert.equal(cashRadar.total, 2);
    assert.equal(cashRadar.truncated, true);
    assert.equal(cashRadar.items.length, 1);
    assert.match(cashRadar.items[0].reference, /^A-/);
    assert.equal(cashRadar.businessRecordsChanged, false);

    const warehouse = await tx.enterpriseWarehouse.create({ data: { organizationId: own.id, siteId: shop.id, code: "RADAR-A", name: "Radar A", createdByUserId: user.id } });
    const otherWarehouse = await tx.enterpriseWarehouse.create({ data: { organizationId: own.id, siteId: otherShop.id, code: "RADAR-B", name: "Radar B", createdByUserId: user.id } });
    const past = new Date(Date.now() - 86_400_000);
    const future = new Date(Date.now() + 86_400_000);
    async function seedReceivable({ organizationId = own.id, number, amount, currencyCode = "CDF", dueDate = past, status = "OPEN", location }) {
      const party = await tx.enterpriseBusinessParty.create({ data: { organizationId, partyType: "PERSON", legalName: number, normalizedName: number.toLowerCase(), code: number, createdByUserId: user.id } });
      const invoice = await tx.enterpriseSalesInvoice.create({ data: { organizationId, number, businessPartyId: party.id, status: "ISSUED", invoiceDate: past, issuedAt: past, dueDate, currencyCode, subtotal: amount, grandTotal: amount, outstandingAmount: amount, createdByUserId: user.id } });
      await tx.enterpriseReceivable.create({ data: { organizationId, salesInvoiceId: invoice.id, businessPartyId: party.id, currencyCode, originalAmount: amount, outstandingAmount: amount, dueDate, status } });
      if (location) await tx.enterpriseRetailInvoiceCheckout.create({ data: { organizationId, salesInvoiceId: invoice.id, siteId: location.siteId, warehouseId: location.id, idempotencyKey: number, requestFingerprint: number, preparedByUserId: user.id } });
    }
    await seedReceivable({ number: "RADAR-A1", amount: "0.1", location: warehouse });
    await seedReceivable({ number: "RADAR-A2", amount: "0.2", location: warehouse });
    await seedReceivable({ number: "RADAR-A3", amount: "2", currencyCode: "USD", location: warehouse });
    await seedReceivable({ number: "RADAR-B1", amount: "99", location: otherWarehouse });
    await seedReceivable({ number: "RADAR-UNASSIGNED", amount: "44" });
    await seedReceivable({ organizationId: foreign.id, number: "RADAR-FOREIGN", amount: "999" });
    await seedReceivable({ number: "RADAR-FUTURE", amount: "7", dueDate: future, location: warehouse });
    await seedReceivable({ number: "RADAR-NO-DUE", amount: "8", dueDate: null, location: warehouse });
    await seedReceivable({ number: "RADAR-ZERO", amount: "0", location: warehouse });
    // Actual source readers and the private evidence projection; no provider/model.
    const receivableProof = privateResearchEvidence("FINANCE_RECEIVABLES_READ", await runFinanceReadToolData({ toolName: "FINANCE_RECEIVABLES_READ", context, args: { limit: 1 } }));
    assert.ok(receivableProof);
    assert.deepEqual(receivableProof.data.totals.map(row => [row.currencyCode, row._sum.outstandingAmount, row._count._all]).sort(), [["CDF", "15.3", 4], ["USD", "2", 1]]);
    assert.equal(receivableProof.data.scope, "AUTHORIZED_CHECKOUT_SITES_ONLY");
    assert.doesNotMatch(JSON.stringify(receivableProof), /RADAR-A|RADAR-B|RADAR-FOREIGN/);
    const account = (organizationId, code) => tx.enterpriseFinancialAccount.findFirstOrThrow({ where: { organizationId, code } });
    const [aCdf, aUsd, bCdf, foreignCash] = await Promise.all([account(own.id, "A-CDF"), account(own.id, "A-USD"), account(own.id, "B-CDF"), account(foreign.id, "FOREIGN")]);
    const foreignWarehouse = await tx.enterpriseWarehouse.create({ data: { organizationId: foreign.id, siteId: foreignShop.id, code: "PRIVATE-F", name: "Private F", createdByUserId: user.id } });
    assert.equal(foreignWarehouse.siteId, foreignShop.id);
    assert.equal(foreignCash.siteId, foreignShop.id);
    const batch = [
      { org: own.id, location: warehouse, cash: aCdf, number: "PRIVATE-A1", currency: "CDF", amount: "0.1", active: true },
      { org: own.id, location: warehouse, cash: aCdf, number: "PRIVATE-A2", currency: "CDF", amount: "0.2", active: true },
      { org: own.id, location: warehouse, cash: aUsd, number: "PRIVATE-A3", currency: "USD", amount: "2", active: true },
      { org: own.id, location: warehouse, cash: aCdf, number: "PRIVATE-REVERSED", currency: "CDF", amount: "88", active: false },
      { org: own.id, location: otherWarehouse, cash: bCdf, number: "PRIVATE-B", currency: "CDF", amount: "99", active: true },
      { org: foreign.id, location: foreignWarehouse, cash: foreignCash, number: "PRIVATE-FOREIGN", currency: "CDF", amount: "999", active: true },
    ];
    for (const row of batch) {
      const common = { organizationId: row.org, number: row.number, currencyCode: row.currency, idempotencyKey: row.number };
      const agent = { ...common, providerCode: "MPESA", occurredAt: past, agentUserId: user.id, externalReference: "PRIVATE-REFERENCE-" + row.number };
      await tx.enterpriseRetailSale.create({ data: { ...common, siteId: row.location.siteId, warehouseId: row.location.id, subtotal: row.amount, grandTotal: row.amount, status: row.active ? "COMPLETED" : "REVERSED", soldAt: past, cashierUserId: user.id } });
      await tx.enterpriseMobileMoneyTransaction.create({ data: { ...agent, transactionType: "DEPOSIT", customerPhone: "PRIVATE-PHONE", principalAmount: row.amount, customerFeeAmount: row.amount, providerCommissionAmount: row.amount, cashEffectAmount: row.amount, floatEffectAmount: new Prisma.Decimal(row.amount).negated(), cashAccountId: row.cash.id, floatAccountId: row.cash.id, status: row.active ? "CONFIRMED" : "REVERSED" } });
      await tx.enterpriseTelcoTopup.create({ data: { ...agent, destinationPhone: "PRIVATE-PHONE", offerLabel: "PRIVATE-OFFER", saleAmount: row.amount, operatorCost: 0, marginAmount: row.amount, tenderFinancialAccountId: row.cash.id, operatorFloatAccountId: row.cash.id, status: row.active ? "SUCCESS" : "REVERSED" } });
      const close = await tx.enterpriseRetailDailyClose.create({ data: { organizationId: row.org, number: row.number, siteId: row.location.siteId, businessDate: past, submittedByUserId: user.id, status: row.active ? "APPROVED" : "REJECTED", idempotencyKey: row.number } });
      await tx.enterpriseRetailDailyCloseLine.create({ data: { organizationId: row.org, dailyCloseId: close.id, financialAccountId: row.cash.id, accountType: "CASH", currencyCode: row.currency, systemClosingBalance: row.amount, declaredBalance: 0, differenceAmount: new Prisma.Decimal(row.amount).negated() } });
    }
    async function retailProof(toolCode, filters = {}) {
      const result = await ERP_AI_TOOL_EXECUTORS[toolCode]({ args: { periodDays: 3, limit: 1, ...filters }, context });
      const proof = privateResearchEvidence(toolCode, result);
      assert.ok(proof, toolCode + " projection failed");
      assert.doesNotMatch(JSON.stringify(proof), /PRIVATE-REFERENCE|PRIVATE-PHONE|PRIVATE-OFFER|PRIVATE-A1|PRIVATE-B|PRIVATE-FOREIGN/);
      return proof;
    }
    for (const [toolCode, metric] of [["ERP_RETAIL_POS_READ", "grandTotal"], ["ERP_MOBILE_MONEY_READ", "principalAmount"], ["ERP_TELCO_READ", "saleAmount"]]) {
      const proof = await retailProof(toolCode);
      assert.deepEqual(proof.data.totalsByCurrency.map(row => [row.currencyCode, row._sum[metric], row._count._all]).sort(), [["CDF", "0.3", 2], ["USD", "2", 1]]);
      const narrowed = await retailProof(toolCode, { siteId: shop.id, currencyCode: "CDF" });
      assert.deepEqual(narrowed.data.totalsByCurrency.map(row => [row.currencyCode, row._sum[metric]]), [["CDF", "0.3"]]);
      const other = await retailProof(toolCode, { siteId: otherShop.id });
      assert.deepEqual(other.data.totalsByCurrency, []);
    }
    const closeProof = await retailProof("ERP_RETAIL_CLOSE_READ");
    assert.equal(closeProof.data.total, 4);
    assert.deepEqual(closeProof.data.approvedDiscrepancies.map(row => [row.currencyCode, row.metric, row.amount, row.lineCount]).sort(), [["CDF", "SHORTAGE", "0.3", 2], ["USD", "SHORTAGE", "2", 1]]);
    const otherClose = await retailProof("ERP_RETAIL_CLOSE_READ", { siteId: otherShop.id });
    assert.equal(otherClose.data.total, 0);
    console.log("QA #1246 private ERP evidence: five actual readers, exact currencies, selected shop, status and isolation PASS.");
    const overdue = await radar("OVERDUE_RECEIVABLES");
    assert.equal(overdue.total, 3);
    assert.equal(overdue.items.length, 1);
    assert.equal(overdue.truncated, true);
    assert.deepEqual(overdue.totalsByCurrency.map(row => [row.currencyCode, row.amount, row.count]), [["CDF", "0.3", 2], ["USD", "2", 1]]);

    const peer = await tx.user.create({ data: { name: "QA radar peer", email: `qa-radar-peer-${tag}@example.test`, passwordHash: "disabled-test-fixture" } });
    await tx.organizationMember.create({ data: { organizationId: own.id, userId: peer.id, role: "MEMBER", status: "ACTIVE" } });
    await tx.enterpriseTask.createMany({ data: [
      { organizationId: own.id, title: "OWN OVERDUE", createdByUserId: user.id, dueAt: past },
      { organizationId: own.id, title: "ASSIGNED OVERDUE", createdByUserId: peer.id, assignedToUserId: user.id, dueAt: past, status: "BLOCKED" },
      { organizationId: own.id, title: "PEER PRIVATE", createdByUserId: peer.id, dueAt: past },
      { organizationId: own.id, title: "DONE", createdByUserId: user.id, dueAt: past, status: "DONE" },
      { organizationId: own.id, title: "FUTURE", createdByUserId: user.id, dueAt: future },
      { organizationId: own.id, title: "ARCHIVED", createdByUserId: user.id, dueAt: past, archivedAt: past },
      { organizationId: foreign.id, title: "FOREIGN", createdByUserId: user.id, dueAt: past },
    ] });
    const taskRadar = await radar("OVERDUE_TASKS", { args: { rule: "OVERDUE_TASKS", limit: 25 } });
    assert.equal(taskRadar.scope, "OWN_OR_ASSIGNED");
    assert.equal(taskRadar.total, 2);
    assert.deepEqual(taskRadar.items.map(item => item.title).sort(), ["ASSIGNED OVERDUE", "OWN OVERDUE"]);
    await assert.rejects(radar("BUDGET_NEGATIVE_AVAILABLE"), /RADAR_BUDGET_SITE_SCOPE_UNAVAILABLE/);
    await assert.rejects(radar("STOCK_PHYSICAL_LOW"), /RETAIL_SITE_ACCESS_DENIED/);
    await tx.enterpriseRetailSiteAssignment.update({ where: { id: grant.id }, data: { roleCode: "MANAGER" } });
    await assert.rejects(radar("STOCK_PHYSICAL_LOW"), /RADAR_STOCK_SITE_THRESHOLD_UNAVAILABLE/);
    await tx.enterpriseRetailSiteAssignment.update({ where: { id: grant.id }, data: { roleCode: "CASHIER" } });

    const unit = await tx.enterpriseUnitOfMeasure.create({ data: { organizationId: own.id, code: "PCS", name: "Pieces" } });
    async function seedStock(code, minimumQuantity, balances, archivedAt = null) {
      const catalog = await tx.enterpriseCatalogItem.create({ data: { organizationId: own.id, code, name: code, normalizedName: code.toLowerCase(), itemType: "PRODUCT", unitOfMeasureId: unit.id, trackInventory: true, createdByUserId: user.id } });
      const item = await tx.enterpriseInventoryItem.create({ data: { organizationId: own.id, catalogItemId: catalog.id, minimumQuantity, archivedAt, createdByUserId: user.id } });
      for (const [location, quantityOnHand, quantityReserved] of balances) await tx.enterpriseInventoryBalance.create({ data: { organizationId: own.id, inventoryItemId: item.id, warehouseId: location.id, quantityOnHand, quantityReserved } });
    }
    await seedStock("STOCK-LOW", "1", [[warehouse, "0.1", "0"], [otherWarehouse, "0.2", "0"]]);
    await seedStock("STOCK-EMPTY", "1", []);
    await seedStock("STOCK-EQUAL", "1", [[warehouse, "1", "0"]]);
    await seedStock("STOCK-RESERVED", "1", [[warehouse, "2", "2"]]); // physical, not sellable
    await seedStock("STOCK-UNKNOWN", null, []);
    await seedStock("STOCK-ARCHIVED", "1", [], past);
    async function seedBudget({ organizationId = own.id, reference, planned, actual, committed = "0", realized = "0", released = "0", status = "ACTIVE", currency = "CDF", periodStart = past, periodEnd = future }) {
      const budget = await tx.enterpriseBudget.create({ data: { organizationId, reference, title: reference, status, currency, periodStart, periodEnd, createdByUserId: user.id } });
      const line = await tx.enterpriseBudgetLine.create({ data: { organizationId, budgetId: budget.id, name: reference, plannedAmount: planned } });
      await tx.enterpriseBudgetCommitment.create({ data: { organizationId, budgetLineId: line.id, sourceEntityType: "QA", sourceEntityId: reference, committedAmount: committed, realizedAmount: realized, releasedAmount: released } });
      await tx.enterpriseExpense.create({ data: { organizationId, reference, title: reference, status: "APPROVED", expenseDate: past, currency, amount: actual, budgetLineId: line.id, requestedByUserId: user.id, createdByUserId: user.id } });
    }
    await seedBudget({ reference: "RADAR-NEGATIVE-CDF", planned: "10", actual: "8", committed: "5", realized: "1", released: "1" });
    await seedBudget({ reference: "RADAR-NEGATIVE-USD", currency: "USD", planned: "10", actual: "11" });
    await seedBudget({ reference: "RADAR-ZERO", planned: "10", actual: "10" });
    await seedBudget({ reference: "RADAR-DRAFT", planned: "1", actual: "10", status: "DRAFT" });
    await seedBudget({ reference: "RADAR-EXPIRED", planned: "1", actual: "10", periodStart: new Date(past.getTime() - 86_400_000), periodEnd: past });
    await seedBudget({ organizationId: foreign.id, reference: "RADAR-FOREIGN", planned: "1", actual: "999" });

    await assert.rejects(run(foreign.id), /RETAIL_SITE_ACCESS_DENIED/);
    await assert.rejects(runFinanceReadToolData({
      toolName: "FINANCE_CASH_READ",
      context: { organizationId: own.id, userId: user.id, session: { userId: "different-user", activeOrganizationId: own.id, activeContext: "ORGANIZATION" } },
      args: { periodDays: 2, limit: 1 },
    }), /ORGANIZATION_CONTEXT_REQUIRED/);
    const privateStamp = await privateResearchScopeStamp(context, "FINANCE_RECEIVABLES_READ");
    assert.ok(privateStamp);
    await tx.enterpriseRetailSiteAssignment.update({ where: { id: grant.id }, data: { isActive: false } });
    const revokedPrivateStamp = await privateResearchScopeStamp(context, "FINANCE_RECEIVABLES_READ");
    assert.notEqual(revokedPrivateStamp, privateStamp);
    await assert.rejects(ERP_AI_TOOL_EXECUTORS.ERP_RETAIL_POS_READ({ args: { periodDays: 3, limit: 1 }, context }), /RETAIL_SITE_ACCESS_DENIED/);
    for (const code of ["ERP_MOBILE_MONEY_READ", "ERP_TELCO_READ"]) {
      assert.deepEqual((await retailProof(code)).data.totalsByCurrency, []);
    }
    assert.equal((await retailProof("ERP_RETAIL_CLOSE_READ")).data.total, 0);
    const revokedRadar = await radar("CASH_PENDING_QUALIFICATION");
    assert.equal(revokedRadar.total, 0);
    assert.equal((await radar("OVERDUE_RECEIVABLES")).total, 0);
    const revoked = await run();
    assert.equal(revoked.status, "EMPTY");
    assert.deepEqual(revoked.data.sessions, []);
    assert.deepEqual(revoked.data.sessionAnalytics.totals, []);

    await assert.rejects(readHrAggregate(context), /HR_AGGREGATE_ACCESS_DENIED/);
    await tx.organizationMember.update({ where: { id: membership.id }, data: { role: "OWNER" } });
    const hrEmpty = await readHrAggregate(context);
    assert.equal(hrEmpty.status, "EMPTY");
    assert.equal(hrEmpty.data.active, 0);
    async function seedHrEmployee(orgId, index, options = {}) {
      const employee = await tx.enterpriseEmployee.create({ data: { organizationId: orgId, employeeNumber: "HR-QA-" + index, firstName: "Sensitive", lastName: "Fixture", displayName: "Sensitive Fixture " + index, hireDate: past, createdByUserId: user.id, baseCompensation: "98765", compensationCurrency: "CDF", ...options } });
      return employee;
    }
    const employees = [];
    for (let index = 0; index < 4; index++) employees.push(await seedHrEmployee(own.id, index));
    const hrSmall = await readHrAggregate(context);
    assert.equal(hrSmall.status, "AVAILABLE");
    assert.equal(hrSmall.data.active, null);
    assert.equal(hrSmall.data.withoutActiveContract, null);
    for (let index = 4; index < 10; index++) employees.push(await seedHrEmployee(own.id, index));
    await seedHrEmployee(own.id, 10, { archivedAt: past });
    await seedHrEmployee(own.id, 11, { employmentStatus: "TERMINATED" });
    await seedHrEmployee(foreign.id, 0);
    for (const employee of employees.slice(0, 5)) {
      await tx.enterpriseEmploymentContract.create({ data: { organizationId: own.id, employeeId: employee.id, reference: "HR-QA-" + employee.employeeNumber, contractType: "CDI", status: "ACTIVE", startDate: past, baseCompensation: "98765", compensationCurrency: "CDF", createdByUserId: user.id } });
    }
    const hrFull = await readHrAggregate(context);
    const hrProof = privateResearchEvidence("ERP_HR_AGGREGATES_READ", { ...hrFull, data: { ...hrFull.data, hidden: "secret fixture", provenance: { ...hrFull.data.provenance, hidden: "secret fixture" } } });
    assert.equal(hrProof.data.active, 10);
    assert.doesNotMatch(JSON.stringify(hrProof), /secret fixture/);
    assert.equal(hrFull.data.active, 10);
    assert.equal(hrFull.data.withActiveContract, 5);
    assert.equal(hrFull.data.withoutActiveContract, 5);
    assert.equal(hrFull.data.suppressed, false);
    assert.doesNotMatch(JSON.stringify(hrFull), /Sensitive Fixture|98765|HR-QA-/);
    await tx.enterpriseEmploymentContract.updateMany({ where: { organizationId: own.id, employeeId: employees[0].id }, data: { archivedAt: past } });
    const hrComplement = await readHrAggregate(context);
    const hrSuppressedProof = privateResearchEvidence("ERP_HR_AGGREGATES_READ", hrComplement);
    assert.equal(hrSuppressedProof.data.withActiveContract, null);
    assert.equal(hrSuppressedProof.data.withoutActiveContract, null);
    assert.equal(hrComplement.data.active, 10);
    assert.equal(hrComplement.data.withActiveContract, null);
    assert.equal(hrComplement.data.withoutActiveContract, null);
    await assert.rejects(readHrAggregate({ ...context, organizationId: foreign.id }), /ORGANIZATION_CONTEXT_REQUIRED/);
    const stockRadar = await radar("STOCK_PHYSICAL_LOW", { args: { rule: "STOCK_PHYSICAL_LOW", limit: 25 } });
    assert.equal(stockRadar.total, 3);
    assert.deepEqual(stockRadar.items.map(item => [item.catalogCode, item.quantityOnHand, item.minimumQuantity, item.unitCode]), [["STOCK-EMPTY", "0", "1", "PCS"], ["STOCK-EQUAL", "1", "1", "PCS"], ["STOCK-LOW", "0.3", "1", "PCS"]]);
    const boundedStockRadar = await radar("STOCK_PHYSICAL_LOW");
    assert.equal(boundedStockRadar.total, 3);
    assert.equal(boundedStockRadar.truncated, true);
    assert.equal(boundedStockRadar.items.length, 1);
    const budgetRadar = await radar("BUDGET_NEGATIVE_AVAILABLE", { args: { rule: "BUDGET_NEGATIVE_AVAILABLE", limit: 25 } });
    assert.equal(budgetRadar.total, 2);
    assert.equal(budgetRadar.scanned, 3);
    assert.deepEqual(budgetRadar.items.map(item => [item.reference, item.currencyCode, item.available]).sort(), [["RADAR-NEGATIVE-CDF", "CDF", "-1"], ["RADAR-NEGATIVE-USD", "USD", "-1"]]);
    assert.equal((await radar("OVERDUE_TASKS")).total, 3);
    const ownerRadar = await radar("OVERDUE_RECEIVABLES");
    assert.equal(ownerRadar.total, 5);
    assert.deepEqual(ownerRadar.totalsByCurrency.map(row => [row.currencyCode, row.amount, row.count]), [["CDF", "143.3", 4], ["USD", "2", 1]]);
    const owner = await run();
    assert.equal(owner.data.scope, "ORGANIZATION");
    assert.equal(owner.data.sessionAnalytics.metrics.total, 4);
    assert.ok(owner.data.accounts.total > 0);
    assert.ok(owner.data.accounts.items.length > 0);
    assert.ok(owner.data.accounts.items.every(account => account.maskedReference === "•••• 6789"));
    const tasksBeforeAction = await tx.enterpriseTask.count({ where: { organizationId: own.id } });
    const requestsBeforeAction = await tx.enterpriseRequest.count({ where: { organizationId: own.id } });
    const preview = await prepareEnterpriseAction("ERP_TASK_CREATE", actionArgs, context);
    assert.equal(preview.assignment, "SELF");
    assert.equal(preview.businessRecordsChanged, false);
    assert.equal(await tx.enterpriseTask.count({ where: { organizationId: own.id } }), tasksBeforeAction);
    actionAiAllowed = false;
    await assert.rejects(prepareEnterpriseAction("ERP_TASK_CREATE", actionArgs, context), /ENTERPRISE_ACTION_AI_ACCESS_DENIED/);
    actionAiAllowed = true;
    await assert.rejects(prepareEnterpriseAction("ERP_TASK_CREATE", actionArgs, { ...context, organizationId: foreign.id }), /ORGANIZATION_CONTEXT_REQUIRED/);
    // Real gateway, isolated registry. No production registration or browser proof.
    const taskContext = { ...context, conversationId: "qa-audit-projection", turnId: "qa-action-task" };
    const requestContext = { ...context, turnId: "qa-action-request" };
    const invoke = (toolCode, args, actionContext, confirmationId) => executeAiTool({ toolCode, args, context: actionContext, confirmationId });
    const proposal = await invoke("ERP_TASK_CREATE", actionArgs, taskContext);
    assert.equal(proposal.status, "CONFIRMATION_REQUIRED");
    const confirmationId = proposal.result.confirmationId;
    assert.equal(await tx.enterpriseTask.count({ where: { organizationId: own.id } }), tasksBeforeAction);
    const pending = await getPendingAiToolConfirmation({ confirmationId, context: taskContext });
    assert.deepEqual(pending.argumentsJson, actionArgs);
    assert.equal(await getPendingAiToolConfirmation({ confirmationId, context: { ...taskContext, userId: peer.id } }), null);
    assert.equal(await getPendingAiToolConfirmation({ confirmationId, context: { ...taskContext, organizationId: foreign.id } }), null);
    const confirmTask = (args, actionContext = taskContext) => confirmAiToolConfirmation({ confirmationId, toolCode: "ERP_TASK_CREATE", args, context: actionContext });
    assert.equal(await confirmTask({ ...actionArgs, title: "Different action" }), null);
    assert.equal(await confirmTask(actionArgs, { ...taskContext, turnId: "wrong-turn" }), null);
    assert.equal((await invoke("ERP_TASK_CREATE", actionArgs, taskContext, confirmationId)).reasonCode, "CONFIRMATION_INVALID_OR_EXPIRED");
    assert.equal(await tx.enterpriseTask.count({ where: { organizationId: own.id } }), tasksBeforeAction);
    assert.ok(await confirmTask(actionArgs));
    actionAiAllowed = false;
    assert.equal((await invoke("ERP_TASK_CREATE", actionArgs, taskContext, confirmationId)).status, "DENIED");
    actionAiAllowed = true;
    const execution = await invoke("ERP_TASK_CREATE", actionArgs, taskContext, confirmationId);
    assert.equal(execution.status, "SUCCESS");
    const createdTask = execution.result;
    const receipt = await tx.aiToolExecution.findUniqueOrThrow({ where: { id: execution.auditId } });
    assert.equal(receipt.status, "SUCCESS");
    assert.equal(receipt.confirmationId, confirmationId);
    assert.deepEqual(receipt.resultJson, createdTask);
    const consumed = await tx.aiToolConfirmation.findUniqueOrThrow({ where: { id: confirmationId } });
    assert.equal(consumed.status, "CONSUMED");
    assert.equal(consumed.argumentsJson, null);
    const replay = await invoke("ERP_TASK_CREATE", actionArgs, taskContext, confirmationId);
    assert.equal(replay.auditId, execution.auditId);
    assert.deepEqual(replay.result, createdTask);
    assert.equal(unavailableAuditProjections, 1);
    assert.equal(createdTask.status, "TODO");
    const storedTask = await tx.enterpriseTask.findFirstOrThrow({ where: { organizationId: own.id, id: createdTask.entityId } });
    assert.equal(storedTask.assignedToUserId, user.id);
    assert.equal(storedTask.description, actionArgs.description);
    assert.equal(storedTask.dueAt.toISOString(), "2026-12-31T11:00:00.000Z");
    const requestArgs = { ...actionArgs, requestType: "FOLLOW_UP" };
    const requestPreview = await prepareEnterpriseAction("ERP_INTERNAL_REQUEST_DRAFT_CREATE", requestArgs, context);
    assert.equal(requestPreview.intendedStatus, "DRAFT");
    assert.equal(await tx.enterpriseRequest.count({ where: { organizationId: own.id } }), requestsBeforeAction);
    const requestPending = await invoke("ERP_INTERNAL_REQUEST_DRAFT_CREATE", requestArgs, requestContext);
    assert.equal(requestPending.status, "CONFIRMATION_REQUIRED");
    assert.equal(await tx.enterpriseRequest.count({ where: { organizationId: own.id } }), requestsBeforeAction);
    assert.ok(await confirmAiToolConfirmation({ confirmationId: requestPending.result.confirmationId, toolCode: "ERP_INTERNAL_REQUEST_DRAFT_CREATE", args: requestArgs, context: requestContext }));
    const requestExecution = await invoke("ERP_INTERNAL_REQUEST_DRAFT_CREATE", requestArgs, requestContext, requestPending.result.confirmationId);
    assert.equal(requestExecution.status, "SUCCESS");
    const createdRequest = requestExecution.result;
    for (const state of ["CANCELLED", "EXPIRED"]) {
      const terminalContext = { ...context, turnId: "qa-terminal-" + state };
      const terminal = await invoke("ERP_TASK_CREATE", actionArgs, terminalContext);
      assert.equal(terminal.status, "CONFIRMATION_REQUIRED");
      const id = terminal.result.confirmationId;
      await tx.aiToolConfirmation.update({ where: { id }, data: state === "CANCELLED" ? { status: "CANCELLED", cancelledAt: new Date(), argumentsJson: Prisma.DbNull } : { expiresAt: new Date(Date.now() - 60_000) } });
      assert.equal(await confirmAiToolConfirmation({ confirmationId: id, toolCode: "ERP_TASK_CREATE", args: actionArgs, context: terminalContext }), null);
      assert.equal((await invoke("ERP_TASK_CREATE", actionArgs, terminalContext, id)).reasonCode, "CONFIRMATION_INVALID_OR_EXPIRED");
    }
    assert.equal(createdRequest.status, "DRAFT");
    const storedRequest = await tx.enterpriseRequest.findFirstOrThrow({ where: { organizationId: own.id, id: createdRequest.entityId } });
    assert.equal(storedRequest.requestedByUserId, user.id);
    assert.equal(storedRequest.assignedToUserId, null);
    assert.equal(await tx.enterpriseTask.count({ where: { organizationId: own.id } }), tasksBeforeAction + 1);
    assert.equal(await tx.enterpriseRequest.count({ where: { organizationId: own.id } }), requestsBeforeAction + 1);
    await tx.enterpriseAiSetting.update({ where: { organizationId: own.id }, data: { settingsJson: radarSettingsWithOptIn({ unrelated: true }, false) } });
    await assert.rejects(radar("OVERDUE_RECEIVABLES"), /RADAR_OPT_IN_REQUIRED/);
    await tx.enterpriseAiSetting.update({ where: { organizationId: own.id }, data: { settingsJson: radarSettingsWithOptIn({ unrelated: true }, true) } });
    await tx.organizationMember.update({ where: { id: membership.id }, data: { removedAt: new Date() } });
    await assert.rejects(prepareEnterpriseAction("ERP_TASK_CREATE", actionArgs, context), /ENTERPRISE_ACTION_CREATE_DENIED/);
    await assert.rejects(executeEnterpriseActionCandidate("ERP_TASK_CREATE", actionArgs, context), /ENTERPRISE_ACTION_CREATE_DENIED/);
    assert.equal(await tx.enterpriseTask.count({ where: { organizationId: own.id } }), tasksBeforeAction + 1);
    await assert.rejects(run(), /RETAIL_SITE_ACCESS_DENIED/);
    await assert.rejects(radar("OVERDUE_RECEIVABLES"), /RETAIL_SITE_ACCESS_DENIED/);
    throw rollback;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, timeout: 30_000 });
} catch (error) {
  if (error !== rollback) throw error;
} finally {
  await prisma.$disconnect();
}
console.log("QA #1246 cash in PostgreSQL: revocation, tenant, shop, pagination, dates and exact CDF/USD totals PASS.");

// Pure governance proof; no model/provider invocation, no live tenant access.
const { intelligenceProfileBudget, intelligenceProfileCodes, intelligenceProfileInventory, resolveConversationIntelligenceProfile } = load("@/lib/ai/agent/intelligence-profiles");
assert.deepEqual(resolveConversationIntelligenceProfile(null), { ok: true, code: null });
assert.deepEqual(resolveConversationIntelligenceProfile(null, "HR"), { ok: false });
assert.deepEqual(resolveConversationIntelligenceProfile("HR"), { ok: true, code: "HR" });
assert.deepEqual(resolveConversationIntelligenceProfile("HR", "HR"), { ok: true, code: "HR" });
assert.deepEqual(resolveConversationIntelligenceProfile("HR", "FINANCE"), { ok: false });
assert.deepEqual(resolveConversationIntelligenceProfile("UNKNOWN"), { ok: false });
const { resolveAiAgentBudget } = load("@/lib/ai/agent/policy");
assert.equal(intelligenceProfileCodes.length, 8);
const tool = (code, module, mode = "READ", contexts = ["ORGANIZATION"]) => ({ code, mode, contexts, requiredModuleCodes: [module] });
const profileRegistry = [
  tool("ERP_RETAIL_POS_READ", "RETAIL_POS"), tool("ERP_RETAIL_CLOSE_READ", "RETAIL_DAILY_CLOSE"),
  tool("ERP_HR_READ", "HUMAN_RESOURCES"), tool("ERP_PAYROLL_READ", "PAYROLL_OPERATIONS"), tool("ERP_HR_AGGREGATES_READ", "HUMAN_RESOURCES"),
  tool("ERP_CATALOG_READ", "CATALOG"), tool("ERP_INVENTORY_READ", "INVENTORY_LOGISTICS", "MUTATE"),
  tool("ERP_SITES_READ", "SITES_WAREHOUSES", "READ", ["GLOBAL_CLIENT"]),
  tool("FINANCE_OVERVIEW_READ", "FINANCE_OVERVIEW"), tool("MCP_BRAVE_SEARCH_WEB", "PUBLIC"),
];
const profileInput = { role: "MEMBER", sectorCode: "COMMERCE_RETAIL", accessibleModuleCodes: ["RETAIL_POS", "CATALOG", "INVENTORY_LOGISTICS", "SITES_WAREHOUSES", "HUMAN_RESOURCES", "PAYROLL_OPERATIONS", "FINANCE_OVERVIEW", "PUBLIC"], canUseReadTools: true, registry: profileRegistry };
assert.deepEqual(intelligenceProfileBudget({ ...profileInput, code: "RETAIL" }).allowedToolCodes, ["ERP_CATALOG_READ", "ERP_RETAIL_POS_READ"]);
const inventory = intelligenceProfileInventory(profileRegistry);
assert.equal(inventory.length, 8);
const retailInventory=inventory.find(profile=>profile.code==="RETAIL");
assert.deepEqual(retailInventory.registeredReadToolCodes,["ERP_CATALOG_READ","ERP_RETAIL_CLOSE_READ","ERP_RETAIL_POS_READ"]);
assert.ok(retailInventory.unavailableToolCodes.includes("ERP_INVENTORY_READ"));
assert.ok(inventory.every(profile=>profile.tenantAuthorization==="REQUIRED"&&profile.costKind==="UNKNOWN"));
assert.deepEqual(inventory.find(profile=>profile.code==="HR").registeredReadToolCodes,["ERP_HR_AGGREGATES_READ"]);

assert.equal(intelligenceProfileBudget({ ...profileInput, code: "RETAIL", sectorCode: "HEALTH_CARE" }), null);
assert.equal(intelligenceProfileBudget({ ...profileInput, code: "HR" }), null);
assert.deepEqual(intelligenceProfileBudget({ ...profileInput, code: "HR", role: "OWNER" }).allowedToolCodes, ["ERP_HR_AGGREGATES_READ"]);
assert.equal(intelligenceProfileBudget({ ...profileInput, code: "EXECUTIVE" }), null);
assert.deepEqual(intelligenceProfileBudget({ ...profileInput, code: "HEALTH", sectorCode: "HEALTH_CARE" }).allowedToolCodes, ["ERP_CATALOG_READ"]);
assert.equal(intelligenceProfileBudget({ ...profileInput, code: "FINANCE", canUseReadTools: false }), null);
const ceilingProof = resolveAiAgentBudget({ planCode: "ENTERPRISE", dataClassifications: [], requested: { allowedToolModes: ["READ", "MUTATE"], allowedToolCodes: ["ERP_RETAIL_POS_READ", "ERP_HR_READ"] }, runtimeCeilings: { allowedToolModes: ["READ"], allowedToolCodes: ["ERP_RETAIL_POS_READ"] } });
assert.deepEqual(ceilingProof.allowedToolModes, ["READ"]);
assert.deepEqual(ceilingProof.allowedToolCodes, ["ERP_RETAIL_POS_READ"]);
assert.deepEqual(resolveAiAgentBudget({ planCode: "BUSINESS", dataClassifications: [], runtimeCeilings: { allowedToolCodes: [] } }).allowedToolCodes, []);
console.log("QA #1246 profile intersection and server ceilings PASS");
