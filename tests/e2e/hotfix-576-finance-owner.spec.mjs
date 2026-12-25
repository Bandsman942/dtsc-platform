import { expect, test } from "./support/test.mjs";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const baseUrl = process.env.E2E_BASE_URL || "http://127.0.0.1:3000";
const organizationId = process.env.E2E_ORGANIZATION_ID || "e2e-erp-professional-org";
const adminEmail = process.env.E2E_ADMIN_EMAIL || "erp-admin@example.test";
const adminPassword = process.env.E2E_ADMIN_PASSWORD || "E2eAdmin2026!";
const userEmail = process.env.E2E_USER_EMAIL || "erp-user@example.test";
const suffix = Date.now();

const ids = {
  customer: `e2e-576-customer-${suffix}`,
  supplierParty: `e2e-576-supplier-party-${suffix}`,
  supplier: `e2e-576-supplier-${suffix}`,
  supplierLink: `e2e-576-supplier-link-${suffix}`,
  salesInvoice: `e2e-576-sales-invoice-${suffix}`,
  receivable: `e2e-576-receivable-${suffix}`,
  supplierInvoice: `e2e-576-supplier-invoice-${suffix}`,
  payable: `e2e-576-payable-${suffix}`,
  pendingSupplierInvoice: `e2e-576-pending-supplier-invoice-${suffix}`,
  pendingSupplierApproval: `e2e-576-pending-supplier-approval-${suffix}`,
  payment: `e2e-576-payment-${suffix}`,
};

const labels = {
  customer: `Client OWNER E2E 576 ${suffix}`,
  supplier: `Fournisseur OWNER E2E 576 ${suffix}`,
  salesInvoice: `INV-E2E-576-${suffix}`,
  supplierInvoice: `SUPINV-E2E-576-${suffix}`,
  pendingSupplierInvoice: `SUPINV-E2E-576-PENDING-${suffix}`,
  payment: `PAY-E2E-576-${suffix}`,
};

let adminUserId = "";
let regularUserId = "";

async function enableModule(moduleCode, sortOrder) {
  await prisma.enterpriseModule.upsert({
    where: { organizationId_moduleCode: { organizationId, moduleCode } },
    update: { isEnabled: true, requiresPlanLevel: "BUSINESS" },
    create: {
      organizationId,
      moduleCode,
      labelFr: moduleCode,
      labelEn: moduleCode,
      moduleCategory: "E2E",
      isEnabled: true,
      isCore: moduleCode === "FINANCE_OVERVIEW",
      requiresPlanLevel: "BUSINESS",
      sortOrder,
    },
  });
}

async function signIn(page, next) {
  const response = await page.context().request.post(`${baseUrl}/api/auth/sign-in`, {
    data: { email: adminEmail, password: adminPassword, organizationId, next },
    headers: { origin: baseUrl, referer: `${baseUrl}/auth/sign-in` },
  });
  expect(response.ok(), await response.text()).toBeTruthy();
}

async function assertHealthyMobilePage(page, pageErrors) {
  await expect(page.getByText("Application error: a client-side exception has occurred")).toHaveCount(0);
  expect(pageErrors).toEqual([]);
  const viewport = await page.evaluate(() => ({
    clientWidth: document.documentElement.clientWidth,
    scrollWidth: document.documentElement.scrollWidth,
  }));
  expect(
    viewport.scrollWidth - viewport.clientWidth,
    `Débordement horizontal détecté à 390 px: ${JSON.stringify(viewport)}`,
  ).toBeLessThanOrEqual(2);
}

async function openAuthenticatedMobilePage(browser, path) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await signIn(page, path);
  return { context, page, pageErrors };
}

function apiResponse(page, pathname, predicate = () => true) {
  return page.waitForResponse((response) => {
    const url = new URL(response.url());
    return url.pathname === pathname && response.request().method() === "GET" && predicate(url);
  });
}

/** #1377: the list is in the page, no card to open first. The view the address asks for is told by its filter. */
async function financeRegister(page, view) {
  const register = page.locator("[data-erp-design2-register]");
  await expect(register).toBeVisible();
  await expect(page.locator("[data-list-tools]").getByRole("button", { name: view }).first()).toBeVisible();
  await expect(page.locator('[data-workspace-section-open="false"]')).toHaveCount(0);
  return register;
}

