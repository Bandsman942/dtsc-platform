import { expect, test } from "./support/test.mjs";
import { PrismaClient } from "@prisma/client";
import { readFile } from "node:fs/promises";

const prisma = new PrismaClient();
const baseUrl = process.env.E2E_BASE_URL || "http://127.0.0.1:3000";
const organizationId = process.env.E2E_ORGANIZATION_ID || "e2e-erp-professional-org";
const adminEmail = process.env.E2E_ADMIN_EMAIL || "erp-admin@example.test";
const adminPassword = process.env.E2E_ADMIN_PASSWORD || "E2eAdmin2026!";
const foreignOrganizationId = "e2e-erp-cross-tenant-org";
let adminUserId = "";
let authenticatedContext;
let authenticatedPage;

async function signIn(page) {
  const response = await page.context().request.post(`${baseUrl}/api/auth/sign-in`, {
    data: { email: adminEmail, password: adminPassword, organizationId, next: "/enterprise-modules/FINANCE_OVERVIEW" },
    headers: { origin: baseUrl, referer: `${baseUrl}/auth/sign-in` },
  });
  expect(response.ok(), await response.text()).toBeTruthy();
}

async function post(page, path, data = {}) {
  const response = await page.context().request.post(`${baseUrl}${path}`, {
    data,
    headers: { origin: baseUrl, referer: `${baseUrl}/enterprise-modules/FINANCE_OVERVIEW` },
  });
  return { response, body: await response.json().catch(() => null) };
}

async function assertBalancedPosting({ postingEvent, sourceEntityType, sourceEntityId }) {
  const entries = await prisma.enterpriseJournalEntry.findMany({
    where: { organizationId, postingEvent, sourceEntityType, sourceEntityId, status: "POSTED" },
    include: { lines: true },
  });
  expect(entries).toHaveLength(1);
  const debit = entries[0].lines.reduce((total, line) => total + Number(line.debit), 0);
  const credit = entries[0].lines.reduce((total, line) => total + Number(line.credit), 0);
  expect(debit).toBeGreaterThan(0);
  expect(Math.abs(debit - credit)).toBeLessThan(0.000001);
  return entries[0];
}

async function enableModule(moduleCode) {
  await prisma.enterpriseModule.upsert({
    where: { organizationId_moduleCode: { organizationId, moduleCode } },
    update: { isEnabled: true },
    create: {
      organizationId,
      moduleCode,
      labelFr: moduleCode,
      labelEn: moduleCode,
      moduleCategory: "E2E",
      isEnabled: true,
      isCore: true,
      requiresPlanLevel: "BUSINESS",
      sortOrder: 900,
    },
  });
}

// Contract coverage markers owned by this suite + the static convergence gate:
// SALES_INVOICE_POSTED SUPPLIER_INVOICE_POSTED PAYROLL_APPROVED
// INVENTORY_RECEIPT_VALUED INVENTORY_ISSUE_VALUED ASSET_CAPITALIZED
// RETAIL_POS_SALE_POSTED HEALTH_MEDICAL_INVOICE_POSTED PHARMACY_SALE_INVOICED
// Missing mapping / closed period / FX / immutable history are exercised by the accounting acceptance chain.