/** Every filter counts its own list, whatever the open view, and the search finds a person by name. */
async function expectNamedViews(context, path, search, id, expected) {
  const read = async (query) => { const response = await context.request.get(`${baseUrl}/api/enterprise/${organizationId}/${path}?page=1&search=${encodeURIComponent(search)}${query}`); return { status: response.status(), body: await response.json() }; };
  const all = await read("");
  expect(all.status, JSON.stringify(all.body)).toBe(200);
  expect(all.body.items.some((item) => item.id === id), JSON.stringify(all.body)).toBeTruthy();
  expect(all.body.items.every((item) => item.partyName === search), JSON.stringify(all.body)).toBeTruthy();
  expect(all.body.statusTotals).toEqual(expected);
  for (const scope of ["TO_DECIDE", "LATE", "UNALLOCATED"].filter((name) => name in expected && !["receivables", "payables"].includes(path))) {
    const view = await read(`&scope=${scope}`);
    expect(view.body.pagination.total, `${path} ${scope}`).toBe(expected[scope]);
    expect(view.body.statusTotals, `${path} ${scope}`).toEqual(expected);
  }
  if (!["receivables", "payables"].includes(path)) expect((await read("&scope=OTHER")).status).toBe(400);
}

async function seedOwnerFinanceFixtures() {
  const admin = await prisma.user.findUnique({ where: { email: adminEmail } });
  const regular = await prisma.user.findUnique({ where: { email: userEmail } });
  if (!admin || !regular) throw new Error("Hotfix #576 OWNER_E2E requires the canonical ERP authenticated seed.");
  adminUserId = admin.id;
  regularUserId = regular.id;

  await enableModule("FINANCE_OVERVIEW", 950);
  await enableModule("FINANCE_RECEIVABLES", 951);
  await enableModule("FINANCE_PAYABLES", 952);
  await enableModule("FINANCE_TREASURY", 953);
  await enableModule("FINANCE_PAYMENTS", 954);

  await prisma.enterpriseBusinessParty.create({
    data: {
      id: ids.customer,
      organizationId,
      partyType: "ORGANIZATION",
      legalName: labels.customer,
      displayName: labels.customer,
      normalizedName: `client owner e2e 576 ${suffix}`,
      code: `E2E-576-C-${suffix}`,
      status: "ACTIVE",
      createdByUserId: admin.id,
      roles: { create: { roleCode: "CUSTOMER", status: "ACTIVE", createdByUserId: admin.id } },
    },
  });

  await prisma.enterpriseBusinessParty.create({
    data: {
      id: ids.supplierParty,
      organizationId,
      partyType: "ORGANIZATION",
      legalName: labels.supplier,
      displayName: labels.supplier,
      normalizedName: `fournisseur owner e2e 576 ${suffix}`,
      code: `E2E-576-S-${suffix}`,
      status: "ACTIVE",
      createdByUserId: admin.id,
      roles: { create: { roleCode: "SUPPLIER", status: "ACTIVE", createdByUserId: admin.id } },
    },
  });

  await prisma.enterpriseSupplier.create({
    data: {
      id: ids.supplier,
      organizationId,
      legalName: labels.supplier,
      displayName: labels.supplier,
      normalizedName: `fournisseur-procurement-owner-e2e-576-${suffix}`,
      status: "ACTIVE",
      createdByUserId: admin.id,
    },
  });

  await prisma.enterpriseSupplierPartyLink.create({
    data: {
      id: ids.supplierLink,
      organizationId,
      supplierId: ids.supplier,
      businessPartyId: ids.supplierParty,
      createdByUserId: admin.id,
    },
  });

  await prisma.enterpriseSalesInvoice.create({
    data: {
      id: ids.salesInvoice,
      organizationId,
      number: labels.salesInvoice,
      businessPartyId: ids.customer,
      status: "ISSUED",
      invoiceDate: new Date("2026-07-01T00:00:00.000Z"),
      dueDate: new Date("2026-07-31T00:00:00.000Z"),
      currencyCode: "USD",
      subtotal: 120,
      grandTotal: 120,
      outstandingAmount: 120,
      issuedAt: new Date("2026-07-01T00:00:00.000Z"),
      createdByUserId: admin.id,
    },
  });

  await prisma.enterpriseReceivable.create({
    data: {
      id: ids.receivable,
      organizationId,
      salesInvoiceId: ids.salesInvoice,
      businessPartyId: ids.customer,
      currencyCode: "USD",
      originalAmount: 120,
      outstandingAmount: 120,
      status: "OPEN",
      dueDate: new Date("2026-07-31T00:00:00.000Z"),
    },
  });

  await prisma.enterpriseSupplierInvoice.create({
    data: {
      id: ids.supplierInvoice,
      organizationId,
      number: labels.supplierInvoice,
      supplierId: ids.supplier,
      businessPartyId: ids.supplierParty,
      status: "POSTED",
      invoiceDate: new Date("2026-07-05T00:00:00.000Z"),
      dueDate: new Date("2026-08-05T00:00:00.000Z"),
      currencyCode: "USD",
      subtotal: 80,
      grandTotal: 80,
      outstandingAmount: 80,
      postedAt: new Date("2026-07-05T00:00:00.000Z"),
      createdByUserId: admin.id,
    },
  });

  await prisma.enterprisePayable.create({
    data: {
      id: ids.payable,
      organizationId,
      supplierInvoiceId: ids.supplierInvoice,
      supplierId: ids.supplier,
      businessPartyId: ids.supplierParty,
      currencyCode: "USD",
      originalAmount: 80,
      outstandingAmount: 80,
      status: "OPEN",
      dueDate: new Date("2026-08-05T00:00:00.000Z"),
    },
  });

  await prisma.enterpriseSupplierInvoice.create({
    data: {
      id: ids.pendingSupplierInvoice,
      organizationId,
      number: labels.pendingSupplierInvoice,
      supplierId: ids.supplier,
      businessPartyId: ids.supplierParty,
      status: "PENDING_REVIEW",
      invoiceDate: new Date("2026-09-01T00:00:00.000Z"),
      dueDate: new Date("2026-09-30T00:00:00.000Z"),
      currencyCode: "USD",
      subtotal: 55,
      grandTotal: 55,
      outstandingAmount: 55,
      createdByUserId: regular.id,
    },
  });

  await prisma.enterpriseApproval.create({
    data: {
      id: ids.pendingSupplierApproval,
      organizationId,
      targetEntityType: "EnterpriseSupplierInvoiceReview",
      targetEntityId: ids.pendingSupplierInvoice,
      requestedByUserId: regular.id,
      approverUserId: admin.id,
      status: "PENDING",
    },
  });

  await prisma.enterprisePayment.create({
    data: {
      id: ids.payment,
      organizationId,
      number: labels.payment,
      direction: "INBOUND",
      paymentType: "CUSTOMER_PAYMENT",
      methodType: "OTHER",
      businessPartyId: ids.customer,
      currencyCode: "USD",
      amount: 45,
      unallocatedAmount: 45,
      paymentDate: new Date("2026-09-02T00:00:00.000Z"),
      reference: `OWNER-E2E-576-${suffix}`,
      status: "CONFIRMED",
      initiatedByUserId: regular.id,
      confirmedByUserId: admin.id,
      confirmedAt: new Date("2026-09-02T00:00:00.000Z"),
    },
  });
}

async function cleanupOwnerFinanceFixtures() {
  await prisma.enterpriseApproval.deleteMany({ where: { organizationId, id: ids.pendingSupplierApproval } }).catch(() => undefined);
  await prisma.enterprisePaymentAllocation.deleteMany({ where: { organizationId, paymentId: ids.payment } }).catch(() => undefined);
  await prisma.enterprisePaymentEvent.deleteMany({ where: { organizationId, paymentId: ids.payment } }).catch(() => undefined);
  await prisma.enterpriseTreasuryTransaction.deleteMany({ where: { organizationId, paymentId: ids.payment } }).catch(() => undefined);
  await prisma.enterprisePayment.deleteMany({ where: { organizationId, id: ids.payment } }).catch(() => undefined);
  await prisma.enterprisePayable.deleteMany({ where: { organizationId, id: ids.payable } }).catch(() => undefined);
  await prisma.enterpriseReceivable.deleteMany({ where: { organizationId, id: ids.receivable } }).catch(() => undefined);
  await prisma.enterpriseSupplierInvoice.deleteMany({ where: { organizationId, id: { in: [ids.pendingSupplierInvoice, ids.supplierInvoice] } } }).catch(() => undefined);
  await prisma.enterpriseSalesInvoice.deleteMany({ where: { organizationId, id: ids.salesInvoice } }).catch(() => undefined);
  await prisma.enterpriseSupplierPartyLink.deleteMany({ where: { organizationId, id: ids.supplierLink } }).catch(() => undefined);
  await prisma.enterpriseSupplier.deleteMany({ where: { organizationId, id: ids.supplier } }).catch(() => undefined);
  await prisma.enterpriseBusinessPartyRole.deleteMany({ where: { organizationId, businessPartyId: { in: [ids.customer, ids.supplierParty] } } }).catch(() => undefined);
  await prisma.enterpriseBusinessParty.deleteMany({ where: { organizationId, id: { in: [ids.customer, ids.supplierParty] } } }).catch(() => undefined);
}