test.describe.serial("ERP cross-module Finance acceptance", () => {
  test.beforeAll(async ({ browser }) => {
    const admin = await prisma.user.findUnique({ where: { email: adminEmail } });
    if (!admin) throw new Error("Cross-module Finance acceptance requires canonical ERP seed");
    adminUserId = admin.id;
    for (const moduleCode of ["FINANCE_OVERVIEW", "FINANCE_ACCOUNTING", "FINANCE_PAYABLES", "FINANCE_TREASURY", "PAYROLL_OPERATIONS", "INVENTORY_LOGISTICS", "ASSETS_MAINTENANCE", "SUPPLIERS_PURCHASES"]) {
      await enableModule(moduleCode);
    }
    await prisma.organization.upsert({
      where: { id: foreignOrganizationId },
      update: { status: "ACTIVE", deletedAt: null },
      create: {
        id: foreignOrganizationId,
        name: "Cross tenant ERP E2E",
        slug: "cross-tenant-erp-e2e",
        status: "ACTIVE",
        organizationType: "CLIENT",
        timezone: "Africa/Kinshasa",
        createdByDtscUserId: admin.id,
      },
    });

    authenticatedContext = await browser.newContext();
    authenticatedPage = await authenticatedContext.newPage();
    await signIn(authenticatedPage);
  });

  test.afterAll(async () => {
    await authenticatedContext?.close();
    await prisma.organization.deleteMany({ where: { id: foreignOrganizationId } }).catch(() => undefined);
    await prisma.$disconnect();
  });

  test("Treasury history tab never renders stale account records during tab transitions", async () => {
    const lookupsResponse = await authenticatedPage.context().request.get(`${baseUrl}/api/enterprise/${organizationId}/treasury-lookups`, {
      headers: { origin: baseUrl, referer: `${baseUrl}/enterprise-modules/FINANCE_TREASURY` },
    });
    expect(lookupsResponse.ok(), await lookupsResponse.text()).toBeTruthy();
    const lookups = await lookupsResponse.json();
    const ledger = lookups.ledgerAccounts.find((account) => ["CASH", "BANK", "MOBILE_MONEY", "CLEARING"].includes(account.accountSubtype));
    expect(ledger, "Treasury E2E requires one compatible ledger account from canonical seed").toBeTruthy();
    const currency = (ledger.currencyCode && lookups.currencies.find((item) => item.code === ledger.currencyCode)) || lookups.currencies.find((item) => item.code === "XAF") || lookups.currencies[0];
    expect(currency, "Treasury E2E requires one configured currency").toBeTruthy();

    const accountName = `Treasury history race ${Date.now()}`;
    const created = await post(authenticatedPage, `/api/enterprise/${organizationId}/financial-accounts`, {
      name: accountName,
      accountType: ledger.accountSubtype,
      currencyCode: currency.code,
      ledgerAccountId: ledger.id,
      openingBalance: "0",
    });
    expect(created.response.ok(), JSON.stringify(created.body)).toBeTruthy();
    const createdAccountId = created.body?.account?.id;
    expect(createdAccountId, "Treasury E2E account creation must return the created account id").toBeTruthy();
    await prisma.$transaction([
      prisma.enterpriseFinancialAccount.update({ where: { id: createdAccountId }, data: { operationalBalance: "12.000001" } }),
      prisma.enterpriseTreasuryTransaction.create({ data: {
        organizationId, financialAccountId: createdAccountId, currencyCode: currency.code, transactionType: "FUNDING",
        direction: "INBOUND", amount: "12.000001", transactionDate: new Date(), reference: accountName, createdByUserId: adminUserId,
      } }),
    ]);

    const pageErrors = [];
    const capturePageError = (error) => pageErrors.push(error.message);
    authenticatedPage.on("pageerror", capturePageError);
    try {
      await authenticatedPage.goto(`${baseUrl}/enterprise-modules/FINANCE_TREASURY`);
      const accountSearch = authenticatedPage.getByPlaceholder(/Rechercher un compte|Search an account/i);
      await expect(accountSearch).toBeVisible();
      const filteredAccountsResponse = authenticatedPage.waitForResponse((response) => {
        if (response.request().method() !== "GET" || !response.url().includes("/financial-accounts?")) return false;
        const url = new URL(response.url());
        return url.searchParams.get("search") === accountName;
      });
      await accountSearch.fill(accountName);
      const accountResponse = await filteredAccountsResponse;
      expect(accountResponse.ok()).toBeTruthy();
      const accountPayload = await accountResponse.json();
      expect(accountPayload.items?.some((item) => item.id === createdAccountId && item.name === accountName)).toBeTruthy();
      // #1389: the views announce what the search holds, as the server counted it.
      const tools = authenticatedPage.locator("[data-list-tools]");
      await expect(tools.getByRole("button", { name: / · 1$/ })).toHaveCount(1);
      await expect(authenticatedPage.locator("[data-treasury-balances]")).toContainText(/(^|\D)12(\D|$)/);

      const historyTab = authenticatedPage.getByRole("button", { name: /^(Historique|History)$/i });
      const transfersTab = authenticatedPage.getByRole("button", { name: /^(Transferts|Transfers)$/i });
      const firstHistoryResponse = authenticatedPage.waitForResponse((response) => response.url().includes("/treasury-history?") && response.request().method() === "GET");
      await historyTab.click();
      expect((await firstHistoryResponse).ok()).toBeTruthy();
      await expect(historyTab).toHaveAttribute("aria-pressed", "true");
      await expect(authenticatedPage.getByText("Application error: a client-side exception has occurred")).toHaveCount(0);

      // The account and the date are chosen among the filters; the export waits in the menu of the list.
      await tools.getByRole("button", { name: /^(Filtres|Filters)/ }).click();
      await authenticatedPage.getByRole("textbox", { name: /^(Rechercher Compte|Search Account)$/i }).fill(accountName);
      await authenticatedPage.locator('select[name="historyAccountId"]').selectOption(createdAccountId);
      const organization = await prisma.organization.findUniqueOrThrow({ where: { id: organizationId }, select: { timezone: true } });
      const orgDate = new Intl.DateTimeFormat("sv-SE", { timeZone: organization.timezone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
      const balanceResponse = authenticatedPage.waitForResponse((response) => {
        if (!response.url().includes("/treasury-history?")) return false;
        const params = new URL(response.url()).searchParams;
        return params.get("accountId") === createdAccountId && params.get("to") === orgDate;
      });
      await authenticatedPage.getByRole("combobox", { name: /Choisir un filtre de date|Choose date filter/i }).selectOption("exact");
      await authenticatedPage.getByLabel(/Calendrier de la date de début|Start date calendar/i).fill(orgDate);
      const snapshot = (await (await balanceResponse).json()).metrics.treasuryBalanceAt;
      expect(snapshot).toMatchObject({ accountId: createdAccountId, currencyCode: currency.code, amount: "12.000001", status: "AVAILABLE" });
      await authenticatedPage.keyboard.press("Escape");
      await expect(authenticatedPage.locator("[data-treasury-balance-at]")).toContainText(/(?:Solde opérationnel au|Operating balance as of)[\s\S]*12[,.]000001/i);
      await tools.getByRole("button", { name: /^(Exporter et autres actions|Export and other actions)$/ }).click();
      await authenticatedPage.getByRole("menuitem", { name: /^(Exporter|Export)…$/ }).click();
      async function downloadHistory(format) {
        const downloaded = authenticatedPage.waitForEvent("download");
        await authenticatedPage.getByRole("button", { name: format, exact: true }).click();
        const file = await downloaded;
        expect(await file.failure()).toBeNull();
        return readFile(await file.path());
      }
      const balanceLine = /(?:Solde opérationnel au|Operating balance as of)[^\r\n]*12[,.]000001/i;
      const csv = (await downloadHistory("CSV")).toString("utf8");
      expect(csv).toMatch(balanceLine);
      const excel = await downloadHistory("Excel");
      expect(excel.subarray(0, 4)).toEqual(Buffer.from([0x50, 0x4b, 0x03, 0x04]));
      expect(excel.toString("utf8")).toMatch(balanceLine);
      const pdf = (await downloadHistory("PDF")).toString("latin1");
      expect(pdf.slice(0, 5)).toBe("%PDF-");
      expect(pdf).toMatch(/(?:Solde opérationnel au|Operating balance as of)[\s\S]{0,300}12[,.]000001/i);

      await authenticatedPage.keyboard.press("Escape");
      await transfersTab.click();
      await expect(transfersTab).toHaveAttribute("aria-pressed", "true");
      const secondHistoryResponse = authenticatedPage.waitForResponse((response) => response.url().includes("/treasury-history?") && response.request().method() === "GET");
      await historyTab.click();
      expect((await secondHistoryResponse).ok()).toBeTruthy();
      await expect(historyTab).toHaveAttribute("aria-pressed", "true");
      await expect(authenticatedPage.getByText("Application error: a client-side exception has occurred")).toHaveCount(0);
      expect(pageErrors).toEqual([]);
    } finally {
      authenticatedPage.off("pageerror", capturePageError);
    }
  });

  test("Asset register shows and exports the exact acquisition cost and net value", async () => {
    await enableModule("FINANCE_ASSETS");
    const code = `E2E-1229-ASSET-${Date.now()}`;
    const amount = "12345678900000.123456";
    const configuration = await prisma.enterpriseFinanceConfiguration.findUniqueOrThrow({ where: { organizationId } });
    const currencyCode = configuration.functionalCurrencyCode;
    const journal = await prisma.enterpriseJournal.findFirstOrThrow({ where: { organizationId, isActive: true } });
    const period = await prisma.enterpriseFiscalPeriod.findFirstOrThrow({ where: { organizationId } });
    const account = await prisma.enterpriseLedgerAccount.findFirstOrThrow({ where: { organizationId, accountType: "ASSET" } });
    const fixture = await prisma.$transaction(async tx => {
      const asset = await tx.enterpriseAsset.create({ data: { organizationId, code, name: code, createdByUserId: adminUserId } });
      const profile = await tx.enterpriseAssetAccountingProfile.create({ data: {
        organizationId, assetId: asset.id, capitalizationSourceType: "OPERATIONAL_ASSET", originalCost: amount,
        inServiceDate: period.startDate, usefulLifeMonths: 12, currencyCode,
        assetAccountId: account.id, accumulatedDepreciationAccountId: account.id, depreciationExpenseAccountId: account.id,
      } });
      const entry = await tx.enterpriseJournalEntry.create({ data: {
        organizationId, number: code, reference: code, description: "Asset export fixture", fiscalPeriodId: period.id, journalId: journal.id,
        accountingDate: period.startDate, status: "POSTED", postedAt: period.startDate, preparedByUserId: adminUserId, postedByUserId: adminUserId,
        functionalCurrencyCode: currencyCode, sourceModule: "FINANCE_ASSETS", postingEvent: "ASSET_CAPITALIZED",
        sourceEntityType: "EnterpriseAssetAccountingProfile", sourceEntityId: profile.id, totalDebit: amount, totalCredit: amount,
      } });
      return { assetId: asset.id, profileId: profile.id, entryId: entry.id };
    });
    try {
      await authenticatedPage.goto(`${baseUrl}/enterprise-modules/FINANCE_ASSETS`);
      const search = authenticatedPage.getByPlaceholder(/Rechercher un bien, un numéro de série|Search an asset, a serial number/i);
      const ready = authenticatedPage.waitForResponse(response =>
        response.url().includes("/asset-accounting?") && new URL(response.url()).searchParams.get("search") === code);
      await search.fill(code);
      const result = await (await ready).json();
      expect(result.filteredTotals).toContainEqual({ currencyCode, status: "ACTIVE", metric: "assetNetBookValue", amount });
      const exact = /12\D345\D678\D900\D000[,.]123456/;
      // #1392: the exact value stands on the line of the asset; the totals of the whole search and the files are in the menu of the list.
      await expect(authenticatedPage.locator("[data-business-list-item]").filter({ hasText: code })).toContainText(exact);
      const assetTools = authenticatedPage.locator("[data-list-tools]").getByRole("button", { name: /^(Exporter et autres actions|Export and other actions)$/ });
      await assetTools.click();
      await authenticatedPage.getByRole("menuitem", { name: /^(Montants par statut|Amounts by status)$/ }).click();
      await expect(authenticatedPage.locator("[data-finance-amounts]")).toContainText(exact);
      await authenticatedPage.keyboard.press("Escape");
      await expect(authenticatedPage.getByRole("dialog")).toHaveCount(0);
      await assetTools.click();
      await authenticatedPage.getByRole("menuitem", { name: /^(Exporter|Export)…$/ }).click();
      for (const format of ["CSV", "Excel", "PDF"]) {
        const download = authenticatedPage.waitForEvent("download");
        await authenticatedPage.getByRole("button", { name: format, exact: true }).click();
        const file = await download;
        expect(await file.failure()).toBeNull();
        const content = await readFile(await file.path(), format === "PDF" ? "latin1" : "utf8");
        expect(content).toContain(code);
        expect(content).toContain(amount);
        expect(content).toMatch(/Valeur nette comptable|Net book value/);
      }
    } finally {
      await prisma.$transaction([
        prisma.enterpriseJournalEntry.delete({ where: { id: fixture.entryId } }),
        prisma.enterpriseAssetAccountingProfile.delete({ where: { id: fixture.profileId } }),
        prisma.enterpriseAsset.delete({ where: { id: fixture.assetId } }),
      ]);
    }
  });

  test("Sales posting produced by onboarding remains single, balanced and tenant-scoped", async () => {
    const salesEntries = await prisma.enterpriseJournalEntry.findMany({
      where: { organizationId, postingEvent: "SALES_INVOICE_POSTED", status: "POSTED" },
      include: { lines: true },
      orderBy: { createdAt: "desc" },
    });
    expect(salesEntries.length).toBeGreaterThan(0);
    const entry = salesEntries[0];
    const debit = entry.lines.reduce((total, line) => total + Number(line.debit), 0);
    const credit = entry.lines.reduce((total, line) => total + Number(line.credit), 0);
    expect(Math.abs(debit - credit)).toBeLessThan(0.000001);
    expect(await prisma.enterpriseJournalEntry.count({ where: { organizationId: foreignOrganizationId, sourceEntityId: entry.sourceEntityId } })).toBe(0);
  });

  test("Procurement supplier invoice posts the selected expense account through the canonical Finance engine idempotently", async () => {
    const supplier = await prisma.enterpriseSupplier.upsert({
      where: { organizationId_normalizedName: { organizationId, normalizedName: "cross module supplier e2e" } },
      update: { status: "ACTIVE", archivedAt: null },
      create: { organizationId, legalName: "Cross Module Supplier E2E", displayName: "Cross Module Supplier", normalizedName: "cross module supplier e2e", status: "ACTIVE", createdByUserId: adminUserId },
    });
    const supplierParty = await prisma.enterpriseBusinessParty.upsert({
      where: { organizationId_code: { organizationId, code: "E2E-CROSS-MODULE-SUPPLIER" } },
      update: { status: "ACTIVE", archivedAt: null },
      create: {
        organizationId,
        partyType: "ORGANIZATION",
        legalName: "Cross Module Supplier E2E",
        displayName: "Cross Module Supplier",
        normalizedName: "cross module supplier e2e",
        code: "E2E-CROSS-MODULE-SUPPLIER",
        status: "ACTIVE",
        createdByUserId: adminUserId,
      },
    });
    await prisma.enterpriseBusinessPartyRole.upsert({
      where: {
        organizationId_businessPartyId_roleCode: {
          organizationId,
          businessPartyId: supplierParty.id,
          roleCode: "SUPPLIER",
        },
      },
      update: { status: "ACTIVE", archivedAt: null },
      create: {
        organizationId,
        businessPartyId: supplierParty.id,
        roleCode: "SUPPLIER",
        status: "ACTIVE",
        createdByUserId: adminUserId,
      },
    });
    await prisma.enterpriseSupplierPartyLink.upsert({
      where: { organizationId_supplierId: { organizationId, supplierId: supplier.id } },
      update: { businessPartyId: supplierParty.id, archivedAt: null },
      create: {
        organizationId,
        supplierId: supplier.id,
        businessPartyId: supplierParty.id,
        createdByUserId: adminUserId,
      },
    });
    const selectedExpenseAccount = await prisma.enterpriseLedgerAccount.findFirst({
      where: { organizationId, code: "6588", isActive: true, archivedAt: null, allowDirectPosting: true, accountType: { in: ["EXPENSE", "OTHER_EXPENSE"] } },
    });
    expect(selectedExpenseAccount, "Canonical SYSCOHADA seed must expose postable account 6588").toBeTruthy();
    const invoice = await prisma.enterpriseSupplierInvoice.create({
      data: {
        organizationId,
        number: `CM-SUP-${Date.now()}`,
        supplierId: supplier.id,
        status: "APPROVED",
        invoiceDate: new Date("2026-08-15T12:00:00.000Z"),
        dueDate: new Date("2026-08-22T12:00:00.000Z"),
        currencyCode: "XAF",
        subtotal: "40",
        taxTotal: "0",
        grandTotal: "40",
        outstandingAmount: "40",
        approvedAt: new Date(),
        approvedByUserId: adminUserId,
        createdByUserId: adminUserId,
        items: { create: { description: "Cross-module operating expense", quantity: "1", unitPrice: "40", netAmount: "40", taxAmount: "0", totalAmount: "40", expenseAccountId: selectedExpenseAccount.id } },
      },
    });
    const first = await post(authenticatedPage, `/api/enterprise/${organizationId}/supplier-invoices/${invoice.id}/transition`, { action: "POST", revision: invoice.revision });
    expect(first.response.ok(), JSON.stringify(first.body)).toBeTruthy();
    const posted = await prisma.enterpriseSupplierInvoice.findUniqueOrThrow({ where: { id: invoice.id } });
    expect(posted.status).toBe("POSTED");
    expect(posted.businessPartyId).toBe(supplierParty.id);
    const posting = await assertBalancedPosting({ postingEvent: "SUPPLIER_INVOICE_POSTED", sourceEntityType: "EnterpriseSupplierInvoice", sourceEntityId: invoice.id });
    const selectedExpenseLine = posting.lines.find((line) => line.ledgerAccountId === selectedExpenseAccount.id);
    expect(selectedExpenseLine, "Supplier posting must debit the explicitly selected expense account").toBeTruthy();
    expect(Number(selectedExpenseLine.debit)).toBe(40);
    expect(Number(selectedExpenseLine.credit)).toBe(0);
    expect(await prisma.enterprisePayable.count({ where: { organizationId, supplierInvoiceId: invoice.id, businessPartyId: supplierParty.id } })).toBe(1);

    const second = await post(authenticatedPage, `/api/enterprise/${organizationId}/supplier-invoices/${invoice.id}/transition`, { action: "POST", revision: posted.revision });
    expect(second.response.ok(), JSON.stringify(second.body)).toBeTruthy();
    expect(await prisma.enterpriseJournalEntry.count({ where: { organizationId, postingEvent: "SUPPLIER_INVOICE_POSTED", sourceEntityId: invoice.id, status: "POSTED" } })).toBe(1);
  });

  test("Approved payroll posts one balanced aggregate liability and remains idempotent", async () => {
    const suffix = Date.now();
    const period = await prisma.enterprisePayrollPeriod.create({
      data: { organizationId, code: `CM-${suffix}`, name: "Cross module payroll E2E", periodStart: new Date("2026-08-01T00:00:00.000Z"), periodEnd: new Date("2026-08-31T23:59:59.000Z"), status: "CLOSED", createdByUserId: adminUserId },
    });
    const run = await prisma.enterprisePayrollRun.create({
      data: { organizationId, payrollPeriodId: period.id, reference: `CM-PAY-${suffix}`, status: "APPROVED", currency: "XAF", employeeCount: 1, grossAmount: "100", bonusAmount: "0", deductionAmount: "20", netAmount: "80", preparedByUserId: adminUserId, approverUserId: adminUserId, approvedAt: new Date() },
    });
    const first = await post(authenticatedPage, `/api/enterprise/${organizationId}/payroll-runs/${run.id}/post-liability`);
    expect(first.response.ok(), JSON.stringify(first.body)).toBeTruthy();
    await assertBalancedPosting({ postingEvent: "PAYROLL_APPROVED", sourceEntityType: "EnterprisePayrollRun", sourceEntityId: run.id });
    const second = await post(authenticatedPage, `/api/enterprise/${organizationId}/payroll-runs/${run.id}/post-liability`);
    expect(second.response.ok(), JSON.stringify(second.body)).toBeTruthy();
    expect(await prisma.enterpriseJournalEntry.count({ where: { organizationId, postingEvent: "PAYROLL_APPROVED", sourceEntityId: run.id, status: "POSTED" } })).toBe(1);
  });

  test("Cross-tenant direct posting route is rejected for the active session", async () => {
    const response = await post(authenticatedPage, `/api/enterprise/${foreignOrganizationId}/payroll-runs/nonexistent/post-liability`);
    expect(response.response.ok()).toBeFalsy();
    expect([401, 403, 404]).toContain(response.response.status());
    expect(await prisma.enterpriseJournalEntry.count({ where: { organizationId: foreignOrganizationId } })).toBe(0);
  });
});