test.describe.serial("Hotfix #576 — OWNER_E2E Finance receivables, payables and payments", () => {
  test.beforeAll(async () => {
    await cleanupOwnerFinanceFixtures();
    await seedOwnerFinanceFixtures();
  });

  test.afterAll(async () => {
    await cleanupOwnerFinanceFixtures();
    await prisma.$disconnect();
  });

  test("FINANCE_RECEIVABLES filters overdue before pagination and resolves a deep-linked invoice", async ({ browser }) => {
    const overduePath = "/enterprise-modules/FINANCE_RECEIVABLES?tab=overdue";
    const { context, page, pageErrors } = await openAuthenticatedMobilePage(browser, overduePath);
    try {
      const overduePromise = apiResponse(
        page,
        `/api/enterprise/${organizationId}/receivables`,
        (url) => url.searchParams.get("overdue") === "true",
      );
      await page.goto(`${baseUrl}${overduePath}`);
      const overdueResponse = await overduePromise;
      expect(overdueResponse.ok(), await overdueResponse.text()).toBeTruthy();
      const overdue = await overdueResponse.json();
      expect(overdue.items.some((item) => item.id === ids.receivable), JSON.stringify(overdue)).toBeTruthy();
      const usdMetric = overdue.metrics?.overdueByCurrency?.find((item) => item.currencyCode === "USD");
      expect(Number(usdMetric?._count?._all || 0)).toBeGreaterThanOrEqual(1);
      await expect(page.getByRole("heading", {
        name: /^(Factures clients|Customer invoices)$/,
        level: 1,
      })).toBeVisible();
      const late = await financeRegister(page, /^(En retard|Overdue)/);
      await expect(late.locator("[data-business-list-item]").filter({ hasText: labels.salesInvoice })).toContainText(labels.customer);
      await assertHealthyMobilePage(page, pageErrors);

      await expectNamedViews(context, "sales-invoices", labels.customer, ids.salesInvoice, { ISSUED: 1, TO_DECIDE: 0, LATE: 1 });
      await expectNamedViews(context, "receivables", labels.customer, ids.receivable, { OPEN: 1, LATE: 1, TO_DUE: 0, D1_30: expect.any(Number), D31_60: expect.any(Number), D61_90: expect.any(Number), D90_PLUS: expect.any(Number) });

      const deepLinkPromise = apiResponse(
        page,
        `/api/enterprise/${organizationId}/sales-invoices`,
        (url) => url.searchParams.get("recordId") === ids.salesInvoice,
      );
      await page.goto(`${baseUrl}/enterprise-modules/FINANCE_RECEIVABLES?invoiceId=${encodeURIComponent(ids.salesInvoice)}`);
      const deepLinkResponse = await deepLinkPromise;
      expect(deepLinkResponse.ok(), await deepLinkResponse.text()).toBeTruthy();
      const deepLink = await deepLinkResponse.json();
      expect(deepLink.items?.[0]?.id).toBe(ids.salesInvoice);
      await expect(page.getByRole("dialog", { name: labels.salesInvoice, exact: true })).toBeVisible();
      await assertHealthyMobilePage(page, pageErrors);

      // #1377: the links of the other modules and of Validations open the same record; closing it clears the address.
      for (const [address, name] of [[`invoice=${ids.salesInvoice}`, labels.salesInvoice], [`recordId=${ids.salesInvoice}&entityType=EnterpriseSalesInvoice`, labels.salesInvoice], [`recordId=${ids.receivable}&entityType=EnterpriseReceivable`, labels.salesInvoice]]) {
        await page.goto(`${baseUrl}/enterprise-modules/FINANCE_RECEIVABLES?${address}`);
        const record = page.getByRole("dialog", { name, exact: true });
        await expect(record).toContainText(labels.customer);
        await page.keyboard.press("Escape");
        await expect(record).toBeHidden();
        await expect(page).toHaveURL((url) => url.search === "");
      }
    } finally {
      await context.close();
    }
  });

  test("FINANCE_PAYABLES keeps PENDING_REVIEW in the assigned decision queue and filters overdue server-side", async ({ browser }) => {
    const queuePath = "/enterprise-modules/FINANCE_PAYABLES?tab=to-approve";
    const { context, page, pageErrors } = await openAuthenticatedMobilePage(browser, queuePath);
    try {
      const queuePromise = apiResponse(
        page,
        `/api/enterprise/${organizationId}/supplier-invoices`,
        (url) => url.searchParams.get("workflowPending") === "true",
      );
      await page.goto(`${baseUrl}${queuePath}`);
      const queueResponse = await queuePromise;
      expect(queueResponse.ok(), await queueResponse.text()).toBeTruthy();
      const queue = await queueResponse.json();
      const pending = queue.items.find((item) => item.id === ids.pendingSupplierInvoice);
      expect(pending, JSON.stringify(queue)).toBeTruthy();
      expect(pending.status).toBe("PENDING_REVIEW");
      expect(pending.capabilities?.canReview).toBeTruthy();
      const decisionQueue = await financeRegister(page, /(En validation|Pending approval)/);
      const waiting = decisionQueue.locator("[data-business-list-item]").filter({ hasText: labels.pendingSupplierInvoice });
      await expect(waiting).toContainText(labels.supplier);
      await expect(waiting).toContainText(/Votre décision est requise|Your decision is required/);
      await expectNamedViews(context, "supplier-invoices", labels.supplier, ids.pendingSupplierInvoice, { POSTED: 1, PENDING_REVIEW: 1, TO_DECIDE: 1, LATE: 1 });
      await assertHealthyMobilePage(page, pageErrors);

      const overduePromise = apiResponse(
        page,
        `/api/enterprise/${organizationId}/payables`,
        (url) => url.searchParams.get("overdue") === "true",
      );
      await page.goto(`${baseUrl}/enterprise-modules/FINANCE_PAYABLES?tab=overdue`);
      const overdueResponse = await overduePromise;
      expect(overdueResponse.ok(), await overdueResponse.text()).toBeTruthy();
      const overdue = await overdueResponse.json();
      expect(overdue.items.some((item) => item.id === ids.payable), JSON.stringify(overdue)).toBeTruthy();
      const usdMetric = overdue.metrics?.overdueByCurrency?.find((item) => item.currencyCode === "USD");
      expect(Number(usdMetric?._count?._all || 0)).toBeGreaterThanOrEqual(1);
      const late = await financeRegister(page, /^(En retard|Overdue)/);
      await expect(late.locator("[data-business-list-item]").filter({ hasText: labels.supplierInvoice })).toContainText(labels.supplier);
      await assertHealthyMobilePage(page, pageErrors);
    } finally {
      await context.close();
    }
  });

  test("FINANCE_PAYMENTS filters unallocated payments before pagination, preserves currency metrics and resolves references", async ({ browser }) => {
    const unallocatedPath = "/enterprise-modules/FINANCE_PAYMENTS?tab=unallocated";
    const { context, page, pageErrors } = await openAuthenticatedMobilePage(browser, unallocatedPath);
    try {
      const listPromise = apiResponse(
        page,
        `/api/enterprise/${organizationId}/payments`,
        (url) => url.searchParams.get("unallocated") === "true",
      );
      await page.goto(`${baseUrl}${unallocatedPath}`);
      const listResponse = await listPromise;
      expect(listResponse.ok(), await listResponse.text()).toBeTruthy();
      const list = await listResponse.json();
      const payment = list.items.find((item) => item.id === ids.payment);
      expect(payment, JSON.stringify(list)).toBeTruthy();
      expect(Number(payment.unallocatedAmount)).toBe(45);
      const usdMetric = list.metrics?.unallocatedByCurrency?.find((item) => item.currencyCode === "USD");
      expect(Number(usdMetric?._sum?.unallocatedAmount || 0)).toBeGreaterThanOrEqual(45);
      await expect(page.getByRole("heading", {
        name: /^(Paiements|Payments)$/,
        level: 1,
      })).toBeVisible();
      const unallocatedPayments = await financeRegister(page, /^(À affecter|To allocate)/);
      const waiting = unallocatedPayments.locator("[data-business-list-item]").filter({ hasText: labels.payment });
      await expect(waiting).toContainText(labels.customer);
      await expect(waiting).toContainText(/45[,.]00/);
      await expectNamedViews(context, "payments", labels.customer, ids.payment, { CONFIRMED: 1, TO_DECIDE: 0, UNALLOCATED: 1 });
      await assertHealthyMobilePage(page, pageErrors);

      const deepLinkPromise = apiResponse(
        page,
        `/api/enterprise/${organizationId}/payments`,
        (url) => url.searchParams.get("recordId") === ids.payment,
      );
      await page.goto(`${baseUrl}/enterprise-modules/FINANCE_PAYMENTS?paymentId=${encodeURIComponent(ids.payment)}`);
      const deepLinkResponse = await deepLinkPromise;
      expect(deepLinkResponse.ok(), await deepLinkResponse.text()).toBeTruthy();
      const deepLink = await deepLinkResponse.json();
      expect(deepLink.items?.[0]?.id).toBe(ids.payment);
      await expect(page.getByRole("dialog", { name: labels.payment, exact: true })).toBeVisible();

      const supplierLookup = await context.request.get(
        `${baseUrl}/api/enterprise/${organizationId}/finance/reference-options?module=FINANCE_PAYABLES&kind=supplier&search=${encodeURIComponent(labels.supplier)}`,
      );
      expect(supplierLookup.ok(), await supplierLookup.text()).toBeTruthy();
      const lookupBody = await supplierLookup.json();
      const supplier = lookupBody.items?.find((item) => item.id === ids.supplier);
      expect(supplier?.businessPartyId).toBe(ids.supplierParty);
      await assertHealthyMobilePage(page, pageErrors);
    } finally {
      await context.close();
    }
  });

  // #1384: until it is issued or posted, an invoice is corrected by the person who prepared it, on the real database.
  test("A draft or refused invoice is corrected by its author, with the same number and a new approval", async ({ browser }) => {
    const { context, page, pageErrors } = await openAuthenticatedMobilePage(browser, "/enterprise-modules/FINANCE_PAYABLES");
    const api = `${baseUrl}/api/enterprise/${organizationId}`;
    const send = async (method, path, data) => { const response = await context.request[method](`${api}/${path}`, { data, headers: { origin: baseUrl } }); return { status: response.status(), body: await response.json().catch(() => null) }; };
    const customer = `e2e-1384-customer-${suffix}`;
    const expenseId = `e2e-1384-expense-${suffix}`;
    const pharmacyInvoiceId = `e2e-1384-pharmacy-${suffix}`;
    const created = { sales: "", supplier: "" };
    const line = (description, quantity, unitPrice, more = {}) => ({ description, quantity, unitPrice, ...more });
    try {
      await prisma.enterpriseBusinessParty.create({ data: { id: customer, organizationId, partyType: "ORGANIZATION", legalName: customer, displayName: customer, normalizedName: customer, code: customer, status: "ACTIVE", createdByUserId: adminUserId, roles: { create: { roleCode: "CUSTOMER", status: "ACTIVE", createdByUserId: adminUserId } } } });
      const sales = { businessPartyId: customer, invoiceDate: "2026-09-10", dueDate: "2026-10-10", currencyCode: "USD", notes: "Première version", items: [line("Prestation 1384", "2", "50")] };
      const first = await send("post", "sales-invoices", sales);
      expect(first.status, JSON.stringify(first.body)).toBe(201);
      created.sales = first.body.invoice.id;
      const listed = await (await context.request.get(`${api}/sales-invoices?page=1&recordId=${created.sales}&edit=true`)).json();
      expect(listed.items[0].capabilities.canEdit).toBe(true);
      expect(listed.edit.references.customer.id).toBe(customer);

      const corrected = { ...sales, notes: "Seconde version", items: [line("Prestation 1384", "3", "50"), line("Déplacement", "1", "25.5", { discountAmount: "5.5" })] };
      const saved = await send("patch", "sales-invoices", { ...corrected, invoiceId: created.sales, revision: first.body.invoice.revision });
      expect(saved.status, JSON.stringify(saved.body)).toBe(200);
      let row = await prisma.enterpriseSalesInvoice.findUnique({ where: { id: created.sales }, include: { items: true } });
      expect({ number: row.number, status: row.status, revision: row.revision, notes: row.notes, items: row.items.length }).toEqual({ number: first.body.invoice.number, status: "DRAFT", revision: first.body.invoice.revision + 1, notes: "Seconde version", items: 2 });
      expect([Number(row.subtotal), Number(row.discountTotal), Number(row.grandTotal), Number(row.outstandingAmount)]).toEqual([175.5, 5.5, 170, 170]);

      // The version it was read at protects the other person's change.
      const late = await send("patch", "sales-invoices", { ...sales, invoiceId: created.sales, revision: first.body.invoice.revision });
      expect([late.status, late.body.error]).toEqual([409, "SALES_INVOICE_REVISION_CONFLICT"]);
      // Refused, corrected: a draft again, that can be submitted.
      await prisma.enterpriseSalesInvoice.update({ where: { id: created.sales }, data: { status: "REJECTED" } });
      const again = await send("patch", "sales-invoices", { ...corrected, invoiceId: created.sales, revision: row.revision });
      expect(again.status, JSON.stringify(again.body)).toBe(200);
      row = await prisma.enterpriseSalesInvoice.findUnique({ where: { id: created.sales } });
      expect(row.status).toBe("DRAFT");
      expect(await prisma.enterpriseOperationalEvent.count({ where: { organizationId, entityId: created.sales, eventType: "SALES_INVOICE_UPDATED" } })).toBe(2);
      // Issued: too late. Written by another module: corrected there.
      const issued = await send("patch", "sales-invoices", { ...sales, invoiceId: ids.salesInvoice, revision: 1 });
      expect([issued.status, issued.body.error]).toEqual([409, "INVOICE_NOT_EDITABLE"]);
      await prisma.pharmacyInvoice.create({ data: { id: pharmacyInvoiceId, organizationId, invoiceNumber: pharmacyInvoiceId, invoiceDate: new Date("2026-09-10T00:00:00.000Z"), subtotal: 170, totalAmount: 170, remainingAmount: 170, createdById: adminUserId } });
      await prisma.pharmacyInvoiceExtension.create({ data: { organizationId, pharmacyInvoiceId, salesInvoiceId: created.sales } });
      const managed = await send("patch", "sales-invoices", { ...sales, invoiceId: created.sales, revision: row.revision });
      expect([managed.status, managed.body.error]).toEqual([409, "INVOICE_MANAGED_BY_SOURCE"]);
      expect((await (await context.request.get(`${api}/sales-invoices?page=1&recordId=${created.sales}&edit=true`)).json()).items[0].capabilities.canEdit).toBe(false);

      // A supplier invoice: the expense it holds is freed when it is taken off, and a refusal is no longer a dead end.
      await prisma.enterpriseExpense.create({ data: { id: expenseId, organizationId, reference: expenseId, title: "Dépense 1384", status: "APPROVED", expenseDate: new Date("2026-09-09T00:00:00.000Z"), currency: "USD", amount: 40, requestedByUserId: adminUserId, createdByUserId: adminUserId } });
      const supplier = { supplierId: ids.supplier, businessPartyId: ids.supplierParty, expenseId, invoiceDate: "2026-09-10", currencyCode: "USD", items: [line("Service 1384", "1", "40")] };
      const bill = await send("post", "supplier-invoices", supplier);
      expect(bill.status, JSON.stringify(bill.body)).toBe(201);
      created.supplier = bill.body.invoice.id;
      const kept = await send("patch", "supplier-invoices", { ...supplier, invoiceId: created.supplier, revision: bill.body.invoice.revision });
      expect(kept.status, JSON.stringify(kept.body)).toBe(200);
      expect((await prisma.enterpriseExpense.findUnique({ where: { id: expenseId } })).supplierInvoiceId).toBe(created.supplier);
      await prisma.enterpriseSupplierInvoice.update({ where: { id: created.supplier }, data: { status: "REJECTED" } });

      // The author corrects it from the record itself.
      await page.goto(`${baseUrl}/enterprise-modules/FINANCE_PAYABLES?invoice=${encodeURIComponent(created.supplier)}`);
      const record = page.getByRole("dialog", { name: bill.body.invoice.number, exact: true });
      await record.getByRole("button", { name: /^(Modifier|Edit)$/ }).click();
      const form = page.getByRole("dialog", { name: /Modifier la facture fournisseur|Edit supplier invoice/ });
      await expect(form.locator('select[name="supplierId"]')).toHaveValue(ids.supplier);
      await expect(form.locator('select[name="expenseId"]')).toHaveValue(expenseId);
      await form.locator("[data-invoice-line] input[type=number]").nth(1).fill("42.5");
      const patchPromise = page.waitForResponse((response) => response.url().endsWith("/supplier-invoices") && response.request().method() === "PATCH");
      await form.getByRole("button", { name: /Enregistrer les modifications|Save changes/ }).click();
      const patched = await patchPromise;
      expect(patched.ok(), await patched.text()).toBeTruthy();
      await expect(page.getByRole("dialog", { name: bill.body.invoice.number, exact: true }).getByRole("button", { name: /^(Soumettre|Submit)$/ })).toBeVisible();
      const corrected2 = await prisma.enterpriseSupplierInvoice.findUnique({ where: { id: created.supplier } });
      expect([corrected2.status, Number(corrected2.grandTotal), corrected2.number]).toEqual(["DRAFT", 42.5, bill.body.invoice.number]);
      const withoutExpense = { ...supplier, expenseId: undefined };
      const freed = await send("patch", "supplier-invoices", { ...withoutExpense, invoiceId: created.supplier, revision: corrected2.revision });
      expect(freed.status, JSON.stringify(freed.body)).toBe(200);
      expect(await prisma.enterpriseExpense.findUnique({ where: { id: expenseId }, select: { supplierInvoiceId: true, accountingTreatment: true } })).toEqual({ supplierInvoiceId: null, accountingTreatment: "UNCLASSIFIED" });
      // #1389: a mistake is cancelled from the record, with its reason, and the expense it held can be used again.
      const beforeCancel = await prisma.enterpriseSupplierInvoice.findUnique({ where: { id: created.supplier } });
      const held = await send("patch", "supplier-invoices", { ...supplier, invoiceId: created.supplier, revision: beforeCancel.revision });
      expect(held.status, JSON.stringify(held.body)).toBe(200);
      await prisma.enterpriseSupplierInvoice.update({ where: { id: created.supplier }, data: { status: "REJECTED" } });
      await page.goto(`${baseUrl}/enterprise-modules/FINANCE_PAYABLES?invoice=${encodeURIComponent(created.supplier)}`);
      const refusedBill = page.getByRole("dialog", { name: bill.body.invoice.number, exact: true });
      await expect(refusedBill).toBeVisible();
      const cancelButton = refusedBill.getByRole("button", { name: /^(Annuler la facture|Cancel the invoice)$/ });
      const recordMenu = refusedBill.getByRole("button", { name: /^(Actions sur cette pièce|Actions on this record)$/ });
      await expect(cancelButton.or(recordMenu)).toHaveCount(1);
      if (await cancelButton.count()) await cancelButton.click();
      else { await recordMenu.click(); await page.getByRole("menuitem", { name: /^(Annuler la facture|Cancel the invoice)$/ }).click(); }
      const cancellation = page.getByRole("dialog", { name: /^(Annuler la facture|Cancel the invoice)/ });
      await cancellation.locator('textarea[name="reason"]').fill("Saisie en double");
      const cancelPromise = page.waitForResponse((response) => response.url().endsWith(`/supplier-invoices/${created.supplier}/transition`) && response.request().method() === "POST");
      await cancellation.getByRole("button", { name: /^(Annuler la facture|Cancel the invoice)$/ }).click();
      const cancelled = await cancelPromise;
      expect(cancelled.ok(), await cancelled.text()).toBeTruthy();
      expect((await prisma.enterpriseSupplierInvoice.findUnique({ where: { id: created.supplier } })).status).toBe("CANCELLED");
      expect(await prisma.enterpriseExpense.findUnique({ where: { id: expenseId }, select: { supplierInvoiceId: true, accountingTreatment: true } })).toEqual({ supplierInvoiceId: null, accountingTreatment: "UNCLASSIFIED" });
      // A customer invoice too, unless another module wrote it.
      const transitionSales = async () => send("post", `sales-invoices/${created.sales}/transition`, { action: "CANCEL", revision: (await prisma.enterpriseSalesInvoice.findUnique({ where: { id: created.sales } })).revision, reason: "Saisie en double" });
      const elsewhere = await transitionSales();
      expect([elsewhere.status, elsewhere.body.error]).toEqual([409, "INVOICE_MANAGED_BY_SOURCE"]);
      await prisma.pharmacyInvoiceExtension.deleteMany({ where: { organizationId, salesInvoiceId: created.sales } });
      const own = await transitionSales();
      expect(own.status, JSON.stringify(own.body)).toBe(200);
      expect((await prisma.enterpriseSalesInvoice.findUnique({ where: { id: created.sales } })).status).toBe("CANCELLED");
      const pending = await prisma.enterpriseSupplierInvoice.findUnique({ where: { id: ids.pendingSupplierInvoice } });
      const notMine = await send("post", `supplier-invoices/${ids.pendingSupplierInvoice}/transition`, { action: "CANCEL", revision: pending.revision, reason: "Pas la mienne" });
      expect([notMine.status, notMine.body.error]).toEqual([403, "SUPPLIER_INVOICE_CANCEL_ACTOR_FORBIDDEN"]);
      // Somebody else's invoice stays theirs.
      const other = await send("patch", "supplier-invoices", { ...withoutExpense, invoiceId: ids.pendingSupplierInvoice, revision: 1 });
      expect([other.status, other.body.error]).toEqual([403, "INVOICE_EDIT_AUTHOR_ONLY"]);
      await assertHealthyMobilePage(page, pageErrors);
    } finally {
      await prisma.enterpriseExpense.deleteMany({ where: { organizationId, id: expenseId } }).catch(() => undefined);
      await prisma.enterpriseSupplierInvoice.deleteMany({ where: { organizationId, id: created.supplier } }).catch(() => undefined);
      await prisma.pharmacyInvoiceExtension.deleteMany({ where: { organizationId, salesInvoiceId: created.sales } }).catch(() => undefined);
      await prisma.pharmacyInvoice.deleteMany({ where: { organizationId, id: pharmacyInvoiceId } }).catch(() => undefined);
      await prisma.enterpriseSalesInvoice.deleteMany({ where: { organizationId, id: created.sales } }).catch(() => undefined);
      await prisma.enterpriseBusinessPartyRole.deleteMany({ where: { organizationId, businessPartyId: customer } }).catch(() => undefined);
      await prisma.enterpriseBusinessParty.deleteMany({ where: { organizationId, id: customer } }).catch(() => undefined);
      await context.close();
    }
  });
});
