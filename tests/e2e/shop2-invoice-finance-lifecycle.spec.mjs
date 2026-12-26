import { expect, test } from "./support/test.mjs";
import { pbkdf2Sync, randomBytes } from "node:crypto";
import { Prisma, PrismaClient } from "@prisma/client";
import { workflowTestLoader } from "../../scripts/lib/workflow-test-loader.mjs";

const prisma = new PrismaClient();
const baseUrl = process.env.E2E_BASE_URL || "http://127.0.0.1:3000";
const organizationId = process.env.E2E_ORGANIZATION_ID || "e2e-erp-professional-org";
const ownerEmail = process.env.E2E_ADMIN_EMAIL || "erp-admin@example.test";
const ownerPassword = process.env.E2E_ADMIN_PASSWORD || "E2eAdmin2026!";
const cashierEmail = process.env.E2E_USER_EMAIL || "erp-user@example.test";
const cashierPassword = process.env.E2E_USER_PASSWORD || "E2eUser2026!";
const settlerEmail = "shop2-e2e-finance-settler@example.test";

function testPasswordHash(password) {
  const salt = randomBytes(16).toString("base64url");
  return `pbkdf2:210000:${salt}:${pbkdf2Sync(password, salt, 210000, 32, "sha256").toString("base64url")}`;
}

async function signIn(context, email, password, targetOrganizationId=organizationId) {
  const response = await context.request.post(`${baseUrl}/api/auth/sign-in`, {
    data: { email, password, organizationId:targetOrganizationId, next: "/enterprise-modules/RETAIL_POS" },
    headers: { origin: baseUrl, referer: `${baseUrl}/auth/sign-in` },
  });
  expect(response.status(), `Sign-in ${email}: ${await response.text()}`).toBe(200);
}

// This single long-lived Finance E2E combines historical #1042 and many
// subsequent Retail acceptance scenarios. Real Retail mutation throttles
// (30 requests / 5 min per operator) are production protections, not test
// failures. The CI job provides a disposable localhost-only Redis proxy and
// independently verifies auth / throttling elsewhere.
let disposableRateLimitResets = 0;
async function clearDisposableShop2RateLimits() {
  const token = process.env.CI_REDIS_REST_TOKEN || "";
  if (process.env.CI !== "true" ||
      !/\/dtsc_shop2_behavioral(?:\?|$)/.test(process.env.DATABASE_URL || "") ||
      process.env.UPSTASH_REDIS_REST_URL !== "http://127.0.0.1:8079" ||
      !/^dtsc-ci-\d+-\d+$/.test(token) ||
      ++disposableRateLimitResets > 12) {
    throw new Error("E2E_RATE_LIMIT_RESET_REQUIRES_DISPOSABLE_CI_REDIS");
  }
  // A 429 has already been observed: only the ephemeral CI proxy is cleared.
  // Never bypass the live API guard, use a production Redis credential,
  // or retry a request that succeeded. The original request is still
  // rejected and its idempotency key is preserved for the retry.
  const reset = await fetch("http://127.0.0.1:8079/", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(["FLUSHDB"]),
  });
  if (!reset.ok) throw new Error("E2E_DISPOSABLE_REDIS_RESET_FAILED_" + reset.status);
  console.log("E2E: disposable Shop 2 Redis reset after verified Retail HTTP 429");
}

async function post(context, path, data = {}) {
  const request = () => context.request.post(path, {
    data, headers: { origin: baseUrl, referer: `${baseUrl}/enterprise-modules/RETAIL_POS` },
  });
  let response = await request();
  if (response.status() === 429 && path.startsWith(`/api/enterprise/${organizationId}/retail/`)) {
    const rateLimitBody = await response.json().catch(() => null);
    if (rateLimitBody?.error !== "Too many requests") {
      return { status: 429, body: rateLimitBody };
    }
    await clearDisposableShop2RateLimits();
    response = await request();
  }
  return { status: response.status(), body: await response.json().catch(() => null) };
}

async function ensureStepUp(context, password) {
  const verified = await context.request.get(`${baseUrl}/api/auth/step-up`);
  expect(verified.status()).toBe(200);
  if ((await verified.json()).verified) return;
  const result = await post(context, `${baseUrl}/api/auth/step-up`, { password });
  expect(result.status, JSON.stringify(result.body)).toBe(200);
}

// Historical valuation uses inclusive recognition timestamps (GREATEST of
// document date and committed evidence). Around local midnight, the civil
// accounting date encoded at UTC midnight can coincide for sequential events.
// A single cutoff cannot represent two different balances. Preserve all
// distinct checkpoints, enforce nondecreasing recognition, and at a shared
// instant assert the complete accumulated state, never a fictitious interval.
function historicalCheckpoints(states) {
  const checkpoints=[];
  for (const state of states) {
    const previous=checkpoints.at(-1);
    if(previous) {
      expect(previous[0].getTime(), "Recognition chronology must not reverse").toBeLessThanOrEqual(state[0].getTime());
      if(previous[0].getTime()===state[0].getTime()) {
        checkpoints[checkpoints.length-1]=state;
        continue;
      }
    }
    checkpoints.push(state);
  }
  return checkpoints;
}

async function financeFixture() {
  const owner = await prisma.user.findUniqueOrThrow({ where: { email: ownerEmail } });
  const cashier = await prisma.user.findUniqueOrThrow({ where: { email: cashierEmail } });
  const settler = await prisma.user.upsert({
    where: { email: settlerEmail },
    update: { name: "Retail Finance E2E Settler", passwordHash: testPasswordHash(cashierPassword), role: "CLIENT", status: "ACTIVE" },
    create: { name: "Retail Finance E2E Settler", email: settlerEmail,
      passwordHash: testPasswordHash(cashierPassword), role: "CLIENT", status: "ACTIVE", locale: "fr" },
  });
  const site = await prisma.enterpriseSite.upsert({
    where: { organizationId_code: { organizationId, code: "SHOP2-E2E-SITE-FINANCE" } },
    update: { name: "Shop 2 E2E Finance Store", status: "ACTIVE", archivedAt: null },
    create: { organizationId, code: "SHOP2-E2E-SITE-FINANCE", name: "Shop 2 E2E Finance Store",
      siteType: "STORE", countryCode: "CD", timezone: "Africa/Kinshasa", status: "ACTIVE", createdByUserId: owner.id },
  });
  const warehouse = await prisma.enterpriseWarehouse.upsert({
    where: { organizationId_code: { organizationId, code: "SHOP2-E2E-WH-FINANCE" } },
    update: { siteId: site.id, name: "Shop 2 E2E Finance Warehouse", status: "ACTIVE", archivedAt: null },
    create: { organizationId, siteId: site.id, code: "SHOP2-E2E-WH-FINANCE", name: "Shop 2 E2E Finance Warehouse",
      warehouseType: "STORE", status: "ACTIVE", createdByUserId: owner.id },
  });
  const position = await prisma.enterprisePosition.upsert({
    where: { organizationId_positionCode: { organizationId, positionCode: "SHOP2-E2E-FINANCE-CASHIER" } },
    update: { permissionsJson: ["enterprise.retail.pos.view", "enterprise.retail.pos.create"], isActive: true },
    create: { organizationId, positionCode: "SHOP2-E2E-FINANCE-CASHIER",
      labelFr: "Facturier-caissier de recette", labelEn: "E2E invoicer-cashier",
      permissionsJson: ["enterprise.retail.pos.view", "enterprise.retail.pos.create"], isActive: true },
  });
  await prisma.organizationMember.upsert({
    where: { organizationId_userId: { organizationId, userId: cashier.id } },
    update: { role: "MEMBER", status: "ACTIVE", removedAt: null,
      positionId: position.id, positionCode: position.positionCode },
    create: { organizationId, userId: cashier.id, role: "MEMBER", status: "ACTIVE",
      positionId: position.id, positionCode: position.positionCode, joinedAt: new Date() },
  });
  await prisma.organizationMember.upsert({
    where: { organizationId_userId: { organizationId, userId: settler.id } },
    update: { role: "ADMIN_ENTREPRISE", status: "ACTIVE", removedAt: null },
    create: { organizationId, userId: settler.id, role: "ADMIN_ENTREPRISE", status: "ACTIVE", joinedAt: new Date() },
  });
  await prisma.enterpriseRetailSiteAssignment.upsert({
    where: { organizationId_siteId_userId: { organizationId, siteId: site.id, userId: cashier.id } },
    // Return requests have their own explicit permission; collection alone
    // must never grant a cashier the right to reverse a sale.
    update: { roleCode: "CASHIER", permissionsJson: ["VIEW_SALES", "PREPARE_INVOICE", "COLLECT_PAYMENT", "REQUEST_INVOICE_RETURN"], isActive: true },
    create: { organizationId, siteId: site.id, userId: cashier.id, roleCode: "CASHIER",
      permissionsJson: ["VIEW_SALES", "PREPARE_INVOICE", "COLLECT_PAYMENT", "REQUEST_INVOICE_RETURN"], isActive: true, createdByUserId: owner.id },
  });
  const baseCatalog = await prisma.enterpriseCatalogItem.findFirstOrThrow({
    where: { organizationId, code: "SHOP2-E2E-SKU", status: "ACTIVE" },
  });
  const currencyCode = (await prisma.enterpriseFinanceConfiguration.findUniqueOrThrow({
    where: { organizationId }, select: { functionalCurrencyCode: true },
  })).functionalCurrencyCode;
  const product = await prisma.enterpriseCatalogItem.upsert({
    where: { organizationId_code: { organizationId, code: "SHOP2-E2E-FINANCE-SKU" } },
    update: { status: "ACTIVE", archivedAt: null, currency: currencyCode, trackInventory: true,
      taxable: false, indicativeSalePrice: 20 },
    create: { organizationId, code: "SHOP2-E2E-FINANCE-SKU", sku: "SHOP2-E2E-FINANCE-SKU",
      name: "Shop 2 Finance checkout item", normalizedName: "shop 2 finance checkout item", itemType: "PRODUCT",
      unitOfMeasureId: baseCatalog.unitOfMeasureId, indicativeSalePrice: 20, indicativeCost: 7,
      currency: currencyCode, taxable: false, trackInventory: true, createdByUserId: owner.id },
  });
  const inventory = await prisma.enterpriseInventoryItem.upsert({
    where: { organizationId_catalogItemId: { organizationId, catalogItemId: product.id } },
    update: { status: "ACTIVE", archivedAt: null, allowNegativeStock: false },
    create: { organizationId, catalogItemId: product.id, status: "ACTIVE",
      allowNegativeStock: false, createdByUserId: owner.id },
  });
  const balance = await prisma.enterpriseInventoryBalance.findFirst({
    where: { organizationId, warehouseId: warehouse.id, inventoryItemId: inventory.id,
      storageLocationId: null, stockLotId: null },
  });
  if (balance) await prisma.enterpriseInventoryBalance.update({ where: { id: balance.id },
    data: { quantityOnHand: 5, quantityReserved: 0 } });
  else await prisma.enterpriseInventoryBalance.create({ data: {
    organizationId, warehouseId: warehouse.id, inventoryItemId: inventory.id,
    quantityOnHand: 5, quantityReserved: 0,
  } });
  const stockKey = `shop2-finance-opening:${inventory.id}:${warehouse.id}`;
  const movement = await prisma.enterpriseStockMovement.findFirst({
    where: { organizationId, idempotencyKey: stockKey },
  }) || await prisma.enterpriseStockMovement.create({ data: {
    organizationId, inventoryItemId: inventory.id, warehouseId: warehouse.id,
    movementType: "OPENING_BALANCE", direction: "IN", quantity: 5, balanceAfter: 5,
    idempotencyKey: stockKey, reason: "Independent Finance lifecycle E2E stock", createdByUserId: owner.id,
  } });
  await prisma.enterpriseInventoryCostLayer.upsert({
    where: { organizationId_sourceMovementId: { organizationId, sourceMovementId: movement.id } },
    update: { remainingQuantity: 5, quantity: 5, unitCost: 7, totalCost: 35, currencyCode },
    create: { organizationId, inventoryItemId: inventory.id, warehouseId: warehouse.id,
      sourceMovementId: movement.id, valuationMethod: "WEIGHTED_AVERAGE", quantity: 5,
      remainingQuantity: 5, unitCost: 7, totalCost: 35, currencyCode, effectiveAt: new Date() },
  });
  const bankTemplate = await prisma.enterpriseFinancialAccount.findFirstOrThrow({
    where: { organizationId, code: "SHOP2-E2E-BANK", accountType: "BANK", status: "ACTIVE" },
  });
  const bank = await prisma.enterpriseFinancialAccount.upsert({
    where: { organizationId_code: { organizationId, code: "SHOP2-E2E-FINANCE-BANK" } },
    update: { name: "Shop 2 Finance test bank", accountType: "BANK", siteId: site.id,
      currencyCode, ledgerAccountId: bankTemplate.ledgerAccountId, status: "ACTIVE", archivedAt: null,
      openingBalance: 0, operationalBalance: 0, reconciledBalance: 0, availableBalance: 0 },
    create: { organizationId, code: "SHOP2-E2E-FINANCE-BANK", name: "Shop 2 Finance test bank",
      accountType: "BANK", siteId: site.id, currencyCode, ledgerAccountId: bankTemplate.ledgerAccountId,
      status: "ACTIVE", openingBalance: 0, operationalBalance: 0, reconciledBalance: 0, availableBalance: 0 },
  });
  const bank2 = await prisma.enterpriseFinancialAccount.upsert({
    where: { organizationId_code: { organizationId, code: "SHOP2-E2E-FINANCE-BANK2" } },
    update: { name: "Shop 2 Finance test bank 2", accountType: "BANK", siteId: site.id,
      currencyCode, ledgerAccountId: bankTemplate.ledgerAccountId, status: "ACTIVE", archivedAt: null,
      openingBalance: 0, operationalBalance: 0, reconciledBalance: 0, availableBalance: 0 },
    create: { organizationId, code: "SHOP2-E2E-FINANCE-BANK2", name: "Shop 2 Finance test bank 2",
      accountType: "BANK", siteId: site.id, currencyCode, ledgerAccountId: bankTemplate.ledgerAccountId,
      status: "ACTIVE", openingBalance: 0, operationalBalance: 0, reconciledBalance: 0, availableBalance: 0 },
  });
  return { owner, cashier, settler, site, warehouse, product, inventory, bank, bank2, currencyCode };
}

test("#1042 real Finance settlement and five-actor credit, refund and inventory return", async ({ browser }) => {
  // #1187 adds two independent cancellation flows and the FX invoice journal
  // to the same serializable PostgreSQL scenario. Keep the timeout local.
  test.setTimeout(600_000);
  const before=new Date("2026-11-24T23:59:59.000Z"),same=new Date("2026-11-25T00:00:00.000Z"),after=new Date("2026-11-25T00:00:01.000Z");
  expect(historicalCheckpoints([[before,"10","70"],[same,"10","81.2"],[same,"8","64.96"],[after,"6","48.72"]])).toEqual([[before,"10","70"],[same,"8","64.96"],[after,"6","48.72"]]);
  if (process.env.CI !== "true" || !/\/dtsc_shop2_behavioral(?:\?|$)/.test(process.env.DATABASE_URL || "")) {
    throw new Error("RETAIL_1042_FINANCE_LIFECYCLE_REQUIRES_EPHEMERAL_CI_DATABASE");
  }
  const context = {
    cashier: await browser.newContext({ baseURL: baseUrl }),
    owner: await browser.newContext({ baseURL: baseUrl }),
    settler: await browser.newContext({ baseURL: baseUrl }),
  };
  let originalSettings;
  try {
    const fixture = await financeFixture();
    const config = await prisma.enterpriseRetailConfiguration.findUniqueOrThrow({ where: { organizationId } });
    originalSettings = config.settingsJson;
    await prisma.enterpriseRetailConfiguration.update({ where: { organizationId }, data: {
      settingsJson: { ...(originalSettings && typeof originalSettings === "object" && !Array.isArray(originalSettings) ? originalSettings : {}),
        invoiceCheckoutEnabled: true, siteStaffIsolationEnabled: true }, revision: { increment: 1 },
    } });
    await Promise.all([
      signIn(context.cashier, cashierEmail, cashierPassword),
      signIn(context.owner, ownerEmail, ownerPassword),
      signIn(context.settler, settlerEmail, cashierPassword),
    ]);
    const base = `/api/enterprise/${organizationId}`;
    const create = await post(context.cashier, base + "/retail/invoices", {
      idempotencyKey: `retail-1042-3actors-invoice-${Date.now()}`, siteId: fixture.site.id,
      warehouseId: fixture.warehouse.id, currencyCode: fixture.currencyCode,
      lines: [{ catalogItemId: fixture.product.id, quantity: 1 }],
    });
    expect(create.status, JSON.stringify(create.body)).toBe(201);
    const invoiceId = create.body.invoice.id;
    const submitted = await post(context.cashier, `${base}/retail/invoices/${invoiceId}/transition`, {
      action: "SUBMIT", revision: create.body.invoice.revision, approverUserId: fixture.owner.id,
    });
    expect(submitted.status, JSON.stringify(submitted.body)).toBe(200);
    expect(submitted.body.invoice.status).toBe("PENDING_APPROVAL");
    const approved = await post(context.owner, `${base}/sales-invoices/${invoiceId}/transition`, {
      action: "APPROVE", revision: submitted.body.invoice.revision,
    });
    expect(approved.status, JSON.stringify(approved.body)).toBe(200);
    const issued = await post(context.owner, `${base}/sales-invoices/${invoiceId}/transition`, {
      action: "ISSUE", revision: approved.body.invoice.revision,
    });
    expect(issued.status, JSON.stringify(issued.body)).toBe(200);
    expect(issued.body.invoice.status).toBe("ISSUED");
    const salesEntry = await prisma.enterpriseJournalEntry.findFirstOrThrow({
      where: { organizationId, sourceEntityType: "EnterpriseSalesInvoice", sourceEntityId: invoiceId, status: "POSTED" },
      include: { lines: true },
    });
    expect(salesEntry.lines.length).toBeGreaterThan(0);
    expect(salesEntry.lines.every((line) => line.siteId === fixture.site.id),
      "A Retail sales invoice must carry its store on every posted ledger line").toBe(true);

    const total = new Prisma.Decimal(issued.body.invoice.grandTotal);
    const partial = total.div(2).toDecimalPlaces(2, Prisma.Decimal.ROUND_DOWN);
    expect(partial.greaterThan(0) && partial.lessThan(total)).toBe(true);
    const amounts = [partial, total.minus(partial)];
    for (let index = 0; index < amounts.length; index += 1) {
      const amount = amounts[index];
      const prepared = await post(context.cashier, `${base}/retail/invoices/${invoiceId}/payments`, {
        idempotencyKey: `retail-1042-3actors-payment-${index}-${Date.now()}`,
        financialAccountId: index === 0 ? fixture.bank.id : fixture.bank2.id,
        methodType: "BANK_TRANSFER", amount: amount.toFixed(2),
      });
      expect(prepared.status, JSON.stringify(prepared.body)).toBe(201);
      const paymentId = prepared.body.payment.id;
      const submittedPayment = await post(context.cashier,
        `${base}/retail/invoices/${invoiceId}/payments/${paymentId}/transition`, {
          action: "SUBMIT", revision: prepared.body.payment.revision, approverUserId: fixture.owner.id,
        });
      expect(submittedPayment.status, JSON.stringify(submittedPayment.body)).toBe(200);
      await ensureStepUp(context.owner, ownerPassword);
      const approvedPayment = await post(context.owner, `${base}/payments/${paymentId}/transition`, {
        action: "APPROVE", revision: submittedPayment.body.payment.revision,
      });
      expect(approvedPayment.status, JSON.stringify(approvedPayment.body)).toBe(200);
      await ensureStepUp(context.settler, cashierPassword);
      const confirmed = await post(context.settler, `${base}/payments/${paymentId}/transition`, {
        action: "CONFIRM", revision: approvedPayment.body.payment.revision,
      });
      expect(confirmed.status, JSON.stringify(confirmed.body)).toBe(200);
      // Finance confirmation now allocates the POS invoice inside the same
      // serializable transaction. The legacy manual endpoint is idempotent and
      // must not create a second allocation or treasury movement.
      const canonicalAllocations = await prisma.enterprisePaymentAllocation.findMany({
        where: { organizationId, paymentId },
      });
      expect(canonicalAllocations).toHaveLength(1);
      expect(canonicalAllocations[0].amount.equals(amount)).toBe(true);
      expect(await prisma.enterpriseTreasuryTransaction.count({ where: { organizationId, paymentId } })).toBe(1);
      const allocated = await post(context.cashier,
        `${base}/retail/invoices/${invoiceId}/payments/${paymentId}/allocate`);
      expect(allocated.status, JSON.stringify(allocated.body)).toBe(200);
      expect(allocated.body.idempotent).toBe(true);
      const replay = await post(context.cashier,
        `${base}/retail/invoices/${invoiceId}/payments/${paymentId}/allocate`);
      expect(replay.status, JSON.stringify(replay.body)).toBe(200);
      expect(replay.body.idempotent).toBe(true);
      const invoice = await prisma.enterpriseSalesInvoice.findUniqueOrThrow({ where: { id: invoiceId } });
      const checkout = await prisma.enterpriseRetailInvoiceCheckout.findFirstOrThrow({
        where: { organizationId, salesInvoiceId: invoiceId },
      });
      const movements = await prisma.enterpriseStockMovement.findMany({
        where: { organizationId, sourceEntityType: "EnterpriseSalesInvoice", sourceEntityId: invoiceId,
          movementType: "SALE_FULFILLMENT" },
      });
      if (index === 0) {
        expect(invoice.status).toBe("PARTIALLY_PAID");
        expect(checkout.stockPostedAt).toBeNull();
        expect(movements).toHaveLength(0);
      } else {
        expect(invoice.status).toBe("PAID");
        expect(invoice.outstandingAmount.isZero()).toBe(true);
        expect(checkout.stockPostedAt).not.toBeNull();
        expect(movements).toHaveLength(1);
        expect(new Prisma.Decimal(movements[0].quantity).equals(1)).toBe(true);
        const valuation = await prisma.enterpriseInventoryAccountingEvent.findFirst({
          where: { organizationId, stockMovementId: movements[0].id, status: "POSTED" },
        });
        expect(valuation?.journalEntryId).toBeTruthy();
        const inventoryEntry = await prisma.enterpriseJournalEntry.findUniqueOrThrow({
          where: { id: valuation.journalEntryId }, include: { lines: true },
        });
        expect(inventoryEntry.lines.length).toBeGreaterThan(0);
        expect(inventoryEntry.lines.every((line) => line.siteId === fixture.site.id),
          "Retail COGS and inventory must be posted under the store that owns the stock").toBe(true);
        const balance = await prisma.enterpriseInventoryBalance.findFirstOrThrow({
          where: { organizationId, warehouseId: fixture.warehouse.id, inventoryItemId: fixture.inventory.id,
            storageLocationId: null, stockLotId: null },
        });
        expect(balance.quantityOnHand.equals(4)).toBe(true);
      }
    }

    const readPostedStorePnl = async () => {
      const from = new Date(Date.now() - 86_400_000).toISOString();
      const to = new Date(Date.now() + 86_400_000).toISOString();
      const response = await context.owner.request.get(`${base}/retail/site-overview?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`);
      expect(response.status()).toBe(200);
      const payload = await response.json();
      expect(payload.financeMarginCertified).toBe(false);
      const row = payload.items.find((item) => item.id === fixture.site.id)?.postedLedger
        ?.find((item) => item.currencyCode === fixture.currencyCode);
      expect(row, "The finance store must expose its posted-ledger, provisional P&L rows").toBeTruthy();
      return row;
    };
    const beforeReturnPnl = await readPostedStorePnl();
    expect(new Prisma.Decimal(beforeReturnPnl.revenue).equals(total)).toBe(true);
    expect(new Prisma.Decimal(beforeReturnPnl.costOfSales).equals(7),
      `The store COGS mapping must recognize ledger accounts without a populated subtype: ${JSON.stringify(beforeReturnPnl)}`).toBe(true);

    // A return is not a cashier's automatic reversal: request, physical
    // inspection, independent approval, Finance preparation and settlement
    // are five different real users, all authenticated over HTTP.
    const inspectorEmail = "shop2-e2e-return-inspector@example.test";
    const preparerEmail = "shop2-e2e-return-preparer@example.test";
    const returnSettlerEmail = "shop2-e2e-return-settler@example.test";
    for (const [email, role] of [[inspectorEmail, "Inspector"], [preparerEmail, "Finance Preparer"],
      [returnSettlerEmail, "Refund Settler"]]) {
      const actor = await prisma.user.upsert({
        where: { email },
        update: { name: `Retail E2E ${role}`, passwordHash: testPasswordHash(cashierPassword), role: "CLIENT", status: "ACTIVE" },
        create: { email, name: `Retail E2E ${role}`, passwordHash: testPasswordHash(cashierPassword), role: "CLIENT", status: "ACTIVE", locale: "fr" },
      });
      await prisma.organizationMember.upsert({
        where: { organizationId_userId: { organizationId, userId: actor.id } },
        update: { role: "ADMIN_ENTREPRISE", status: "ACTIVE", removedAt: null },
        create: { organizationId, userId: actor.id, role: "ADMIN_ENTREPRISE", status: "ACTIVE", joinedAt: new Date() },
      });
    }
    context.inspector = await browser.newContext({ baseURL: baseUrl });
    context.preparer = await browser.newContext({ baseURL: baseUrl });
    context.returnSettler = await browser.newContext({ baseURL: baseUrl });
    await Promise.all([
      signIn(context.inspector, inspectorEmail, cashierPassword),
      signIn(context.preparer, preparerEmail, cashierPassword),
      signIn(context.returnSettler, returnSettlerEmail, cashierPassword),
    ]);
    const checkout = await prisma.enterpriseRetailInvoiceCheckout.findFirstOrThrow({
      where: { organizationId, salesInvoiceId: invoiceId },
      include: { lines: true },
    });
    expect(checkout.lines).toHaveLength(1);
    const returnsPath = `${base}/retail/invoices/${invoiceId}/returns`;
    const request = await post(context.cashier, returnsPath, {
      idempotencyKey: `shop2-five-actor-return-${Date.now()}`,
      approverUserId: fixture.owner.id,
      reason: "Customer returned inspected item for refund",
      lines: [{ checkoutLineId: checkout.lines[0].id, quantity: "1", stockDisposition: "RESTOCK" }],
    });
    expect(request.status, JSON.stringify(request.body)).toBe(201);
    const returnId = request.body.request.id;
    const returnPath = `${returnsPath}/${returnId}`;
    const initialReturnStock = await prisma.enterpriseInventoryBalance.findFirstOrThrow({
      where: { organizationId, warehouseId: fixture.warehouse.id, inventoryItemId: fixture.inventory.id,
        storageLocationId: null, stockLotId: null },
    });
    expect(initialReturnStock.quantityOnHand.equals(4)).toBe(true);
    const inspection = await post(context.inspector, `${returnPath}/inspection`, {
      revision: request.body.request.revision, receivedAndInspected: true,
      notes: "Physical goods received and verified with matching serial number",
    });
    expect(inspection.status, JSON.stringify(inspection.body)).toBe(200);
    const decided = await post(context.owner, `${returnPath}/decision`, {
      decision: "APPROVE", revision: inspection.body.request.revision,
    });
    expect(decided.status, JSON.stringify(decided.body)).toBe(200);
    // #1224: this invoice has been PAID by two independent confirmed bank
    // collections above. An APPROVED return must NOT revert it to ISSUED or
    // prematurely mark the credit as POSTED. Status filtering stays exact.
    const paidRegister = await context.owner.request.get(`${baseUrl}${base}/retail/invoices?${new URLSearchParams({
      siteId: fixture.site.id, status: "PAID", q: issued.body.invoice.number,
    })}`);
    expect(paidRegister.status(), await paidRegister.text()).toBe(200);
    const paidRow = (await paidRegister.json()).items.find(entry => entry.invoice.id === invoiceId);
    expect(paidRow?.invoice.status).toBe("PAID");
    expect(paidRow?.returnRequests.some(entry =>
      entry.number === request.body.request.number && entry.status === "APPROVED")).toBe(true);
    const issuedRegister = await context.owner.request.get(`${baseUrl}${base}/retail/invoices?${new URLSearchParams({
      siteId: fixture.site.id, status: "ISSUED", q: issued.body.invoice.number,
    })}`);
    expect(issuedRegister.status(), await issuedRegister.text()).toBe(200);
    expect((await issuedRegister.json()).items.some(entry => entry.invoice.id === invoiceId)).toBe(false);
    const recoveryApproved = await context.owner.request.get(`${baseUrl}${base}/retail/returns/historical?${new URLSearchParams({
      siteId: fixture.site.id, status: "APPROVED", q: issued.body.invoice.number,
    })}`);
    expect(recoveryApproved.status(), await recoveryApproved.text()).toBe(200);
    const approvedRow = (await recoveryApproved.json()).items.find(entry => entry.id === returnId);
    expect(approvedRow).toMatchObject({
      stage: "FINANCE_PREPARATION_REQUIRED", invoiceStatus: "PAID", stockTreatment: "PHYSICAL_RETURN_ON_COMPLETION",
      legacyStandard: true,
    });
    const invalidRecoveryStatus = await context.owner.request.get(`${baseUrl}${base}/retail/returns/historical?status=DELETED`);
    expect(invalidRecoveryStatus.status()).toBe(400);
    const preparedRefund = await post(context.preparer, `${returnPath}/prepare`, {
      revision: decided.body.request.revision,
    });
    expect(preparedRefund.status, JSON.stringify(preparedRefund.body)).toBe(201);
    expect(preparedRefund.body.request.status).toBe("FINANCE_PENDING");
    // #1224: reopening an already-bound Finance case must point to the
    // existing credit/payment documents rather than creating a second note.
    const recoveryFinance = await context.owner.request.get(`${baseUrl}${base}/retail/returns/historical?${new URLSearchParams({
      siteId: fixture.site.id, status: "FINANCE_PENDING", q: request.body.request.number,
    })}`);
    expect(recoveryFinance.status(), await recoveryFinance.text()).toBe(200);
    const financeRow = (await recoveryFinance.json()).items.find(entry => entry.id === returnId);
    expect(financeRow).toMatchObject({ stage: "FINANCE_APPROVAL_REQUIRED", status: "FINANCE_PENDING" });
    expect(financeRow.creditNoteNumber).toBeTruthy();
    const refundId = preparedRefund.body.request.refundPaymentId;
    const creditId = preparedRefund.body.request.salesCreditNoteId;
    const payoutLegs = await prisma.enterpriseRetailInvoiceReturnRefundLeg.findMany({
      where: { organizationId, returnRequestId: returnId }, include: { refundPayment: true },
    });
    expect(payoutLegs).toHaveLength(2);
    expect(new Set(payoutLegs.map((leg) => leg.financialAccountId))).toEqual(new Set([fixture.bank.id, fixture.bank2.id]));
    expect(payoutLegs.reduce((total, leg) => total.plus(leg.amount), new Prisma.Decimal(0)).equals(total)).toBe(true);
    expect(payoutLegs.some((leg) => leg.refundPaymentId === refundId)).toBe(true);
    const credit = await prisma.enterpriseSalesCreditNote.findUniqueOrThrow({ where: { id: creditId } });
    await ensureStepUp(context.owner, ownerPassword);
    for (const leg of payoutLegs) {
      const approveRefund = await post(context.owner, `${base}/payments/${leg.refundPaymentId}/transition`, {
        action: "APPROVE", revision: leg.refundPayment.revision,
      });
      expect(approveRefund.status, JSON.stringify(approveRefund.body)).toBe(200);
    }
    const approveCredit = await post(context.owner, `${base}/sales-credit-notes/${creditId}/transition`, {
      action: "APPROVE", revision: credit.revision,
    });
    expect(approveCredit.status, JSON.stringify(approveCredit.body)).toBe(200);
    const beforeSettlement = await prisma.enterpriseStockMovement.count({
      where: { organizationId, sourceEntityType: "EnterpriseRetailInvoiceReturnRequest",
        sourceEntityId: returnId, movementType: "RETURN_IN" },
    });
    expect(beforeSettlement).toBe(0);
    const settlementPayload = {
      revision: preparedRefund.body.request.revision,
      reason: "Returned item verified; refund approved and financial reversal settled",
    };
    const deniedWithoutStepUp = await post(context.returnSettler, `${returnPath}/settle`, settlementPayload);
    expect(deniedWithoutStepUp.status, JSON.stringify(deniedWithoutStepUp.body)).toBe(428);
    expect(deniedWithoutStepUp.body.reasonCode).toBe("STEP_UP_REQUIRED");
    await ensureStepUp(context.returnSettler, cashierPassword);
    const settled = await post(context.returnSettler, `${returnPath}/settle`, settlementPayload);
    expect(settled.status, JSON.stringify(settled.body)).toBe(200);
    expect(settled.body.request.status).toBe("COMPLETED");
    const payoutStatuses = await prisma.enterprisePayment.findMany({
      where: { organizationId, id: { in: payoutLegs.map((leg) => leg.refundPaymentId) } },
      select: { status: true, amount: true, financialAccountId: true },
    });
    expect(payoutStatuses).toHaveLength(2);
    expect(payoutStatuses.every((entry) => entry.status === "CONFIRMED")).toBe(true);
    const replay = await post(context.returnSettler, `${returnPath}/settle`, settlementPayload);
    expect(replay.status, JSON.stringify(replay.body)).toBe(200);
    expect(replay.body.idempotent).toBe(true);
    const returnMovements = await prisma.enterpriseStockMovement.findMany({
      where: { organizationId, sourceEntityType: "EnterpriseRetailInvoiceReturnRequest",
        sourceEntityId: returnId, movementType: "RETURN_IN" },
    });
    expect(returnMovements).toHaveLength(1);
    const returnValuation = await prisma.enterpriseInventoryAccountingEvent.findFirstOrThrow({
      where: { organizationId, stockMovementId: returnMovements[0].id, status: "POSTED" },
    });
    expect(returnValuation.journalEntryId).toBeTruthy();
    const returnEntry = await prisma.enterpriseJournalEntry.findUniqueOrThrow({
      where: { id: returnValuation.journalEntryId }, include: { lines: true },
    });
    expect(returnEntry.lines.length).toBeGreaterThan(0);
    expect(returnEntry.lines.every((line) => line.siteId === fixture.site.id),
      "Return valuation and COGS reversal must preserve the original store").toBe(true);
    const afterReturn = await prisma.enterpriseInventoryBalance.findFirstOrThrow({
      where: { organizationId, warehouseId: fixture.warehouse.id, inventoryItemId: fixture.inventory.id,
        storageLocationId: null, stockLotId: null },
    });
    expect(afterReturn.quantityOnHand.equals(5)).toBe(true);
    const creditedInvoice = await prisma.enterpriseSalesInvoice.findUniqueOrThrow({ where: { id: invoiceId } });
    expect(creditedInvoice.status).toBe("CREDIT_NOTE");
    const afterReturnPnl = await readPostedStorePnl();
    expect(new Prisma.Decimal(afterReturnPnl.revenue).isZero()).toBe(true);
    expect(new Prisma.Decimal(afterReturnPnl.costOfSales).isZero()).toBe(true);
    // #1187: Real PostgreSQL + HTTP acceptance in the same isolated CI DB.
    // These operations test accounting/allocations, not just in-memory Decimal.
    async function exerciseUnfulfilledCredit({ partlyPaid }) {
      const invoiceCreated = await post(context.cashier, base + "/retail/invoices", {
        idempotencyKey: `retail-1187-${partlyPaid ? "part" : "unpaid"}-invoice-${Date.now()}`,
        siteId: fixture.site.id, warehouseId: fixture.warehouse.id,
        currencyCode: fixture.currencyCode,
        lines: [{ catalogItemId: fixture.product.id, quantity: 1 }],
      });
      expect(invoiceCreated.status, JSON.stringify(invoiceCreated.body)).toBe(201);
      const id = invoiceCreated.body.invoice.id;
      const submitted = await post(context.cashier, `${base}/retail/invoices/${id}/transition`, {
        action: "SUBMIT", revision: invoiceCreated.body.invoice.revision, approverUserId: fixture.owner.id,
      });
      expect(submitted.status, JSON.stringify(submitted.body)).toBe(200);
      const approved = await post(context.owner, `${base}/sales-invoices/${id}/transition`, {
        action: "APPROVE", revision: submitted.body.invoice.revision,
      });
      expect(approved.status, JSON.stringify(approved.body)).toBe(200);
      const issued = await post(context.owner, `${base}/sales-invoices/${id}/transition`, {
        action: "ISSUE", revision: approved.body.invoice.revision,
      });
      expect(issued.status, JSON.stringify(issued.body)).toBe(200);
      const grandTotal = new Prisma.Decimal(issued.body.invoice.grandTotal);
      const partialAmount = grandTotal.div(2).toDecimalPlaces(2, Prisma.Decimal.ROUND_DOWN);
      if (partlyPaid) {
        const paymentDraft = await post(context.cashier, `${base}/retail/invoices/${id}/payments`, {
          idempotencyKey: `retail-1187-part-payment-${Date.now()}`,
          financialAccountId: fixture.bank.id, methodType: "BANK_TRANSFER",
          amount: partialAmount.toFixed(2),
        });
        expect(paymentDraft.status, JSON.stringify(paymentDraft.body)).toBe(201);
        const paymentId = paymentDraft.body.payment.id;
        const paymentSubmitted = await post(context.cashier, `${base}/retail/invoices/${id}/payments/${paymentId}/transition`, {
          action: "SUBMIT", revision: paymentDraft.body.payment.revision, approverUserId: fixture.owner.id,
        });
        expect(paymentSubmitted.status, JSON.stringify(paymentSubmitted.body)).toBe(200);
        const paymentApproved = await post(context.owner, `${base}/payments/${paymentId}/transition`, {
          action: "APPROVE", revision: paymentSubmitted.body.payment.revision,
        });
        expect(paymentApproved.status, JSON.stringify(paymentApproved.body)).toBe(200);
        const confirmed = await post(context.settler, `${base}/payments/${paymentId}/transition`, {
          action: "CONFIRM", revision: paymentApproved.body.payment.revision,
        });
        expect(confirmed.status, JSON.stringify(confirmed.body)).toBe(200);
      }
      const invoiceBefore = await prisma.enterpriseSalesInvoice.findUniqueOrThrow({ where: { id } });
      expect(invoiceBefore.status).toBe(partlyPaid ? "PARTIALLY_PAID" : "ISSUED");
      const checkout = await prisma.enterpriseRetailInvoiceCheckout.findFirstOrThrow({
        where: { organizationId, salesInvoiceId: id }, include: { lines: true },
      });
      expect(checkout.stockPostedAt).toBeNull();
      const amountBefore = await prisma.enterpriseInventoryBalance.findFirstOrThrow({
        where: { organizationId, warehouseId: fixture.warehouse.id,
          inventoryItemId: fixture.inventory.id, storageLocationId: null, stockLotId: null },
      });
      const returnPath = `${base}/retail/invoices/${id}/returns`;
      const requested = await post(context.cashier, returnPath, {
        idempotencyKey: `retail-1187-${partlyPaid ? "part" : "zero"}-credit-${Date.now()}`,
        approverUserId: fixture.owner.id,
        reason: "Customer order cancelled before any physical delivery",
        lines: [{ checkoutLineId: checkout.lines[0].id, quantity: "1", stockDisposition: "UNDELIVERED_CREDIT" }],
      });
      expect(requested.status, JSON.stringify(requested.body)).toBe(201);
      const rPath = `${returnPath}/${requested.body.request.id}`;
      const inspected = await post(context.inspector, `${rPath}/inspection`, {
        revision: requested.body.request.revision, receivedAndInspected: true,
        notes: "Independently verified that the merchandise was never delivered to the customer",
      });
      expect(inspected.status, JSON.stringify(inspected.body)).toBe(200);
      const decided = await post(context.owner, `${rPath}/decision`, {
        revision: inspected.body.request.revision, decision: "APPROVE",
      });
      expect(decided.status, JSON.stringify(decided.body)).toBe(200);
      const prepared = await post(context.preparer, `${rPath}/prepare`, {
        revision: decided.body.request.revision, financeApproverUserId: fixture.owner.id,
      });
      expect(prepared.status, JSON.stringify(prepared.body)).toBe(201);
      const req = prepared.body.request;
      expect(req.status).toBe("FINANCE_PENDING");
      expect(new Prisma.Decimal(req.refundAmount).equals(grandTotal)).toBe(true);
      expect(new Prisma.Decimal(req.refundPayoutAmount).equals(partlyPaid ? partialAmount : 0)).toBe(true);
      const legs = await prisma.enterpriseRetailInvoiceReturnRefundLeg.findMany({
        where: { organizationId, returnRequestId: req.id }, include: { refundPayment: true },
      });
      // The canonical return engine creates a separate leg table only when
      // refunding to multiple accounts. A single-account payout is linked by
      // request.refundPaymentId, and a credit-only return has neither.
      expect(legs).toHaveLength(0);
      expect(Boolean(req.refundPaymentId)).toBe(partlyPaid);
      const refundPayment = req.refundPaymentId
        ? await prisma.enterprisePayment.findUniqueOrThrow({ where: { id: req.refundPaymentId } })
        : null;
      const credit = await prisma.enterpriseSalesCreditNote.findUniqueOrThrow({ where: { id: req.salesCreditNoteId } });
      if (refundPayment) {
        const paymentApproval = await post(context.owner, `${base}/payments/${refundPayment.id}/transition`, {
          action: "APPROVE", revision: refundPayment.revision,
        });
        expect(paymentApproval.status, JSON.stringify(paymentApproval.body)).toBe(200);
      }
      const creditApproval = await post(context.owner, `${base}/sales-credit-notes/${credit.id}/transition`, {
        action: "APPROVE", revision: credit.revision,
      });
      expect(creditApproval.status, JSON.stringify(creditApproval.body)).toBe(200);
      const settlementData = { revision: req.revision, reason: "Verified pre-delivery cancellation and canonical credit" };
      const settled = await post(context.returnSettler, `${rPath}/settle`, settlementData);
      expect(settled.status, JSON.stringify(settled.body)).toBe(200);
      expect(settled.body.request.status).toBe("COMPLETED");
      const replay = await post(context.returnSettler, `${rPath}/settle`, settlementData);
      expect(replay.status, JSON.stringify(replay.body)).toBe(200);
      expect(replay.body.idempotent).toBe(true);
      const invoiceAfter = await prisma.enterpriseSalesInvoice.findUniqueOrThrow({ where: { id } });
      expect(invoiceAfter.status).toBe("CREDIT_NOTE");
      expect(invoiceAfter.outstandingAmount.isZero()).toBe(true);
      const entries = await prisma.enterpriseStockMovement.findMany({
        where: { organizationId, sourceEntityType: "EnterpriseRetailInvoiceReturnRequest",
          sourceEntityId: req.id },
      });
      expect(entries).toHaveLength(0);
      expect(await prisma.enterpriseStockMovement.count({
        where: { organizationId, sourceEntityType: "EnterpriseSalesInvoice", sourceEntityId: id,
          movementType: "SALE_FULFILLMENT" },
      })).toBe(0);
      const after = await prisma.enterpriseInventoryBalance.findFirstOrThrow({
        where: { organizationId, warehouseId: fixture.warehouse.id,
          inventoryItemId: fixture.inventory.id, storageLocationId: null, stockLotId: null },
      });
      expect(after.quantityOnHand.equals(amountBefore.quantityOnHand)).toBe(true);
      const refundTransactions = await prisma.enterpriseTreasuryTransaction.findMany({
        where: { organizationId, paymentId: { in: refundPayment ? [refundPayment.id] : [] } },
      });
      expect(refundTransactions).toHaveLength(partlyPaid ? 1 : 0);
      if (partlyPaid) {
        expect(refundTransactions[0].amount.equals(partialAmount)).toBe(true);
        expect(refundPayment?.financialAccountId).toBe(fixture.bank.id);
      }
    }
    await exerciseUnfulfilledCredit({ partlyPaid: false });
    await exerciseUnfulfilledCredit({ partlyPaid: true });
    // #1222 E31/E32/E33: a SELF_ATTESTED return for a posted but UNPAID
    // invoice creates/POSTs exactly one canonical credit note while the
    // source receivable and inventory reservation reconcile atomically.
    const configBeforeExpress = await prisma.enterpriseRetailConfiguration.findUniqueOrThrow({
      where: { organizationId },
    });
    const originalReturnSettings = configBeforeExpress.settingsJson;
    const originalSettingsRecord = originalReturnSettings && typeof originalReturnSettings === "object" &&
      !Array.isArray(originalReturnSettings) ? originalReturnSettings : {};
    const expressPolicy = {
      version: 1, mode: "SIMPLIFIED", allowRequesterInspection: true,
      allowDelegatedSelfApproval: true, autoPostCreditNote: true,
      promptImmediateRefund: true, scope: "ALL_SITES",
      expressRefundLimitAmount: 100, expressRefundLimitCurrency: "USD",
    };
    await prisma.enterpriseRetailConfiguration.update({
      where: { organizationId }, data: {
        settingsJson: { ...originalSettingsRecord, retailInvoiceReturnPolicy: expressPolicy },
      },
    });
    try {
      // E10: a real authenticated HTTP policy update must reject a USD 100.01
      // configuration, without mutating the currently active USD 100 policy.
      await ensureStepUp(context.owner, ownerPassword);
      const policyUrl = `${base}/retail/return-policy`;
      const policyBeforeResponse = await context.owner.request.get(policyUrl);
      expect(policyBeforeResponse.status()).toBe(200);
      const policyBefore = await policyBeforeResponse.json();
      expect(policyBefore.policy.expressRefundLimitAmount).toBe(100);
      const invalidLimitResponse = await context.owner.request.put(policyUrl, {
        data: { revision: policyBefore.revision,
          policy: { ...policyBefore.policy, expressRefundLimitAmount: 100.01 } },
        headers: { origin: baseUrl, referer: `${baseUrl}/enterprise-modules/RETAIL_POS` },
      });
      expect(invalidLimitResponse.status(), await invalidLimitResponse.text()).toBe(400);
      const policyAfterResponse = await context.owner.request.get(policyUrl);
      expect(policyAfterResponse.status()).toBe(200);
      const policyAfter = await policyAfterResponse.json();
      expect(policyAfter.revision).toBe(policyBefore.revision);
      expect(policyAfter.policy.expressRefundLimitAmount).toBe(100);
      // #1224: an owner may now set a REAL cap above 100, denominated
      // in the company's Finance functional currency. Never reinterpret
      // the old 100 USD threshold as 100 CDF.
      const updatedLimitPolicy = {
        ...policyAfter.policy, version: 2,
        expressRefundLimitAmount: "250000.00",
        expressRefundLimitCurrency: policyAfter.functionalCurrencyCode,
      };
      const wrongCurrency = policyAfter.functionalCurrencyCode === "CDF" ? "USD" : "CDF";
      const invalidCurrencyResponse = await context.owner.request.put(policyUrl, {
        data: { revision: policyAfter.revision,
          policy: { ...updatedLimitPolicy, expressRefundLimitCurrency: wrongCurrency } },
        headers: { origin: baseUrl, referer: `${baseUrl}/enterprise-modules/RETAIL_POS` },
      });
      expect(invalidCurrencyResponse.status(), await invalidCurrencyResponse.text()).toBe(409);
      const zeroLimitResponse = await context.owner.request.put(policyUrl, {
        data: { revision: policyAfter.revision,
          policy: { ...updatedLimitPolicy, expressRefundLimitAmount: "0" } },
        headers: { origin: baseUrl, referer: `${baseUrl}/enterprise-modules/RETAIL_POS` },
      });
      expect(zeroLimitResponse.status(), await zeroLimitResponse.text()).toBe(400);
      const savedOwnerCap = await context.owner.request.put(policyUrl, {
        data: { revision: policyAfter.revision, policy: updatedLimitPolicy },
        headers: { origin: baseUrl, referer: `${baseUrl}/enterprise-modules/RETAIL_POS` },
      });
      expect(savedOwnerCap.status(), await savedOwnerCap.text()).toBe(200);
      const readOwnerCap = await context.owner.request.get(policyUrl);
      expect(readOwnerCap.status()).toBe(200);
      const liveOwnerCap = await readOwnerCap.json();
      expect(liveOwnerCap.policy).toMatchObject({
        version: 2, expressRefundLimitAmount: "250000.00",
        expressRefundLimitCurrency: policyAfter.functionalCurrencyCode,
      });
      async function exerciseExpressUnpaidCredit({ quantity }) {
        const invoiceCreated = await post(context.cashier, base + "/retail/invoices", {
          idempotencyKey: `retail-1222-unpaid-${quantity}-${Date.now()}`,
          siteId: fixture.site.id, warehouseId: fixture.warehouse.id,
          currencyCode: fixture.currencyCode,
          lines: [{ catalogItemId: fixture.product.id, quantity: 1 }],
        });
        expect(invoiceCreated.status, JSON.stringify(invoiceCreated.body)).toBe(201);
        const invoiceId = invoiceCreated.body.invoice.id;
        const submitted = await post(context.cashier, `${base}/retail/invoices/${invoiceId}/transition`, {
          action: "SUBMIT", revision: invoiceCreated.body.invoice.revision,
          approverUserId: fixture.owner.id,
        });
        expect(submitted.status, JSON.stringify(submitted.body)).toBe(200);
        const approved = await post(context.owner, `${base}/sales-invoices/${invoiceId}/transition`, {
          action: "APPROVE", revision: submitted.body.invoice.revision,
        });
        expect(approved.status, JSON.stringify(approved.body)).toBe(200);
        const issued = await post(context.owner, `${base}/sales-invoices/${invoiceId}/transition`, {
          action: "ISSUE", revision: approved.body.invoice.revision,
        });
        expect(issued.status, JSON.stringify(issued.body)).toBe(200);
        const before = await prisma.enterpriseSalesInvoice.findUniqueOrThrow({ where: { id: invoiceId } });
        expect(before.status).toBe("ISSUED");
        expect(before.amountPaid.isZero()).toBe(true);
        const checkout = await prisma.enterpriseRetailInvoiceCheckout.findFirstOrThrow({
          where: { organizationId, salesInvoiceId: invoiceId }, include: { lines: true },
        });
        expect(checkout.stockPostedAt).toBeNull();
        const returnsBase = `${base}/retail/invoices/${invoiceId}/returns`;
        const requested = await post(context.owner, returnsBase, {
          idempotencyKey: `retail-1222-return-${quantity}-${Date.now()}`,
          approverUserId: fixture.owner.id,
          reason: "Unpaid customer invoice cancellation with no prior payment",
          lines: [{
            checkoutLineId: checkout.lines[0].id,
            quantity, stockDisposition: "UNDELIVERED_CREDIT",
          }],
        });
        expect(requested.status, JSON.stringify(requested.body)).toBe(201);
        const returnId = requested.body.request.id;
        const frozenNewPolicy = await prisma.enterpriseRetailInvoiceReturnRequest.findFirstOrThrow({
          where: { organizationId, id: returnId }, select: { returnPolicySnapshot: true },
        });
        expect(frozenNewPolicy.returnPolicySnapshot).toMatchObject({
          version: 2, expressRefundLimitAmount: "250000.00",
          expressRefundLimitCurrency: policyAfter.functionalCurrencyCode,
        });
        const path = `${returnsBase}/${returnId}`;
        const inspection = await post(context.owner, path + "/inspection", {
          revision: requested.body.request.revision, receivedAndInspected: true,
          notes: "Owner personally verified the undelivered merchandise on site",
        });
        expect(inspection.status, JSON.stringify(inspection.body)).toBe(200);
        expect(inspection.body.request.inspectionMode).toBe("SELF_ATTESTED");
        const decision = await post(context.owner, path + "/decision", {
          revision: inspection.body.request.revision, decision: "APPROVE",
        });
        expect(decision.status, JSON.stringify(decision.body)).toBe(200);
        expect(decision.body.request.status).toBe("COMPLETED");
        expect(new Prisma.Decimal(decision.body.request.refundPayoutAmount).isZero()).toBe(true);
        expect(decision.body.request.refundPaymentId).toBeNull();
        const creditId = decision.body.request.salesCreditNoteId;
        const [credit, after, receivable, payments, stock, creditHistory] = await Promise.all([
          prisma.enterpriseSalesCreditNote.findUniqueOrThrow({ where: { id: creditId } }),
          prisma.enterpriseSalesInvoice.findUniqueOrThrow({ where: { id: invoiceId } }),
          prisma.enterpriseReceivable.findFirstOrThrow({ where: { organizationId, salesInvoiceId: invoiceId } }),
          prisma.enterprisePayment.count({ where: { organizationId, reference: decision.body.request.number, paymentType: "REFUND" } }),
          prisma.enterpriseStockMovement.count({ where: { organizationId, sourceEntityType: "EnterpriseRetailInvoiceReturnRequest", sourceEntityId: returnId } }),
          prisma.enterpriseSalesCreditNote.count({ where: { organizationId, salesInvoiceId: invoiceId, status: "POSTED" } }),
        ]);
        const expectedCredit = new Prisma.Decimal(requested.body.request.refundAmount);
        expect(credit.status).toBe("POSTED");
        expect(credit.grandTotal.equals(expectedCredit)).toBe(true);
        expect(payments).toBe(0);
        expect(stock).toBe(0);
        expect(creditHistory).toBe(1);
        expect(receivable.outstandingAmount.equals(before.outstandingAmount.minus(credit.grandTotal))).toBe(true);
        expect(after.outstandingAmount.equals(receivable.outstandingAmount)).toBe(true);
        expect(after.status).toBe(quantity === "1" ? "CREDIT_NOTE" : "ISSUED");
        const replay = await post(context.owner, path + "/decision", {
          revision: inspection.body.request.revision, decision: "APPROVE",
        });
        expect(replay.status).toBe(409);
        expect(await prisma.enterpriseSalesCreditNote.count({
          where: { organizationId, salesInvoiceId: invoiceId, status: "POSTED" },
        })).toBe(1);
        const financeList = await context.owner.request.get(`${base}/sales-credit-notes?recordId=${creditId}`);
        expect(financeList.status()).toBe(200);
        const financePayload = await financeList.json();
        expect(financePayload.items[0].retailOrigin.returnRequestId).toBe(returnId);
        expect(financePayload.items[0].capabilities.canPost).toBe(false);
      }
      await exerciseExpressUnpaidCredit({ quantity: "1" });
      await exerciseExpressUnpaidCredit({ quantity: "0.5" });
      // Use a recent explicit USD quote for the policy cap even when the
      // test tenant's functional currency is CDF. Remove it afterward so
      // unrelated FX scenarios keep their own immutable quote evidence.
      const capRate = fixture.currencyCode === "USD" ? null :
        await prisma.enterpriseExchangeRate.create({ data: {
          organizationId, sourceCurrencyCode: fixture.currencyCode,
          targetCurrencyCode: "USD", rate: new Prisma.Decimal("0.001"),
          rateDate: new Date(), source: "RETAIL_1222_EXPRESS_LIMIT_E2E",
          status: "ACTIVE", createdByUserId: fixture.owner.id,
        } });
      // E08/E09/E16/E22: partial payment -> approved credit immediately,
      // but an external bank payout is retained as REFUND_PENDING (not paid).
      // The original bank collection is first confirmed by independent actors.
      const issuedPartlyPaid = await post(context.cashier, base + "/retail/invoices", {
        idempotencyKey: `retail-1222-deferred-invoice-${Date.now()}`,
        siteId: fixture.site.id, warehouseId: fixture.warehouse.id,
        currencyCode: fixture.currencyCode,
        lines: [{ catalogItemId: fixture.product.id, quantity: 1 }],
      });
      expect(issuedPartlyPaid.status, JSON.stringify(issuedPartlyPaid.body)).toBe(201);
      const deferredInvoiceId = issuedPartlyPaid.body.invoice.id;
      const ds = await post(context.cashier, `${base}/retail/invoices/${deferredInvoiceId}/transition`, {
        action: "SUBMIT", revision: issuedPartlyPaid.body.invoice.revision, approverUserId: fixture.owner.id,
      });
      expect(ds.status, JSON.stringify(ds.body)).toBe(200);
      const da = await post(context.owner, `${base}/sales-invoices/${deferredInvoiceId}/transition`, {
        action: "APPROVE", revision: ds.body.invoice.revision,
      });
      expect(da.status, JSON.stringify(da.body)).toBe(200);
      const di = await post(context.owner, `${base}/sales-invoices/${deferredInvoiceId}/transition`, {
        action: "ISSUE", revision: da.body.invoice.revision,
      });
      expect(di.status, JSON.stringify(di.body)).toBe(200);
      const halfPaid = new Prisma.Decimal(di.body.invoice.grandTotal).div(2).toDecimalPlaces(2, Prisma.Decimal.ROUND_DOWN);
      const dp = await post(context.cashier, `${base}/retail/invoices/${deferredInvoiceId}/payments`, {
        idempotencyKey: `retail-1222-deferred-payment-${Date.now()}`,
        financialAccountId: fixture.bank.id, methodType: "BANK_TRANSFER", amount: halfPaid.toFixed(2),
      });
      expect(dp.status, JSON.stringify(dp.body)).toBe(201);
      const dps = await post(context.cashier, `${base}/retail/invoices/${deferredInvoiceId}/payments/${dp.body.payment.id}/transition`, {
        action: "SUBMIT", revision: dp.body.payment.revision, approverUserId: fixture.owner.id,
      });
      expect(dps.status, JSON.stringify(dps.body)).toBe(200);
      const dpa = await post(context.owner, `${base}/payments/${dp.body.payment.id}/transition`, {
        action: "APPROVE", revision: dps.body.payment.revision,
      });
      expect(dpa.status, JSON.stringify(dpa.body)).toBe(200);
      const dpc = await post(context.settler, `${base}/payments/${dp.body.payment.id}/transition`, {
        action: "CONFIRM", revision: dpa.body.payment.revision,
      });
      expect(dpc.status, JSON.stringify(dpc.body)).toBe(200);
      const checkoutDeferred = await prisma.enterpriseRetailInvoiceCheckout.findFirstOrThrow({
        where: { organizationId, salesInvoiceId: deferredInvoiceId }, include: { lines: true },
      });
      expect(checkoutDeferred.stockPostedAt).toBeNull();
      const deferredBase = `${base}/retail/invoices/${deferredInvoiceId}/returns`;
      const deferredRequest = await post(context.owner, deferredBase, {
        idempotencyKey: `retail-1222-deferred-return-${Date.now()}`,
        approverUserId: fixture.owner.id,
        reason: "Partly collected customer order cancelled before delivery",
        lines: [{ checkoutLineId: checkoutDeferred.lines[0].id, quantity: "1",
          stockDisposition: "UNDELIVERED_CREDIT" }],
      });
      expect(deferredRequest.status, JSON.stringify(deferredRequest.body)).toBe(201);
      const deferredPath = `${deferredBase}/${deferredRequest.body.request.id}`;
      const deferredInspection = await post(context.owner, `${deferredPath}/inspection`, {
        revision: deferredRequest.body.request.revision, receivedAndInspected: true,
        notes: "Owner personally attests that the merchandise was never handed over",
      });
      expect(deferredInspection.status, JSON.stringify(deferredInspection.body)).toBe(200);
      await ensureStepUp(context.owner, ownerPassword);
      const deferredDecision = await post(context.owner, `${deferredPath}/decision`, {
        revision: deferredInspection.body.request.revision,
        decision: "APPROVE", refundChoice: "LATER",
      });
      expect(deferredDecision.status, JSON.stringify(deferredDecision.body)).toBe(200);
      expect(deferredDecision.body.request.status).toBe("REFUND_PENDING");
      expect(deferredDecision.body.request.refundChoice).toBe("LATER");
      expect(new Prisma.Decimal(deferredDecision.body.request.refundPayoutAmount).equals(halfPaid)).toBe(true);
      const deferredCredit = await prisma.enterpriseSalesCreditNote.findUniqueOrThrow({
        where: { id: deferredDecision.body.request.salesCreditNoteId },
      });
      expect(deferredCredit.status).toBe("POSTED");
      const creditJournal = await prisma.enterpriseJournalEntry.findFirstOrThrow({
        where: { organizationId, sourceEntityType: "EnterpriseSalesCreditNote",
          sourceEntityId: deferredCredit.id, postingEvent: "SALES_CREDIT_NOTE_POSTED", status: "POSTED" },
        include: { lines: true },
      });
      expect(creditJournal.lines.length).toBeGreaterThanOrEqual(2);
      // The reversal releases the original allocation into the existing
      // CUSTOMER_ADVANCES liability until the approved refund is confirmed.
      const sourceAllocation = await prisma.enterprisePaymentAllocation.findMany({
        where: { organizationId, paymentId: dp.body.payment.id },
      });
      expect(sourceAllocation.length).toBeGreaterThan(0);
      expect(sourceAllocation.every((allocation) => allocation.status === "REVERSED")).toBe(true);
      const originalCollection = await prisma.enterprisePayment.findUniqueOrThrow({
        where: { id: dp.body.payment.id },
      });
      expect(originalCollection.unallocatedAmount.equals(halfPaid)).toBe(true);
      const deferredPayment = await prisma.enterprisePayment.findUniqueOrThrow({
        where: { id: deferredDecision.body.request.refundPaymentId },
      });
      expect(deferredPayment.status).toBe("APPROVED");
      expect(deferredPayment.methodType).toBe("BANK_TRANSFER");
      expect(await prisma.enterpriseTreasuryTransaction.count({
        where: { organizationId, paymentId: deferredPayment.id },
      })).toBe(0);
      const deferredInvoice = await prisma.enterpriseSalesInvoice.findUniqueOrThrow({
        where: { id: deferredInvoiceId },
      });
      expect(deferredInvoice.outstandingAmount.isZero()).toBe(true);
      expect(deferredInvoice.status).toBe("CREDIT_NOTE");
      const deferredFinance = await context.owner.request.get(
        `${base}/sales-credit-notes?recordId=${deferredCredit.id}`,
      );
      expect(deferredFinance.status()).toBe(200);
      const deferredFinanceItems = await deferredFinance.json();
      expect(deferredFinanceItems.items[0].retailOrigin.returnStatus).toBe("REFUND_PENDING");
      expect(deferredFinanceItems.items[0].capabilities.canPost).toBe(false);
      // Never permit a "cash handed over" confirmation on an external bank
      // refund. The upstream provider must confirm an actual payout.
      const forgedCashConfirmation = await post(context.owner, `${deferredPath}/settle`, {
        revision: deferredDecision.body.request.revision,
        reason: "Try to close a bank refund as if cash was paid",
        completeDeferred: true,
      });
      expect(forgedCashConfirmation.status).toBe(409);
      expect((await prisma.enterprisePayment.findUniqueOrThrow({
        where: { id: deferredPayment.id },
      })).status).toBe("APPROVED");
      // E22: independent Finance confirmation is a prerequisite. RETAIL
      // can subsequently close the deferred return but must NOT pay again.
      await ensureStepUp(context.settler, cashierPassword);
      const bankConfirmed = await post(context.settler,
        `${base}/payments/${deferredPayment.id}/transition`, {
          action: "CONFIRM", revision: deferredPayment.revision,
        });
      expect(bankConfirmed.status, JSON.stringify(bankConfirmed.body)).toBe(200);
      const bankPayment = await prisma.enterprisePayment.findUniqueOrThrow({
        where: { id: deferredPayment.id },
      });
      expect(bankPayment.status).toBe("CONFIRMED");
      expect(bankPayment.confirmedByUserId).toBe(fixture.settler.id);
      const deferredClosed = await post(context.owner, `${deferredPath}/settle`, {
        revision: deferredDecision.body.request.revision,
        reason: "Confirmed independent bank refund; close verified Retail obligation",
        completeDeferred: true,
      });
      expect(deferredClosed.status, JSON.stringify(deferredClosed.body)).toBe(200);
      expect(deferredClosed.body.request.status).toBe("COMPLETED");
      expect(await prisma.enterpriseSalesCreditNote.count({
        where: { organizationId, salesInvoiceId: deferredInvoiceId, status: "POSTED" },
      })).toBe(1);
      expect(await prisma.enterpriseTreasuryTransaction.count({
        where: { organizationId, paymentId: deferredPayment.id, direction: "OUTBOUND" },
      })).toBe(1);
      expect(await prisma.enterpriseCashMovement.count({
        where: { organizationId, paymentId: deferredPayment.id },
      })).toBe(0);
      // E07/E17/E19: fully paid CASH checkout with delegated owner approval,
      // attested self-inspection of physically returned stock, and one transaction
      // posting credit, cash outflow, inventory valuation and receivable.
      // Replaying must create nothing new.
      const cashTemplate = await prisma.enterpriseFinancialAccount.findFirstOrThrow({
        where: { organizationId, code: "SHOP2-E2E-CASH", accountType: "CASH", status: "ACTIVE" },
      });
      const cash = await prisma.enterpriseFinancialAccount.upsert({
        where: { organizationId_code: { organizationId, code: "SHOP2-E2E-RETURNS-1222-CASH" } },
        update: { accountType: "CASH", siteId: fixture.site.id, currencyCode: fixture.currencyCode,
          ledgerAccountId: cashTemplate.ledgerAccountId, status: "ACTIVE", archivedAt: null,
          openingBalance: 1000, operationalBalance: 1000, reconciledBalance: 1000, availableBalance: 1000 },
        create: { organizationId, code: "SHOP2-E2E-RETURNS-1222-CASH", name: "Retail refunds E2E cash",
          accountType: "CASH", siteId: fixture.site.id, currencyCode: fixture.currencyCode,
          ledgerAccountId: cashTemplate.ledgerAccountId, status: "ACTIVE",
          openingBalance: 1000, operationalBalance: 1000, reconciledBalance: 1000,
          availableBalance: 1000, responsibleUserId: fixture.owner.id },
      });
      const cashSessions = new Map();
      for (const userId of [fixture.cashier.id, fixture.owner.id]) {
        const openedSession = await prisma.enterpriseCashSession.create({ data: {
          organizationId, number: `RET1222-CASH-${userId.slice(-5)}-${Date.now()}`,
          financialAccountId: cash.id, cashierUserId: userId,
          siteId: fixture.site.id, status: "OPEN", openingAmount: 1000,
        } });
        cashSessions.set(userId, openedSession.id);
      }
      const cashInvoiceCreated = await post(context.cashier, base + "/retail/invoices", {
        idempotencyKey: `retail-1222-now-invoice-${Date.now()}`,
        siteId: fixture.site.id, warehouseId: fixture.warehouse.id,
        currencyCode: fixture.currencyCode,
        lines: [{ catalogItemId: fixture.product.id, quantity: 1 }],
      });
      expect(cashInvoiceCreated.status, JSON.stringify(cashInvoiceCreated.body)).toBe(201);
      const cashInvoiceId = cashInvoiceCreated.body.invoice.id;
      const cashSubmitted = await post(context.cashier, `${base}/retail/invoices/${cashInvoiceId}/transition`, {
        action: "SUBMIT", revision: cashInvoiceCreated.body.invoice.revision, approverUserId: fixture.owner.id,
      });
      expect(cashSubmitted.status, JSON.stringify(cashSubmitted.body)).toBe(200);
      const cashApproved = await post(context.owner, `${base}/sales-invoices/${cashInvoiceId}/transition`, {
        action: "APPROVE", revision: cashSubmitted.body.invoice.revision,
      });
      expect(cashApproved.status, JSON.stringify(cashApproved.body)).toBe(200);
      const cashIssued = await post(context.owner, `${base}/sales-invoices/${cashInvoiceId}/transition`, {
        action: "ISSUE", revision: cashApproved.body.invoice.revision,
      });
      expect(cashIssued.status, JSON.stringify(cashIssued.body)).toBe(200);
      const cashPayment = await post(context.cashier, `${base}/retail/invoices/${cashInvoiceId}/payments`, {
        idempotencyKey: `retail-1222-now-source-${Date.now()}`,
        financialAccountId: cash.id, methodType: "CASH",
        cashSessionId: cashSessions.get(fixture.cashier.id),
        amount: cashIssued.body.invoice.grandTotal,
      });
      expect(cashPayment.status, JSON.stringify(cashPayment.body)).toBe(201);
      const cashPaymentSubmitted = await post(context.cashier, `${base}/retail/invoices/${cashInvoiceId}/payments/${cashPayment.body.payment.id}/transition`, {
        action: "SUBMIT", revision: cashPayment.body.payment.revision, approverUserId: fixture.owner.id,
      });
      expect(cashPaymentSubmitted.status, JSON.stringify(cashPaymentSubmitted.body)).toBe(200);
      const cashPaymentApproved = await post(context.owner, `${base}/payments/${cashPayment.body.payment.id}/transition`, {
        action: "APPROVE", revision: cashPaymentSubmitted.body.payment.revision,
      });
      expect(cashPaymentApproved.status, JSON.stringify(cashPaymentApproved.body)).toBe(200);
      const cashPaymentConfirmed = await post(context.settler, `${base}/payments/${cashPayment.body.payment.id}/transition`, {
        action: "CONFIRM", revision: cashPaymentApproved.body.payment.revision,
      });
      expect(cashPaymentConfirmed.status, JSON.stringify(cashPaymentConfirmed.body)).toBe(200);
      const cashCheckout = await prisma.enterpriseRetailInvoiceCheckout.findFirstOrThrow({
        where: { organizationId, salesInvoiceId: cashInvoiceId }, include: { lines: true },
      });
      expect(cashCheckout.stockPostedAt).not.toBeNull();
      // Confirmed cash collection has already fulfilled the invoice; this
      // must be a real physical return, never UNDELIVERED_CREDIT.
      const cashRequestPath = `${base}/retail/invoices/${cashInvoiceId}/returns`;
      const cashReturn = await post(context.owner, cashRequestPath, {
        idempotencyKey: `retail-1222-now-return-${Date.now()}`,
        approverUserId: fixture.owner.id,
        reason: "Cash sale returned after physical handover and inspection",
        lines: [{ checkoutLineId: cashCheckout.lines[0].id,
          quantity: "1", stockDisposition: "RESTOCK" }],
      });
      expect(cashReturn.status, JSON.stringify(cashReturn.body)).toBe(201);
      const cashPath = `${cashRequestPath}/${cashReturn.body.request.id}`;
      const cashInspected = await post(context.owner, `${cashPath}/inspection`, {
        revision: cashReturn.body.request.revision,
        receivedAndInspected: true,
        notes: "Requester physically received and inspected the returned cash-sale item",
      });
      expect(cashInspected.status, JSON.stringify(cashInspected.body)).toBe(200);
      await ensureStepUp(context.owner, ownerPassword);
      const cashDecisionData = {
        revision: cashInspected.body.request.revision, decision: "APPROVE",
        refundChoice: "NOW", cashHandedOver: true,
      };
      const cashSettled = await post(context.owner, `${cashPath}/decision`, cashDecisionData);
      expect(cashSettled.status, JSON.stringify(cashSettled.body)).toBe(200);
      expect(cashSettled.body.request.status).toBe("COMPLETED");
      expect(cashSettled.body.request.refundChoice).toBe("NOW");
      const cashRefundId = cashSettled.body.request.refundPaymentId;
      const cashCreditId = cashSettled.body.request.salesCreditNoteId;
      expect((await prisma.enterpriseSalesCreditNote.findUniqueOrThrow({
        where: { id: cashCreditId },
      })).status).toBe("POSTED");
      expect((await prisma.enterprisePayment.findUniqueOrThrow({
        where: { id: cashRefundId },
      })).status).toBe("CONFIRMED");
      expect(await prisma.enterpriseTreasuryTransaction.count({
        where: { organizationId, paymentId: cashRefundId, direction: "OUTBOUND" },
      })).toBe(1);
      expect(await prisma.enterpriseCashMovement.count({
        where: { organizationId, paymentId: cashRefundId, direction: "OUTBOUND" },
      })).toBe(1);
      const cashReturnMovements = await prisma.enterpriseStockMovement.findMany({
        where: { organizationId, sourceEntityType: "EnterpriseRetailInvoiceReturnRequest",
          sourceEntityId: cashSettled.body.request.id, movementType: "RETURN_IN" },
      });
      expect(cashReturnMovements).toHaveLength(1);
      const cashReturnValuation = await prisma.enterpriseInventoryAccountingEvent.findFirstOrThrow({
        where: { organizationId, stockMovementId: cashReturnMovements[0].id, status: "POSTED" },
      });
      expect(cashReturnValuation.journalEntryId).toBeTruthy();
      expect((await prisma.enterpriseSalesInvoice.findUniqueOrThrow({
        where: { id: cashInvoiceId },
      })).outstandingAmount.isZero()).toBe(true);
      const cashReplay = await post(context.owner, `${cashPath}/decision`, cashDecisionData);
      expect(cashReplay.status).toBe(409);
      expect(await prisma.enterpriseSalesCreditNote.count({
        where: { organizationId, salesInvoiceId: cashInvoiceId },
      })).toBe(1);
      expect(await prisma.enterpriseTreasuryTransaction.count({
        where: { organizationId, paymentId: cashRefundId, direction: "OUTBOUND" },
      })).toBe(1);
      if (capRate) await prisma.enterpriseExchangeRate.delete({ where: { id: capRate.id } });
    } finally {
      await prisma.enterpriseRetailConfiguration.update({
        where: { organizationId }, data: { settingsJson: originalReturnSettings },
      });
    }

    // #1190 + #1191 joint acceptance: Finance rate, mixed catalog currencies,
    // one invoice currency, and durable per-line FX evidence in PostgreSQL.
    const functional = fixture.currencyCode;
    const foreign = functional === "CDF" ? "USD" : "CDF";
    const serviceItems = [];
    for (const { code, currency, unit } of [
      { code: "SHOP2-E2E-FX-FUNCTIONAL", currency: functional, unit: 20 },
      { code: "SHOP2-E2E-FX-FOREIGN", currency: foreign, unit: 10 },
    ]) {
      const item = await prisma.enterpriseCatalogItem.upsert({
        where: { organizationId_code: { organizationId, code } },
        update: { status: "ACTIVE", archivedAt: null, itemType: "SERVICE",
          currency, trackInventory: false, taxable: false, indicativeSalePrice: unit },
        create: { organizationId, code, sku: code,
          name: "FX E2E service " + code, normalizedName: ("fx e2e service " + code).toLowerCase(),
          itemType: "SERVICE", unitOfMeasureId: fixture.product.unitOfMeasureId,
          currency, trackInventory: false, taxable: false, indicativeSalePrice: unit,
          createdByUserId: fixture.owner.id },
      });
      serviceItems.push(item);
    }
    const activeRate = await prisma.enterpriseExchangeRate.create({
      data: { organizationId, sourceCurrencyCode: foreign,
        targetCurrencyCode: functional, rate: new Prisma.Decimal("2.5"),
        rateDate: new Date(Date.now() - 120000), source: "RETAIL_1187_REAL_E2E",
        status: "ACTIVE", createdByUserId: fixture.owner.id },
    });
    const quote = await post(context.cashier, base + "/retail/invoice-fx-preview", {
      siteId: fixture.site.id, currencyCode: functional,
      channelCode: "POS", invoiceCheckout: true,
      lines: serviceItems.map((item) => ({ catalogItemId: item.id, quantity: 1 })),
    });
    expect(quote.status, JSON.stringify(quote.body)).toBe(200);
    expect(quote.body.currencyCode).toBe(functional);
    expect(new Prisma.Decimal(quote.body.grandTotal).equals(45)).toBe(true);
    const convertedLine = quote.body.lines.find((line) => line.catalogItemId === serviceItems[1].id);
    expect(convertedLine).toBeTruthy();
    expect(convertedLine.invoiceFx.sourceCurrencyCode).toBe(foreign);
    expect(convertedLine.invoiceFx.targetCurrencyCode).toBe(functional);
    expect(new Prisma.Decimal(convertedLine.invoiceFx.rate).equals("2.5")).toBe(true);
    expect(convertedLine.invoiceFx.rateId).toBe(activeRate.id);
    const mixedCreated = await post(context.cashier, base + "/retail/invoices", {
      idempotencyKey: `shop2-fx-mixed-${Date.now()}`,
      siteId: fixture.site.id, warehouseId: fixture.warehouse.id,
      currencyCode: functional,
      lines: serviceItems.map((item) => ({ catalogItemId: item.id, quantity: 1 })),
    });
    expect(mixedCreated.status, JSON.stringify(mixedCreated.body)).toBe(201);
    const mixedId = mixedCreated.body.invoice.id;
    const mixedInvoice = await prisma.enterpriseSalesInvoice.findUniqueOrThrow({
      where: { id: mixedId }, include: { items: true },
    });
    expect(mixedInvoice.currencyCode).toBe(functional);
    expect(mixedInvoice.grandTotal.equals(45)).toBe(true);
    const foreignItem = mixedInvoice.items.find((item) => item.catalogItemId === serviceItems[1].id);
    expect(foreignItem).toBeTruthy();
    const snapshot = await prisma.enterpriseExchangeRateSnapshot.findFirst({
      where: { organizationId, sourceEntityType: "EnterpriseSalesInvoiceItem",
        sourceEntityId: foreignItem.id, sourceCurrencyCode: foreign,
        targetCurrencyCode: functional },
    });
    expect(snapshot).toBeTruthy();
    expect(snapshot.rate.equals("2.5")).toBe(true);
    expect(snapshot.source).toContain(activeRate.id);
    const mixedSubmitted = await post(context.cashier, `${base}/retail/invoices/${mixedId}/transition`, {
      action: "SUBMIT", revision: mixedCreated.body.invoice.revision,
      approverUserId: fixture.owner.id,
    });
    expect(mixedSubmitted.status, JSON.stringify(mixedSubmitted.body)).toBe(200);
    const mixedApproved = await post(context.owner, `${base}/sales-invoices/${mixedId}/transition`, {
      action: "APPROVE", revision: mixedSubmitted.body.invoice.revision,
    });
    expect(mixedApproved.status, JSON.stringify(mixedApproved.body)).toBe(200);
    const mixedIssued = await post(context.owner, `${base}/sales-invoices/${mixedId}/transition`, {
      action: "ISSUE", revision: mixedApproved.body.invoice.revision,
    });
    expect(mixedIssued.status, JSON.stringify(mixedIssued.body)).toBe(200);
    const fxLedger = await prisma.enterpriseJournalEntry.findFirstOrThrow({
      where: { organizationId, sourceEntityType: "EnterpriseSalesInvoice",
        sourceEntityId: mixedId, status: "POSTED" },
      include: { lines: true },
    });
    expect(fxLedger.lines.length).toBeGreaterThan(0);
    expect(fxLedger.lines.every((line) => line.siteId === fixture.site.id)).toBe(true);
    expect(fxLedger.totalDebit.equals(fxLedger.totalCredit)).toBe(true);

    // #1212: a unique financial line across two physical batches, then
    // independently inspect and return ONLY the second batch.
    const batchKey = "SHOP2-LOT1212-" + crypto.randomUUID().slice(0, 12);
    const batchProduct = await prisma.enterpriseCatalogItem.create({ data: {
      organizationId, code: batchKey, sku: batchKey, name: "E2E multi-batch product " + batchKey,
      normalizedName: batchKey.toLowerCase(), itemType: "PRODUCT", unitOfMeasureId: fixture.product.unitOfMeasureId,
      indicativeSalePrice: 20, indicativeCost: 7, currency: fixture.currencyCode, taxable: false, trackInventory: true, createdByUserId: fixture.owner.id,
    } });
    const batchInventory = await prisma.enterpriseInventoryItem.create({ data: { organizationId, catalogItemId: batchProduct.id, lotTracking: true, expiryTracking: true, createdByUserId: fixture.owner.id } });
    const batches = [];
    for (const [suffix, units, days] of [["EARLY", 2, 45], ["LATE", 3, 90]]) {
      const expiryDate = new Date(Date.now() + days * 86400000); expiryDate.setUTCHours(0,0,0,0);
      const lot = await prisma.enterpriseStockLot.create({ data: { organizationId, inventoryItemId: batchInventory.id, warehouseId: fixture.warehouse.id, lotNumber: suffix, expiryDate, createdByUserId: fixture.owner.id } });
      const balance = await prisma.enterpriseInventoryBalance.create({ data: { organizationId, inventoryItemId: batchInventory.id, warehouseId: fixture.warehouse.id, stockLotId: lot.id, quantityOnHand: units } });
      const movement = await prisma.enterpriseStockMovement.create({ data: { organizationId, inventoryItemId: batchInventory.id, warehouseId: fixture.warehouse.id, stockLotId: lot.id, movementType: "OPENING_BALANCE", direction: "IN", quantity: units, balanceAfter: units, idempotencyKey: batchKey + ":" + suffix, createdByUserId: fixture.owner.id } });
      await prisma.enterpriseInventoryCostLayer.create({ data: { organizationId, inventoryItemId: batchInventory.id, warehouseId: fixture.warehouse.id, sourceMovementId: movement.id, valuationMethod: "WEIGHTED_AVERAGE", quantity: units, remainingQuantity: units, unitCost: 7, totalCost: 7*units, currencyCode: fixture.currencyCode, effectiveAt: new Date() } });
      batches.push({ lot, balance });
    }
    const batchPayload = { idempotencyKey: batchKey + "-invoice", siteId: fixture.site.id, warehouseId: fixture.warehouse.id, currencyCode: fixture.currencyCode, lines: [{ catalogItemId: batchProduct.id, quantity: 4 }] };
    const batchInvoice = await post(context.cashier, base + "/retail/invoices", batchPayload);
    expect(batchInvoice.status, JSON.stringify(batchInvoice.body)).toBe(201);
    const bi = batchInvoice.body.invoice.id;
    expect(batchInvoice.body.invoice.items).toHaveLength(1);
    expect(new Prisma.Decimal(batchInvoice.body.invoice.grandTotal).equals(80)).toBe(true);
    const batchCheckout = await prisma.enterpriseRetailInvoiceCheckout.findFirstOrThrow({ where: { organizationId, salesInvoiceId: bi }, include: { lines: true } });
    expect(batchCheckout.lines).toHaveLength(1);
    expect(batchCheckout.lines[0].lotAllocations).toEqual([{stockLotId:batches[0].lot.id,quantity:"2"},{stockLotId:batches[1].lot.id,quantity:"2"}]);
    const batchReplay = await post(context.cashier, base + "/retail/invoices", batchPayload);
    expect(batchReplay.status).toBe(200);
    expect(batchReplay.body.invoice.id).toBe(bi);
    const oversold = await post(context.cashier, base + "/retail/invoices", { ...batchPayload, idempotencyKey:batchKey+"-oversold", lines:[{catalogItemId:batchProduct.id,quantity:2}] });
    expect(oversold.status,JSON.stringify(oversold.body)).toBe(409);
    const batchStock = async index => (await prisma.enterpriseInventoryBalance.findUniqueOrThrow({where:{id:batches[index].balance.id}})).quantityOnHand;
    expect((await batchStock(0)).equals(2)).toBe(true);
    expect((await batchStock(1)).equals(3)).toBe(true);
    const bs = await post(context.cashier, `${base}/retail/invoices/${bi}/transition`, {action:"SUBMIT",revision:batchInvoice.body.invoice.revision,approverUserId:fixture.owner.id});
    expect(bs.status,JSON.stringify(bs.body)).toBe(200);
    const ba = await post(context.owner,`${base}/sales-invoices/${bi}/transition`,{action:"APPROVE",revision:bs.body.invoice.revision});
    expect(ba.status,JSON.stringify(ba.body)).toBe(200);
    const bp = await post(context.owner,`${base}/sales-invoices/${bi}/transition`,{action:"ISSUE",revision:ba.body.invoice.revision});
    expect(bp.status,JSON.stringify(bp.body)).toBe(200);
    const payment = await post(context.cashier,`${base}/retail/invoices/${bi}/payments`,{idempotencyKey:batchKey+"-payment",financialAccountId:fixture.bank.id,methodType:"BANK_TRANSFER",amount:"80.00"});
    expect(payment.status,JSON.stringify(payment.body)).toBe(201);
    const paymentId = payment.body.payment.id;
    const ps = await post(context.cashier,`${base}/retail/invoices/${bi}/payments/${paymentId}/transition`,{action:"SUBMIT",revision:payment.body.payment.revision,approverUserId:fixture.owner.id});
    expect(ps.status,JSON.stringify(ps.body)).toBe(200);
    await ensureStepUp(context.owner,ownerPassword);
    const pa = await post(context.owner,`${base}/payments/${paymentId}/transition`,{action:"APPROVE",revision:ps.body.payment.revision});
    expect(pa.status,JSON.stringify(pa.body)).toBe(200);
    await ensureStepUp(context.settler,cashierPassword);
    const pc = await post(context.settler,`${base}/payments/${paymentId}/transition`,{action:"CONFIRM",revision:pa.body.payment.revision});
    expect(pc.status,JSON.stringify(pc.body)).toBe(200);
    const issues = await prisma.enterpriseStockMovement.findMany({where:{organizationId,sourceEntityType:"EnterpriseSalesInvoice",sourceEntityId:bi,movementType:"SALE_FULFILLMENT"}});
    expect(issues).toHaveLength(2);
    expect(issues.every(row=>row.sourceLineId===batchCheckout.lines[0].invoiceItemId)).toBe(true);
    expect(issues.map(row=>[row.stockLotId,Number(row.quantity)]).sort()).toEqual([[batches[0].lot.id,2],[batches[1].lot.id,2]].sort());
    expect((await batchStock(0)).isZero()).toBe(true);
    expect((await batchStock(1)).equals(1)).toBe(true);
    const costs = await prisma.enterpriseInventoryAccountingEvent.findMany({where:{organizationId,stockMovementId:{in:issues.map(row=>row.id)},status:"POSTED"}});
    expect(costs).toHaveLength(2);
    expect(costs.reduce((sum,row)=>sum.plus(row.totalCost),new Prisma.Decimal(0)).equals(28)).toBe(true);
    const rbase = `${base}/retail/invoices/${bi}/returns`;
    const listed = await context.cashier.request.get(rbase);
    expect(listed.status()).toBe(200);
    const choices = (await listed.json()).batchOptions[batchCheckout.lines[0].id];
    expect(choices.map(row=>[row.lotNumber,row.quantityAvailable]).sort()).toEqual([["EARLY","2"],["LATE","2"]]);
    const returnPayload = {idempotencyKey:batchKey+"-return",approverUserId:fixture.owner.id,reason:"Return physically identified late batch",lines:[{checkoutLineId:batchCheckout.lines[0].id,quantity:"1",stockDisposition:"RESTOCK"}]};
    const unidentified = await post(context.cashier,rbase,returnPayload);
    expect(unidentified.status).toBe(409);
    const rr = await post(context.cashier,rbase,{...returnPayload,lines:[{...returnPayload.lines[0],lotAllocations:[{stockLotId:batches[1].lot.id,quantity:"1"}]}]});
    expect(rr.status,JSON.stringify(rr.body)).toBe(201);
    const rp = rbase+"/"+rr.body.request.id;
    const inspectionPayload = {revision:rr.body.request.revision,receivedAndInspected:true,notes:"The late batch was physically received and verified"};
    const unverified = await post(context.inspector,rp+"/inspection",inspectionPayload);
    expect(unverified.status).toBe(409);
    const ri = await post(context.inspector,rp+"/inspection",{...inspectionPayload,confirmedBatchSelection:true});
    expect(ri.status,JSON.stringify(ri.body)).toBe(200);
    const rd = await post(context.owner,rp+"/decision",{decision:"APPROVE",revision:ri.body.request.revision});
    expect(rd.status,JSON.stringify(rd.body)).toBe(200);
    const rf = await post(context.preparer,rp+"/prepare",{revision:rd.body.request.revision});
    expect(rf.status,JSON.stringify(rf.body)).toBe(201);
    const refund = await prisma.enterprisePayment.findUniqueOrThrow({where:{id:rf.body.request.refundPaymentId}});
    const batchCredit = await prisma.enterpriseSalesCreditNote.findUniqueOrThrow({where:{id:rf.body.request.salesCreditNoteId}});
    await ensureStepUp(context.owner,ownerPassword);
    const approvedRefund = await post(context.owner,`${base}/payments/${refund.id}/transition`,{action:"APPROVE",revision:refund.revision});
    expect(approvedRefund.status,JSON.stringify(approvedRefund.body)).toBe(200);
    const approvedCredit = await post(context.owner,`${base}/sales-credit-notes/${batchCredit.id}/transition`,{action:"APPROVE",revision:batchCredit.revision});
    expect(approvedCredit.status,JSON.stringify(approvedCredit.body)).toBe(200);
    await ensureStepUp(context.returnSettler,cashierPassword);
    const settlePayload = {revision:rf.body.request.revision,reason:"Verified batch return and Finance approval"};
    const done = await post(context.returnSettler,rp+"/settle",settlePayload);
    expect(done.status,JSON.stringify(done.body)).toBe(200);
    expect(done.body.request.status).toBe("COMPLETED");
    const restored = await prisma.enterpriseStockMovement.findMany({where:{organizationId,sourceEntityType:"EnterpriseRetailInvoiceReturnRequest",sourceEntityId:rr.body.request.id,movementType:"RETURN_IN"}});
    expect(restored).toHaveLength(1);
    expect(restored[0].stockLotId).toBe(batches[1].lot.id);
    expect((await batchStock(0)).isZero()).toBe(true);
    expect((await batchStock(1)).equals(2)).toBe(true);
    const restoredCost = await prisma.enterpriseInventoryAccountingEvent.findFirstOrThrow({where:{organizationId,stockMovementId:restored[0].id,status:"POSTED"}});
    expect(restoredCost.totalCost.equals(7)).toBe(true);
    expect((await post(context.returnSettler,rp+"/settle",settlePayload)).body.idempotent).toBe(true);
    expect((await batchStock(1)).equals(2)).toBe(true);

    // #1212 approved write-off, with separate expense posting.
    const qualityPath=base+"/inventory/lots";
    const patchLot=async (context,data)=>{
      const res=await context.request.patch(qualityPath,{data,headers:{origin:baseUrl,referer:`${baseUrl}/enterprise-modules/INVENTORY_LOGISTICS`}});
      return {status:res.status(),body:await res.json().catch(()=>null)};
    };
    const qualityBefore=await prisma.enterpriseStockLot.findUniqueOrThrow({where:{id:batches[1].lot.id}});
    const quarantine=await patchLot(context.owner,{id:qualityBefore.id,revision:qualityBefore.revision,status:"QUARANTINED",qualityReason:"E2E found damaged packaging in late lot"});
    expect(quarantine.status,JSON.stringify(quarantine.body)).toBe(200);
    expect((await batchStock(1)).equals(2)).toBe(true);
    const selfRelease=await patchLot(context.owner,{id:qualityBefore.id,revision:quarantine.body.revision,status:"AVAILABLE",qualityReason:"E2E prohibited self-release"});
    expect(selfRelease.status,JSON.stringify(selfRelease.body)).toBe(403);
    const releasedQuality=await patchLot(context.settler,{id:qualityBefore.id,revision:quarantine.body.revision,status:"AVAILABLE",qualityReason:"Independent quality review before subsequent damage"});
    expect(releasedQuality.status,JSON.stringify(releasedQuality.body)).toBe(200);
    const finalQuarantine=await patchLot(context.owner,{id:qualityBefore.id,revision:releasedQuality.body.revision,status:"QUARANTINED",qualityReason:"Damaged packaging identified before destruction"});
    expect(finalQuarantine.status,JSON.stringify(finalQuarantine.body)).toBe(200);
    const lossPayload={inventoryItemId:batchInventory.id,warehouseId:fixture.warehouse.id,stockLotId:batches[1].lot.id,adjustmentType:"OUT",lossReason:"DAMAGE",quantity:1,reason:"E2E independent destruction of damaged batch",approverUserId:fixture.settler.id,idempotencyKey:batchKey+"-loss"};
    const lossesPath=base+"/stock-adjustments";
    const self=await post(context.owner,lossesPath,{...lossPayload,approverUserId:fixture.owner.id,idempotencyKey:batchKey+"-self-loss"});
    expect(self.status,JSON.stringify(self.body)).toBe(403);
    const notIsolated=await post(context.owner,lossesPath,{...lossPayload,stockLotId:batches[0].lot.id,idempotencyKey:batchKey+"-available-loss"});
    expect(notIsolated.status,JSON.stringify(notIsolated.body)).toBe(409);
    const loss=await post(context.owner,lossesPath,lossPayload);
    expect(loss.status,JSON.stringify(loss.body)).toBe(201);
    expect(loss.body.adjustment.status).toBe("PENDING_APPROVAL");
    const lossReplay=await post(context.owner,lossesPath,lossPayload);
    expect(lossReplay.status,JSON.stringify(lossReplay.body)).toBe(201);
    expect(lossReplay.body.adjustment.id).toBe(loss.body.adjustment.id);
    expect((await batchStock(1)).equals(2)).toBe(true);
    const lossDecision=lossesPath+"/"+loss.body.adjustment.id+"/decision";
    const incorrectApprover=await post(context.owner,lossDecision,{decision:"APPROVE",revision:loss.body.adjustment.revision});
    expect(incorrectApprover.status).toBe(403);
    const approvedLoss=await post(context.settler,lossDecision,{decision:"APPROVE",revision:loss.body.adjustment.revision});
    expect(approvedLoss.status,JSON.stringify(approvedLoss.body)).toBe(200);
    expect(approvedLoss.body.adjustment.status).toBe("COMPLETED");
    expect((await batchStock(1)).equals(1)).toBe(true);
    const lostMovements=await prisma.enterpriseStockMovement.findMany({where:{organizationId,sourceEntityType:"EnterpriseStockAdjustment",sourceEntityId:loss.body.adjustment.id,movementType:"LOT_WRITE_OFF"}});
    expect(lostMovements).toHaveLength(1);
    const lostCost=await prisma.enterpriseInventoryAccountingEvent.findFirstOrThrow({where:{organizationId,stockMovementId:lostMovements[0].id,eventType:"LOSS"}});
    expect(lostCost.totalCost.equals(7)).toBe(true);
    expect(lostCost.status).toBe("POSTED");
    const lossEntry=await prisma.enterpriseJournalEntry.findUniqueOrThrow({where:{id:lostCost.journalEntryId},include:{lines:true}});
    expect(lossEntry.totalDebit.equals(lossEntry.totalCredit)).toBe(true);
    expect(lossEntry.totalDebit.equals(7)).toBe(true);
    // Accounts are versioned. Resolve the mapping EFFECTIVE on the journal
    // date, not an arbitrary active row from the whole history.
    const effectiveMapping=async mappingKey=>prisma.enterpriseAccountMapping.findFirstOrThrow({
      where:{organizationId,mappingKey,isActive:true,chart:{status:"ACTIVE"},
        OR:[{effectiveFrom:null},{effectiveFrom:{lte:lossEntry.accountingDate}}],
        AND:[{OR:[{effectiveTo:null},{effectiveTo:{gte:lossEntry.accountingDate}}]}]},
      orderBy:[{effectiveFrom:"desc"},{createdAt:"desc"}],
    });
    const expenseMapping=await effectiveMapping("OPERATING_EXPENSE");
    const inventoryMapping=await effectiveMapping("INVENTORY");
    expect(lossEntry.postingEvent).toBe("INVENTORY_LOSS_VALUED");
    expect(lossEntry.lines).toHaveLength(2);
    expect(expenseMapping).toBeTruthy();
    expect(inventoryMapping).toBeTruthy();
    expect(lossEntry.lines.some(row=>row.ledgerAccountId===expenseMapping.ledgerAccountId && row.debit.equals(7))).toBe(true);
    expect(lossEntry.lines.some(row=>row.ledgerAccountId===inventoryMapping.ledgerAccountId && row.credit.equals(7)),JSON.stringify({expectedAccount:inventoryMapping.ledgerAccountId,lines:lossEntry.lines.map(row=>({account:row.ledgerAccountId,debit:row.debit,credit:row.credit}))})).toBe(true);
    expect(lossEntry.lines.every(row=>row.siteId===fixture.site.id)).toBe(true);
    const secondDecision=await post(context.settler,lossDecision,{decision:"APPROVE",revision:loss.body.adjustment.revision});
    expect(secondDecision.status).toBeGreaterThanOrEqual(400);
    expect((await batchStock(1)).equals(1)).toBe(true);
    expect(await prisma.enterpriseStockMovement.count({where:{organizationId,sourceEntityType:"EnterpriseStockAdjustment",sourceEntityId:loss.body.adjustment.id}})).toBe(1);

    // Recall the same batch identity across warehouses without removing stock.
    const duplicateWarehouse=await prisma.enterpriseWarehouse.create({data:{organizationId,siteId:fixture.site.id,code:batchKey+"-W2",name:"Recall E2E warehouse 2",warehouseType:"STORE",createdByUserId:fixture.owner.id}});
    const spareWarehouse=await prisma.enterpriseWarehouse.create({data:{organizationId,siteId:fixture.site.id,code:batchKey+"-W3",name:"Recall E2E warehouse 3",warehouseType:"STORE",createdByUserId:fixture.owner.id}});
    const duplicateLot=await prisma.enterpriseStockLot.create({data:{organizationId,inventoryItemId:batchInventory.id,warehouseId:duplicateWarehouse.id,lotNumber:batches[1].lot.lotNumber,expiryDate:batches[1].lot.expiryDate,createdByUserId:fixture.owner.id}});
    const duplicateBalance=await prisma.enterpriseInventoryBalance.create({data:{organizationId,inventoryItemId:batchInventory.id,warehouseId:duplicateWarehouse.id,stockLotId:duplicateLot.id,quantityOnHand:1}});
    const duplicateMovement=await prisma.enterpriseStockMovement.create({data:{organizationId,inventoryItemId:batchInventory.id,warehouseId:duplicateWarehouse.id,stockLotId:duplicateLot.id,movementType:"OPENING_BALANCE",direction:"IN",quantity:1,balanceAfter:1,idempotencyKey:batchKey+"-recall-copy-opening",createdByUserId:fixture.owner.id}});
    const activeRetailConfig=await prisma.enterpriseRetailConfiguration.findUniqueOrThrow({where:{organizationId}});
    // A missing inventoryPolicy resolves to the canonical defaults on reads.
    // When persisting an explicit policy, provide every required field.
    const activeSettings = activeRetailConfig.settingsJson ?? {};
    const transferPolicy = {
      expiryMode: "ALLOW", enforceFefo: false, warningDays: 30,
      ...activeSettings.inventoryPolicy, transferReception: "CONFIRMED",
    };
    await prisma.enterpriseRetailConfiguration.update({
      where: { organizationId },
      data: { settingsJson: { ...activeSettings, inventoryPolicy: transferPolicy } },
    });
    const transferPath=base+"/stock-transfers";
    const carton = await prisma.enterpriseUnitOfMeasure.create({ data: {
      organizationId, code: batchKey + "-BOX", name: "Transfer box E2E", decimalScale: 3, createdByUserId: fixture.owner.id,
    } });
    const unitConversions = base + "/catalog/unit-conversions";
    const conversionInput = { catalogItemId: batchProduct.id, sourceUnitId: carton.id };
    const configured = await post(context.owner, unitConversions, { ...conversionInput, factor: "8", expectedVersion: 0 });
    expect(configured.status, JSON.stringify(configured.body)).toBe(201);
    const lotLookup = await context.owner.request.get(`${transferPath}/lots?warehouseId=${duplicateWarehouse.id}&inventoryItemId=${batchInventory.id}&includeUnitConversions=1`);
    expect(lotLookup.status()).toBe(200);
    expect((await lotLookup.json()).conversions).toEqual([expect.objectContaining({ sourceUnitId: carton.id, version: 1, factor: "8" })]);
    const transferData = { sourceWarehouseId: duplicateWarehouse.id, destinationWarehouseId: spareWarehouse.id, approverUserId: fixture.settler.id };
    const transferLine = { inventoryItemId: batchInventory.id, stockLotId: duplicateLot.id, quantity: "0.125", sourceUnitId: carton.id };
    const mismatch = await post(context.owner, transferPath, { ...transferData, lines: [{ ...transferLine, expectedConversionVersion: 2 }] });
    expect(mismatch.status, JSON.stringify(mismatch.body)).toBe(409);
    expect(await prisma.enterpriseStockTransfer.count({ where: { organizationId, sourceWarehouseId: duplicateWarehouse.id } })).toBe(0);
    const transferPage = await context.owner.newPage();
    let transit;
    try {
      await transferPage.goto("/enterprise-modules/INVENTORY_LOGISTICS");
      await transferPage.getByRole("button", { name: /^(Nouveau transfert|New transfer)$/ }).click();
      const form = transferPage.getByRole("dialog", { name: /^(Nouveau transfert de stock|New inventory transfer)$/ });
      await form.locator('select[name="sourceWarehouseId"]').selectOption(duplicateWarehouse.id);
      await form.locator('select[name="destinationWarehouseId"]').selectOption(spareWarehouse.id);
      await form.locator('select[name="approverUserId"]').selectOption(fixture.settler.id);
      await form.locator('select[name="inventoryItemId"]').selectOption(batchInventory.id);
      await form.locator('select[name="stockLotId"]').selectOption(duplicateLot.id);
      await form.getByRole("combobox", { name: /^(Unité saisie|Unit entered)$/ }).selectOption(carton.id);
      await expect(form.locator('input[name="quantity"]')).toHaveAttribute("step", "0.001");
      await form.locator('input[name="quantity"]').fill("0.125");
      const submitted = transferPage.waitForResponse(response => response.url().endsWith(transferPath) && response.request().method() === "POST");
      await form.getByRole("button", { name: /^(Soumettre le transfert|Submit transfer)$/ }).click();
      const response = await submitted;
      transit = { status: response.status(), body: await response.json() };
    } finally {
      await transferPage.close();
    }
    expect(transit.status,JSON.stringify(transit.body)).toBe(201);
    expect(transit.body.transfer.lines[0]).toMatchObject({ quantity: "1", unitConversionJson: { sourceQuantity: "0.125", stockQuantity: "1", version: 1, factor: "8" } });
    const dispatch=await post(context.settler,transferPath+"/"+transit.body.transfer.id+"/decision",{decision:"APPROVE",revision:transit.body.transfer.revision});
    expect(dispatch.status,JSON.stringify(dispatch.body)).toBe(200);
    expect(dispatch.body.transfer.status).toBe("IN_TRANSIT");
    expect((await prisma.enterpriseInventoryBalance.findUniqueOrThrow({where:{id:duplicateBalance.id}})).quantityOnHand.isZero()).toBe(true);
    expect(await prisma.enterpriseStockLot.count({where:{organizationId,inventoryItemId:batchInventory.id,warehouseId:spareWarehouse.id}})).toBe(0);
    const recallBefore=await prisma.enterpriseStockLot.findUniqueOrThrow({where:{id:qualityBefore.id}});
    const recall=await patchLot(context.owner,{id:recallBefore.id,revision:recallBefore.revision,recall:true,qualityReason:"Supplier recall of identical batch across warehouses"});
    expect(recall.status,JSON.stringify(recall.body)).toBe(200);
    expect(recall.body.affectedLots).toBe(2);
    expect(recall.body.recallReference).toMatch(/^RECALL-/);
    const recalled=await prisma.enterpriseStockLot.findMany({where:{organizationId,id:{in:[recallBefore.id,duplicateLot.id]}}});
    expect(recalled.every(row=>row.status==="QUARANTINED"&&row.recallReference===recall.body.recallReference)).toBe(true);
    expect((await batchStock(1)).equals(1)).toBe(true);
    expect((await prisma.enterpriseInventoryBalance.findUniqueOrThrow({where:{id:duplicateBalance.id}})).quantityOnHand.isZero()).toBe(true);
    const forbiddenRelease=await patchLot(context.settler,{id:recallBefore.id,revision:recall.body.revision,status:"AVAILABLE",qualityReason:"A recalled batch cannot be released"});
    expect(forbiddenRelease.status,JSON.stringify(forbiddenRelease.body)).toBe(409);
    const recreate=await post(context.owner,qualityPath,{inventoryItemId:batchInventory.id,warehouseId:spareWarehouse.id,lotNumber:duplicateLot.lotNumber,productionDate:null,expiryDate:duplicateLot.expiryDate.toISOString().slice(0,10),notes:null});
    expect(recreate.status,JSON.stringify(recreate.body)).toBe(409);
    await expect(prisma.enterpriseStockLot.create({data:{organizationId,inventoryItemId:batchInventory.id,warehouseId:spareWarehouse.id,lotNumber:duplicateLot.lotNumber,expiryDate:duplicateLot.expiryDate,createdByUserId:fixture.owner.id}})).rejects.toThrow();
    const receiptPath=transferPath+"/"+transit.body.transfer.id+"/receive";
    const revised = await post(context.owner, unitConversions, { ...conversionInput, factor: "16", expectedVersion: 1 });
    expect(revised.status, JSON.stringify(revised.body)).toBe(201);
    const received=await post(context.owner,receiptPath,{revision:dispatch.body.transfer.revision,comment:"Recalled batch received into physically segregated zone"});
    expect(received.status,JSON.stringify(received.body)).toBe(200);
    expect(received.body.transfer.status).toBe("COMPLETED");
    expect(received.body.transfer.lines[0].unitConversionJson).toEqual(transit.body.transfer.lines[0].unitConversionJson);
    const receivedLot=await prisma.enterpriseStockLot.findFirstOrThrow({where:{organizationId,inventoryItemId:batchInventory.id,warehouseId:spareWarehouse.id,lotNumber:duplicateLot.lotNumber}});
    expect(receivedLot.status).toBe("QUARANTINED");
    expect(receivedLot.recallReference).toBe(recall.body.recallReference);
    const receivedBalance=await prisma.enterpriseInventoryBalance.findFirstOrThrow({where:{organizationId,warehouseId:spareWarehouse.id,stockLotId:receivedLot.id}});
    expect(receivedBalance.quantityOnHand.equals(1)).toBe(true);
    const replayReceipt=await post(context.owner,receiptPath,{revision:dispatch.body.transfer.revision,comment:"Replay"});
    expect(replayReceipt.status).toBe(409);
    expect(await prisma.enterpriseStockMovement.count({where:{organizationId,sourceEntityId:transit.body.transfer.id,movementType:"TRANSFER_IN"}})).toBe(1);
    // Transfer is an asset relocation, not an independent acquisition or sale.
    // Both generic finance actions must reject it before any cost or journal write.
    const transferMovements=await prisma.enterpriseStockMovement.findMany({where:{organizationId,sourceEntityType:"EnterpriseStockTransfer",sourceEntityId:transit.body.transfer.id},orderBy:{id:"asc"}});
    expect(transferMovements).toHaveLength(2);
    const transferLayerScope={organizationId,inventoryItemId:batchInventory.id};
    const transferFinanceSnapshot=async()=>({
      layers:await prisma.enterpriseInventoryCostLayer.findMany({where:transferLayerScope,orderBy:{id:"asc"}}),
      events:await prisma.enterpriseInventoryAccountingEvent.findMany({where:transferLayerScope,orderBy:{id:"asc"}}),
      journals:await prisma.enterpriseJournalEntry.count({where:{organizationId}}),
      balances:await prisma.enterpriseInventoryBalance.findMany({where:transferLayerScope,orderBy:{id:"asc"}}),
    });
    const beforeTransferFinance=await transferFinanceSnapshot();
    for(const movement of transferMovements){
      const receipt=movement.direction==="IN";
      const response=await post(context.owner,base+"/stock-movements/"+movement.id+(receipt?"/value-receipt":"/value-issue"),receipt?{currencyCode:fixture.currencyCode,unitCost:"7"}:{currencyCode:fixture.currencyCode});
      expect(response.status,JSON.stringify(response.body)).toBe(409);
      expect(response.body.error).toBe("INVENTORY_TRANSFER_VALUATION_WORKFLOW_REQUIRED");
    }
    expect(await transferFinanceSnapshot()).toEqual(beforeTransferFinance);

    // Structural PostgreSQL contract for the new evidence tables. The
    // synthetic PREPARED records deliberately never commit; this is not an
    // assertion that the existing physical transfer was valued by the service.
    const schemaDispatchMovement=transferMovements.find(row=>row.direction==="OUT");
    expect(schemaDispatchMovement?.sourceLineId).toBeTruthy();
    const evidenceId=transit.body.transfer.id+"-schema-proof";
    const rollbackEvidence=new Error("ROLLBACK_TRANSFER_SCHEMA_TEST");
    const insertEvidence=(tx,overrides={})=>tx.$executeRaw(Prisma.sql`
      INSERT INTO "EnterpriseInventoryTransferValuation"
        ("id","organizationId","transferLineId","dispatchMovementId","currencyCode",
          "quantity","unitCost","totalCost","sourceQuantityBefore","sourceQuantityAfter",
          "sourceValueBefore","sourceValueAfter","status","preparedByUserId","updatedAt")
      VALUES (${overrides.id||evidenceId},${overrides.organizationId||organizationId},
        ${schemaDispatchMovement.sourceLineId},${schemaDispatchMovement.id},${fixture.currencyCode},
        1,7,${overrides.totalCost??7},1,0,7,0,${overrides.status||"PREPARED"},
        ${fixture.owner.id},CURRENT_TIMESTAMP)
    `);
    await expect(prisma.$transaction(async tx=>{
      await insertEvidence(tx);
      const evidence=await tx.enterpriseInventoryTransferValuation.findUniqueOrThrow({where:{id:evidenceId}});
      expect(evidence.status).toBe("PREPARED");
      expect(evidence.totalCost.equals(7)).toBe(true);
      expect(evidence.receiptMovementId).toBeNull();
      throw rollbackEvidence;
    })).rejects.toThrow("ROLLBACK_TRANSFER_SCHEMA_TEST");
    const expectSqlState=async (action,sqlState)=>{
      let error=null;
      try{await action();}catch(caught){error=caught;}
      expect(error?.code).toBe("P2010");
      expect(error?.meta?.code).toBe(sqlState);
    };
    await expectSqlState(()=>prisma.$transaction(tx=>insertEvidence(tx,{totalCost:8})),"23514");
    await expectSqlState(()=>prisma.$transaction(tx=>insertEvidence(tx,{status:"IN_TRANSIT"})),"23514");
    await expectSqlState(()=>prisma.$transaction(tx=>insertEvidence(tx,{status:"RECEIVED"})),"23514");
    await expectSqlState(()=>prisma.$transaction(tx=>insertEvidence(tx,{organizationId:organizationId+"-foreign"})),"23503");
    await expectSqlState(()=>prisma.$transaction(async tx=>{
      await insertEvidence(tx);
      await insertEvidence(tx,{id:evidenceId+"-duplicate"});
    }),"23505");
    expect(await prisma.enterpriseInventoryTransferValuation.count({where:{organizationId,transferLineId:schemaDispatchMovement.sourceLineId}})).toBe(0);
    expect(await transferFinanceSnapshot()).toEqual(beforeTransferFinance);


    const traceRes=await context.owner.request.get(qualityPath+"?view=trace&lotId="+encodeURIComponent(recallBefore.id));
    expect(traceRes.status()).toBe(200);
    const trace=await traceRes.json();
    expect(trace.lot.recallReference).toBe(recall.body.recallReference);
    expect(trace.items.some(row=>row.id===duplicateMovement.id)).toBe(true);
    expect(trace.items.some(row=>row.movementType==="TRANSFER_IN"&&row.stockLot.recallReference===recall.body.recallReference)).toBe(true);
    expect(trace.items.some(row=>row.movementType==="LOT_WRITE_OFF")).toBe(true);
    expect(trace.items.some(row=>row.movementType==="SALE_FULFILLMENT")).toBe(true);
    expect(trace.items.some(row=>row.movementType==="RETURN_IN")).toBe(true);
    expect(trace.items.every(row=>row.stockLot.lotNumber===duplicateLot.lotNumber)).toBe(true);

    // Non-sellable return: credit/refund, no fictitious stock replenishment,
    // physical custody from the original issue, then independent disposal.
    const isolatedPayload={...returnPayload,idempotencyKey:batchKey+"-custody",reason:"Physically returned recalled batch in quarantine",lines:[{checkoutLineId:batchCheckout.lines[0].id,quantity:"1",stockDisposition:"QUARANTINE",lotAllocations:[{stockLotId:batches[1].lot.id,quantity:"1"}]}]};
    const ir=await post(context.cashier,rbase,isolatedPayload);
    expect(ir.status,JSON.stringify(ir.body)).toBe(201);
    const isolatedPath=rbase+"/"+ir.body.request.id;
    const ii=await post(context.inspector,isolatedPath+"/inspection",{revision:ir.body.request.revision,receivedAndInspected:true,confirmedBatchSelection:true,notes:"Recalled batch physically received and isolated"});
    expect(ii.status,JSON.stringify(ii.body)).toBe(200);
    const idc=await post(context.owner,isolatedPath+"/decision",{decision:"APPROVE",revision:ii.body.request.revision});
    expect(idc.status,JSON.stringify(idc.body)).toBe(200);
    const ip=await post(context.preparer,isolatedPath+"/prepare",{revision:idc.body.request.revision});
    expect(ip.status,JSON.stringify(ip.body)).toBe(201);
    const isolatedRefund=await prisma.enterprisePayment.findUniqueOrThrow({where:{id:ip.body.request.refundPaymentId}});
    const isolatedCredit=await prisma.enterpriseSalesCreditNote.findUniqueOrThrow({where:{id:ip.body.request.salesCreditNoteId}});
    await ensureStepUp(context.owner,ownerPassword);
    expect((await post(context.owner,base+"/payments/"+isolatedRefund.id+"/transition",{action:"APPROVE",revision:isolatedRefund.revision})).status).toBe(200);
    expect((await post(context.owner,base+"/sales-credit-notes/"+isolatedCredit.id+"/transition",{action:"APPROVE",revision:isolatedCredit.revision})).status).toBe(200);
    await ensureStepUp(context.returnSettler,cashierPassword);
    const isolatedSettlePayload={revision:ip.body.request.revision,reason:"Verified physical custody and independent financial approvals"};
    const isettled=await post(context.returnSettler,isolatedPath+"/settle",isolatedSettlePayload);
    expect(isettled.status,JSON.stringify(isettled.body)).toBe(200);
    const custody=await prisma.enterpriseInventoryReturnCustody.findFirstOrThrow({where:{organizationId,returnLine:{returnRequestId:ir.body.request.id}}});
    expect(custody.status).toBe("QUARANTINED");
    expect(custody.quantity.equals(1)).toBe(true);
    expect(custody.originalMovementId).toBe(issues.find(row=>row.stockLotId===batches[1].lot.id).id);
    expect((await batchStock(1)).equals(1)).toBe(true);
    expect(await prisma.enterpriseStockMovement.count({where:{organizationId,sourceEntityType:"EnterpriseRetailInvoiceReturnRequest",sourceEntityId:ir.body.request.id}})).toBe(0);
    expect((await post(context.returnSettler,isolatedPath+"/settle",isolatedSettlePayload)).body.idempotent).toBe(true);
    expect(await prisma.enterpriseInventoryReturnCustody.count({where:{organizationId,returnLine:{returnRequestId:ir.body.request.id}}})).toBe(1);
    const listedCustody=await context.owner.request.get(qualityPath+"?view=custody&search="+encodeURIComponent(batchKey));
    expect(listedCustody.status()).toBe(200);
    expect((await listedCustody.json()).items.some(row=>row.id===custody.id&&row.canRequest)).toBe(true);
    const recoveryProbePath=qualityPath+"?view=custody-recovery&custodyId="+encodeURIComponent(custody.id);
    const recoveryBefore=await context.owner.request.get(recoveryProbePath);
    expect(recoveryBefore.status(),await recoveryBefore.text()).toBe(409);
    expect((await recoveryBefore.json()).error).toBe("INVENTORY_RETURN_RECOVERY_LOT_UNSAFE");
    expect((await prisma.enterpriseInventoryReturnCustody.findUniqueOrThrow({where:{id:custody.id}})).revision).toBe(custody.revision);
    expect((await batchStock(1)).equals(1)).toBe(true);
    const requestedDisposal=await patchLot(context.owner,{custodyId:custody.id,revision:custody.revision,action:"REQUEST_DISPOSAL",reason:"Supplier recall requires safe physical disposal"});
    expect(requestedDisposal.status,JSON.stringify(requestedDisposal.body)).toBe(200);
    const custodyWarehouse=issues.find(row=>row.id===custody.originalMovementId).warehouseId;
    const pendingRegister=qualityPath+"?view=custody&status=DISPOSAL_PENDING&warehouseId="+encodeURIComponent(custodyWarehouse)+"&custodyId="+encodeURIComponent(custody.id);
    const pendingDisposalList=await context.owner.request.get(pendingRegister);
    expect(pendingDisposalList.status()).toBe(200);
    expect((await pendingDisposalList.json()).items.map(row=>row.id)).toEqual([custody.id]);
    const otherCustodyWarehouse=custodyWarehouse===spareWarehouse.id?fixture.warehouse.id:spareWarehouse.id;
    const otherDisposalList=await context.owner.request.get(qualityPath+"?view=custody&status=DISPOSAL_PENDING&warehouseId="+encodeURIComponent(otherCustodyWarehouse)+"&custodyId="+encodeURIComponent(custody.id));
    expect(otherDisposalList.status()).toBe(200);
    expect((await otherDisposalList.json()).items).toEqual([]);
    const disposalPayload={custodyId:custody.id,revision:requestedDisposal.body.revision,action:"CONFIRM_DISPOSAL",reason:"Physical destruction witnessed and recorded in E2E certificate"};
    const selfDisposal=await patchLot(context.owner,disposalPayload);
    expect(selfDisposal.status).toBe(403);
    const attested=await patchLot(context.settler,disposalPayload);
    expect(attested.status,JSON.stringify(attested.body)).toBe(200);
    const disposed=await prisma.enterpriseInventoryReturnCustody.findUniqueOrThrow({where:{id:custody.id}});
    expect(disposed.status).toBe("DISPOSED");
    const completedDisposalList=await context.owner.request.get(pendingRegister);
    expect(completedDisposalList.status()).toBe(200);
    expect((await completedDisposalList.json()).items).toEqual([]);
    expect(disposed.disposedByUserId).toBe(fixture.settler.id);
    expect(disposed.disposalEvidence).toBe(disposalPayload.reason);
    expect((await patchLot(context.settler,disposalPayload)).status).toBe(409);
    expect((await batchStock(1)).equals(1)).toBe(true);

    // #1212 Historical stock: independent approval, no new acquisition,
    // unchanged inventory accounting value, then controlled lot activation.
    const historyKey=batchKey+"-HIST";
    const historicalProduct=await prisma.enterpriseCatalogItem.create({data:{organizationId,code:historyKey,sku:historyKey,name:"E2E legacy stock "+historyKey,normalizedName:historyKey.toLowerCase(),itemType:"PRODUCT",unitOfMeasureId:fixture.product.unitOfMeasureId,indicativeSalePrice:20,indicativeCost:7,currency:fixture.currencyCode,taxable:false,trackInventory:true,createdByUserId:fixture.owner.id}});
    const historicalInventory=await prisma.enterpriseInventoryItem.create({data:{organizationId,catalogItemId:historicalProduct.id,lotTracking:false,expiryTracking:false,createdByUserId:fixture.owner.id}});
    const historicalBalance=await prisma.enterpriseInventoryBalance.create({data:{organizationId,inventoryItemId:historicalInventory.id,warehouseId:fixture.warehouse.id,quantityOnHand:100}});
    const historicalMovement=await prisma.enterpriseStockMovement.create({data:{organizationId,inventoryItemId:historicalInventory.id,warehouseId:fixture.warehouse.id,movementType:"OPENING_BALANCE",direction:"IN",quantity:100,balanceAfter:100,idempotencyKey:historyKey+"-opening",createdByUserId:fixture.owner.id}});
    const historicalLayer=await prisma.enterpriseInventoryCostLayer.create({data:{organizationId,inventoryItemId:historicalInventory.id,warehouseId:fixture.warehouse.id,sourceMovementId:historicalMovement.id,valuationMethod:"WEIGHTED_AVERAGE",quantity:100,remainingQuantity:100,unitCost:7,totalCost:700,currencyCode:fixture.currencyCode,effectiveAt:new Date()}});
    const policyPath=base+"/inventory/item-policy";
    const changePolicy=async ()=>{const response=await context.owner.request.put(policyPath,{data:{inventoryItemId:historicalInventory.id,revision:historicalInventory.revision,minimumQuantity:10,reorderQuantity:25,lotTracking:true,expiryTracking:true},headers:{origin:baseUrl,referer:baseUrl+"/enterprise-modules/INVENTORY_LOGISTICS"}});return {status:response.status(),body:await response.json().catch(()=>null)};};
    const premature=await changePolicy();expect(premature.status,JSON.stringify(premature.body)).toBe(409);
    const allocationPayload={sourceBalanceId:historicalBalance.id,sourceBalanceRevision:historicalBalance.revision,itemRevision:historicalInventory.revision,approverUserId:fixture.settler.id,reason:"Physical historical reconciliation by identified lots",idempotencyKey:historyKey+"-allocation",allocations:[{lotNumber:"HIST-A",productionDate:null,expiryDate:batches[0].lot.expiryDate.toISOString().slice(0,10),quantity:"30"},{lotNumber:"HIST-B",productionDate:null,expiryDate:batches[1].lot.expiryDate.toISOString().slice(0,10),quantity:"70"}]};
    // The common approval workspace is a real prerequisite, not an implicit
    // privilege of a stock approver. Verify fail-closed before enabling it.
    await prisma.enterpriseModule.upsert({
      where: { organizationId_moduleCode: { organizationId, moduleCode: "VALIDATIONS" } },
      update: { isEnabled: false, requiresPlanLevel: "BUSINESS" },
      create: { organizationId, moduleCode: "VALIDATIONS", labelFr: "Validations", labelEn: "Approvals",
        moduleCategory: "OPERATIONS", isEnabled: false, isCore: false, requiresPlanLevel: "BUSINESS", sortOrder: 30 },
    });
    const unavailableApproval = await post(context.owner, policyPath, allocationPayload);
    expect(unavailableApproval.status, JSON.stringify(unavailableApproval.body)).toBe(403);
    expect(unavailableApproval.body.error).toBe("STOCK_RECLASS_VALIDATIONS_REQUIRED");
    expect(await prisma.enterpriseStockLotReclassification.count({ where: { organizationId, sourceBalanceId: historicalBalance.id } })).toBe(0);
    expect((await prisma.enterpriseInventoryBalance.findUniqueOrThrow({ where: { id: historicalBalance.id } })).quantityOnHand.equals(100)).toBe(true);
    await prisma.enterpriseModule.update({
      where: { organizationId_moduleCode: { organizationId, moduleCode: "VALIDATIONS" } },
      data: { isEnabled: true },
    });
    const invalid=await post(context.owner,policyPath,{...allocationPayload,allocations:[{...allocationPayload.allocations[0],quantity:"29"},allocationPayload.allocations[1]]});
    expect(invalid.status,JSON.stringify(invalid.body)).toBe(409);
    const allocatedRequest=await post(context.owner,policyPath,allocationPayload);
    expect(allocatedRequest.status,JSON.stringify(allocatedRequest.body)).toBe(201);
    const allocatedReplay=await post(context.owner,policyPath,allocationPayload);
    expect(allocatedReplay.status,JSON.stringify(allocatedReplay.body)).toBe(200);
    expect(allocatedReplay.body.approvalId).toBe(allocatedRequest.body.approvalId);
    expect((await prisma.enterpriseInventoryBalance.findUniqueOrThrow({where:{id:historicalBalance.id}})).quantityOnHand.equals(100)).toBe(true);
    const allocationApproval=await prisma.enterpriseApproval.findUniqueOrThrow({where:{id:allocatedRequest.body.approvalId}});
    const allocationApprovalPath=base+"/approvals/"+allocationApproval.id+"/actions";
    const review=await post(context.settler,allocationApprovalPath,{action:"PREPARE_REVIEW",revision:allocationApproval.revision});
    expect(review.status,JSON.stringify(review.body)).toBe(200);
    const approveAllocation={action:"APPROVE",revision:allocationApproval.revision,reviewedVersionId:review.body.submissionVersion.id};
    const selfAllocation=await post(context.owner,allocationApprovalPath,approveAllocation);
    expect(selfAllocation.status).toBe(403);
    const allocated=await post(context.settler,allocationApprovalPath,approveAllocation);
    expect(allocated.status,JSON.stringify(allocated.body)).toBe(200);
    const historicalRows=await prisma.enterpriseInventoryBalance.findMany({where:{organizationId,inventoryItemId:historicalInventory.id},include:{stockLot:true}});
    expect(historicalRows.length).toBe(3);
    expect(historicalRows.reduce((sum,row)=>sum.plus(row.quantityOnHand),new Prisma.Decimal(0)).equals(100)).toBe(true);
    expect(historicalRows.find(row=>row.stockLotId===null).quantityOnHand.isZero()).toBe(true);
    expect(historicalRows.filter(row=>row.stockLotId).map(row=>[row.stockLot.lotNumber,Number(row.quantityOnHand)]).sort()).toEqual([["HIST-A",30],["HIST-B",70]]);
    expect(await prisma.enterpriseInventoryCostLayer.count({where:{organizationId,inventoryItemId:historicalInventory.id}})).toBe(1);
    const sameCostLayer=await prisma.enterpriseInventoryCostLayer.findUniqueOrThrow({where:{id:historicalLayer.id}});
    expect(sameCostLayer.remainingQuantity.equals(100)).toBe(true);
    expect(sameCostLayer.totalCost.equals(700)).toBe(true);
    expect(await prisma.enterpriseInventoryAccountingEvent.count({where:{organizationId,inventoryItemId:historicalInventory.id}})).toBe(0);
    const reclassMovements=await prisma.enterpriseStockMovement.findMany({where:{organizationId,inventoryItemId:historicalInventory.id,sourceEntityType:"EnterpriseStockLotReclassification"}});
    expect(reclassMovements).toHaveLength(3);
    expect(reclassMovements.reduce((sum,row)=>sum+(row.direction==="IN"?1:-1)*Number(row.quantity),0)).toBe(0);
    expect((await changePolicy()).status).toBe(200);
    const activeHistory=await prisma.enterpriseInventoryItem.findUniqueOrThrow({where:{id:historicalInventory.id}});
    expect(activeHistory.lotTracking&&activeHistory.expiryTracking).toBe(true);
    const countPath=base+"/inventory-counts";
    const countedA=historicalRows.find(row=>row.stockLot?.lotNumber==="HIST-A");
    const countRequest=await post(context.owner,countPath,{warehouseId:fixture.warehouse.id,countType:"SPOT",approverUserId:fixture.settler.id,lines:[{inventoryItemId:historicalInventory.id,stockLotId:countedA.stockLotId,countedQuantity:30}]});
    expect(countRequest.status,JSON.stringify(countRequest.body)).toBe(201);
    expect(countRequest.body.count.lines).toHaveLength(1);
    expect(countRequest.body.count.lines[0].organizationId).toBe(organizationId);
    expect(Number(countRequest.body.count.lines[0].expectedQuantity)).toBe(30);
    const finishedCount=await post(context.settler,countPath+"/"+countRequest.body.count.id+"/decision",{decision:"APPROVE",revision:countRequest.body.count.revision});
    expect(finishedCount.status,JSON.stringify(finishedCount.body)).toBe(200);
    expect(finishedCount.body.count.status).toBe("COMPLETED");
    expect(await prisma.enterpriseStockMovement.count({where:{organizationId,sourceEntityType:"EnterpriseInventoryCount",sourceEntityId:countRequest.body.count.id}})).toBe(0);


    // Purchase adapter and valuation: rejected recalled batches must roll back
    // the purchase status, canonical receipt, balances and movements together.
    async function orderForPurchase(product,amount,suffix,supplierId){
      const purchase=await prisma.enterprisePurchase.create({data:{organizationId,reference:batchKey+"-"+suffix,title:"Receipt E2E "+suffix,status:"ORDERED",supplierId,requestedByUserId:fixture.owner.id,buyerUserId:fixture.owner.id,currency:fixture.currencyCode,subtotalAmount:7*amount,totalAmount:7*amount,orderedAt:new Date(),createdByUserId:fixture.owner.id,items:{create:{description:product.name,quantity:amount,unit:"UNIT",unitPrice:7,lineSubtotal:7*amount,taxAmount:0,lineTotal:7*amount}}},include:{items:true}});
      await prisma.enterprisePurchaseItemCatalogLink.create({data:{organizationId,purchaseItemId:purchase.items[0].id,catalogItemId:product.id,unitOfMeasureId:product.unitOfMeasureId,expectedItemType:"GOODS"}});
      return purchase;
    }
    const recalledPurchase=await orderForPurchase(batchProduct,1,"RECALLED-PO");
    const recalledReceipt=await post(context.owner,base+"/purchases/"+recalledPurchase.id+"/receive",{revision:recalledPurchase.revision,receivedAt:new Date().toISOString(),warehouseId:fixture.warehouse.id,items:[{purchaseItemId:recalledPurchase.items[0].id,quantityReceived:1}],lotAllocations:[{purchaseItemId:recalledPurchase.items[0].id,batches:[{lotNumber:duplicateLot.lotNumber,productionDate:null,expiryDate:duplicateLot.expiryDate.toISOString().slice(0,10),quantity:1}]}]});
    expect(recalledReceipt.status,JSON.stringify(recalledReceipt.body)).toBe(409);
    expect(recalledReceipt.body.error).toBe("RECEIPT_BATCH_RECALLED");
    expect((await prisma.enterprisePurchase.findUniqueOrThrow({where:{id:recalledPurchase.id}})).status).toBe("ORDERED");
    expect(await prisma.enterprisePurchaseReceipt.count({where:{organizationId,purchaseId:recalledPurchase.id}})).toBe(0);
    // Supplier, buyer and invoice use the canonical Procurement/Finance
    // references, not a synthetic supplier name or a fabricated ledger entry.
    const supplierName="E2E supplier "+historyKey;
    const supplier=await prisma.enterpriseSupplier.create({data:{organizationId,legalName:supplierName,displayName:supplierName,normalizedName:supplierName.toLowerCase(),status:"ACTIVE",createdByUserId:fixture.owner.id}});
    const supplierParty=await prisma.enterpriseBusinessParty.create({data:{organizationId,partyType:"ORGANIZATION",legalName:supplierName,displayName:supplierName,normalizedName:supplierName.toLowerCase(),code:historyKey+"-SUPPLIER",status:"ACTIVE",createdByUserId:fixture.owner.id}});
    await prisma.enterpriseBusinessPartyRole.create({data:{organizationId,businessPartyId:supplierParty.id,roleCode:"SUPPLIER",status:"ACTIVE",createdByUserId:fixture.owner.id}});
    await prisma.enterpriseSupplierPartyLink.create({data:{organizationId,supplierId:supplier.id,businessPartyId:supplierParty.id,createdByUserId:fixture.owner.id}});
    await prisma.enterpriseModule.upsert({where:{organizationId_moduleCode:{organizationId,moduleCode:"FINANCE_PAYABLES"}},update:{isEnabled:true,requiresPlanLevel:"BUSINESS"},create:{organizationId,moduleCode:"FINANCE_PAYABLES",labelFr:"Achats & dettes",labelEn:"Purchases & payables",moduleCategory:"FINANCE",isEnabled:true,isCore:false,requiresPlanLevel:"BUSINESS",sortOrder:30}});
    const normalPurchase=await orderForPurchase(historicalProduct,10,"NORMAL-PO",supplier.id);
    const purchaseReceiptPath=base+"/purchases/"+normalPurchase.id+"/receive";
    const purchasePayload={revision:normalPurchase.revision,receivedAt:new Date().toISOString(),warehouseId:fixture.warehouse.id,items:[{purchaseItemId:normalPurchase.items[0].id,quantityReceived:10}],lotAllocations:[{purchaseItemId:normalPurchase.items[0].id,batches:[{lotNumber:"PURCHASE-A",productionDate:null,expiryDate:allocationPayload.allocations[0].expiryDate,quantity:4},{lotNumber:"PURCHASE-B",productionDate:null,expiryDate:allocationPayload.allocations[1].expiryDate,quantity:6}]}]};
    const wrongReceipt=await post(context.owner,purchaseReceiptPath,{...purchasePayload,lotAllocations:[{...purchasePayload.lotAllocations[0],batches:[{...purchasePayload.lotAllocations[0].batches[0],quantity:3},purchasePayload.lotAllocations[0].batches[1]]}]});
    expect(wrongReceipt.status,JSON.stringify(wrongReceipt.body)).toBe(409);
    expect(await prisma.enterprisePurchaseReceipt.count({where:{organizationId,purchaseId:normalPurchase.id}})).toBe(0);
    const purchaseReceipt=await post(context.owner,purchaseReceiptPath,purchasePayload);
    expect(purchaseReceipt.status,JSON.stringify(purchaseReceipt.body)).toBe(201);
    expect(purchaseReceipt.body.purchase.status).toBe("RECEIVED");
    const movementsReceived=await prisma.enterpriseStockMovement.findMany({where:{organizationId,sourceEntityType:"EnterprisePurchaseReceipt",sourceEntityId:purchaseReceipt.body.receipt.id,movementType:"PURCHASE_RECEIPT"},include:{stockLot:true}});
    expect(movementsReceived.map(row=>[row.stockLot.lotNumber,Number(row.quantity)]).sort()).toEqual([["PURCHASE-A",4],["PURCHASE-B",6]]);
    // Purchase detail must expose every canonical receipt movement, not just
    // the compatibility link to the first batch. Read access never mutates stock.
    const receiptTracePath=base+"/purchases/"+normalPurchase.id+"?view=receipt-lots";
    const firstTrace=await context.owner.request.get(receiptTracePath+"&pageSize=1&page=1");
    expect(firstTrace.status(),await firstTrace.text()).toBe(200);
    const firstTraceBody=await firstTrace.json();
    expect(firstTraceBody.pagination.total).toBe(2);
    expect(firstTraceBody.pagination.pageCount).toBe(2);
    expect(firstTraceBody.items).toHaveLength(1);
    const secondTrace=await context.owner.request.get(receiptTracePath+"&pageSize=1&page=2");
    expect(secondTrace.status(),await secondTrace.text()).toBe(200);
    const secondTraceBody=await secondTrace.json();
    const actualTrace=[...firstTraceBody.items,...secondTraceBody.items];
    expect(actualTrace.map(row=>[row.stockLot.lotNumber,Number(row.quantity)]).sort()).toEqual([["PURCHASE-A",4],["PURCHASE-B",6]]);
    expect(actualTrace.every(row=>row.receiptReference===purchaseReceipt.body.receipt.reference&&row.warehouse.name===fixture.warehouse.name)).toBe(true);
    const traceUnit=await prisma.enterpriseUnitOfMeasure.findFirstOrThrow({where:{organizationId,id:historicalProduct.unitOfMeasureId}});
    expect(actualTrace.every(row=>row.inventoryItem.catalogItem.unitOfMeasure.decimalScale===traceUnit.decimalScale)).toBe(true);
    expect(new Set(actualTrace.map(row=>row.id))).toEqual(new Set(movementsReceived.map(row=>row.id)));
    const searchedTrace=await context.owner.request.get(receiptTracePath+"&search=PURCHASE-B");
    expect(searchedTrace.status(),await searchedTrace.text()).toBe(200);
    expect((await searchedTrace.json()).items.map(row=>row.stockLot.lotNumber)).toEqual(["PURCHASE-B"]);
    const rejectedTrace=await context.owner.request.get(base+"/purchases/"+recalledPurchase.id+"?view=receipt-lots");
    expect(rejectedTrace.status(),await rejectedTrace.text()).toBe(200);
    expect((await rejectedTrace.json()).pagination.total).toBe(0);
    const deniedTrace=await context.cashier.request.get(receiptTracePath);
    expect([403,404]).toContain(deniedTrace.status());
    expect(await prisma.enterpriseStockMovement.count({where:{organizationId,sourceEntityType:"EnterprisePurchaseReceipt",sourceEntityId:purchaseReceipt.body.receipt.id}})).toBe(2);

    await ensureStepUp(context.owner,ownerPassword);
    for(const movement of movementsReceived){
      const valued=await post(context.owner,base+"/stock-movements/"+movement.id+"/value-receipt",{unitCost:"7",currencyCode:fixture.currencyCode});
      expect(valued.status,JSON.stringify(valued.body)).toBe(200);
      expect(valued.body.event.status).toBe("POSTED");
      const repeated=await post(context.owner,base+"/stock-movements/"+movement.id+"/value-receipt",{unitCost:"7",currencyCode:fixture.currencyCode});
      expect(repeated.status,JSON.stringify(repeated.body)).toBe(200);expect(repeated.body.event.id).toBe(valued.body.event.id);
    }
    const receiptValuations=await prisma.enterpriseInventoryAccountingEvent.findMany({where:{organizationId,stockMovementId:{in:movementsReceived.map(row=>row.id)},eventType:"RECEIPT"}});
    expect(receiptValuations).toHaveLength(2);
    expect(receiptValuations.reduce((sum,row)=>sum.plus(row.totalCost),new Prisma.Decimal(0)).equals(70)).toBe(true);
    expect(receiptValuations.every(row=>row.status==="POSTED"&&row.journalEntryId)).toBe(true);
    const receiptBalances=await prisma.enterpriseInventoryBalance.findMany({where:{organizationId,inventoryItemId:historicalInventory.id}});
    expect(receiptBalances.reduce((sum,row)=>sum.plus(row.quantityOnHand),new Prisma.Decimal(0)).equals(110)).toBe(true);

    // Return feasibility is deliberately read-only until the independent
    // dispatch/credit reconciliation workflow is implemented. Check the real
    // original receipt, lot, valuation, posted supplier invoice and ledger.
    const returnedSource=movementsReceived.find(row=>row.stockLot.lotNumber==="PURCHASE-A");
    const returnCheck=base+"/purchases/"+normalPurchase.id+"?view=supplier-return-preflight&movementId="+encodeURIComponent(returnedSource.id);
    const availableCheck=await context.owner.request.get(returnCheck+"&quantity=2",{headers:{"Accept-Language":"fr"}});
    expect(availableCheck.status(),await availableCheck.text()).toBe(409);
    expect((await availableCheck.json()).error).toBe("SUPPLIER_RETURN_ISOLATE_FIRST");
    const isolatedSupplierLot=await patchLot(context.owner,{id:returnedSource.stockLotId,revision:returnedSource.stockLot.revision,status:"QUARANTINED",qualityReason:"E2E supplier return awaiting evidence"});
    expect(isolatedSupplierLot.status,JSON.stringify(isolatedSupplierLot.body)).toBe(200);
    const tooMuch=await context.owner.request.get(returnCheck+"&quantity=5");
    expect(tooMuch.status(),await tooMuch.text()).toBe(409);
    expect((await tooMuch.json()).error).toBe("SUPPLIER_RETURN_QUANTITY_INVALID");
    const invalidPrecision=await context.owner.request.get(returnCheck+"&quantity=1.0000001");
    expect(invalidPrecision.status()).toBe(400);
    const microPrecision=await context.owner.request.get(returnCheck+"&quantity=1.000001");
    // The fixture uses a unit that cannot represent a micro-piece. Reject
    // its precision before evaluating the independent invoice prerequisite.
    const returnFixtureUnit=await prisma.enterpriseUnitOfMeasure.findFirstOrThrow({where:{organizationId,id:historicalProduct.unitOfMeasureId}});
    expect(returnFixtureUnit.decimalScale).toBeLessThan(6);
    expect(microPrecision.status(),await microPrecision.text()).toBe(400);
    expect((await microPrecision.json()).error).toBe("INVENTORY_UNIT_QUANTITY_PRECISION");
    const missingInvoice=await context.owner.request.get(returnCheck+"&quantity=2");
    expect(missingInvoice.status(),await missingInvoice.text()).toBe(409);
    expect((await missingInvoice.json()).error).toBe("SUPPLIER_RETURN_INVOICE_REQUIRED");
    const wrongPurchase=await context.owner.request.get(base+"/purchases/"+recalledPurchase.id+"?view=supplier-return-preflight&movementId="+encodeURIComponent(returnedSource.id)+"&quantity=2");
    expect(wrongPurchase.status()).toBe(404);
    const unauthorizedPreview=await context.cashier.request.get(returnCheck+"&quantity=2");
    expect([403,404]).toContain(unauthorizedPreview.status());

    // Seed an already approved invoice; posting itself uses the real Finance
    // endpoint, which creates its journal, payable and canonical posting batch.
    const supplierInvoice=await prisma.enterpriseSupplierInvoice.create({data:{
      organizationId,number:historyKey+"-BILL",supplierId:supplier.id,businessPartyId:supplierParty.id,
      purchaseId:normalPurchase.id,purchaseReceiptId:purchaseReceipt.body.receipt.id,status:"APPROVED",
      invoiceDate:new Date(),currencyCode:fixture.currencyCode,subtotal:"70",taxTotal:"0",grandTotal:"70",outstandingAmount:"70",
      approvedAt:new Date(),approvedByUserId:fixture.settler.id,createdByUserId:fixture.owner.id,
      items:{create:{catalogItemId:historicalProduct.id,description:historicalProduct.name,quantity:"10",unitPrice:"7",netAmount:"70",taxAmount:"0",totalAmount:"70"}},
      threeWayMatch:{create:{purchaseId:normalPurchase.id,purchaseReceiptId:purchaseReceipt.body.receipt.id,quantityVariance:0,priceVariance:0,taxVariance:0,currencyMatches:true,supplierMatches:true,withinTolerance:true,status:"MATCHED",checkedAt:new Date()}}
    }});
    await ensureStepUp(context.owner,ownerPassword);
    const postedSupplierInvoice=await post(context.owner,base+"/supplier-invoices/"+supplierInvoice.id+"/transition",{action:"POST",revision:supplierInvoice.revision});
    expect(postedSupplierInvoice.status,JSON.stringify(postedSupplierInvoice.body)).toBe(200);
    const supplierPayable=await prisma.enterprisePayable.findUniqueOrThrow({where:{supplierInvoiceId:supplierInvoice.id}});
    expect(supplierPayable.outstandingAmount.equals(70)).toBe(true);
    const snapshotBeforeCheck={
      movements:await prisma.enterpriseStockMovement.count({where:{organizationId,inventoryItemId:historicalInventory.id}}),
      valuation:await prisma.enterpriseInventoryAccountingEvent.count({where:{organizationId,inventoryItemId:historicalInventory.id}}),
      journals:await prisma.enterpriseJournalEntry.count({where:{organizationId}}),
      adjustments:await prisma.enterpriseStockAdjustment.count({where:{organizationId,inventoryItemId:historicalInventory.id}}),
      credits:await prisma.enterpriseSupplierCreditNote.count({where:{organizationId,supplierInvoiceId:supplierInvoice.id}})
    };
    const validPreview=await context.owner.request.get(returnCheck+"&quantity=2",{headers:{"Accept-Language":"en"}});
    expect(validPreview.status(),await validPreview.text()).toBe(200);
    const validPreviewBody=await validPreview.json();
    expect(validPreviewBody).toMatchObject({eligible:true,readOnly:true,quantity:"2",remaining:"4",unitCost:"7",totalCost:"14",currencyCode:fixture.currencyCode,receiptReference:purchaseReceipt.body.receipt.reference,invoiceReference:supplierInvoice.number});
    // A known historical unit change must fail even when two units are an
    // integer and all financial evidence is otherwise valid.
    const returnCatalogLink=await prisma.enterprisePurchaseItemCatalogLink.findFirstOrThrow({where:{organizationId,purchaseItemId:normalPurchase.items[0].id}});
    const returnStockUnit=await prisma.enterpriseUnitOfMeasure.findFirstOrThrow({where:{organizationId,id:historicalProduct.unitOfMeasureId}});
    try {
      await prisma.enterprisePurchaseItemCatalogLink.updateMany({where:{organizationId,id:returnCatalogLink.id},data:{unitCodeSnapshot:returnStockUnit.code === "OLD-UNIT" ? "FORMER-UNIT" : "OLD-UNIT",unitDecimalScale:returnStockUnit.decimalScale}});
      const staleUnitPreview=await context.owner.request.get(returnCheck+"&quantity=2");
      expect(staleUnitPreview.status(),await staleUnitPreview.text()).toBe(409);
      expect((await staleUnitPreview.json()).error).toBe("INVENTORY_UNIT_CONVERSION_REQUIRED");
    } finally {
      await prisma.enterprisePurchaseItemCatalogLink.updateMany({where:{organizationId,id:returnCatalogLink.id},data:{unitCodeSnapshot:returnCatalogLink.unitCodeSnapshot,unitDecimalScale:returnCatalogLink.unitDecimalScale}});
    }
    // Exercise the real purchase detail, not a detached copy of its validator.
    const returnPage=await context.owner.newPage();
    try {
      for(const width of [390,1440]) {
        await returnPage.setViewportSize({width,height:900});
        await returnPage.goto("/enterprise-modules/SUPPLIERS_PURCHASES?purchase="+encodeURIComponent(normalPurchase.id)+"&returnMovement="+encodeURIComponent(returnedSource.id));
        await returnPage.getByRole("button",{name:/^(Vérifier un retour fournisseur|Check supplier return)$/}).click();
        const form=returnPage.locator("[data-supplier-return-preflight]");
        const field=form.getByRole("textbox",{name:/Quantité à retourner|Quantity to return/});
        const checkButton=form.getByRole("button",{name:/^(Vérifier|Check)$/});
        await field.fill("1.000001");
        await expect(checkButton).toBeDisabled();
        await expect(field).toHaveAttribute("aria-invalid","true");
        await field.fill("5");
        await checkButton.click();
        await expect(form.getByRole("alert")).toBeVisible();
        await expect(field).toHaveValue("5");
        await field.fill("2");
        await checkButton.click();
        await expect(form.getByText(supplierInvoice.number,{exact:false})).toBeVisible();
        await expect(field).toHaveValue("2");
      }
    } finally { await returnPage.close(); }
    const repeatedPreview=await context.owner.request.get(returnCheck+"&quantity=2");
    expect(repeatedPreview.status()).toBe(200);
    expect(await repeatedPreview.json()).toEqual(validPreviewBody);
    expect(await prisma.enterpriseStockMovement.count({where:{organizationId,inventoryItemId:historicalInventory.id}})).toBe(snapshotBeforeCheck.movements);
    expect(await prisma.enterpriseInventoryAccountingEvent.count({where:{organizationId,inventoryItemId:historicalInventory.id}})).toBe(snapshotBeforeCheck.valuation);
    expect(await prisma.enterpriseJournalEntry.count({where:{organizationId}})).toBe(snapshotBeforeCheck.journals);
    expect(await prisma.enterpriseStockAdjustment.count({where:{organizationId,inventoryItemId:historicalInventory.id}})).toBe(snapshotBeforeCheck.adjustments);
    expect(await prisma.enterpriseSupplierCreditNote.count({where:{organizationId,supplierInvoiceId:supplierInvoice.id}})).toBe(snapshotBeforeCheck.credits);
    expect((await prisma.enterprisePayable.findUniqueOrThrow({where:{supplierInvoiceId:supplierInvoice.id}})).outstandingAmount.equals(70)).toBe(true);
    expect((await prisma.enterpriseInventoryBalance.findFirstOrThrow({where:{organizationId,stockLotId:returnedSource.stockLotId}})).quantityOnHand.equals(4)).toBe(true);

    // Formal return application binds the original receipt and accounting
    // proof to a separate independent review; approval is not dispatch.
    const returnCandidates=await context.owner.request.get(base+"/purchases/"+normalPurchase.id+"?view=supplier-return-approvers");
    expect(returnCandidates.status(),await returnCandidates.text()).toBe(200);
    const returnCandidatesBody=await returnCandidates.json();
    expect(returnCandidatesBody.candidates.some(row=>row.userId===fixture.settler.id)).toBe(true);
    expect(returnCandidatesBody.candidates.some(row=>row.userId===fixture.owner.id)).toBe(false);
    const submitReturnPath=base+"/purchases/"+normalPurchase.id+"?action=submit-supplier-return";
    const requestPayload={movementId:returnedSource.id,quantity:"2",reason:"Supplier agreed to review isolated defective units",approverUserId:fixture.settler.id,idempotencyKey:historyKey+"-supplier-return"};
    const fractionalReturnKey=historyKey+"-fractional-return";
    const fractionalReturn=await post(context.owner,submitReturnPath,{...requestPayload,quantity:"1.000001",idempotencyKey:fractionalReturnKey});
    expect(fractionalReturn.status,JSON.stringify(fractionalReturn.body)).toBe(400);
    expect(fractionalReturn.body.error).toBe("INVENTORY_UNIT_QUANTITY_PRECISION");
    expect(await prisma.enterpriseSupplierReturnRequest.count({where:{organizationId,sourceMovementId:returnedSource.id}})).toBe(0);
    expect(await prisma.enterpriseStockMovement.count({where:{organizationId,inventoryItemId:historicalInventory.id}})).toBe(snapshotBeforeCheck.movements);
    expect(await prisma.enterpriseJournalEntry.count({where:{organizationId}})).toBe(snapshotBeforeCheck.journals);
    const selfReturn=await post(context.owner,submitReturnPath,{...requestPayload,approverUserId:fixture.owner.id});
    expect(selfReturn.status,JSON.stringify(selfReturn.body)).toBe(403);
    expect(selfReturn.body.error).toBe("SUPPLIER_RETURN_INDEPENDENT_REQUIRED");
    const cashierReturn=await post(context.cashier,submitReturnPath,requestPayload);
    expect([403,404]).toContain(cashierReturn.status);
    // Withdraw a previously approved but undispatched dossier without rewriting
    // the original independent decision. The invoice slot is then reusable.
    {
      const prior=await post(context.owner,submitReturnPath,{...requestPayload,idempotencyKey:historyKey+"-withdrawal-test"});
      expect(prior.status,JSON.stringify(prior.body)).toBe(201);
      const priorId=prior.body.request.id,priorApprovalId=prior.body.approvalId;
      const priorCoordination=await context.settler.request.get(base+"/approvals/"+priorApprovalId+"/coordination");
      expect(priorCoordination.status()).toBe(200);
      const priorReview=await priorCoordination.json();
      const priorDecision=await post(context.settler,base+"/approvals/"+priorApprovalId+"/actions",{action:"APPROVE",revision:priorReview.approval.revision,reviewedVersionId:priorReview.versions[0].id});
      expect(priorDecision.status,JSON.stringify(priorDecision.body)).toBe(200);
      const priorApproved=await prisma.enterpriseSupplierReturnRequest.findFirstOrThrow({where:{organizationId,id:priorId}});
      const withdrawalPath=base+"/purchases/"+normalPurchase.id+"?action=withdraw-supplier-return";
      const withdrawalPayload={requestId:priorId,revision:priorApproved.revision,reason:"Supplier withdrew authorization before physical handover",confirmUndispatched:true};
      expect((await post(context.settler,withdrawalPath,withdrawalPayload)).status).toBe(403);
      expect((await post(context.owner,withdrawalPath,{...withdrawalPayload,confirmUndispatched:false})).status).toBe(400);
      expect((await post(context.owner,withdrawalPath,{...withdrawalPayload,reason:"short"})).status).toBe(400);
      expect((await post(context.owner,withdrawalPath,{...withdrawalPayload,revision:priorApproved.revision+1})).status).toBe(409);
      const withdrawn=await post(context.owner,withdrawalPath,withdrawalPayload);
      expect(withdrawn.status,JSON.stringify(withdrawn.body)).toBe(200);
      expect(withdrawn.body.request.status).toBe("CANCELLED");
      const replayWithdrawal=await post(context.owner,withdrawalPath,withdrawalPayload);
      expect(replayWithdrawal.status).toBe(200);expect(replayWithdrawal.body.idempotent).toBe(true);
      expect((await post(context.owner,withdrawalPath,{...withdrawalPayload,reason:"Another reason cannot overwrite evidence"})).status).toBe(409);
      const withdrawnRecord=await prisma.enterpriseSupplierReturnRequest.findFirstOrThrow({where:{organizationId,id:priorId}});
      expect(withdrawnRecord.cancelledAfterApprovalByUserId).toBe(fixture.owner.id);
      expect(withdrawnRecord.cancellationReason).toBe(withdrawalPayload.reason);
      expect(withdrawnRecord.decidedAt.getTime()).toBe(priorApproved.decidedAt.getTime());
      expect(withdrawnRecord.dispatchMovementId).toBeNull();
      expect(await prisma.enterpriseApprovalDecision.count({where:{organizationId,approvalId:priorApprovalId,decision:"APPROVE"}})).toBe(1);
      const historicalReview=await context.settler.request.get(base+"/approvals/"+priorApprovalId+"/coordination");
      expect(historicalReview.status()).toBe(200);
      const historicalReviewBody=await historicalReview.json();
      expect(historicalReviewBody.approval.status).toBe("APPROVED");
      expect(historicalReviewBody.supplierReturn).toMatchObject({status:"CANCELLED",cancellationReason:withdrawalPayload.reason});
      expect(historicalReviewBody.versions[0].id).toBe(priorReview.versions[0].id);
      expect((await post(context.owner,base+"/purchases/"+normalPurchase.id+"?action=dispatch-supplier-return",{requestId:priorId,revision:withdrawnRecord.revision,dispatchReference:historyKey+"-CANCELLED"})).status).toBe(409);
      expect(await prisma.enterpriseStockMovement.count({where:{organizationId,inventoryItemId:historicalInventory.id}})).toBe(snapshotBeforeCheck.movements);
      expect(await prisma.enterpriseInventoryAccountingEvent.count({where:{organizationId,inventoryItemId:historicalInventory.id}})).toBe(snapshotBeforeCheck.valuation);
      expect(await prisma.enterpriseJournalEntry.count({where:{organizationId}})).toBe(snapshotBeforeCheck.journals);
      expect((await prisma.enterpriseInventoryBalance.findFirstOrThrow({where:{organizationId,stockLotId:returnedSource.stockLotId}})).quantityOnHand.equals(4)).toBe(true);
      expect((await prisma.enterprisePayable.findUniqueOrThrow({where:{supplierInvoiceId:supplierInvoice.id}})).outstandingAmount.equals(70)).toBe(true);
    }
    const requestReturn=await post(context.owner,submitReturnPath,requestPayload);
    expect(requestReturn.status,JSON.stringify(requestReturn.body)).toBe(201);
    expect(requestReturn.body.request.status).toBe("PENDING_APPROVAL");
    const returnRequestId=requestReturn.body.request.id;
    const supplierApprovalId=requestReturn.body.approvalId;
    const returnRecord=await prisma.enterpriseSupplierReturnRequest.findFirstOrThrow({where:{organizationId,id:returnRequestId}});
    expect(returnRecord.sourceMovementId).toBe(returnedSource.id);
    expect(returnRecord.supplierInvoiceId).toBe(supplierInvoice.id);
    expect(returnRecord.totalCost.equals(14)).toBe(true);
    const replayReturn=await post(context.owner,submitReturnPath,requestPayload);
    expect(replayReturn.status,JSON.stringify(replayReturn.body)).toBe(200);
    expect(replayReturn.body.idempotent).toBe(true);
    expect(replayReturn.body.request.id).toBe(returnRequestId);
    const changedReturn=await post(context.owner,submitReturnPath,{...requestPayload,quantity:"1"});
    expect(changedReturn.status).toBe(409);
    const newReturn=await post(context.owner,submitReturnPath,{...requestPayload,idempotencyKey:historyKey+"-supplier-return-duplicate"});
    expect(newReturn.status,JSON.stringify(newReturn.body)).toBe(409);
    expect(newReturn.body.error).toBe("SUPPLIER_RETURN_ALREADY_OPEN");
    const reviewPath=base+"/approvals/"+supplierApprovalId+"/coordination";
    const reviewDenied=await context.cashier.request.get(reviewPath);
    expect([403,404]).toContain(reviewDenied.status());
    const reviewAllowed=await context.settler.request.get(reviewPath);
    expect(reviewAllowed.status(),await reviewAllowed.text()).toBe(200);
    const reviewBody=await reviewAllowed.json();
    expect(reviewBody.capabilities.canApprove).toBe(true);
    expect(reviewBody.capabilities.canDelegate).toBe(false);
    expect(reviewBody.versions).toHaveLength(1);
    expect(reviewBody.sourceDeepLink).toBe("/enterprise-modules/SUPPLIERS_PURCHASES?purchase="+encodeURIComponent(normalPurchase.id)+"&returnMovement="+encodeURIComponent(returnedSource.id));
    const exactSource=await context.settler.request.get(receiptTracePath+"&movementId="+encodeURIComponent(returnedSource.id));
    expect(exactSource.status(),await exactSource.text()).toBe(200);
    const exactSourceBody=await exactSource.json();
    expect(exactSourceBody.items.map(row=>row.id)).toEqual([returnedSource.id]);
    expect(exactSourceBody.items[0].supplierReturnRequest).toMatchObject({reference:returnRecord.reference,status:"PENDING_APPROVAL",approvalId:supplierApprovalId});
    expect(reviewBody.versions[0].snapshotJson).toMatchObject({reference:returnRecord.reference,lotNumber:"PURCHASE-A",quantity:"2",totalAmount:"14",supplierInvoiceReference:supplierInvoice.number});
    const actionPath=base+"/approvals/"+supplierApprovalId+"/actions";
    const decisionPayload={action:"APPROVE",revision:reviewBody.approval.revision,reviewedVersionId:reviewBody.versions[0].id};
    const attemptedSelfDecision=await post(context.owner,actionPath,decisionPayload);
    expect(attemptedSelfDecision.status).toBe(403);
    const unreviewedReturn=await post(context.settler,actionPath,{action:"APPROVE",revision:reviewBody.approval.revision});
    expect(unreviewedReturn.status).toBe(409);
    const approvedReturn=await post(context.settler,actionPath,decisionPayload);
    expect(approvedReturn.status,JSON.stringify(approvedReturn.body)).toBe(200);
    expect(approvedReturn.body.approval.status).toBe("APPROVED");
    expect((await prisma.enterpriseSupplierReturnRequest.findFirstOrThrow({where:{organizationId,id:returnRequestId}})).status).toBe("APPROVED");
    expect(await prisma.enterpriseApprovalDecision.count({where:{organizationId,approvalId:supplierApprovalId,decision:"APPROVE",actorUserId:fixture.settler.id}})).toBe(1);
    const staleDecision=await post(context.settler,actionPath,decisionPayload);
    expect(staleDecision.status).toBe(409);
    const approvedTrace=await context.owner.request.get(receiptTracePath+"&search=PURCHASE-A");
    expect(approvedTrace.status()).toBe(200);
    expect((await approvedTrace.json()).items[0].supplierReturnRequest).toMatchObject({reference:returnRecord.reference,status:"APPROVED",quantity:"2",approvalId:supplierApprovalId});
    expect(await prisma.enterpriseStockMovement.count({where:{organizationId,inventoryItemId:historicalInventory.id}})).toBe(snapshotBeforeCheck.movements);
    expect(await prisma.enterpriseInventoryAccountingEvent.count({where:{organizationId,inventoryItemId:historicalInventory.id}})).toBe(snapshotBeforeCheck.valuation);
    expect(await prisma.enterpriseJournalEntry.count({where:{organizationId}})).toBe(snapshotBeforeCheck.journals);
    expect(await prisma.enterpriseStockAdjustment.count({where:{organizationId,inventoryItemId:historicalInventory.id}})).toBe(snapshotBeforeCheck.adjustments);
    expect(await prisma.enterpriseSupplierCreditNote.count({where:{organizationId,supplierInvoiceId:supplierInvoice.id}})).toBe(snapshotBeforeCheck.credits);
    expect((await prisma.enterprisePayable.findUniqueOrThrow({where:{supplierInvoiceId:supplierInvoice.id}})).outstandingAmount.equals(70)).toBe(true);
    expect((await prisma.enterpriseInventoryBalance.findFirstOrThrow({where:{organizationId,stockLotId:returnedSource.stockLotId}})).quantityOnHand.equals(4)).toBe(true);

    // Actual HTTP dispatch and Finance credit posting against PostgreSQL.
    // It must not be possible to spend or credit the reserved part of the
    // payable before the linked supplier document has been posted.
    const approvedRecord=await prisma.enterpriseSupplierReturnRequest.findFirstOrThrow({where:{organizationId,id:returnRequestId}});
    const dispatchPath=base+"/purchases/"+normalPurchase.id+"?action=dispatch-supplier-return";
    const dispatchPayload={requestId:returnRequestId,revision:approvedRecord.revision,dispatchReference:historyKey+"-DISPATCH"};
    const noDispatch=await post(context.settler,dispatchPath,dispatchPayload);
    expect(noDispatch.status,JSON.stringify(noDispatch.body)).toBe(403);
    const staleDispatch=await post(context.owner,dispatchPath,{...dispatchPayload,revision:approvedRecord.revision+1});
    expect(staleDispatch.status).toBe(409);
    const sourceLayer=await prisma.enterpriseInventoryCostLayer.findFirstOrThrow({where:{organizationId,id:approvedRecord.originCostLayerId}});
    // A closed fiscal period must roll back even a physically valid dispatch.
    // Change only the ephemeral fixture period, restoring it in finally.
    const returnBusinessContextResponse=await context.owner.request.get(base+"/business-context");
    expect(returnBusinessContextResponse.status()).toBe(200);
    const returnBusinessContext=await returnBusinessContextResponse.json();
    const ledgerDay=new Date(returnBusinessContext.businessDate+"T00:00:00.000Z");
    const returnPeriod=await prisma.enterpriseFiscalPeriod.findFirstOrThrow({where:{organizationId,fiscalYear:{status:"OPEN"},startDate:{lte:ledgerDay},endDate:{gte:ledgerDay}},orderBy:{startDate:"desc"}});
    expect(returnPeriod.status).toBe("OPEN");
    await prisma.enterpriseFiscalPeriod.update({where:{id:returnPeriod.id},data:{status:"CLOSED"}});
    try {
      const closedDispatch=await post(context.owner,dispatchPath,dispatchPayload);
      expect(closedDispatch.status,JSON.stringify(closedDispatch.body)).toBe(409);
      expect((await prisma.enterpriseSupplierReturnRequest.findFirstOrThrow({where:{organizationId,id:returnRequestId}})).status).toBe("APPROVED");
      expect((await prisma.enterpriseInventoryBalance.findFirstOrThrow({where:{organizationId,stockLotId:returnedSource.stockLotId}})).quantityOnHand.equals(4)).toBe(true);
      expect((await prisma.enterpriseInventoryCostLayer.findFirstOrThrow({where:{organizationId,id:sourceLayer.id}})).remainingQuantity.equals(sourceLayer.remainingQuantity)).toBe(true);
      expect(await prisma.enterpriseStockMovement.count({where:{organizationId,sourceEntityType:"EnterpriseSupplierReturnRequest",sourceEntityId:returnRequestId}})).toBe(0);
      expect(await prisma.enterpriseJournalEntry.count({where:{organizationId}})).toBe(snapshotBeforeCheck.journals);
      expect(await prisma.enterpriseInventoryAccountingEvent.count({where:{organizationId,inventoryItemId:historicalInventory.id}})).toBe(snapshotBeforeCheck.valuation);
    } finally {
      await prisma.enterpriseFiscalPeriod.update({where:{id:returnPeriod.id},data:{status:returnPeriod.status}});
    }
    // Competing identical dispatch requests must create one physical movement,
    // regardless of whether the loser gets an idempotent reply or a conflict.
    const dispatchRace=await Promise.all([post(context.owner,dispatchPath,dispatchPayload),post(context.owner,dispatchPath,dispatchPayload)]);
    expect(dispatchRace.every(result=>[200,409].includes(result.status)),JSON.stringify(dispatchRace.map(result=>({status:result.status,body:result.body})))).toBe(true);
    const dispatchResult=dispatchRace.find(result=>result.status===200);
    expect(dispatchResult).toBeTruthy();
    expect(dispatchResult.body.request.status).toBe("DISPATCHED");
    const dispatchedRecord=await prisma.enterpriseSupplierReturnRequest.findFirstOrThrow({where:{organizationId,id:returnRequestId}});
    expect(dispatchedRecord.dispatchReference).toBe(dispatchPayload.dispatchReference);
    expect(dispatchedRecord.dispatchedByUserId).toBe(fixture.owner.id);
    expect((await post(context.owner,base+"/purchases/"+normalPurchase.id+"?action=withdraw-supplier-return",{requestId:returnRequestId,revision:dispatchedRecord.revision,reason:"Cannot withdraw after physical handover",confirmUndispatched:true})).status).toBe(409);
    const dispatchMovement=await prisma.enterpriseStockMovement.findFirstOrThrow({where:{organizationId,id:dispatchedRecord.dispatchMovementId}});
    expect(dispatchMovement.movementType).toBe("SUPPLIER_RETURN_OUT");
    expect(dispatchMovement.direction).toBe("OUT");
    expect(dispatchMovement.quantity.equals(2)).toBe(true);
    expect(dispatchMovement.stockLotId).toBe(returnedSource.stockLotId);
    expect((await prisma.enterpriseInventoryBalance.findFirstOrThrow({where:{organizationId,stockLotId:returnedSource.stockLotId}})).quantityOnHand.equals(2)).toBe(true);
    expect((await prisma.enterpriseInventoryCostLayer.findFirstOrThrow({where:{organizationId,id:sourceLayer.id}})).remainingQuantity.equals(sourceLayer.remainingQuantity.minus(2))).toBe(true);
    const dispatchValue=await prisma.enterpriseInventoryAccountingEvent.findFirstOrThrow({where:{organizationId,id:dispatchedRecord.dispatchAccountingEventId}});
    expect(dispatchValue.eventType).toBe("SUPPLIER_RETURN");
    expect(dispatchValue.status).toBe("POSTED");
    expect(dispatchValue.totalCost.equals(14)).toBe(true);
    const dispatchJournal=await prisma.enterpriseJournalEntry.findFirstOrThrow({where:{organizationId,id:dispatchValue.journalEntryId},include:{lines:true}});
    expect(dispatchJournal.postingEvent).toBe("INVENTORY_SUPPLIER_RETURN_VALUED");
    expect(dispatchJournal.totalDebit.equals(14)).toBe(true);
    expect(dispatchJournal.totalCredit.equals(14)).toBe(true);
    expect(dispatchJournal.lines).toHaveLength(2);
    const replayDispatch=await post(context.owner,dispatchPath,dispatchPayload);
    expect(replayDispatch.status,JSON.stringify(replayDispatch.body)).toBe(200);
    expect(replayDispatch.body.idempotent).toBe(true);
    expect(await prisma.enterpriseStockMovement.count({where:{organizationId,sourceEntityType:"EnterpriseSupplierReturnRequest",sourceEntityId:returnRequestId}})).toBe(1);
    expect((await prisma.enterprisePayable.findUniqueOrThrow({where:{supplierInvoiceId:supplierInvoice.id}})).outstandingAmount.equals(70)).toBe(true);

    const payableDetailUrl=base+"/payables?recordId="+encodeURIComponent(supplierPayable.id);
    const invoiceDetailUrl=base+"/supplier-invoices?recordId="+encodeURIComponent(supplierInvoice.id);
    const heldPayableView=await context.owner.request.get(payableDetailUrl);
    expect(heldPayableView.status(),await heldPayableView.text()).toBe(200);
    expect((await heldPayableView.json()).items[0]).toMatchObject({outstandingAmount:"70",supplierReturnReservedAmount:"14",supplierReturnAllocatableAmount:"56",supplierReturn:{id:returnRequestId,status:"DISPATCHED"}});
    const heldInvoiceView=await context.owner.request.get(invoiceDetailUrl);
    expect(heldInvoiceView.status(),await heldInvoiceView.text()).toBe(200);
    expect((await heldInvoiceView.json()).items[0]).toMatchObject({outstandingAmount:"70",supplierReturnReservedAmount:"14",supplierReturnAllocatableAmount:"56",capabilities:{canCreateCredit:false}});

    // Negative allocation uses a confirmed-payment fixture solely to reach
    // the actual allocation guard; no cash or accounting movement is faked.
    const paymentProbe=await prisma.enterprisePayment.create({data:{
      organizationId,number:historyKey+"-PAYMENT-PROBE",direction:"OUTBOUND",paymentType:"SUPPLIER_PAYMENT",methodType:"BANK_TRANSFER",
      financialAccountId:fixture.bank.id,businessPartyId:supplierParty.id,currencyCode:fixture.currencyCode,amount:70,unallocatedAmount:70,
      paymentDate:new Date(),status:"CONFIRMED",initiatedByUserId:fixture.owner.id,approvedByUserId:fixture.settler.id,confirmedByUserId:fixture.owner.id,confirmedAt:new Date()
    }});
    const overReserved=await post(context.owner,base+"/payments/"+paymentProbe.id+"/allocations",{payableId:supplierPayable.id,amount:"57"});
    expect(overReserved.status,JSON.stringify(overReserved.body)).toBe(409);
    expect(overReserved.body.error).toBe("SUPPLIER_RETURN_PAYABLE_RESERVED");
    expect(await prisma.enterprisePaymentAllocation.count({where:{organizationId,paymentId:paymentProbe.id}})).toBe(0);
    expect((await prisma.enterprisePayment.findUniqueOrThrow({where:{id:paymentProbe.id}})).unallocatedAmount.equals(70)).toBe(true);
    const dispatchTrace=await context.owner.request.get(receiptTracePath+"&movementId="+encodeURIComponent(returnedSource.id));
    expect(dispatchTrace.status(),await dispatchTrace.text()).toBe(200);
    const dispatchBusinessDate=(await dispatchTrace.json()).items[0].supplierReturnRequest.dispatchBusinessDate;
    expect(dispatchBusinessDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const linkedCreditPayload={invoiceId:supplierInvoice.id,supplierReturnId:returnRequestId,supplierCreditReference:historyKey+"-SCN",creditDate:dispatchBusinessDate,reason:"Supplier confirmed credit for physically returned defective units",items:[{sourceInvoiceItemId:approvedRecord.supplierInvoiceItemId,description:historicalProduct.name,quantity:"2",unitPrice:"7"}]};
    const genericPayload={...linkedCreditPayload};delete genericPayload.supplierReturnId;delete genericPayload.supplierCreditReference;
    const genericDenied=await post(context.owner,base+"/supplier-credit-notes",genericPayload);
    expect(genericDenied.status,JSON.stringify(genericDenied.body)).toBe(409);
    const wrongAmount=await post(context.owner,base+"/supplier-credit-notes",{...linkedCreditPayload,items:[{...linkedCreditPayload.items[0],quantity:"1"}]});
    expect(wrongAmount.status).toBe(409);
    // Rejected documentary credit must be correctable without a second
    // dispatch or a release of the payable reserve. The rejection remains
    // visible and the replacement follows the original independent approval.
    const rejectedCreditPayload={...linkedCreditPayload,supplierCreditReference:historyKey+"-SCN-REJECTED",reason:"Initial supplier document requires corrected reference"};
    const rejectedCreditCreated=await post(context.owner,base+"/supplier-credit-notes",rejectedCreditPayload);
    expect(rejectedCreditCreated.status,JSON.stringify(rejectedCreditCreated.body)).toBe(201);
    const rejectedCreditId=rejectedCreditCreated.body.creditNote.id;
    const rejectedCreditPath=base+"/supplier-credit-notes/"+rejectedCreditId;
    const rejectedCreditSubmitted=await post(context.owner,rejectedCreditPath+"/transition",{action:"SUBMIT",revision:rejectedCreditCreated.body.creditNote.revision,approverUserId:fixture.settler.id});
    expect(rejectedCreditSubmitted.status,JSON.stringify(rejectedCreditSubmitted.body)).toBe(200);
    const rejectedCreditResult=await post(context.settler,rejectedCreditPath+"/transition",{action:"REJECT",revision:rejectedCreditSubmitted.body.creditNote.revision,reason:"Supplier document reference must be corrected"});
    expect(rejectedCreditResult.status,JSON.stringify(rejectedCreditResult.body)).toBe(200);
    expect(rejectedCreditResult.body.creditNote.status).toBe("REJECTED");
    const rejectedCreditRevision=rejectedCreditResult.body.creditNote.revision;
    const replacementPayload={...linkedCreditPayload,replacesCreditNoteId:rejectedCreditId,replacesCreditRevision:rejectedCreditRevision};
    const replacementTrace=await context.owner.request.get(receiptTracePath+"&movementId="+encodeURIComponent(returnedSource.id));
    expect(replacementTrace.status()).toBe(200);
    expect((await replacementTrace.json()).items[0].supplierReturnRequest).toMatchObject({status:"DISPATCHED",supplierCreditNoteId:rejectedCreditId,supplierCreditStatus:"REJECTED",supplierCreditRevision:rejectedCreditRevision,canReplaceCredit:true,canCreateCredit:false});
    const journalCountBeforeReplacement=await prisma.enterpriseJournalEntry.count({where:{organizationId}});
    for(const invalidReplacement of [{...replacementPayload,replacesCreditRevision:rejectedCreditRevision+1},{...replacementPayload,supplierCreditReference:rejectedCreditPayload.supplierCreditReference},linkedCreditPayload]){
      const refused=await post(context.owner,base+"/supplier-credit-notes",invalidReplacement);
      expect(refused.status,JSON.stringify(refused.body)).toBe(409);
    }
    const replacementRace=await Promise.all([
      post(context.owner,base+"/supplier-credit-notes",replacementPayload),
      post(context.owner,base+"/supplier-credit-notes",replacementPayload),
    ]);
    expect(replacementRace.every(result=>[201,409].includes(result.status)),JSON.stringify(replacementRace)).toBe(true);
    const createdCredit=replacementRace.find(result=>result.status===201);
    expect(createdCredit).toBeTruthy();
    expect(createdCredit.status,JSON.stringify(createdCredit.body)).toBe(201);
    const supplierReturnCreditId=createdCredit.body.creditNote.id;
    expect(createdCredit.body.creditNote.status).toBe("DRAFT");
    expect(Number(createdCredit.body.creditNote.grandTotal)).toBe(14);
    const replayCredit=await post(context.owner,base+"/supplier-credit-notes",replacementPayload);
    expect(replayCredit.status,JSON.stringify(replayCredit.body)).toBe(201);
    expect(replayCredit.body.creditNote.id).toBe(supplierReturnCreditId);
    expect(await prisma.enterpriseSupplierCreditNote.count({where:{organizationId,supplierInvoiceId:supplierInvoice.id}})).toBe(2);
    const rejectedOriginal=await prisma.enterpriseSupplierCreditNote.findFirstOrThrow({where:{organizationId,id:rejectedCreditId}});
    expect(rejectedOriginal.status).toBe("REJECTED");expect(rejectedOriginal.postedAt).toBeNull();
    expect(rejectedOriginal.reason).toBe(rejectedCreditPayload.reason);
    const replacementProof=await prisma.enterpriseSupplierReturnCreditReplacement.findFirstOrThrow({where:{organizationId,previousCreditNoteId:rejectedCreditId}});
    expect(replacementProof).toMatchObject({returnRequestId,previousCreditRevision:rejectedCreditRevision,previousSupplierReference:rejectedCreditPayload.supplierCreditReference.toUpperCase(),replacementCreditNoteId:supplierReturnCreditId,replacementSupplierReference:linkedCreditPayload.supplierCreditReference.toUpperCase(),replacedByUserId:fixture.owner.id});
    const rejectionApproval=await prisma.enterpriseApproval.findFirstOrThrow({where:{organizationId,id:replacementProof.rejectionApprovalId}});
    expect(rejectionApproval.status).toBe("REJECTED");expect(rejectionApproval.approverUserId).toBe(fixture.settler.id);
    expect(rejectionApproval.decisionComment).toBeTruthy();
    const refusedResubmit=await post(context.owner,rejectedCreditPath+"/transition",{action:"SUBMIT",revision:rejectedOriginal.revision,approverUserId:fixture.settler.id});
    expect(refusedResubmit.status,JSON.stringify(refusedResubmit.body)).toBe(409);
    const rejectedCreditView=await context.owner.request.get(base+"/supplier-credit-notes?recordId="+encodeURIComponent(rejectedCreditId));
    expect(rejectedCreditView.status()).toBe(200);
    expect((await rejectedCreditView.json()).items[0]).toMatchObject({status:"REJECTED",replacementCreditNoteId:supplierReturnCreditId,capabilities:{canSubmit:false}});
    const correctedTrace=await context.owner.request.get(receiptTracePath+"&movementId="+encodeURIComponent(returnedSource.id));
    expect(correctedTrace.status()).toBe(200);
    expect((await correctedTrace.json()).items[0].supplierReturnRequest).toMatchObject({previousCreditNoteId:rejectedCreditId,supplierCreditNoteId:supplierReturnCreditId,canReplaceCredit:false});
    expect(await prisma.enterpriseJournalEntry.count({where:{organizationId}})).toBe(journalCountBeforeReplacement);
    expect(await prisma.enterpriseStockMovement.count({where:{organizationId,sourceEntityType:"EnterpriseSupplierReturnRequest",sourceEntityId:returnRequestId}})).toBe(1);
    expect((await prisma.enterprisePayable.findUniqueOrThrow({where:{supplierInvoiceId:supplierInvoice.id}})).outstandingAmount.equals(70)).toBe(true);
    const stillHeld=await context.owner.request.get(payableDetailUrl);
    expect((await stillHeld.json()).items[0]).toMatchObject({supplierReturnReservedAmount:"14",supplierReturnAllocatableAmount:"56"});
    const creditPath=base+"/supplier-credit-notes/"+supplierReturnCreditId;
    const selfCredit=await post(context.owner,creditPath+"/transition",{action:"SUBMIT",revision:createdCredit.body.creditNote.revision,approverUserId:fixture.owner.id});
    expect(selfCredit.status).toBe(403);
    const submittedCredit=await post(context.owner,creditPath+"/transition",{action:"SUBMIT",revision:createdCredit.body.creditNote.revision,approverUserId:fixture.settler.id});
    expect(submittedCredit.status,JSON.stringify(submittedCredit.body)).toBe(200);
    const earlyPosting=await post(context.owner,creditPath+"/post",{revision:submittedCredit.body.creditNote.revision});
    expect(earlyPosting.status).toBe(409);
    const approvedSupplierReturnCredit=await post(context.settler,creditPath+"/transition",{action:"APPROVE",revision:submittedCredit.body.creditNote.revision});
    expect(approvedSupplierReturnCredit.status,JSON.stringify(approvedSupplierReturnCredit.body)).toBe(200);
    expect((await prisma.enterprisePayable.findUniqueOrThrow({where:{supplierInvoiceId:supplierInvoice.id}})).outstandingAmount.equals(70)).toBe(true);
    const postedCredit=await post(context.owner,creditPath+"/post",{revision:approvedSupplierReturnCredit.body.creditNote.revision});
    expect(postedCredit.status,JSON.stringify(postedCredit.body)).toBe(200);
    expect(postedCredit.body.creditNote.status).toBe("POSTED");
    const reconciliation=await prisma.enterpriseSupplierReturnRequest.findFirstOrThrow({where:{organizationId,id:returnRequestId}});
    expect(reconciliation.status).toBe("RECONCILED");
    expect(reconciliation.supplierCreditNoteId).toBe(supplierReturnCreditId);
    const creditJournal=await prisma.enterpriseJournalEntry.findFirstOrThrow({where:{organizationId,id:reconciliation.creditJournalEntryId},include:{lines:true}});
    expect(creditJournal.postingEvent).toBe("SUPPLIER_CREDIT_NOTE_POSTED");
    expect(creditJournal.totalDebit.equals(14)).toBe(true);
    expect(creditJournal.totalCredit.equals(14)).toBe(true);
    const clearingId=dispatchJournal.lines.find(line=>line.debit.equals(14)).ledgerAccountId;
    expect(creditJournal.lines.some(line=>line.ledgerAccountId===clearingId&&line.credit.equals(14)&&line.debit.isZero())).toBe(true);
    const finalPayable=await prisma.enterprisePayable.findUniqueOrThrow({where:{supplierInvoiceId:supplierInvoice.id}});
    expect(finalPayable.outstandingAmount.equals(56)).toBe(true);
    expect(finalPayable.creditedAmount.equals(14)).toBe(true);
    const matchedPayableView=await context.owner.request.get(payableDetailUrl);
    expect(matchedPayableView.status(),await matchedPayableView.text()).toBe(200);
    expect((await matchedPayableView.json()).items[0]).toMatchObject({outstandingAmount:"56",supplierReturnReservedAmount:"0",supplierReturnAllocatableAmount:"56",supplierReturn:{status:"RECONCILED",supplierCreditNoteId:supplierReturnCreditId}});
    const matchedInvoiceView=await context.owner.request.get(invoiceDetailUrl);
    expect(matchedInvoiceView.status(),await matchedInvoiceView.text()).toBe(200);
    expect((await matchedInvoiceView.json()).items[0]).toMatchObject({outstandingAmount:"56",supplierReturnReservedAmount:"0",supplierReturnAllocatableAmount:"56",capabilities:{canCreateCredit:false}});
    expect(await prisma.enterprisePayableAllocation.count({where:{organizationId,payableId:finalPayable.id,sourceType:"SUPPLIER_CREDIT_NOTE",sourceId:supplierReturnCreditId}})).toBe(1);
    expect((await post(context.owner,creditPath+"/post",{revision:approvedSupplierReturnCredit.body.creditNote.revision})).status).toBe(200);
    expect(await prisma.enterprisePayableAllocation.count({where:{organizationId,payableId:finalPayable.id,sourceType:"SUPPLIER_CREDIT_NOTE",sourceId:supplierReturnCreditId}})).toBe(1);
    expect((await prisma.enterpriseInventoryBalance.findFirstOrThrow({where:{organizationId,stockLotId:returnedSource.stockLotId}})).quantityOnHand.equals(2)).toBe(true);
    const finalTrace=await context.owner.request.get(receiptTracePath+"&search=PURCHASE-A");
    expect(finalTrace.status()).toBe(200);
    expect((await finalTrace.json()).items[0].supplierReturnRequest).toMatchObject({status:"RECONCILED",supplierCreditNoteId:supplierReturnCreditId,canDispatch:false,canCreateCredit:false});

    // The two receipt lots are separate physical origins of one invoice line.
    // Reconcile a second return from B only AFTER A has been credited.
    const siblingSource=movementsReceived.find(row=>row.stockLot.lotNumber==="PURCHASE-B");
    const siblingLot=await prisma.enterpriseStockLot.findUniqueOrThrow({where:{id:siblingSource.stockLotId}});
    const siblingIsolation=await patchLot(context.owner,{id:siblingLot.id,revision:siblingLot.revision,status:"QUARANTINED",qualityReason:"Defective units from second lot of same supplier receipt"});
    expect(siblingIsolation.status,JSON.stringify(siblingIsolation.body)).toBe(200);
    const siblingPreflight=await context.owner.request.get(base+"/purchases/"+normalPurchase.id+"?view=supplier-return-preflight&movementId="+encodeURIComponent(siblingSource.id)+"&quantity=3");
    expect(siblingPreflight.status(),await siblingPreflight.text()).toBe(200);
    expect(await siblingPreflight.json()).toMatchObject({remaining:"6",totalCost:"21",creditTotal:"21"});
    const siblingSubmit=await post(context.owner,submitReturnPath,{movementId:siblingSource.id,quantity:"3",reason:"Second lot return after first credit reconciliation",approverUserId:fixture.settler.id,idempotencyKey:historyKey+"-SIBLING"});
    expect(siblingSubmit.status,JSON.stringify(siblingSubmit.body)).toBe(201);
    const siblingId=siblingSubmit.body.request.id,siblingApprovalId=siblingSubmit.body.approvalId;
    const siblingReview=await context.settler.request.get(base+"/approvals/"+siblingApprovalId+"/coordination");
    expect(siblingReview.status()).toBe(200);
    const siblingReviewBody=await siblingReview.json();
    const siblingApproved=await post(context.settler,base+"/approvals/"+siblingApprovalId+"/actions",{action:"APPROVE",revision:siblingReviewBody.approval.revision,reviewedVersionId:siblingReviewBody.versions[0].id});
    expect(siblingApproved.status,JSON.stringify(siblingApproved.body)).toBe(200);
    const siblingApprovedRecord=await prisma.enterpriseSupplierReturnRequest.findUniqueOrThrow({where:{id:siblingId}});
    expect(siblingApprovedRecord.supplierInvoiceItemId).toBe(reconciliation.supplierInvoiceItemId);
    expect(siblingApprovedRecord.originCostLayerId).not.toBe(reconciliation.originCostLayerId);
    const siblingDispatch=await post(context.owner,dispatchPath,{requestId:siblingId,revision:siblingApprovedRecord.revision,dispatchReference:historyKey+"-SIBLING-SHIP"});
    expect(siblingDispatch.status,JSON.stringify(siblingDispatch.body)).toBe(200);
    const siblingTrace=await context.owner.request.get(receiptTracePath+"&search=PURCHASE-B");
    expect(siblingTrace.status()).toBe(200);
    const siblingCreditDate=(await siblingTrace.json()).items[0].supplierReturnRequest.dispatchBusinessDate;
    const siblingCredit=await post(context.owner,base+"/supplier-credit-notes",{invoiceId:supplierInvoice.id,supplierReturnId:siblingId,supplierCreditReference:historyKey+"-SIBLING-CREDIT",creditDate:siblingCreditDate,reason:"Supplier credit for second receipt lot",items:[{sourceInvoiceItemId:siblingApprovedRecord.supplierInvoiceItemId,description:historicalProduct.name,quantity:"3",unitPrice:"7"}]});
    expect(siblingCredit.status,JSON.stringify(siblingCredit.body)).toBe(201);
    expect(siblingCredit.body.creditNote.grandTotal).toBe("21");
    const siblingCreditPath=base+"/supplier-credit-notes/"+siblingCredit.body.creditNote.id;
    const siblingCreditSubmitted=await post(context.owner,siblingCreditPath+"/transition",{action:"SUBMIT",revision:siblingCredit.body.creditNote.revision,approverUserId:fixture.settler.id});
    expect(siblingCreditSubmitted.status,JSON.stringify(siblingCreditSubmitted.body)).toBe(200);
    const siblingCreditApproved=await post(context.settler,siblingCreditPath+"/transition",{action:"APPROVE",revision:siblingCreditSubmitted.body.creditNote.revision});
    expect(siblingCreditApproved.status,JSON.stringify(siblingCreditApproved.body)).toBe(200);
    const siblingCreditPosted=await post(context.owner,siblingCreditPath+"/post",{revision:siblingCreditApproved.body.creditNote.revision});
    expect(siblingCreditPosted.status,JSON.stringify(siblingCreditPosted.body)).toBe(200);
    const siblingClosed=await prisma.enterpriseSupplierReturnRequest.findUniqueOrThrow({where:{id:siblingId}});
    expect(siblingClosed.status).toBe("RECONCILED");
    expect(siblingClosed.dispatchMovementId).not.toBe(reconciliation.dispatchMovementId);
    expect(siblingClosed.creditJournalEntryId).not.toBe(reconciliation.creditJournalEntryId);
    expect(await prisma.enterpriseSupplierReturnRequest.findUniqueOrThrow({where:{id:returnRequestId}})).toEqual(reconciliation);
    const siblingPayable=await prisma.enterprisePayable.findUniqueOrThrow({where:{id:finalPayable.id}});
    expect(siblingPayable.creditedAmount.equals(35)&&siblingPayable.outstandingAmount.equals(35)).toBe(true);
    expect((await prisma.enterpriseInventoryBalance.findFirstOrThrow({where:{organizationId,stockLotId:siblingSource.stockLotId}})).quantityOnHand.equals(3)).toBe(true);
    expect((await prisma.enterpriseInventoryBalance.findFirstOrThrow({where:{organizationId,stockLotId:returnedSource.stockLotId}})).quantityOnHand.equals(2)).toBe(true);
    const bothTrace=await context.owner.request.get(receiptTracePath);
    expect(bothTrace.status()).toBe(200);
    const bothTraceItems=(await bothTrace.json()).items;
    expect(bothTraceItems.find(row=>row.id===returnedSource.id).supplierReturnHistory.map(row=>row.id)).toEqual([returnRequestId]);
    expect(bothTraceItems.find(row=>row.id===siblingSource.id).supplierReturnHistory.map(row=>row.id)).toEqual([siblingId]);

    // #1228: commercial cartons and stock pieces remain distinct through two
    // sequential supplier credits, even after a new catalogue factor is added.
    {
      const key=historyKey+"-CONVERTED";
      const stockUnit=await prisma.enterpriseUnitOfMeasure.findFirstOrThrow({where:{organizationId,id:historicalProduct.unitOfMeasureId}});
      const carton=await prisma.enterpriseUnitOfMeasure.create({data:{organizationId,code:key+"-BOX",name:"E2E Carton",symbol:"BOX",decimalScale:0,createdByUserId:fixture.owner.id}});
      const product=await prisma.enterpriseCatalogItem.create({data:{organizationId,code:key,sku:key,name:"E2E converted return",normalizedName:key.toLowerCase(),itemType:"PRODUCT",unitOfMeasureId:stockUnit.id,indicativeSalePrice:4,indicativeCost:2,currency:fixture.currencyCode,taxable:false,trackInventory:true,createdByUserId:fixture.owner.id}});
      const inventory=await prisma.enterpriseInventoryItem.create({data:{organizationId,catalogItemId:product.id,lotTracking:true,expiryTracking:false,createdByUserId:fixture.owner.id}});
      const versionData={organizationId,catalogItemId:product.id,sourceUnitId:carton.id,targetUnitId:stockUnit.id,sourceCode:carton.code,targetCode:stockUnit.code,sourceScale:0,targetScale:stockUnit.decimalScale,createdByUserId:fixture.owner.id};
      const originalFactor=await prisma.enterpriseCatalogUnitConversion.create({data:{...versionData,version:1,factor:"12"}});
      const purchase=await prisma.enterprisePurchase.create({data:{organizationId,reference:key,title:"Converted supplier return",status:"ORDERED",supplierId:supplier.id,requestedByUserId:fixture.owner.id,buyerUserId:fixture.owner.id,currency:fixture.currencyCode,subtotalAmount:48,totalAmount:48,orderedAt:new Date(),createdByUserId:fixture.owner.id,items:{create:{description:product.name,quantity:"2",unit:carton.code,unitPrice:"24",lineSubtotal:"48",taxAmount:0,lineTotal:"48"}}},include:{items:true}});
      const line=purchase.items[0];
      await prisma.enterprisePurchaseItemCatalogLink.create({data:{organizationId,purchaseItemId:line.id,catalogItemId:product.id,unitOfMeasureId:carton.id,expectedItemType:"GOODS",unitDecimalScale:0,unitCodeSnapshot:carton.code,unitConversionJson:{conversionId:originalFactor.id,organizationId,catalogItemId:product.id,sourceUnitId:carton.id,targetUnitId:stockUnit.id,sourceCode:carton.code,targetCode:stockUnit.code,sourceScale:0,targetScale:stockUnit.decimalScale,version:1,factor:"12",sourceQuantity:"2",stockQuantity:"24"}}});
      const path=base+"/purchases/"+purchase.id;
      const receipt=await post(context.owner,path+"/receive",{revision:purchase.revision,receivedAt:new Date().toISOString(),warehouseId:fixture.warehouse.id,items:[{purchaseItemId:line.id,quantityReceived:"2"}],lotAllocations:[{purchaseItemId:line.id,batches:[{lotNumber:key+"-A",productionDate:null,expiryDate:null,quantity:"12"},{lotNumber:key+"-B",productionDate:null,expiryDate:null,quantity:"12"}]}]});
      expect(receipt.status,JSON.stringify(receipt.body)).toBe(201);
      const origins=await prisma.enterpriseStockMovement.findMany({where:{organizationId,inventoryItemId:inventory.id,sourceEntityType:"EnterprisePurchaseReceipt",sourceEntityId:receipt.body.receipt.id},include:{stockLot:true},orderBy:{id:"asc"}});
      expect(origins).toHaveLength(2);
      for(const origin of origins){
        expect(origin.quantity.equals(12)).toBe(true);
        const value=await post(context.owner,base+"/stock-movements/"+origin.id+"/value-receipt",{unitCost:"2",currencyCode:fixture.currencyCode});
        expect(value.status,JSON.stringify(value.body)).toBe(200);
        const isolate=await patchLot(context.owner,{id:origin.stockLotId,revision:origin.stockLot.revision,status:"QUARANTINED",qualityReason:"Supplier confirmed defective carton"});
        expect(isolate.status,JSON.stringify(isolate.body)).toBe(200);
      }
      const invoice=await prisma.enterpriseSupplierInvoice.create({data:{organizationId,number:key+"-BILL",supplierId:supplier.id,businessPartyId:supplierParty.id,purchaseId:purchase.id,purchaseReceiptId:receipt.body.receipt.id,status:"APPROVED",invoiceDate:new Date(),currencyCode:fixture.currencyCode,subtotal:"48",taxTotal:"0",grandTotal:"48",outstandingAmount:"48",approvedAt:new Date(),approvedByUserId:fixture.settler.id,createdByUserId:fixture.owner.id,items:{create:{catalogItemId:product.id,description:product.name,quantity:"2",unitPrice:"24",netAmount:"48",taxAmount:"0",totalAmount:"48"}},threeWayMatch:{create:{purchaseId:purchase.id,purchaseReceiptId:receipt.body.receipt.id,quantityVariance:0,priceVariance:0,taxVariance:0,currencyMatches:true,supplierMatches:true,withinTolerance:true,status:"MATCHED",checkedAt:new Date()}}}});
      await ensureStepUp(context.owner,ownerPassword);
      const posted=await post(context.owner,base+"/supplier-invoices/"+invoice.id+"/transition",{action:"POST",revision:invoice.revision});
      expect(posted.status,JSON.stringify(posted.body)).toBe(200);
      await prisma.enterpriseCatalogUnitConversion.create({data:{...versionData,version:2,factor:"6"}});
      for(const [index,origin] of origins.entries()){
        const check=path+"?view=supplier-return-preflight&movementId="+encodeURIComponent(origin.id);
        const fraction=await context.owner.request.get(check+"&quantity=6");
        expect(fraction.status(),await fraction.text()).toBe(400);
        expect((await fraction.json()).error).toBe("INVENTORY_UNIT_QUANTITY_PRECISION");
        const preview=await context.owner.request.get(check+"&quantity=12");
        expect(preview.status(),await preview.text()).toBe(200);
        expect(await preview.json()).toMatchObject({quantity:"12",commercialQuantity:"1",commercialUnitCode:carton.code,creditUnitPrice:"24",totalCost:"24",creditTotal:"24"});
        const request=await post(context.owner,path+"?action=submit-supplier-return",{movementId:origin.id,quantity:"12",reason:"Return of one complete historical carton",approverUserId:fixture.settler.id,idempotencyKey:key+"-RETURN-"+index});
        expect(request.status,JSON.stringify(request.body)).toBe(201);
        const requestId=request.body.request.id,approvalId=request.body.approvalId;
        const record=await prisma.enterpriseSupplierReturnRequest.findFirstOrThrow({where:{organizationId,id:requestId}});
        expect(record.commercialConversionId).toBe(originalFactor.id);
        expect(record.commercialConversionFactor.equals(12)&&record.commercialQuantity.equals(1)).toBe(true);
        const review=await context.settler.request.get(base+"/approvals/"+approvalId+"/coordination");
        expect(review.status()).toBe(200);
        const reviewed=await review.json();
        const decision=await post(context.settler,base+"/approvals/"+approvalId+"/actions",{action:"APPROVE",revision:reviewed.approval.revision,reviewedVersionId:reviewed.versions[0].id});
        expect(decision.status,JSON.stringify(decision.body)).toBe(200);
        const approved=await prisma.enterpriseSupplierReturnRequest.findFirstOrThrow({where:{organizationId,id:requestId}});
        const dispatch=await post(context.owner,path+"?action=dispatch-supplier-return",{requestId,revision:approved.revision,dispatchReference:key+"-SHIP-"+index});
        expect(dispatch.status,JSON.stringify(dispatch.body)).toBe(200);
        const dispatched=await prisma.enterpriseSupplierReturnRequest.findFirstOrThrow({where:{organizationId,id:requestId}});
        const movement=await prisma.enterpriseStockMovement.findFirstOrThrow({where:{organizationId,id:dispatched.dispatchMovementId}});
        expect(movement.quantity.equals(12)).toBe(true);
        const trace=await context.owner.request.get(path+"?view=receipt-lots&movementId="+encodeURIComponent(origin.id));
        expect(trace.status()).toBe(200);
        const summary=(await trace.json()).items[0].supplierReturnRequest;
        expect(summary).toMatchObject({quantity:"12",commercialQuantity:"1",creditUnitPrice:"24"});
        const payload={invoiceId:invoice.id,supplierReturnId:requestId,supplierCreditReference:key+"-CREDIT-"+index,creditDate:summary.dispatchBusinessDate,reason:"Supplier credit for one carton",items:[{sourceInvoiceItemId:record.supplierInvoiceItemId,description:product.name,quantity:"1",unitPrice:"24"}]};
        expect((await post(context.owner,base+"/supplier-credit-notes",{...payload,items:[{...payload.items[0],quantity:"12",unitPrice:"2"}]})).status).toBe(409);
        const credit=await post(context.owner,base+"/supplier-credit-notes",payload);
        expect(credit.status,JSON.stringify(credit.body)).toBe(201);
        expect(credit.body.creditNote.grandTotal).toBe("24");
        const creditPath=base+"/supplier-credit-notes/"+credit.body.creditNote.id;
        const submitted=await post(context.owner,creditPath+"/transition",{action:"SUBMIT",revision:credit.body.creditNote.revision,approverUserId:fixture.settler.id});
        expect(submitted.status,JSON.stringify(submitted.body)).toBe(200);
        const accepted=await post(context.settler,creditPath+"/transition",{action:"APPROVE",revision:submitted.body.creditNote.revision});
        expect(accepted.status,JSON.stringify(accepted.body)).toBe(200);
        const settled=await post(context.owner,creditPath+"/post",{revision:accepted.body.creditNote.revision});
        expect(settled.status,JSON.stringify(settled.body)).toBe(200);
        const reconciled=await prisma.enterpriseSupplierReturnRequest.findFirstOrThrow({where:{organizationId,id:requestId}});
        expect(reconciled.status).toBe("RECONCILED");
        const payable=await prisma.enterprisePayable.findUniqueOrThrow({where:{supplierInvoiceId:invoice.id}});
        expect(payable.outstandingAmount.equals(index===0?24:0)).toBe(true);
        expect((await prisma.enterpriseInventoryBalance.findFirstOrThrow({where:{organizationId,stockLotId:origin.stockLotId}})).quantityOnHand.isZero()).toBe(true);
      }
    }

    // Recover the other, unrecalled batch of the same paid invoice through
    // a genuine inspected customer return; no direct stock/custody fixtures.
    {
      const recoveryReturn=await post(context.cashier,rbase,{...returnPayload,idempotencyKey:batchKey+"-recoverable",reason:"Returned early batch isolated pending repair appraisal",lines:[{checkoutLineId:batchCheckout.lines[0].id,quantity:"2",stockDisposition:"QUARANTINE",lotAllocations:[{stockLotId:batches[0].lot.id,quantity:"2"}]}]});
      expect(recoveryReturn.status,JSON.stringify(recoveryReturn.body)).toBe(201);
      const recoveredReturnPath=rbase+"/"+recoveryReturn.body.request.id;
      const inspected=await post(context.inspector,recoveredReturnPath+"/inspection",{revision:recoveryReturn.body.request.revision,receivedAndInspected:true,confirmedBatchSelection:true,notes:"Early batch inspected and placed in physical quarantine for repair"});
      expect(inspected.status,JSON.stringify(inspected.body)).toBe(200);
      const approved=await post(context.owner,recoveredReturnPath+"/decision",{decision:"APPROVE",revision:inspected.body.request.revision});
      expect(approved.status,JSON.stringify(approved.body)).toBe(200);
      const prepared=await post(context.preparer,recoveredReturnPath+"/prepare",{revision:approved.body.request.revision});
      expect(prepared.status,JSON.stringify(prepared.body)).toBe(201);
      const refundDoc=await prisma.enterprisePayment.findUniqueOrThrow({where:{id:prepared.body.request.refundPaymentId}});
      const creditDoc=await prisma.enterpriseSalesCreditNote.findUniqueOrThrow({where:{id:prepared.body.request.salesCreditNoteId}});
      await ensureStepUp(context.owner,ownerPassword);
      expect((await post(context.owner,base+"/payments/"+refundDoc.id+"/transition",{action:"APPROVE",revision:refundDoc.revision})).status).toBe(200);
      expect((await post(context.owner,base+"/sales-credit-notes/"+creditDoc.id+"/transition",{action:"APPROVE",revision:creditDoc.revision})).status).toBe(200);
      await ensureStepUp(context.returnSettler,cashierPassword);
      const settled=await post(context.returnSettler,recoveredReturnPath+"/settle",{revision:prepared.body.request.revision,reason:"Independent liquidation while safe batch remains isolated"});
      expect(settled.status,JSON.stringify(settled.body)).toBe(200);
      const recoverableCustody=await prisma.enterpriseInventoryReturnCustody.findFirstOrThrow({where:{organizationId,returnLine:{returnRequestId:recoveryReturn.body.request.id}}});
      expect(recoverableCustody.quantity.equals(2)).toBe(true);
      expect(recoverableCustody.status).toBe("QUARANTINED");
      expect((await batchStock(0)).isZero()).toBe(true);
      const previewPath=qualityPath+"?view=custody-recovery&custodyId="+encodeURIComponent(recoverableCustody.id);
      const eligibleResponse=await context.owner.request.get(previewPath);
      expect(eligibleResponse.status(),await eligibleResponse.text()).toBe(200);
      expect(await eligibleResponse.json()).toMatchObject({historicalCostCeiling:"14",quantity:"2",readOnly:true,physicalReleaseAuthorized:false,accountingRecognitionAuthorized:false});
      const candidateResponse=await context.owner.request.get(qualityPath+"?view=custody-recovery-approvers&custodyId="+encodeURIComponent(recoverableCustody.id));
      expect(candidateResponse.status(),await candidateResponse.text()).toBe(200);
      expect((await candidateResponse.json()).candidates.some(row=>row.userId===fixture.settler.id)).toBe(true);
      async function recoveryAction(actor,action,data){
        const response=await actor.request.patch(qualityPath+"?action="+action,{data,headers:{origin:baseUrl,referer:baseUrl+"/enterprise-modules/INVENTORY_LOGISTICS"}});
        return {status:response.status(),body:await response.json().catch(()=>null)};
      }
      const input={custodyId:recoverableCustody.id,custodyRevision:recoverableCustody.revision,estimatedSellingAmount:"18",completionCost:"5",sellingCost:"2",evidenceReference:batchKey+"-REPORT",findings:"Independent physical examination confirms the early batch can be repaired.",confirmedPhysicalInspection:true,approverUserId:fixture.settler.id,idempotencyKey:batchKey+"-ASSESS"};
      expect((await recoveryAction(context.owner,"submit-recovery-assessment",{...input,approverUserId:fixture.owner.id})).status).toBe(403);
      const beforeRecovery={journals:await prisma.enterpriseJournalEntry.count({where:{organizationId}}),credits:await prisma.enterpriseSalesCreditNote.count({where:{organizationId,salesInvoiceId:bi}}),payments:await prisma.enterprisePayment.count({where:{organizationId}})};
      const created=await recoveryAction(context.owner,"submit-recovery-assessment",input);
      expect(created.status,JSON.stringify(created.body)).toBe(201);
      expect(created.body.assessment.proposedRecoveryAmount).toBe("11");
      expect((await recoveryAction(context.owner,"submit-recovery-assessment",input)).body.idempotent).toBe(true);
      const deniedDisposal=await patchLot(context.owner,{custodyId:recoverableCustody.id,revision:recoverableCustody.revision,action:"REQUEST_DISPOSAL",reason:"Conflicting disposal while appraisal is active"});
      expect(deniedDisposal.status).toBe(409);
      expect(deniedDisposal.body.error).toBe("INVENTORY_RETURN_RECOVERY_ACTIVE");
      const reviewPath=base+"/approvals/"+created.body.approvalId;
      const reviewResponse=await context.settler.request.get(reviewPath+"/coordination");
      expect(reviewResponse.status(),await reviewResponse.text()).toBe(200);
      const review=await reviewResponse.json();
      expect(review.versions[0].snapshotJson).toMatchObject({historicalCostCeiling:"14",totalAmount:"11"});
      const reviewed=await post(context.settler,reviewPath+"/actions",{action:"APPROVE",revision:review.approval.revision,reviewedVersionId:review.versions[0].id});
      expect(reviewed.status,JSON.stringify(reviewed.body)).toBe(200);
      const appraised=await prisma.enterpriseInventoryReturnRecoveryAssessment.findFirstOrThrow({where:{organizationId,id:created.body.assessment.id}});
      expect(appraised.status).toBe("APPROVED");
      expect((await batchStock(0)).isZero()).toBe(true);
      expect(await prisma.enterpriseJournalEntry.count({where:{organizationId}})).toBe(beforeRecovery.journals);
      const executeInput={custodyId:recoverableCustody.id,assessmentId:appraised.id,revision:appraised.revision,releaseEvidence:"Final inspection passed; repairs completed and physical release recorded",confirmedSaleableAndRepaired:true};
      expect((await recoveryAction(context.settler,"execute-recovery-assessment",executeInput)).status).toBe(403);
      expect((await recoveryAction(context.owner,"execute-recovery-assessment",{...executeInput,confirmedSaleableAndRepaired:false})).status).toBe(400);
      const period=await prisma.enterpriseFiscalPeriod.findFirstOrThrow({where:{organizationId,id:returnPeriod.id}});
      expect(period.status).toBe("OPEN");
      await prisma.enterpriseFiscalPeriod.update({where:{id:period.id},data:{status:"CLOSED"}});
      try{
        const closed=await recoveryAction(context.owner,"execute-recovery-assessment",executeInput);
        expect(closed.status,JSON.stringify(closed.body)).toBe(409);
        expect((await batchStock(0)).isZero()).toBe(true);
        expect((await prisma.enterpriseInventoryReturnRecoveryAssessment.findFirstOrThrow({where:{organizationId,id:appraised.id}})).status).toBe("APPROVED");
        expect(await prisma.enterpriseJournalEntry.count({where:{organizationId}})).toBe(beforeRecovery.journals);
        expect(await prisma.enterpriseStockMovement.count({where:{organizationId,sourceEntityType:"EnterpriseInventoryReturnRecoveryAssessment",sourceEntityId:appraised.id}})).toBe(0);
      }finally{
        await prisma.enterpriseFiscalPeriod.update({where:{id:period.id},data:{status:period.status}});
      }
      const [firstRecovery,secondRecovery,competingDisposal]=await Promise.all([
        recoveryAction(context.owner,"execute-recovery-assessment",executeInput),
        recoveryAction(context.owner,"execute-recovery-assessment",executeInput),
        patchLot(context.owner,{custodyId:recoverableCustody.id,revision:recoverableCustody.revision,action:"REQUEST_DISPOSAL",reason:"Concurrent destruction must not race an approved recovery"}),
      ]);
      const competing=[firstRecovery,secondRecovery];
      expect(competingDisposal.status,JSON.stringify(competingDisposal.body)).toBe(409);
      expect(["INVENTORY_RETURN_RECOVERY_ACTIVE","INVENTORY_LOT_CONFLICT"]).toContain(competingDisposal.body.error);
      expect(competing.every(result=>[200,409].includes(result.status)),JSON.stringify(competing)).toBe(true);
      const executed=competing.find(result=>result.status===200);
      expect(executed).toBeTruthy();
      expect(executed.body.assessment.status).toBe("EXECUTED");
      expect((await batchStock(0)).equals(2)).toBe(true);
      const completion=await prisma.enterpriseInventoryReturnRecoveryAssessment.findFirstOrThrow({where:{organizationId,id:appraised.id}});
      expect((await prisma.enterpriseInventoryReturnCustody.findFirstOrThrow({where:{organizationId,id:recoverableCustody.id}})).status).toBe("RECOVERED");
      const move=await prisma.enterpriseStockMovement.findFirstOrThrow({where:{organizationId,id:completion.recoveryMovementId}});
      expect(move.movementType).toBe("CUSTODY_RECOVERY_IN");expect(move.quantity.equals(2)).toBe(true);expect(move.stockLotId).toBe(batches[0].lot.id);
      const layer=await prisma.enterpriseInventoryCostLayer.findFirstOrThrow({where:{organizationId,sourceMovementId:move.id}});
      expect(layer.unitCost.equals("5.5")).toBe(true);expect(layer.totalCost.equals(11)).toBe(true);
      const valuation=await prisma.enterpriseInventoryAccountingEvent.findFirstOrThrow({where:{organizationId,id:completion.recoveryAccountingEventId}});
      expect(valuation.status).toBe("POSTED");expect(valuation.totalCost.equals(11)).toBe(true);
      const journal=await prisma.enterpriseJournalEntry.findFirstOrThrow({where:{organizationId,id:completion.recoveryJournalEntryId},include:{lines:true}});
      const originalJournal=await prisma.enterpriseJournalEntry.findFirstOrThrow({where:{organizationId,id:completion.originalIssueJournalId},include:{lines:true}});
      expect(journal.postingEvent).toBe("INVENTORY_CUSTODY_RECOVERY_VALUED");
      expect(journal.totalDebit.equals(11)).toBe(true);expect(journal.totalCredit.equals(11)).toBe(true);
      expect(journal.lines.find(row=>row.debit.equals(11)).ledgerAccountId).toBe(originalJournal.lines.find(row=>row.credit.gt(0)).ledgerAccountId);
      expect(journal.lines.find(row=>row.credit.equals(11)).ledgerAccountId).toBe(originalJournal.lines.find(row=>row.debit.gt(0)).ledgerAccountId);
      const replay=await recoveryAction(context.owner,"execute-recovery-assessment",executeInput);
      expect(replay.status,JSON.stringify(replay.body)).toBe(200);expect(replay.body.idempotent).toBe(true);
      expect((await recoveryAction(context.owner,"withdraw-recovery-assessment",{custodyId:recoverableCustody.id,assessmentId:completion.id,revision:completion.revision,reason:"Cannot withdraw executed recovery",confirmedNotReleased:true})).status).toBe(409);
      expect(await prisma.enterpriseStockMovement.count({where:{organizationId,sourceEntityType:"EnterpriseInventoryReturnRecoveryAssessment",sourceEntityId:completion.id}})).toBe(1);
      expect(await prisma.enterpriseJournalEntry.count({where:{organizationId}})).toBe(beforeRecovery.journals+1);
      expect(await prisma.enterpriseSalesCreditNote.count({where:{organizationId,salesInvoiceId:bi}})).toBe(beforeRecovery.credits);
      expect(await prisma.enterprisePayment.count({where:{organizationId}})).toBe(beforeRecovery.payments);
      expect((await batchStock(0)).equals(2)).toBe(true);
    }

    const alerts=await context.owner.request.get(qualityPath+"?search="+encodeURIComponent(batchKey)+"&expiry=RECALLED&page=1&warehouseId="+encodeURIComponent(spareWarehouse.id));
    expect(alerts.status()).toBe(200);
    const alertBody=await alerts.json();
    expect(alertBody.metrics.recalled).toBe(1);
    expect(alertBody.items.some(row=>row.id===receivedLot.id)).toBe(true);
    expect(alertBody.items.find(row=>row.id===receivedLot.id).warehouse).toMatchObject({id:spareWarehouse.id,code:spareWarehouse.code,name:spareWarehouse.name});
    // Expiry is an inclusive civil date, composable with warehouse, search,
    // quality scope and pagination (the same contract used by exports).
    const recalledLotDate=alertBody.items.find(row=>row.id===receivedLot.id).expiryDate.slice(0,10);
    const dateScope=qualityPath+"?search="+encodeURIComponent(batchKey)+"&expiry=RECALLED&warehouseId="+encodeURIComponent(spareWarehouse.id);
    const exactExpiry=await context.owner.request.get(dateScope+"&expiryFrom="+recalledLotDate+"&expiryTo="+recalledLotDate);
    expect(exactExpiry.status(),await exactExpiry.text()).toBe(200);
    const exactExpiryBody=await exactExpiry.json();
    expect(exactExpiryBody.items.map(row=>row.id)).toEqual([receivedLot.id]);
    expect(exactExpiryBody.pagination.total).toBe(1);
    expect(exactExpiryBody.metrics.recalled).toBe(1);
    const dayBeforeExpiry=new Date(new Date(recalledLotDate+"T00:00:00.000Z").getTime()-86400000).toISOString().slice(0,10);
    const dayAfterExpiry=new Date(new Date(recalledLotDate+"T00:00:00.000Z").getTime()+86400000).toISOString().slice(0,10);
    const earlierExpiry=await context.owner.request.get(dateScope+"&expiryTo="+dayBeforeExpiry);
    expect(earlierExpiry.status()).toBe(200);
    expect((await earlierExpiry.json()).items).toEqual([]);
    const laterExpiry=await context.owner.request.get(dateScope+"&expiryFrom="+dayAfterExpiry);
    expect(laterExpiry.status()).toBe(200);
    expect((await laterExpiry.json()).metrics.recalled).toBe(0);
    for(const invalidDates of ["expiryFrom=2026-02-30","expiryTo=not-a-date","expiryFrom="+dayAfterExpiry+"&expiryTo="+recalledLotDate]){
      const rejectedDates=await context.owner.request.get(dateScope+"&"+invalidDates);
      expect(rejectedDates.status(),await rejectedDates.text()).toBe(400);
      expect((await rejectedDates.json()).error).toBe("INVENTORY_LOT_DATES_INVALID");
    }


    // Daily quality alerts: worker authentication, bounded claim and same-day
    // retries, restricted to authorized admins and neutral push contents.
    const worker="/api/internal/inventory-quality/process?batch=8";
    expect((await context.owner.request.get(worker)).status()).toBe(401);
    const workerHeaders={authorization:`Bearer ${process.env.E2E_CRON_SECRET}`};
    expect(process.env.E2E_CRON_SECRET).toBeTruthy();
    await prisma.enterpriseInventoryQualityScan.upsert({where:{organizationId},update:{nextScanAt:new Date("2000-01-01T00:00:00.000Z"),leaseToken:null,leaseUntil:null},create:{organizationId,nextScanAt:new Date("2000-01-01T00:00:00.000Z")}});
    const firstScan=await context.owner.request.get(worker,{headers:workerHeaders});
    expect(firstScan.status(),await firstScan.text()).toBe(200);
    const targetNotifications={organizationId,type:"ENTERPRISE_INVENTORY_ALERT",userId:fixture.owner.id};
    const notification=await prisma.notification.findFirstOrThrow({where:targetNotifications,orderBy:{createdAt:"desc"}});
    expect(notification.targetUrl).toBe("/enterprise-modules/INVENTORY_LOGISTICS");
    expect(notification.body).not.toContain(batchKey);
    expect(await prisma.notification.count({where:{organizationId,type:"ENTERPRISE_INVENTORY_ALERT",userId:fixture.cashier.id}})).toBe(0);
    const beforeRetry=await prisma.notification.count({where:targetNotifications});
    await prisma.enterpriseInventoryQualityScan.update({where:{organizationId},data:{nextScanAt:new Date("2000-01-01T00:00:00.000Z")}});
    const repeatScan=await context.owner.request.get(worker,{headers:workerHeaders});
    expect(repeatScan.status(),await repeatScan.text()).toBe(200);
    expect(await prisma.notification.count({where:targetNotifications})).toBe(beforeRetry);
    const nextScan=await prisma.enterpriseInventoryQualityScan.findUniqueOrThrow({where:{organizationId}});
    expect(nextScan.leaseToken).toBeNull();
    expect(nextScan.nextScanAt.getTime()).toBeGreaterThan(Date.now());

    // Independent purchases and real three-actor bank payments: race the
    // allocation of a confirmed supplier advance against physical dispatch.
    // No direct payable, payment, allocation, movement or journal fixture.
    for (const scenario of [57,56,64.96,67.2,0,-1,-2,70,65]) {
      const repeatedReturn=scenario===-2;
      const claimScenario=scenario===70||scenario===65;
      const paymentAmount=repeatedReturn?48.72:scenario===-1?64.96:scenario;
      const multiTax=scenario===67.2, nonrecoverable=scenario<=0, freshAcquisition=scenario===-1||repeatedReturn;
      const taxed=paymentAmount===64.96||multiTax||nonrecoverable;
      const invoiceGross=multiTax?"84":taxed?"81.2":"70", invoiceVat=multiTax?"14":taxed?"11.2":"0", returnVat=multiTax?"2.8":taxed?"2.24":"0", creditGross=multiTax?"16.8":taxed?"16.24":"14", exactAllocation=claimScenario?String(paymentAmount):repeatedReturn?"48.72":multiTax?"67.2":taxed?"64.96":"56";
      const suffix="PAYMENT-RACE-"+scenario;
      const stockReturnValue=freshAcquisition?"16.24":"14", reservedRecoverable=freshAcquisition?"0":returnVat;
      // The positive nonrecoverable case needs an entirely untouched pool.
      const raceProduct=freshAcquisition?await prisma.enterpriseCatalogItem.create({data:{organizationId,code:historyKey+"-ACQ-"+suffix,sku:historyKey+"-ACQ-"+suffix,name:"E2E isolated acquisition "+historyKey+" "+suffix,normalizedName:(historyKey+"-ACQ-"+suffix).toLowerCase(),itemType:"PRODUCT",unitOfMeasureId:fixture.product.unitOfMeasureId,indicativeSalePrice:20,indicativeCost:7,currency:fixture.currencyCode,taxable:false,trackInventory:true,createdByUserId:fixture.owner.id}}):historicalProduct;
      if(freshAcquisition)await prisma.enterpriseInventoryItem.create({data:{organizationId,catalogItemId:raceProduct.id,lotTracking:true,expiryTracking:true,createdByUserId:fixture.owner.id}});
      const racePurchase=await orderForPurchase(raceProduct,10,suffix,supplier.id);
      // Approved document fixture only: the real posting below generates the
      // ledger and historical INPUT tax line. The test rate is illustrative.
      const invoiceDay=new Date(returnBusinessContext.businessDate+"T00:00:00.000Z");
      let taxCode;const vatSnapshots=[];
      if(taxed){
        taxCode=await prisma.enterpriseTaxCode.create({data:{organizationId,code:historyKey+"-RTV-VAT-"+suffix,nameFr:"TVA recette retour",nameEn:"Return test VAT",category:"VAT",jurisdiction:"CD",taxTreatment:"STANDARD",autoApply:false}});
        vatSnapshots.push({taxCodeId:taxCode.id,rate:"0.16000000",base:"70.000000",amount:"11.200000",jurisdiction:"CD",treatment:"STANDARD",templateVersion:null,evidenceReference:"E2E-RTV-VAT",basisMode:"NET",applicationOrder:0,effectiveAt:invoiceDay.toISOString()});
        if(multiTax){
          const code2=await prisma.enterpriseTaxCode.create({data:{organizationId,code:historyKey+"-RTV-VAT2",nameFr:"Deuxième TVA recette",nameEn:"Second test VAT",category:"VAT",jurisdiction:"CD",taxTreatment:"STANDARD",autoApply:false}});
          vatSnapshots.push({...vatSnapshots[0],taxCodeId:code2.id,rate:"0.04000000",amount:"2.800000",applicationOrder:1});
        }
        await prisma.enterprisePurchaseItem.update({where:{id:racePurchase.items[0].id},data:{taxAmount:invoiceVat,taxRate:multiTax?"20":"16",lineTotal:invoiceGross}});
        await prisma.enterprisePurchase.update({where:{id:racePurchase.id},data:{taxAmount:invoiceVat,totalAmount:invoiceGross}});
      }
      const raceReceipt=await post(context.owner,base+"/purchases/"+racePurchase.id+"/receive",{
        revision:racePurchase.revision,receivedAt:new Date().toISOString(),warehouseId:fixture.warehouse.id,
        items:[{purchaseItemId:racePurchase.items[0].id,quantityReceived:10}],
        lotAllocations:[{purchaseItemId:racePurchase.items[0].id,batches:[{lotNumber:suffix,productionDate:null,expiryDate:allocationPayload.allocations[0].expiryDate,quantity:scenario===65?8:10},...(scenario===65?[{lotNumber:suffix+"-SIBLING",productionDate:null,expiryDate:allocationPayload.allocations[0].expiryDate,quantity:2}]:[])]}],
      });
      expect(raceReceipt.status,JSON.stringify(raceReceipt.body)).toBe(201);
      const raceSource=await prisma.enterpriseStockMovement.findFirstOrThrow({where:{organizationId,sourceEntityType:"EnterprisePurchaseReceipt",sourceEntityId:raceReceipt.body.receipt.id,movementType:"PURCHASE_RECEIPT",stockLot:{lotNumber:suffix}},include:{stockLot:true}});
      const raceSibling=scenario===65?await prisma.enterpriseStockMovement.findFirstOrThrow({where:{organizationId,sourceEntityType:"EnterprisePurchaseReceipt",sourceEntityId:raceReceipt.body.receipt.id,movementType:"PURCHASE_RECEIPT",stockLot:{lotNumber:suffix+"-SIBLING"}},include:{stockLot:true}}):null;
      const valuedRace=await post(context.owner,base+"/stock-movements/"+raceSource.id+"/value-receipt",{unitCost:"7",currencyCode:fixture.currencyCode});
      expect(valuedRace.status,JSON.stringify(valuedRace.body)).toBe(200);
      expect(valuedRace.body.event.status).toBe("POSTED");
      const isolatedRace=await patchLot(context.owner,{id:raceSource.stockLotId,revision:raceSource.stockLot.revision,status:"QUARANTINED",qualityReason:"Independent payment dispatch competition"});
      expect(isolatedRace.status,JSON.stringify(isolatedRace.body)).toBe(200);
      if(raceSibling){
        const valuation=await post(context.owner,base+"/stock-movements/"+raceSibling.id+"/value-receipt",{unitCost:"7",currencyCode:fixture.currencyCode});
        expect(valuation.status,JSON.stringify(valuation.body)).toBe(200);
        const isolate=await patchLot(context.owner,{id:raceSibling.stockLotId,revision:raceSibling.stockLot.revision,status:"QUARANTINED",qualityReason:"Second defective lot of the same receipt"});
        expect(isolate.status,JSON.stringify(isolate.body)).toBe(200);
      }
      // Posting uses the genuine Finance service; only approved invoice and
      // matching purchase inputs are seeded, as for the earlier fixture.
      const raceInvoice=await prisma.enterpriseSupplierInvoice.create({data:{
        organizationId,number:historyKey+"-"+suffix,supplierId:supplier.id,businessPartyId:supplierParty.id,
        purchaseId:racePurchase.id,purchaseReceiptId:raceReceipt.body.receipt.id,status:"APPROVED",
        invoiceDate:invoiceDay,currencyCode:fixture.currencyCode,subtotal:"70",taxTotal:invoiceVat,grandTotal:invoiceGross,outstandingAmount:invoiceGross,
        approvedAt:new Date(),approvedByUserId:fixture.settler.id,createdByUserId:fixture.owner.id,
        ...(taxed&&!nonrecoverable?{taxRecoveryVerifiedAt:new Date(),taxRecoveryVerifiedByUserId:fixture.settler.id,reviewedByUserId:fixture.settler.id}:{}),
        items:{create:{catalogItemId:raceProduct.id,description:raceProduct.name,quantity:"10",unitPrice:"7",netAmount:"70",taxAmount:invoiceVat,totalAmount:invoiceGross,...(taxed?{taxCodeId:taxCode.id,taxRateApplied:"0.16",taxJurisdiction:"CD",taxEvidenceReference:"E2E-RTV-VAT",taxRecoveryRequested:!nonrecoverable,taxCalculationMode:"NET",taxBreakdownJson:vatSnapshots}:{})}},
        threeWayMatch:{create:{purchaseId:racePurchase.id,purchaseReceiptId:raceReceipt.body.receipt.id,quantityVariance:0,priceVariance:0,taxVariance:0,currencyMatches:true,supplierMatches:true,withinTolerance:true,status:"MATCHED",checkedAt:new Date()}},
      }});
      await ensureStepUp(context.owner,ownerPassword);
      const raceInvoicePosted=await post(context.owner,base+"/supplier-invoices/"+raceInvoice.id+"/transition",{action:"POST",revision:raceInvoice.revision});
      if(nonrecoverable&&!freshAcquisition){
        expect(raceInvoicePosted.status,JSON.stringify(raceInvoicePosted.body)).toBe(409);
        expect(raceInvoicePosted.body.error).toBe("SUPPLIER_RETURN_NONRECOVERABLE_COST_RECONCILIATION_REQUIRED");
        const rejectedSource=await prisma.enterpriseSupplierInvoiceItem.findFirstOrThrow({where:{organizationId,supplierInvoiceId:raceInvoice.id}});
        expect(await prisma.enterpriseJournalEntry.count({where:{organizationId,sourceEntityType:"EnterpriseSupplierInvoice",sourceEntityId:raceInvoice.id}})).toBe(0);
        expect(await prisma.enterpriseTaxLine.count({where:{organizationId,sourceEntityType:"EnterpriseSupplierInvoiceItem",sourceEntityId:rejectedSource.id}})).toBe(0);
        expect(await prisma.enterpriseInventoryAcquisitionCostSupplement.count({where:{organizationId,supplierInvoiceItemId:rejectedSource.id}})).toBe(0);
        expect(await prisma.enterprisePayable.count({where:{organizationId,supplierInvoiceId:raceInvoice.id}})).toBe(0);
        expect((await prisma.enterpriseSupplierInvoice.findUniqueOrThrow({where:{id:raceInvoice.id}})).status).toBe("APPROVED");
        const originalLayer=await prisma.enterpriseInventoryCostLayer.findFirstOrThrow({where:{organizationId,sourceMovementId:raceSource.id}});
        expect(originalLayer.unitCost.equals(7)&&originalLayer.totalCost.equals(70)&&originalLayer.remainingQuantity.equals(10)).toBe(true);
        continue;
      }
      expect(raceInvoicePosted.status,JSON.stringify(raceInvoicePosted.body)).toBe(200);
      const racePayable=await prisma.enterprisePayable.findUniqueOrThrow({where:{supplierInvoiceId:raceInvoice.id}});
      expect(racePayable.outstandingAmount.equals(invoiceGross)).toBe(true);
      const racePurchasePath=base+"/purchases/"+racePurchase.id;
      if(taxed){
        const sourceItem=await prisma.enterpriseSupplierInvoiceItem.findFirstOrThrow({where:{organizationId,supplierInvoiceId:raceInvoice.id}});
        const inputTaxes=await prisma.enterpriseTaxLine.findMany({where:{organizationId,sourceEntityType:"EnterpriseSupplierInvoiceItem",sourceEntityId:sourceItem.id,direction:nonrecoverable?"INPUT_NONRECOVERABLE":"INPUT"},orderBy:{applicationOrder:"asc"}});
        expect(inputTaxes).toHaveLength(vatSnapshots.length);
        expect(inputTaxes.reduce((sum,row)=>sum.plus(row.taxAmount),new Prisma.Decimal(0)).equals(invoiceVat)).toBe(true);
        const vatPreview=await context.owner.request.get(racePurchasePath+"?view=supplier-return-preflight&movementId="+encodeURIComponent(raceSource.id)+"&quantity=2");
        if(nonrecoverable){
          const beforeLayer=await prisma.enterpriseInventoryCostLayer.findFirstOrThrow({where:{organizationId,sourceMovementId:raceSource.id}});
          expect(beforeLayer.quantity.equals(10)&&beforeLayer.remainingQuantity.equals(10)&&beforeLayer.unitCost.equals("8.12")&&beforeLayer.totalCost.equals("81.2")).toBe(true);
          const proof=await prisma.enterpriseInventoryAcquisitionCostSupplement.findFirstOrThrow({where:{organizationId,supplierInvoiceItemId:sourceItem.id}});
          expect(proof.costLayerId).toBe(beforeLayer.id);
          expect(proof.taxLineId).toBe(inputTaxes[0].id);
          expect(proof.originalUnitCost.equals(7)&&proof.originalTotalCost.equals(70)&&proof.capitalizedTaxAmount.equals("11.2")&&proof.totalCost.equals("81.2")).toBe(true);
          const originalEvent=await prisma.enterpriseInventoryAccountingEvent.findUniqueOrThrow({where:{id:proof.receiptAccountingEventId}});
          expect(originalEvent.unitCost.equals(7)&&originalEvent.totalCost.equals(70)&&originalEvent.quantity.equals(10)).toBe(true);
          const newInvoiceJournal=await prisma.enterpriseJournalEntry.findUniqueOrThrow({where:{id:proof.invoiceJournalEntryId},include:{lines:true}});
          expect(newInvoiceJournal.totalDebit.equals("81.2")&&newInvoiceJournal.totalCredit.equals("81.2")).toBe(true);
          expect(newInvoiceJournal.lines).toHaveLength(3);
          const replayAcquisition=await post(context.owner,base+"/supplier-invoices/"+raceInvoice.id+"/transition",{action:"POST",revision:raceInvoice.revision});
          expect(replayAcquisition.status,JSON.stringify(replayAcquisition.body)).toBe(200);
          expect(await prisma.enterpriseInventoryAcquisitionCostSupplement.count({where:{organizationId,supplierInvoiceItemId:sourceItem.id}})).toBe(1);
          expect(await prisma.enterpriseJournalEntry.count({where:{organizationId,sourceEntityType:"EnterpriseSupplierInvoice",sourceEntityId:raceInvoice.id}})).toBe(1);
          expect(await prisma.enterpriseTaxLine.count({where:{organizationId,sourceEntityType:"EnterpriseSupplierInvoiceItem",sourceEntityId:sourceItem.id}})).toBe(1);
          const genericCredit=await post(context.owner,base+"/supplier-credit-notes",{invoiceId:raceInvoice.id,creditDate:returnBusinessContext.businessDate,reason:"Attempt unsupported independent acquisition correction",items:[{sourceInvoiceItemId:sourceItem.id,description:raceProduct.name,quantity:"2",unitPrice:"7"}]});
          expect(genericCredit.status,JSON.stringify(genericCredit.body)).toBe(409);
          expect(genericCredit.body.error).toBe("INVENTORY_ACQUISITION_COST_DOMAIN_CORRECTION_REQUIRED");
          for(const journalId of [newInvoiceJournal.id,originalEvent.journalEntryId]){
            const reverseAcquisition=await post(context.owner,base+"/journal-entries/"+journalId+"/reverse",{reason:"Attempt unsupported independent acquisition reversal",accountingDate:returnBusinessContext.businessDate});
            expect(reverseAcquisition.status,JSON.stringify(reverseAcquisition.body)).toBe(409);
            expect(reverseAcquisition.body.error).toBe("INVENTORY_ACQUISITION_COST_DOMAIN_CORRECTION_REQUIRED");
            expect((await prisma.enterpriseJournalEntry.findUniqueOrThrow({where:{id:journalId}})).status).toBe("POSTED");
            expect(await prisma.enterpriseJournalReversal.count({where:{organizationId,originalEntryId:journalId}})).toBe(0);
          }
          expect(await prisma.enterpriseSupplierCreditNote.count({where:{organizationId,supplierInvoiceId:raceInvoice.id}})).toBe(0);
        }
        expect(vatPreview.status(),await vatPreview.text()).toBe(200);
        expect(await vatPreview.json()).toMatchObject({totalCost:stockReturnValue,recoverableTaxAmount:reservedRecoverable,creditTotal:creditGross,...(freshAcquisition?{unitCost:"8.12",creditUnitPrice:"7",nonrecoverableTaxAmount:"2.24"}:{})});
      }
      let firstReturn=null, firstCreditInput=null, firstCreditId=null, firstDispatchCutoff=null;
      if(repeatedReturn){
        const firstSubmitted=await post(context.owner,racePurchasePath+"?action=submit-supplier-return",{movementId:raceSource.id,quantity:"2",reason:"First separately approved supplier return",approverUserId:fixture.settler.id,idempotencyKey:historyKey+"-"+suffix+"-first"});
        expect(firstSubmitted.status,JSON.stringify(firstSubmitted.body)).toBe(201);
        const firstId=firstSubmitted.body.request.id, firstApprovalId=firstSubmitted.body.approvalId;
        const review=await context.settler.request.get(base+"/approvals/"+firstApprovalId+"/coordination");
        expect(review.status()).toBe(200);
        const reviewBody=await review.json();
        const firstApproved=await post(context.settler,base+"/approvals/"+firstApprovalId+"/actions",{action:"APPROVE",revision:reviewBody.approval.revision,reviewedVersionId:reviewBody.versions[0].id});
        expect(firstApproved.status,JSON.stringify(firstApproved.body)).toBe(200);
        const beforeFirst=await prisma.enterpriseSupplierReturnRequest.findUniqueOrThrow({where:{id:firstId}});
        const firstShip=await post(context.owner,racePurchasePath+"?action=dispatch-supplier-return",{requestId:firstId,revision:beforeFirst.revision,dispatchReference:historyKey+"-"+suffix+"-FIRST-SHIP"});
        expect(firstShip.status,JSON.stringify(firstShip.body)).toBe(200);
        const dispatchedFirst=await prisma.enterpriseSupplierReturnRequest.findUniqueOrThrow({where:{id:firstId}});
        const firstTrace=await context.owner.request.get(racePurchasePath+"?view=receipt-lots&movementId="+encodeURIComponent(raceSource.id));
        expect(firstTrace.status()).toBe(200);
        const firstCreditDay=(await firstTrace.json()).items[0].supplierReturnRequest.dispatchBusinessDate;
        firstCreditInput={invoiceId:raceInvoice.id,supplierReturnId:firstId,supplierCreditReference:historyKey+"-"+suffix+"-FIRST-CREDIT",creditDate:firstCreditDay,reason:"First supplier credit of separately returned units",items:[{sourceInvoiceItemId:beforeFirst.supplierInvoiceItemId,description:raceProduct.name,quantity:"2",unitPrice:"7"}]};
        const note=await post(context.owner,base+"/supplier-credit-notes",firstCreditInput);
        expect(note.status,JSON.stringify(note.body)).toBe(201);
        expect(note.body.creditNote).toMatchObject({subtotal:"14",taxTotal:"2.24",grandTotal:"16.24"});
        firstCreditId=note.body.creditNote.id;
        const notePath=base+"/supplier-credit-notes/"+firstCreditId;
        const noteSubmitted=await post(context.owner,notePath+"/transition",{action:"SUBMIT",revision:note.body.creditNote.revision,approverUserId:fixture.settler.id});
        expect(noteSubmitted.status,JSON.stringify(noteSubmitted.body)).toBe(200);
        const noteApproved=await post(context.settler,notePath+"/transition",{action:"APPROVE",revision:noteSubmitted.body.creditNote.revision});
        expect(noteApproved.status,JSON.stringify(noteApproved.body)).toBe(200);
        const notePosted=await post(context.owner,notePath+"/post",{revision:noteApproved.body.creditNote.revision});
        expect(notePosted.status,JSON.stringify(notePosted.body)).toBe(200);
        firstReturn=await prisma.enterpriseSupplierReturnRequest.findUniqueOrThrow({where:{id:firstId}});
        expect(firstReturn.status).toBe("RECONCILED");
        expect((await prisma.enterprisePayable.findUniqueOrThrow({where:{id:racePayable.id}})).outstandingAmount.equals("64.96")).toBe(true);
        const firstMovement=await prisma.enterpriseStockMovement.findUniqueOrThrow({where:{id:dispatchedFirst.dispatchMovementId}});
        const firstEvent=await prisma.enterpriseInventoryAccountingEvent.findUniqueOrThrow({where:{id:dispatchedFirst.dispatchAccountingEventId}});
        const firstJournal=await prisma.enterpriseJournalEntry.findUniqueOrThrow({where:{id:firstEvent.journalEntryId}});
        firstDispatchCutoff=new Date(Math.max(...[dispatchedFirst.dispatchedAt,firstMovement.occurredAt,firstMovement.createdAt,firstEvent.createdAt,firstJournal.accountingDate,firstJournal.postedAt].map(d=>d.getTime())));
        const nextPreview=await context.owner.request.get(racePurchasePath+"?view=supplier-return-preflight&movementId="+encodeURIComponent(raceSource.id)+"&quantity=2");
        expect(nextPreview.status(),await nextPreview.text()).toBe(200);
        expect(await nextPreview.json()).toMatchObject({remaining:"8",totalCost:"16.24",creditTotal:"16.24"});
        const tooMuch=await context.owner.request.get(racePurchasePath+"?view=supplier-return-preflight&movementId="+encodeURIComponent(raceSource.id)+"&quantity=9");
        expect(tooMuch.status()).toBe(409);
      }
      const prepareRacePayment=async()=>{
        const racePayment=await post(context.owner,base+"/payments",{direction:"OUTBOUND",paymentType:"SUPPLIER_PAYMENT",methodType:"BANK_TRANSFER",financialAccountId:fixture.bank.id,businessPartyId:supplierParty.id,currencyCode:fixture.currencyCode,amount:String(paymentAmount),paymentDate:returnBusinessContext.businessDate,reference:historyKey+"-"+suffix,idempotencyKey:historyKey+"-"+suffix+"-payment"});
        expect(racePayment.status,JSON.stringify(racePayment.body)).toBe(201);
        const racePaymentId=racePayment.body.payment.id;
        const racePaymentPath=base+"/payments/"+racePaymentId;
        const paymentSubmittedRace=await post(context.owner,racePaymentPath+"/transition",{action:"SUBMIT",revision:racePayment.body.payment.revision,approverUserId:fixture.settler.id});
        expect(paymentSubmittedRace.status,JSON.stringify(paymentSubmittedRace.body)).toBe(200);
        const paymentApprovedRace=await post(context.settler,racePaymentPath+"/transition",{action:"APPROVE",revision:paymentSubmittedRace.body.payment.revision});
        expect(paymentApprovedRace.status,JSON.stringify(paymentApprovedRace.body)).toBe(200);
        await ensureStepUp(context.preparer,cashierPassword);
        const paymentConfirmedRace=await post(context.preparer,racePaymentPath+"/transition",{action:"CONFIRM",revision:paymentApprovedRace.body.payment.revision});
        expect(paymentConfirmedRace.status,JSON.stringify(paymentConfirmedRace.body)).toBe(200);
        expect(paymentConfirmedRace.body.payment.status).toBe("CONFIRMED");
        expect(await prisma.enterpriseTreasuryTransaction.count({where:{organizationId,paymentId:racePaymentId,status:"CONFIRMED"}})).toBe(1);
        const paymentJournalRace=await prisma.enterpriseJournalEntry.findFirstOrThrow({where:{organizationId,sourceEntityType:"EnterprisePayment",sourceEntityId:racePaymentId,postingEvent:"SUPPLIER_PAYMENT_CONFIRMED",status:"POSTED"}});
        expect(paymentJournalRace.totalDebit.equals(paymentAmount)&&paymentJournalRace.totalCredit.equals(paymentAmount)).toBe(true);

        return {racePaymentId,racePaymentPath,paymentJournalRace};
      };
      const earlyPayment=claimScenario?await prepareRacePayment():null;
      let earlyAllocation=null, claimAccountId=null;
      if(claimScenario){
        earlyAllocation=await post(context.owner,earlyPayment.racePaymentPath+"/allocations",{payableId:racePayable.id,amount:String(paymentAmount)});
        expect([200,201],JSON.stringify(earlyAllocation.body)).toContain(earlyAllocation.status);
        const checkPath=racePurchasePath+"?view=supplier-return-preflight&movementId="+encodeURIComponent(raceSource.id)+"&quantity=2";
        const existingMapping=await prisma.enterpriseAccountMapping.findFirst({where:{organizationId,mappingKey:"SUPPLIER_RETURN_CLAIMS",isActive:true}});
        if(!existingMapping){
          const blocked=await context.owner.request.get(checkPath);
          expect(blocked.status(),await blocked.text()).toBe(200);
          expect(await blocked.json()).toMatchObject({canSubmitRequest:false,settlement:{paymentProof:"PROVEN",claimReady:false}});
          const refused=await post(context.owner,racePurchasePath+"?action=submit-supplier-return",{movementId:raceSource.id,quantity:"2",reason:"No dedicated account before claim approval",approverUserId:fixture.settler.id,idempotencyKey:historyKey+"-unconfigured-claim"});
          expect(refused.status,JSON.stringify(refused.body)).toBe(409);
          const account=await prisma.enterpriseLedgerAccount.findFirstOrThrow({where:{organizationId,code:"409",isActive:true,archivedAt:null}});
          const rejectParent=await post(context.owner,base+"/account-mappings",{mappingKey:"SUPPLIER_RETURN_CLAIMS",ledgerAccountId:account.id});
          expect(rejectParent.status,JSON.stringify(rejectParent.body)).toBe(409);
          const advance=await prisma.enterpriseLedgerAccount.findFirstOrThrow({where:{organizationId,code:"4091",isActive:true,archivedAt:null}});
          const rejectAdvance=await post(context.owner,base+"/account-mappings",{mappingKey:"SUPPLIER_RETURN_CLAIMS",ledgerAccountId:advance.id});
          expect(rejectAdvance.status,JSON.stringify(rejectAdvance.body)).toBe(409);
          const child=await post(context.owner,base+"/ledger-accounts",{chartId:account.chartId,parentId:account.id,code:"4099001212",nameFr:"Créances retours test",nameEn:"Return claims test",currencyCode:fixture.currencyCode});
          expect(child.status,JSON.stringify(child.body)).toBe(201);
          claimAccountId=child.body.account.id;
          const unrelated=await post(context.owner,base+"/account-mappings",{mappingKey:"SUPPLIER_ADVANCES",ledgerAccountId:claimAccountId});
          expect(unrelated.status,JSON.stringify(unrelated.body)).toBe(409);
          const mapping=await post(context.owner,base+"/account-mappings",{mappingKey:"SUPPLIER_RETURN_CLAIMS",ledgerAccountId:claimAccountId});
          expect(mapping.status,JSON.stringify(mapping.body)).toBe(201);
          const restricted=await prisma.enterpriseLedgerAccount.findUniqueOrThrow({where:{id:claimAccountId}});
          expect(restricted.isControlAccount).toBe(true);expect(restricted.allowDirectPosting).toBe(false);
          const projected=await context.owner.request.get(base+"/account-mappings?recordId="+encodeURIComponent(mapping.body.mapping.id));
          expect(projected.status()).toBe(200);
          expect((await projected.json()).items[0]).toMatchObject({claimExtension:true,capabilities:{canEdit:false,canDeactivate:false}});
          const unchanged=await prisma.enterpriseLedgerAccount.findUniqueOrThrow({where:{id:account.id}});
          expect(unchanged).toEqual(account);
        }else claimAccountId=existingMapping.ledgerAccountId;
        const ready=await context.owner.request.get(checkPath);
        expect(ready.status(),await ready.text()).toBe(200);
        expect(await ready.json()).toMatchObject({canSubmitRequest:true,settlement:{paymentProof:"PROVEN",claimReady:true,payableReduction:String(70-paymentAmount),supplierClaim:String(paymentAmount-56),remainingPayable:"0"}});
        const beforeClaim=await prisma.enterpriseJournalEntry.count({where:{organizationId,sourceEntityType:"EnterpriseSupplierCreditNote"}});
        expect(await prisma.enterpriseSupplierReturnRequest.count({where:{organizationId,supplierInvoiceId:raceInvoice.id}})).toBe(0);
        expect(await prisma.enterpriseJournalEntry.count({where:{organizationId,sourceEntityType:"EnterpriseSupplierCreditNote"}})).toBe(beforeClaim);
      }
      const submittedRace=await post(context.owner,racePurchasePath+"?action=submit-supplier-return",{movementId:raceSource.id,quantity:"2",reason:"Physical supplier return competing with payable allocation",approverUserId:fixture.settler.id,idempotencyKey:historyKey+"-"+suffix});
      expect(submittedRace.status,JSON.stringify(submittedRace.body)).toBe(201);
      const raceId=submittedRace.body.request.id;
      if(repeatedReturn){
        const active=await context.owner.request.get(racePurchasePath+"?view=receipt-lots&movementId="+encodeURIComponent(raceSource.id));
        expect(active.status()).toBe(200);
        const trace=(await active.json()).items[0];
        expect(trace.supplierReturnRequest.id).toBe(raceId);
        expect(trace.supplierReturnHistory.map(r=>r.id)).toEqual([firstReturn.id]);
        const replayOld=await post(context.owner,base+"/supplier-credit-notes",firstCreditInput);
        expect(replayOld.status,JSON.stringify(replayOld.body)).toBe(201);
        expect(replayOld.body.creditNote.id).toBe(firstCreditId);
        const simultaneous=await post(context.owner,racePurchasePath+"?action=submit-supplier-return",{movementId:raceSource.id,quantity:"1",reason:"Third return while second request is active",approverUserId:fixture.settler.id,idempotencyKey:historyKey+"-"+suffix+"-third"});
        expect(simultaneous.status).toBe(409);
      }
      const raceApprovalId=submittedRace.body.approvalId;
      const raceCoordination=await context.settler.request.get(base+"/approvals/"+raceApprovalId+"/coordination");
      expect(raceCoordination.status()).toBe(200);
      const raceReview=await raceCoordination.json();
      const raceApproval=await post(context.settler,base+"/approvals/"+raceApprovalId+"/actions",{action:"APPROVE",revision:raceReview.approval.revision,reviewedVersionId:raceReview.versions[0].id});
      expect(raceApproval.status,JSON.stringify(raceApproval.body)).toBe(200);
      const approvedRace=await prisma.enterpriseSupplierReturnRequest.findFirstOrThrow({where:{organizationId,id:raceId}});
      expect(approvedRace.status).toBe("APPROVED");
      expect(approvedRace.totalCost.equals(stockReturnValue)).toBe(true);
      expect(approvedRace.recoverableTaxAmount.equals(reservedRecoverable)).toBe(true);
      expect(raceReview.versions[0].snapshotJson).toMatchObject({stockValue:stockReturnValue,recoverableTaxAmount:reservedRecoverable,totalAmount:creditGross});
      if(claimScenario){expect(raceReview.versions[0].snapshotJson).toMatchObject({settlementPayableAmount:String(70-paymentAmount),settlementClaimAmount:String(paymentAmount-56)});expect(approvedRace.settlementClaimAccountId).toBe(claimAccountId);}

      const {racePaymentId,racePaymentPath,paymentJournalRace}=earlyPayment||await prepareRacePayment();

      const shipPath=racePurchasePath+"?action=dispatch-supplier-return";
      const shipInput={requestId:raceId,revision:approvedRace.revision,dispatchReference:historyKey+"-"+suffix+"-SHIP"};
      const allocatePath=racePaymentPath+"/allocations";
      const allocateInput={payableId:racePayable.id,amount:String(paymentAmount)};
      const allocOk=result=>[200,201].includes(result.status);
      if(paymentAmount===57){
        await prisma.enterpriseFiscalPeriod.update({where:{id:returnPeriod.id},data:{status:"CLOSED"}});
        try{
          const blockedAllocation=await post(context.owner,allocatePath,allocateInput);
          expect(blockedAllocation.status,JSON.stringify(blockedAllocation.body)).toBe(409);
          expect(await prisma.enterprisePaymentAllocation.count({where:{organizationId,paymentId:racePaymentId}})).toBe(0);
          expect(await prisma.enterprisePayableAllocation.count({where:{organizationId,payableId:racePayable.id}})).toBe(0);
          expect((await prisma.enterprisePayment.findUniqueOrThrow({where:{id:racePaymentId}})).unallocatedAmount.equals(paymentAmount)).toBe(true);
          expect((await prisma.enterprisePayable.findUniqueOrThrow({where:{id:racePayable.id}})).outstandingAmount.equals(70)).toBe(true);
        }finally{
          await prisma.enterpriseFiscalPeriod.update({where:{id:returnPeriod.id},data:{status:returnPeriod.status}});
        }
      }
      let [ship,allocated]=claimScenario?[await post(context.owner,shipPath,shipInput),earlyAllocation]:await Promise.all([post(context.owner,shipPath,shipInput),post(context.owner,allocatePath,allocateInput)]);
      expect([200,409]).toContain(ship.status);
      expect([200,201,409]).toContain(allocated.status);
      expect(ship.status===200||allocOk(allocated),JSON.stringify({ship,allocated})).toBe(true);
      if(paymentAmount===57) {
        expect(Number(ship.status===200)+Number(allocOk(allocated)),JSON.stringify({ship,allocated})).toBe(1);
        if(ship.status!==200){
          const retryShip=await post(context.owner,shipPath,shipInput);
          expect(retryShip.status).toBe(409);
          expect(retryShip.body.error).toBe("SUPPLIER_RETURN_PAYABLE_INSUFFICIENT");
          const unchanged=await prisma.enterpriseSupplierReturnRequest.findFirstOrThrow({where:{organizationId,id:raceId}});
          expect(unchanged.status).toBe("APPROVED");expect(unchanged.dispatchMovementId).toBeNull();expect(unchanged.dispatchAccountingEventId).toBeNull();
          expect(await prisma.enterpriseStockMovement.count({where:{organizationId,sourceEntityType:"EnterpriseSupplierReturnRequest",sourceEntityId:raceId}})).toBe(0);
          expect((await prisma.enterpriseInventoryBalance.findFirstOrThrow({where:{organizationId,stockLotId:raceSource.stockLotId}})).quantityOnHand.equals(10)).toBe(true);
          expect((await prisma.enterprisePayable.findUniqueOrThrow({where:{id:racePayable.id}})).outstandingAmount.equals(13)).toBe(true);
          const paidAllocation=await prisma.enterprisePaymentAllocation.findFirstOrThrow({where:{organizationId,paymentId:racePaymentId,payableId:racePayable.id}});
          expect(paidAllocation.amount.equals(57)).toBe(true);
          expect(await prisma.enterprisePaymentAllocation.count({where:{organizationId,paymentId:racePaymentId}})).toBe(1);
          const paidJournal=await prisma.enterpriseJournalEntry.findFirstOrThrow({where:{organizationId,sourceEntityType:"EnterprisePaymentAllocation",sourceEntityId:paidAllocation.id,postingEvent:"PAYMENT_ALLOCATION_CONFIRMED",status:"POSTED"}});
          expect(paidJournal.totalDebit.equals(57)&&paidJournal.totalCredit.equals(57)).toBe(true);
          expect((await prisma.enterprisePayment.findUniqueOrThrow({where:{id:racePaymentId}})).unallocatedAmount.isZero()).toBe(true);
          continue;
        }
        expect((await prisma.enterprisePayable.findUniqueOrThrow({where:{id:racePayable.id}})).outstandingAmount.equals(70)).toBe(true);
        expect(await prisma.enterprisePaymentAllocation.count({where:{organizationId,paymentId:racePaymentId}})).toBe(0);
        const retryAllocation=await post(context.owner,allocatePath,allocateInput);
        expect(retryAllocation.status).toBe(409);expect(retryAllocation.body.error).toBe("SUPPLIER_RETURN_PAYABLE_RESERVED");
        // Apply only the compatible part of the real advance; 1 stays free.
        allocated=await post(context.owner,allocatePath,{...allocateInput,amount:"56"});
      } else {
        if(ship.status===409) ship=await post(context.owner,shipPath,shipInput);
        if(!allocOk(allocated)) allocated=await post(context.owner,allocatePath,allocateInput);
      }
      expect(ship.status,JSON.stringify(ship.body)).toBe(200);
      expect(allocOk(allocated),JSON.stringify(allocated.body)).toBe(true);
      const shipped=await prisma.enterpriseSupplierReturnRequest.findFirstOrThrow({where:{organizationId,id:raceId}});
      expect(shipped.status).toBe("DISPATCHED");
      expect(await prisma.enterpriseStockMovement.count({where:{organizationId,sourceEntityType:"EnterpriseSupplierReturnRequest",sourceEntityId:raceId}})).toBe(1);
      const shippedValue=await prisma.enterpriseInventoryAccountingEvent.findFirstOrThrow({where:{organizationId,id:shipped.dispatchAccountingEventId,stockMovementId:shipped.dispatchMovementId}});
      expect(shippedValue.totalCost.equals(stockReturnValue)&&shippedValue.status==="POSTED").toBe(true);
      if(freshAcquisition){
        const remainingAcq=await prisma.enterpriseInventoryCostLayer.findFirstOrThrow({where:{organizationId,sourceMovementId:raceSource.id}});
        expect(remainingAcq.remainingQuantity.equals(repeatedReturn?6:8)&&remainingAcq.remainingQuantity.times(remainingAcq.unitCost).equals(repeatedReturn?"48.72":"64.96")).toBe(true);
      }
      const shippedJournal=await prisma.enterpriseJournalEntry.findFirstOrThrow({where:{organizationId,id:shippedValue.journalEntryId},include:{lines:true}});
      expect(shippedJournal.totalDebit.equals(stockReturnValue)&&shippedJournal.totalCredit.equals(stockReturnValue)).toBe(true);
      expect((await prisma.enterpriseInventoryBalance.findFirstOrThrow({where:{organizationId,stockLotId:raceSource.stockLotId}})).quantityOnHand.equals(repeatedReturn||scenario===65?6:8)).toBe(true);
      expect((await prisma.enterprisePayment.findUniqueOrThrow({where:{id:racePaymentId}})).unallocatedAmount.equals(new Prisma.Decimal(String(paymentAmount)).minus(exactAllocation))).toBe(true);
      expect(await prisma.enterprisePaymentAllocation.count({where:{organizationId,paymentId:racePaymentId}})).toBe(1);
      const allocationRace=await prisma.enterprisePaymentAllocation.findFirstOrThrow({where:{organizationId,paymentId:racePaymentId,payableId:racePayable.id}});
      expect(allocationRace.amount.equals(exactAllocation)).toBe(true);
      const allocationJournalRace=await prisma.enterpriseJournalEntry.findFirstOrThrow({where:{organizationId,sourceEntityType:"EnterprisePaymentAllocation",sourceEntityId:allocationRace.id,postingEvent:"PAYMENT_ALLOCATION_CONFIRMED",status:"POSTED"}});
      expect(allocationJournalRace.totalDebit.equals(exactAllocation)&&allocationJournalRace.totalCredit.equals(exactAllocation)).toBe(true);
      const racePayableView=await context.owner.request.get(base+"/payables?recordId="+encodeURIComponent(racePayable.id));
      expect(racePayableView.status()).toBe(200);
      expect((await racePayableView.json()).items[0]).toMatchObject({outstandingAmount:claimScenario?String(70-paymentAmount):creditGross,supplierReturnReservedAmount:claimScenario?String(70-paymentAmount):creditGross,supplierReturnAllocatableAmount:"0"});
      const raceTrace=await context.owner.request.get(racePurchasePath+"?view=receipt-lots&movementId="+encodeURIComponent(raceSource.id));
      expect(raceTrace.status()).toBe(200);
      const raceCreditDay=(await raceTrace.json()).items[0].supplierReturnRequest.dispatchBusinessDate;
      const raceCredit=await post(context.owner,base+"/supplier-credit-notes",{invoiceId:raceInvoice.id,supplierReturnId:raceId,supplierCreditReference:historyKey+"-"+suffix+"-CREDIT",creditDate:raceCreditDay,reason:"Confirmed returned goods credit after payment allocation",items:[{sourceInvoiceItemId:approvedRace.supplierInvoiceItemId,description:raceProduct.name,quantity:"2",unitPrice:"7"}]});
      expect(raceCredit.status,JSON.stringify(raceCredit.body)).toBe(201);
      expect(raceCredit.body.creditNote).toMatchObject({subtotal:"14",taxTotal:returnVat,grandTotal:creditGross});
      const raceCreditPath=base+"/supplier-credit-notes/"+raceCredit.body.creditNote.id;
      const submittedRaceCredit=await post(context.owner,raceCreditPath+"/transition",{action:"SUBMIT",revision:raceCredit.body.creditNote.revision,approverUserId:fixture.settler.id});
      expect(submittedRaceCredit.status,JSON.stringify(submittedRaceCredit.body)).toBe(200);
      const approvedRaceCredit=await post(context.settler,raceCreditPath+"/transition",{action:"APPROVE",revision:submittedRaceCredit.body.creditNote.revision});
      expect(approvedRaceCredit.status,JSON.stringify(approvedRaceCredit.body)).toBe(200);
      const postedRaceCredit=await post(context.owner,raceCreditPath+"/post",{revision:approvedRaceCredit.body.creditNote.revision});
      expect(postedRaceCredit.status,JSON.stringify(postedRaceCredit.body)).toBe(200);
      const closedRacePayable=await prisma.enterprisePayable.findUniqueOrThrow({where:{id:racePayable.id}});
      expect(closedRacePayable.status).toBe("CLOSED");expect(closedRacePayable.outstandingAmount.isZero()).toBe(true);
      expect(closedRacePayable.allocatedAmount.equals(exactAllocation)&&closedRacePayable.creditedAmount.equals(claimScenario?String(70-paymentAmount):repeatedReturn?"32.48":creditGross)).toBe(true);
      const closedRace=await prisma.enterpriseSupplierReturnRequest.findFirstOrThrow({where:{organizationId,id:raceId}});
      expect(closedRace.status).toBe("RECONCILED");
      if(repeatedReturn){
        expect(await prisma.enterpriseSupplierReturnRequest.count({where:{organizationId,supplierInvoiceId:raceInvoice.id,status:"RECONCILED"}})).toBe(2);
        expect(await prisma.enterpriseSupplierReturnRequest.findUniqueOrThrow({where:{id:firstReturn.id}})).toEqual(firstReturn);
        const historyResponse=await context.owner.request.get(racePurchasePath+"?view=receipt-lots&movementId="+encodeURIComponent(raceSource.id));
        expect(historyResponse.status()).toBe(200);
        expect((await historyResponse.json()).items[0].supplierReturnHistory.map(r=>r.id)).toEqual([raceId,firstReturn.id]);
      }
      if(taxed){
        const vatCreditItem=await prisma.enterpriseSupplierCreditNoteItem.findFirstOrThrow({where:{organizationId,supplierCreditNoteId:raceCredit.body.creditNote.id}});
        const reversals=await prisma.enterpriseTaxLine.findMany({where:{organizationId,sourceEntityType:"EnterpriseSupplierCreditNoteItem",sourceEntityId:vatCreditItem.id,direction:freshAcquisition?"INPUT_NONRECOVERABLE_REVERSAL":"INPUT_REVERSAL"},orderBy:{applicationOrder:"asc"}});
        expect(reversals).toHaveLength(vatSnapshots.length);
        for(const [index,reversal] of reversals.entries()){
          expect(reversal.taxCodeId).toBe(vatSnapshots[index].taxCodeId);
          expect(reversal.taxRate.equals(vatSnapshots[index].rate)).toBe(true);
          expect(reversal.taxAmount.equals(new Prisma.Decimal(vatSnapshots[index].amount).div(5))).toBe(true);
          expect(reversal.taxableAmount.equals(14)).toBe(true);
        }
        expect(reversals.reduce((sum,row)=>sum.plus(row.taxAmount),new Prisma.Decimal(0)).equals(returnVat)).toBe(true);
        const vatJournal=await prisma.enterpriseJournalEntry.findFirstOrThrow({where:{organizationId,id:closedRace.creditJournalEntryId},include:{lines:true}});
        const originalJournal=await prisma.enterpriseJournalEntry.findFirstOrThrow({where:{organizationId,sourceEntityType:"EnterpriseSupplierInvoice",sourceEntityId:raceInvoice.id,postingEvent:"SUPPLIER_INVOICE_POSTED"},include:{lines:true}});
        const originalTaxLine=originalJournal.lines.find(line=>line.debit.equals(invoiceVat));
        expect(originalTaxLine).toBeTruthy();
        expect(vatJournal.totalDebit.equals(creditGross)&&vatJournal.totalCredit.equals(creditGross)).toBe(true);
        expect(vatJournal.lines).toHaveLength(freshAcquisition?2:3);
        expect(vatJournal.lines.some(line=>line.ledgerAccountId===originalTaxLine.ledgerAccountId&&line.credit.equals(returnVat)&&line.debit.isZero())).toBe(!freshAcquisition);
        expect(vatJournal.lines.some(line=>line.ledgerAccountId===shippedJournal.lines?.find(l=>l.debit.equals(stockReturnValue))?.ledgerAccountId&&line.credit.equals(stockReturnValue))).toBe(true);
        if(freshAcquisition)expect(vatJournal.lines.some(line=>line.ledgerAccountId===originalTaxLine.ledgerAccountId)).toBe(false);
      }
      expect(await prisma.enterprisePayableAllocation.count({where:{organizationId,payableId:racePayable.id,sourceType:"SUPPLIER_CREDIT_NOTE",sourceId:raceCredit.body.creditNote.id}})).toBe(scenario===70?0:1);
      if(claimScenario){
        expect(closedRace.settlementClaimAmount.equals(paymentAmount-56)).toBe(true);
        expect(closedRace.settlementPayableAmount.equals(70-paymentAmount)).toBe(true);
        expect(closedRace.settlementClaimAccountId).toBe(claimAccountId);
        const closedInvoice=await prisma.enterpriseSupplierInvoice.findFirstOrThrow({where:{organizationId,id:raceInvoice.id}});
        expect(closedInvoice.amountPaid.equals(paymentAmount)&&closedInvoice.amountCredited.equals(70-paymentAmount)&&closedInvoice.outstandingAmount.isZero()).toBe(true);
        const claimJournal=await prisma.enterpriseJournalEntry.findFirstOrThrow({where:{organizationId,id:closedRace.creditJournalEntryId},include:{lines:true}});
        expect(claimJournal.totalDebit.equals(14)&&claimJournal.totalCredit.equals(14)).toBe(true);
        expect(claimJournal.lines).toHaveLength(scenario===70?2:3);
        expect(claimJournal.lines.some(line=>line.ledgerAccountId===claimAccountId&&line.debit.equals(paymentAmount-56)&&line.credit.isZero())).toBe(true);
        expect(claimJournal.lines.some(line=>line.ledgerAccountId===shippedJournal.lines.find(l=>l.debit.gt(0)).ledgerAccountId&&line.credit.equals(14))).toBe(true);
        expect(await prisma.enterpriseTreasuryTransaction.count({where:{organizationId,paymentId:racePaymentId}})).toBe(1);
        const repeated=await post(context.owner,raceCreditPath+"/post",{revision:approvedRaceCredit.body.creditNote.revision});
        expect(repeated.status,JSON.stringify(repeated.body)).toBe(200);
        expect(await prisma.enterpriseJournalEntry.count({where:{organizationId,sourceEntityType:"EnterpriseSupplierCreditNote",sourceEntityId:raceCredit.body.creditNote.id}})).toBe(1);
        const next=await context.owner.request.get(racePurchasePath+"?view=supplier-return-preflight&movementId="+encodeURIComponent((raceSibling||raceSource).id)+"&quantity=1");
        expect(next.status(),await next.text()).toBe(200);
        expect(await next.json()).toMatchObject({canSubmitRequest:true,settlement:{payableReduction:"0",supplierClaim:"7",paymentProof:"PROVEN",claimReady:true}});
        for(const journalId of [paymentJournalRace.id,allocationJournalRace.id,claimJournal.id]){
          const reversed=await post(context.owner,base+"/journal-entries/"+journalId+"/reverse",{reason:"Attempt isolated reversal of claim evidence",accountingDate:returnBusinessContext.businessDate});
          expect(reversed.status,JSON.stringify(reversed.body)).toBe(409);
          expect(reversed.body.error).toBe("SUPPLIER_RETURN_DOMAIN_REVERSAL_REQUIRED");
        }
        const view=await context.owner.request.get(racePurchasePath+"?view=receipt-lots&movementId="+encodeURIComponent(raceSource.id));
        expect(view.status()).toBe(200);
        expect((await view.json()).items[0].supplierReturnHistory[0]).toMatchObject({id:raceId,status:"RECONCILED",settlementClaimAmount:String(paymentAmount-56),settlementPayableAmount:String(70-paymentAmount)});
        // Real inbound BANK receipt via canonical Finance payment approval.
        // No mocked settlement balance, payment, treasury row or journal.
        const claimPath=base+"/payments?supplierReturnClaimId="+encodeURIComponent(raceId);
        const openClaim=await context.owner.request.get(claimPath);
        expect(openClaim.status(),await openClaim.text()).toBe(200);
        expect((await openClaim.json()).claim).toMatchObject({id:raceId,original:String(paymentAmount-56),refunded:"0",reserved:"0",available:String(paymentAmount-56),canCreate:true});

        // A second invoice is a genuine POSTED supplier debt. As with the
        // source invoice above, only the approved document is seeded; the
        // actual Finance transition creates both its ledger and payable.
        const targetInvoice=await prisma.enterpriseSupplierInvoice.create({data:{
          organizationId,number:historyKey+"-COMP-TARGET-"+scenario,supplierId:supplier.id,businessPartyId:supplierParty.id,
          status:"APPROVED",invoiceDate:new Date(returnBusinessContext.businessDate+"T00:00:00.000Z"),
          currencyCode:fixture.currencyCode,subtotal:"12",taxTotal:"0",grandTotal:"12",outstandingAmount:"12",
          approvedAt:new Date(),approvedByUserId:fixture.settler.id,createdByUserId:fixture.owner.id,
          items:{create:{description:"Supplier compensation target service",quantity:"1",unitPrice:"12",netAmount:"12",taxAmount:"0",totalAmount:"12"}},
        }});
        await ensureStepUp(context.owner,ownerPassword);
        const postedTarget=await post(context.owner,base+"/supplier-invoices/"+targetInvoice.id+"/transition",{action:"POST",revision:targetInvoice.revision});
        expect(postedTarget.status,JSON.stringify(postedTarget.body)).toBe(200);
        const targetPayable=await prisma.enterprisePayable.findFirstOrThrow({where:{organizationId,supplierInvoiceId:targetInvoice.id}});
        const targetSnapshot=await prisma.enterpriseSupplierInvoice.findUniqueOrThrow({where:{id:targetInvoice.id}});
        const targetJournal=await prisma.enterpriseJournalEntry.findFirstOrThrow({where:{organizationId,sourceEntityType:"EnterpriseSupplierInvoice",sourceEntityId:targetInvoice.id,postingEvent:"SUPPLIER_INVOICE_POSTED"},include:{lines:true}});
        const compensationPath=claimPath+"&compensationPayableId="+encodeURIComponent(targetPayable.id);
        const expectCompensation=async(available)=>{
          const response=await context.owner.request.get(compensationPath);
          expect(response.status(),await response.text()).toBe(200);
          expect((await response.json()).claim.compensation).toMatchObject({
            payableId:targetPayable.id,invoiceReference:targetInvoice.number,currencyCode:fixture.currencyCode,
            openPayable:"12",unreservedClaim:String(available),maximum:String(Math.min(available,12)),executionAvailable:false,
          });
        };
        await expectCompensation(paymentAmount-56);
        const plannedAmount=Math.min(paymentAmount-56,12);
        const planPath=compensationPath+"&compensationAmount="+plannedAmount+"&compensationDate="+returnBusinessContext.businessDate;
        const planned=await context.owner.request.get(planPath);
        expect(planned.status(),await planned.text()).toBe(200);
        expect((await planned.json()).claim.compensation.plan).toMatchObject({
          accountingDate:returnBusinessContext.businessDate,amount:String(plannedAmount),
          debitPayable:String(plannedAmount),creditSupplierClaim:String(plannedAmount),
          payableAfter:String(12-plannedAmount),targetUnreservedAfter:String(12-plannedAmount),
          unreservedClaimAfter:String(paymentAmount-56-plannedAmount),
          treasuryImpact:"0",executionAvailable:false,
        });
        for(const suffix of ["&compensationAmount=0","&compensationAmount=0.0000001","&compensationAmount=99","&compensationDate=2099-01-01","&compensationDate=2026-02-30"]){
          const invalid=new URL("https://example.test"+planPath);
          const [key,value]=suffix.slice(1).split("=");
          invalid.searchParams.set(key,value);
          const refused=await context.owner.request.get(invalid.pathname+invalid.search);
          expect(refused.status(),await refused.text()).toBe(409);
        }
        expect((await context.owner.request.get(compensationPath+"&compensationAmount=1")).status()).toBe(409);

        const compensationDraftInput={action:"PREPARE_COMPENSATION",claimId:raceId,payableId:targetPayable.id,
          amount:String(plannedAmount),accountingDate:returnBusinessContext.businessDate,supplierReference:historyKey+"-OFFSET-"+scenario,
          reason:"Supplier compensation proposal without reservation",idempotencyKey:historyKey+"-comp-draft-"+scenario};
        const compensationDraft=await post(context.owner,base+"/payables",compensationDraftInput);
        expect(compensationDraft.status,JSON.stringify(compensationDraft.body)).toBe(201);
        const compensationId=compensationDraft.body.compensation.id;
        expect(compensationDraft.body.compensation).toMatchObject({claimId:raceId,payableId:targetPayable.id,
          amount:String(plannedAmount),status:"DRAFT",revision:1,reservationActive:false,executionAvailable:false});
        expect(compensationDraft.body.compensation.claimAccountId).toBeUndefined();
        const draftReplay=await post(context.owner,base+"/payables",compensationDraftInput);
        expect(draftReplay.status,JSON.stringify(draftReplay.body)).toBe(201);
        expect(draftReplay.body.compensation.id).toBe(compensationId);
        const wrongReplay=await post(context.owner,base+"/payables",{...compensationDraftInput,reason:"Different request with same idempotency key"});
        expect(wrongReplay.status,JSON.stringify(wrongReplay.body)).toBe(409);
        const draftRead=await context.owner.request.get(base+"/payables?compensationId="+encodeURIComponent(compensationId));
        expect(draftRead.status(),await draftRead.text()).toBe(200);
        expect((await draftRead.json()).compensation.id).toBe(compensationId);
        const historyPath=base+"/payables?claimCompensationsFor="+encodeURIComponent(raceId)+"&page=1";
        const historyResponse=await context.owner.request.get(historyPath);
        expect(historyResponse.status(),await historyResponse.text()).toBe(200);
        const historyBody=await historyResponse.json();
        expect(historyBody.pagination.pageSize).toBe(25);
        const firstHistory=historyBody.items.find(row=>row.id===compensationId);
        expect(firstHistory).toMatchObject({claimId:raceId,payableId:targetPayable.id,
          targetInvoiceNumber:targetInvoice.number,status:"DRAFT",reservationActive:false});
        for(const privateField of ["claimAccountId","payableAccountId","sourceCreditJournalId",
          "targetInvoiceJournalId","idempotencyKey"])expect(firstHistory[privateField]).toBeUndefined();
        expect((await context.owner.request.get(historyPath+"&compensationId="+compensationId)).status()).toBe(400);
        expect((await context.owner.request.get(base+"/payables?claimCompensationsFor="+raceId+"&page=0")).status()).toBe(400);
        const onlyDrafts=await context.owner.request.get(historyPath+"&compensationStatus=DRAFT");
        expect(onlyDrafts.status(),await onlyDrafts.text()).toBe(200);
        expect((await onlyDrafts.json()).items.some(row=>row.id===compensationId)).toBe(true);
        expect((await context.owner.request.get(historyPath+"&compensationStatus=UNSAFE")).status()).toBe(400);
        const frozenDraft=await prisma.enterpriseSupplierClaimCompensation.findUniqueOrThrow({where:{id:compensationId}});
        expect(frozenDraft.targetInvoiceJournalId).toBe(targetJournal.id);
        expect(frozenDraft.claimAccountId).not.toBe(frozenDraft.payableAccountId);
        await expect(prisma.enterpriseSupplierClaimCompensation.update({where:{id:compensationId},data:{amount:"1"}})).rejects.toThrow();
        expect(await prisma.enterpriseJournalEntry.count({where:{organizationId,sourceEntityType:"EnterpriseSupplierClaimCompensation",sourceEntityId:compensationId}})).toBe(0);
        expect(await prisma.enterprisePayableAllocation.count({where:{organizationId,payableId:targetPayable.id}})).toBe(0);
        await expectCompensation(paymentAmount-56); // draft is explicitly not a reservation.


        // Compensation has its own two-sided reservation and assigned decision:
        // scenario 70 uses a third Finance actor to post a real non-cash offset
        // against a separate new debt. Scenario 65 rejects a reserved offset;
        // both retain the preceding refund lifecycle as an independent proof.
        const compensatedAmount=scenario===70?1:0;
        if(scenario===70){
          const offsetInvoice=await prisma.enterpriseSupplierInvoice.create({data:{
            organizationId,number:historyKey+"-COMP-POST-"+scenario,supplierId:supplier.id,businessPartyId:supplierParty.id,
            status:"APPROVED",invoiceDate:new Date(returnBusinessContext.businessDate+"T00:00:00.000Z"),
            currencyCode:fixture.currencyCode,subtotal:"1",taxTotal:"0",grandTotal:"1",outstandingAmount:"1",
            approvedAt:new Date(),approvedByUserId:fixture.settler.id,createdByUserId:fixture.owner.id,
            items:{create:{description:"Non-cash compensation test debt",quantity:"1",unitPrice:"1",
              netAmount:"1",taxAmount:"0",totalAmount:"1"}},
          }});
          const offsetInvoicePost=await post(context.owner,base+"/supplier-invoices/"+offsetInvoice.id+"/transition",
            {action:"POST",revision:offsetInvoice.revision});
          expect(offsetInvoicePost.status,JSON.stringify(offsetInvoicePost.body)).toBe(200);
          const offsetPayable=await prisma.enterprisePayable.findFirstOrThrow({where:{organizationId,supplierInvoiceId:offsetInvoice.id}});
          const offsetDraft=await post(context.owner,base+"/payables",{
            ...compensationDraftInput,payableId:offsetPayable.id,amount:"1",
            idempotencyKey:compensationDraftInput.idempotencyKey+"-posted",
            supplierReference:compensationDraftInput.supplierReference+"-POST",
          });
          expect(offsetDraft.status,JSON.stringify(offsetDraft.body)).toBe(201);
          const offsetId=offsetDraft.body.compensation.id;
          const offsetSubmit=await post(context.owner,base+"/payables",{
            action:"SUBMIT_COMPENSATION",compensationId:offsetId,revision:1,approverUserId:fixture.settler.id,
          });
          expect(offsetSubmit.status,JSON.stringify(offsetSubmit.body)).toBe(200);
          expect(offsetSubmit.body.compensation).toMatchObject({status:"PENDING_APPROVAL",revision:2,reservationActive:true});
          const reservedClaim=await context.owner.request.get(claimPath);
          expect(reservedClaim.status(),await reservedClaim.text()).toBe(200);
          expect((await reservedClaim.json()).claim).toMatchObject({
            compensated:"0",compensationReserved:"1",reserved:"1",
            remaining:String(paymentAmount-56),available:String(paymentAmount-57),
          });
          // A bank refund cannot consume the same USD while the non-cash
          // settlement reserves it; the exact target is reserved too.
          const payablesReserved=await context.owner.request.get(base+"/payables?recordId="+encodeURIComponent(offsetPayable.id));
          expect(payablesReserved.status(),await payablesReserved.text()).toBe(200);
          const reservedRow=(await payablesReserved.json()).items[0];
          expect(reservedRow).toMatchObject({id:offsetPayable.id,compensationReservedAmount:"1",
            payableAllocatableAmount:"0",supplierReturnAllocatableAmount:"0"});
          const reservedTarget=await context.owner.request.get(claimPath+"&compensationPayableId="+encodeURIComponent(offsetPayable.id));
          expect(reservedTarget.status(),await reservedTarget.text()).toBe(200);
          expect((await reservedTarget.json()).claim.compensation).toMatchObject({
            targetReserved:"1",targetAvailable:"0",maximum:"0",executionAvailable:false,
          });
          const duplicateBank=await post(context.owner,base+"/payments",{
            paymentType:"SUPPLIER_RETURN_REFUND",direction:"INBOUND",methodType:"BANK_TRANSFER",
            supplierReturnClaimId:raceId,businessPartyId:supplierParty.id,financialAccountId:fixture.bank.id,
            currencyCode:fixture.currencyCode,amount:String(paymentAmount-56),
            paymentDate:returnBusinessContext.businessDate,reference:historyKey+"-RESERVED-REFUND",
            idempotencyKey:historyKey+"-reserved-refund",
          });
          expect(duplicateBank.status,JSON.stringify(duplicateBank.body)).toBe(409);
          const offsetApprove=await post(context.settler,base+"/payables",{
            action:"APPROVE_COMPENSATION",compensationId:offsetId,revision:2,
          });
          expect(offsetApprove.status,JSON.stringify(offsetApprove.body)).toBe(200);
          expect(offsetApprove.body.compensation).toMatchObject({status:"APPROVED",revision:3,reservationActive:true});
          const selfPost=await post(context.owner,base+"/payables",{
            action:"POST_COMPENSATION",compensationId:offsetId,revision:3,
          });
          expect(selfPost.status,JSON.stringify(selfPost.body)).toBe(409);
          await ensureStepUp(context.preparer,cashierPassword);
          const offsetPost=await post(context.preparer,base+"/payables",{
            action:"POST_COMPENSATION",compensationId:offsetId,revision:3,
          });
          expect(offsetPost.status,JSON.stringify(offsetPost.body)).toBe(200);
          expect(offsetPost.body.compensation).toMatchObject({status:"POSTED",revision:4,reservationActive:false});
          const offsetReplay=await post(context.preparer,base+"/payables",{
            action:"POST_COMPENSATION",compensationId:offsetId,revision:3,
          });
          expect(offsetReplay.status,JSON.stringify(offsetReplay.body)).toBe(200);
          expect(offsetReplay.body.compensation).toMatchObject({id:offsetId,status:"POSTED",revision:4});
          expect(Object.hasOwn(offsetReplay.body.compensation,"postingJournalEntryId")).toBe(false,
            "The public Finance response must not disclose internal accounting journal identifiers");
          const postedComp=await prisma.enterpriseJournalEntry.findFirstOrThrow({
            where:{organizationId,sourceEntityType:"EnterpriseSupplierClaimCompensation",sourceEntityId:offsetId,
              postingEvent:"SUPPLIER_CLAIM_COMPENSATION_POSTED",status:"POSTED"},include:{lines:true},
          });
          expect(postedComp.lines).toHaveLength(2);
          expect(postedComp.totalDebit.equals(1)&&postedComp.totalCredit.equals(1)).toBe(true);
          expect(postedComp.lines.some(line=>line.ledgerAccountId===claimAccountId&&line.credit.equals(1)&&line.debit.isZero())).toBe(true);
          expect(postedComp.lines.some(line=>line.ledgerAccountId!==claimAccountId&&line.debit.equals(1)&&line.credit.isZero())).toBe(true);
          const linkedAlloc=await prisma.enterprisePayableAllocation.findMany({where:{
            organizationId,payableId:offsetPayable.id,sourceType:"SUPPLIER_CLAIM_COMPENSATION",sourceId:offsetId}});
          expect(linkedAlloc).toHaveLength(1);expect(linkedAlloc[0].amount.equals(1)).toBe(true);
          const settledPayable=await prisma.enterprisePayable.findUniqueOrThrow({where:{id:offsetPayable.id}});
          const settledInvoice=await prisma.enterpriseSupplierInvoice.findUniqueOrThrow({where:{id:offsetInvoice.id}});
          expect(settledPayable.outstandingAmount.isZero()).toBe(true);
          expect(settledInvoice.outstandingAmount.isZero()).toBe(true);
          expect(settledPayable.compensatedAmount.equals(1)).toBe(true);
          expect(settledInvoice.amountCompensated.equals(1)).toBe(true);
          expect(settledPayable.creditedAmount.isZero()).toBe(true);
          expect(settledInvoice.amountCredited.isZero()).toBe(true);
          expect(settledPayable.allocatedAmount.isZero()).toBe(true);
          expect(settledInvoice.amountPaid.isZero()).toBe(true);
          expect(await prisma.enterpriseTreasuryTransaction.count({where:{organizationId,transactionType:"SUPPLIER_CLAIM_COMPENSATION"}})).toBe(0);
          const reverseComp=await post(context.owner,base+"/journal-entries/"+postedComp.id+"/reverse",
            {reason:"Generic reversal cannot separate supplier offset",accountingDate:returnBusinessContext.businessDate});
          expect(reverseComp.status,JSON.stringify(reverseComp.body)).toBe(409);
          const reverseTarget=await post(context.owner,base+"/journal-entries/"+(await prisma.enterpriseJournalEntry.findFirstOrThrow({
            where:{organizationId,sourceEntityType:"EnterpriseSupplierInvoice",sourceEntityId:offsetInvoice.id,postingEvent:"SUPPLIER_INVOICE_POSTED"}
          })).id+"/reverse",{reason:"Invoice is linked to posted offset",accountingDate:returnBusinessContext.businessDate});
          expect(reverseTarget.status,JSON.stringify(reverseTarget.body)).toBe(409);
          const offsetHistory=await context.owner.request.get(historyPath);
          expect(offsetHistory.status(),await offsetHistory.text()).toBe(200);
          const offsetRow=(await offsetHistory.json()).items.find(row=>row.id===offsetId);
          expect(offsetRow).toMatchObject({status:"POSTED",targetInvoiceNumber:offsetInvoice.number,
            reservationActive:false});
          expect(Object.hasOwn(offsetRow,"postingJournalEntryId")).toBe(false,
            "The Finance history must not disclose internal posting references");
          expect(Object.hasOwn(offsetRow,"reversalJournalEntryId")).toBe(false,
            "The Finance history must not disclose internal reversal references");
          expect(postedComp.id).toBeTruthy(); // Journal provenance is verified directly in the server-side fixture above.
          const afterOffset=await context.owner.request.get(claimPath);
          expect(afterOffset.status(),await afterOffset.text()).toBe(200);
          expect((await afterOffset.json()).claim).toMatchObject({refunded:"0",compensated:"1",compensationReserved:"0",
            reserved:"0",remaining:String(paymentAmount-57),available:String(paymentAmount-57)});

          // Real HTTP/PostgreSQL domain inverse, not a simulated journal
          // update: requester, approver and poster cannot undo their offset.
          const inverseInput={action:"REVERSE_COMPENSATION",compensationId:offsetId,revision:4,
            reason:"Independent correction with full accounting reversal evidence",
            accountingDate:returnBusinessContext.businessDate};
          for(const restrictedActor of [context.owner,context.settler,context.preparer]){
            const denied=await post(restrictedActor,base+"/payables",inverseInput);
            expect(denied.status,JSON.stringify(denied.body)).toBe(409);
            expect(denied.body.error).toBe("SUPPLIER_RETURN_COMPENSATION_SELF_INVERSE_FORBIDDEN");
          }
          await ensureStepUp(context.returnSettler,cashierPassword);
          const inverted=await post(context.returnSettler,base+"/payables",inverseInput);
          expect(inverted.status,JSON.stringify(inverted.body)).toBe(200);
          expect(inverted.body.compensation).toMatchObject({status:"REVERSED",revision:5,reservationActive:false});
          expect(Object.hasOwn(inverted.body.compensation,"reversalJournalEntryId")).toBe(false);
          const inverseReplay=await post(context.returnSettler,base+"/payables",inverseInput);
          expect(inverseReplay.status,JSON.stringify(inverseReplay.body)).toBe(200);
          expect(inverseReplay.body.compensation).toMatchObject({id:offsetId,status:"REVERSED",revision:5});
          const reversedOffset=await prisma.enterpriseSupplierClaimCompensation.findUniqueOrThrow({
            where:{organizationId_id:{organizationId,id:offsetId}},
          });
          expect(reversedOffset.reversalJournalEntryId).toBeTruthy();
          const oppositeJournal=await prisma.enterpriseJournalEntry.findUniqueOrThrow({
            where:{id:reversedOffset.reversalJournalEntryId},include:{lines:true},
          });
          expect(oppositeJournal.status).toBe("POSTED");
          expect(oppositeJournal.reversalOfEntryId).toBe(postedComp.id);
          expect(oppositeJournal.lines).toHaveLength(2);
          expect(oppositeJournal.totalDebit.equals(1)&&oppositeJournal.totalCredit.equals(1)).toBe(true);
          const attemptInverseOfInverse=await post(context.returnSettler,
            base+"/journal-entries/"+oppositeJournal.id+"/reverse",{
              reason:"Generic reversal must not undo domain inverse evidence",
              accountingDate:returnBusinessContext.businessDate,
            });
          expect(attemptInverseOfInverse.status,JSON.stringify(attemptInverseOfInverse.body)).toBe(409);
          expect(attemptInverseOfInverse.body.error).toBe("SUPPLIER_RETURN_DOMAIN_REVERSAL_REQUIRED");
          const immutableOriginal=await prisma.enterpriseJournalEntry.findUniqueOrThrow({where:{id:postedComp.id}});
          expect(immutableOriginal.status).toBe("REVERSED");
          const oldJournalGenericReplay=await post(context.owner,
            base+"/journal-entries/"+postedComp.id+"/reverse",{
              reason:"Old supplier offset reversal must remain a domain-only action",
              accountingDate:returnBusinessContext.businessDate,
            });
          expect(oldJournalGenericReplay.status,JSON.stringify(oldJournalGenericReplay.body)).toBe(409);
          expect(oldJournalGenericReplay.body.error).toBe("SUPPLIER_RETURN_DOMAIN_REVERSAL_REQUIRED");
          expect(await prisma.enterpriseJournalReversal.count({
            where:{organizationId,originalEntryId:postedComp.id,reversalEntryId:oppositeJournal.id},
          })).toBe(1);
          const reversedAllocation=await prisma.enterprisePayableAllocation.findFirstOrThrow({
            where:{organizationId,payableId:offsetPayable.id,sourceType:"SUPPLIER_CLAIM_COMPENSATION",sourceId:offsetId},
          });
          expect(reversedAllocation.status).toBe("REVERSED");
          expect(reversedAllocation.reversedAt).toBeTruthy();
          const restoredPayable=await prisma.enterprisePayable.findUniqueOrThrow({where:{id:offsetPayable.id}});
          const restoredInvoice=await prisma.enterpriseSupplierInvoice.findUniqueOrThrow({where:{id:offsetInvoice.id}});
          expect(restoredPayable.compensatedAmount.isZero()&&restoredInvoice.amountCompensated.isZero()).toBe(true);
          expect(restoredPayable.outstandingAmount.equals(1)&&restoredInvoice.outstandingAmount.equals(1)).toBe(true);
          expect(restoredPayable.status).toBe("OPEN");
          expect(restoredInvoice.status).toBe("POSTED");
          const reversedClaim=await context.owner.request.get(claimPath);
          expect(reversedClaim.status(),await reversedClaim.text()).toBe(200);
          expect((await reversedClaim.json()).claim).toMatchObject({compensated:"0",
            compensationReserved:"0",remaining:String(paymentAmount-56),available:String(paymentAmount-56)});
          const reversedHistory=await context.owner.request.get(historyPath+"&compensationStatus=REVERSED");
          expect(reversedHistory.status(),await reversedHistory.text()).toBe(200);
          const reversedRow=(await reversedHistory.json()).items.find(row=>row.id===offsetId);
          expect(reversedRow).toMatchObject({status:"REVERSED",revision:5,reservationActive:false});
          expect(Object.hasOwn(reversedRow,"reversalJournalEntryId")).toBe(false);
          expect(await prisma.enterpriseTreasuryTransaction.count({
            where:{organizationId,transactionType:"SUPPLIER_CLAIM_COMPENSATION"},
          })).toBe(0);

          // A second allocation against the restored SAME debt is permitted
          // only after verifying the immutable original, opposite journal and
          // reversal record. It restores the expected end-of-scenario balance.
          const secondDraft=await post(context.owner,base+"/payables",{
            ...compensationDraftInput,payableId:offsetPayable.id,amount:"1",
            idempotencyKey:compensationDraftInput.idempotencyKey+"-reused-after-inverse",
            supplierReference:compensationDraftInput.supplierReference+"-REUSED",
          });
          expect(secondDraft.status,JSON.stringify(secondDraft.body)).toBe(201);
          const secondId=secondDraft.body.compensation.id;
          const secondSubmit=await post(context.owner,base+"/payables",{
            action:"SUBMIT_COMPENSATION",compensationId:secondId,revision:1,approverUserId:fixture.settler.id,
          });
          expect(secondSubmit.status,JSON.stringify(secondSubmit.body)).toBe(200);
          const secondApproved=await post(context.settler,base+"/payables",{
            action:"APPROVE_COMPENSATION",compensationId:secondId,revision:2,
          });
          expect(secondApproved.status,JSON.stringify(secondApproved.body)).toBe(200);
          const secondPosting=await post(context.preparer,base+"/payables",{
            action:"POST_COMPENSATION",compensationId:secondId,revision:3,
          });
          expect(secondPosting.status,JSON.stringify(secondPosting.body)).toBe(200);
          expect(secondPosting.body.compensation).toMatchObject({status:"POSTED",revision:4});
          const reallocated=await prisma.enterprisePayable.findUniqueOrThrow({where:{id:offsetPayable.id}});
          expect(reallocated.compensatedAmount.equals(1)&&reallocated.outstandingAmount.isZero()).toBe(true);
          const restoredClaimAfterReallocation=await context.owner.request.get(claimPath);
          expect(restoredClaimAfterReallocation.status(),await restoredClaimAfterReallocation.text()).toBe(200);
          expect((await restoredClaimAfterReallocation.json()).claim).toMatchObject({
            compensated:"1",compensationReserved:"0",available:String(paymentAmount-57),
          });
        } else {
          const rejectionDraft=await post(context.owner,base+"/payables",{
            ...compensationDraftInput,amount:"1",idempotencyKey:compensationDraftInput.idempotencyKey+"-rejected",
            supplierReference:compensationDraftInput.supplierReference+"-REJECT",
          });
          expect(rejectionDraft.status,JSON.stringify(rejectionDraft.body)).toBe(201);
          const rejectionId=rejectionDraft.body.compensation.id;
          const rejectionSubmit=await post(context.owner,base+"/payables",{
            action:"SUBMIT_COMPENSATION",compensationId:rejectionId,revision:1,approverUserId:fixture.settler.id,
          });
          expect(rejectionSubmit.status,JSON.stringify(rejectionSubmit.body)).toBe(200);
          const rejectionProof=await context.owner.request.get(claimPath);
          expect(rejectionProof.status(),await rejectionProof.text()).toBe(200);
          expect((await rejectionProof.json()).claim).toMatchObject({compensationReserved:"1",available:String(paymentAmount-57)});
          const reject=await post(context.settler,base+"/payables",{
            action:"REJECT_COMPENSATION",compensationId:rejectionId,revision:2,
            reason:"Supplier offset rejected by assigned financial approver",
          });
          expect(reject.status,JSON.stringify(reject.body)).toBe(200);
          expect(reject.body.compensation).toMatchObject({status:"REJECTED",revision:3,reservationActive:false});
          const rejectedHistory=await context.owner.request.get(historyPath);
          expect(rejectedHistory.status(),await rejectedHistory.text()).toBe(200);
          expect((await rejectedHistory.json()).items.find(row=>row.id===rejectionId))
            .toMatchObject({status:"REJECTED",reservationActive:false});
          const afterReject=await context.owner.request.get(claimPath);
          expect(afterReject.status(),await afterReject.text()).toBe(200);
          expect((await afterReject.json()).claim).toMatchObject({compensationReserved:"0",available:String(paymentAmount-56)});
          expect(await prisma.enterpriseJournalEntry.count({where:{organizationId,
            sourceEntityType:"EnterpriseSupplierClaimCompensation",sourceEntityId:rejectionId}})).toBe(0);
          expect(await prisma.enterprisePayableAllocation.count({where:{organizationId,payableId:targetPayable.id}})).toBe(0);

          // True concurrent submissions against the SAME 9 USD claim, but two
          // distinct posted 12 USD debts. One and only one can reserve it.
          const concurrentInvoice=await prisma.enterpriseSupplierInvoice.create({data:{
            organizationId,number:historyKey+"-CONCURRENT-COMP-"+scenario,
            supplierId:supplier.id,businessPartyId:supplierParty.id,status:"APPROVED",
            invoiceDate:new Date(returnBusinessContext.businessDate+"T00:00:00.000Z"),
            currencyCode:fixture.currencyCode,subtotal:"12",taxTotal:"0",grandTotal:"12",outstandingAmount:"12",
            approvedAt:new Date(),approvedByUserId:fixture.settler.id,createdByUserId:fixture.owner.id,
            items:{create:{description:"Second independent target debt",quantity:"1",unitPrice:"12",
              netAmount:"12",taxAmount:"0",totalAmount:"12"}},
          }});
          const concurrentPosted=await post(context.owner,base+"/supplier-invoices/"+concurrentInvoice.id+
            "/transition",{action:"POST",revision:concurrentInvoice.revision});
          expect(concurrentPosted.status,JSON.stringify(concurrentPosted.body)).toBe(200);
          const concurrentPayable=await prisma.enterprisePayable.findFirstOrThrow({
            where:{organizationId,supplierInvoiceId:concurrentInvoice.id}});
          const raceInputs=[targetPayable.id,concurrentPayable.id].map((payableId,i)=>({
            ...compensationDraftInput,payableId,amount:"9",
            supplierReference:historyKey+"-CONCURRENT-COMP-"+scenario+"-"+i,
            idempotencyKey:historyKey+"-concurrent-comp-"+scenario+"-"+i,
          }));
          // Draft creation locks immutable claim evidence and may serialize.
          // The business race begins at SUBMIT, where each intent competes to
          // reserve the same nine dollars on different supplier invoices.
          const raceDrafts=[];
          for(const input of raceInputs) raceDrafts.push(await post(context.owner,base+"/payables",input));
          for(const draft of raceDrafts)expect(draft.status,JSON.stringify(draft.body)).toBe(201);
          const raceResults=await Promise.all(raceDrafts.map(draft=>post(context.owner,base+"/payables",{
            action:"SUBMIT_COMPENSATION",compensationId:draft.body.compensation.id,
            revision:1,approverUserId:fixture.settler.id,
          })));
          expect(raceResults.map(result=>result.status).sort((a,b)=>a-b)).toEqual([200,409]);
          const winner=raceResults.find(result=>result.status===200).body.compensation;
          const rejectedRacer=raceResults.find(result=>result.status===409);
          expect(rejectedRacer.body.error).toBeTruthy();
          const raceProof=await context.owner.request.get(claimPath);
          expect(raceProof.status(),await raceProof.text()).toBe(200);
          expect((await raceProof.json()).claim).toMatchObject({compensationReserved:"9",available:"0"});
          const raceReject=await post(context.settler,base+"/payables",{
            action:"REJECT_COMPENSATION",compensationId:winner.id,revision:2,
            reason:"Concurrent offset test, release all held supplier funds",
          });
          expect(raceReject.status,JSON.stringify(raceReject.body)).toBe(200);
          const released=await context.owner.request.get(claimPath);
          expect(released.status(),await released.text()).toBe(200);
          expect((await released.json()).claim).toMatchObject({compensationReserved:"0",available:"9"});
          expect(await prisma.enterprisePayableAllocation.count({where:{
            organizationId,payableId:{in:[targetPayable.id,concurrentPayable.id]},
            sourceType:"SUPPLIER_CLAIM_COMPENSATION"}})).toBe(0);
        }

        // Refuse the source invoice itself and any unfound target.
        expect((await context.owner.request.get(claimPath+"&compensationPayableId="+encodeURIComponent(racePayable.id))).status()).toBe(409);
        expect((await context.owner.request.get(claimPath+"&compensationPayableId=absent-target-"+scenario)).status()).toBe(409);
        expect((await context.owner.request.get(base+"/payments?compensationPayableId="+encodeURIComponent(targetPayable.id))).status()).toBe(409);
        const initialBank=await prisma.enterpriseFinancialAccount.findUniqueOrThrow({where:{id:fixture.bank.id}});
        const refundBase={paymentType:"SUPPLIER_RETURN_REFUND",direction:"INBOUND",methodType:"BANK_TRANSFER",supplierReturnClaimId:raceId,businessPartyId:supplierParty.id,financialAccountId:fixture.bank.id,currencyCode:fixture.currencyCode,paymentDate:returnBusinessContext.businessDate};
        const impossible=await post(context.owner,base+"/payments",{...refundBase,amount:String(paymentAmount-55),reference:historyKey+"-OVER-REFUND-"+scenario,idempotencyKey:historyKey+"-over-refund-"+scenario});
        expect(impossible.status,JSON.stringify(impossible.body)).toBe(409);
        let refundedAmount=0;
        for(const [idx,refundAmount] of (scenario===70?[5,8]:[9]).entries()){
          const input={...refundBase,amount:String(refundAmount),reference:historyKey+"-REFUND-"+scenario+"-"+idx,idempotencyKey:historyKey+"-refund-"+scenario+"-"+idx};
          const draft=await post(context.owner,base+"/payments",input);
          expect(draft.status,JSON.stringify(draft.body)).toBe(201);
          const refundId=draft.body.payment.id, refundPath=base+"/payments/"+refundId;
          expect(draft.body.payment).toMatchObject({paymentType:"SUPPLIER_RETURN_REFUND",supplierReturnClaimId:raceId,status:"DRAFT",unallocatedAmount:"0"});
          const retry=await post(context.owner,base+"/payments",input);
          expect(retry.status,JSON.stringify(retry.body)).toBe(201);expect(retry.body.payment.id).toBe(refundId);
          expect(await prisma.enterpriseTreasuryTransaction.count({where:{organizationId,paymentId:refundId}})).toBe(0);
          const openReserved=await context.owner.request.get(claimPath);
          expect(openReserved.status(),await openReserved.text()).toBe(200);
          expect((await openReserved.json()).claim).toMatchObject({refunded:String(refundedAmount),reserved:String(refundAmount),remaining:String(paymentAmount-56-compensatedAmount-refundedAmount),available:String(paymentAmount-56-compensatedAmount-refundedAmount-refundAmount)});
          await expectCompensation(paymentAmount-56-compensatedAmount-refundedAmount-refundAmount);
          const stalePlan=await context.owner.request.get(planPath);
          expect(stalePlan.status(),await stalePlan.text()).toBe(409);
          if(idx===0){
            const staleNew=await post(context.owner,base+"/payables",{...compensationDraftInput,idempotencyKey:compensationDraftInput.idempotencyKey+"-stale"});
            expect(staleNew.status,JSON.stringify(staleNew.body)).toBe(409);
            const cancelInput={action:"CANCEL_COMPENSATION_DRAFT",compensationId,revision:1,reason:"Supplier proposal no longer available"};
            const cancel=await post(context.owner,base+"/payables",cancelInput);
            expect(cancel.status,JSON.stringify(cancel.body)).toBe(200);
            expect(cancel.body.compensation).toMatchObject({status:"CANCELLED",revision:2,reservationActive:false,executionAvailable:false});
            const cancelReplay=await post(context.owner,base+"/payables",cancelInput);
            expect(cancelReplay.status,JSON.stringify(cancelReplay.body)).toBe(200);
            expect(cancelReplay.body.compensation.revision).toBe(2);
            expect(await prisma.enterprisePayableAllocation.count({where:{organizationId,payableId:targetPayable.id}})).toBe(0);
          }
          const excessive=await post(context.owner,base+"/payments",{...refundBase,amount:String(paymentAmount-55-refundedAmount-refundAmount),reference:input.reference+"-EXCESS",idempotencyKey:input.idempotencyKey+"-excess"});
          expect(excessive.status,JSON.stringify(excessive.body)).toBe(409);
          const submit=await post(context.owner,refundPath+"/transition",{action:"SUBMIT",revision:draft.body.payment.revision,approverUserId:fixture.settler.id});
          expect(submit.status,JSON.stringify(submit.body)).toBe(200);
          const approve=await post(context.settler,refundPath+"/transition",{action:"APPROVE",revision:submit.body.payment.revision});
          expect(approve.status,JSON.stringify(approve.body)).toBe(200);
          await ensureStepUp(context.preparer,cashierPassword);
          const confirm=await post(context.preparer,refundPath+"/transition",{action:"CONFIRM",revision:approve.body.payment.revision});
          expect(confirm.status,JSON.stringify(confirm.body)).toBe(200);
          expect(confirm.body.payment.status).toBe("CONFIRMED");
          const retryConfirm=await post(context.preparer,refundPath+"/transition",{action:"CONFIRM",revision:approve.body.payment.revision});
          expect(retryConfirm.status,JSON.stringify(retryConfirm.body)).toBe(200);
          const receipt=await prisma.enterpriseTreasuryTransaction.findFirstOrThrow({where:{organizationId,paymentId:refundId,transactionType:"SUPPLIER_RETURN_REFUND"}});
          expect(receipt.direction).toBe("INBOUND");expect(receipt.amount.equals(refundAmount)).toBe(true);
          expect(await prisma.enterpriseTreasuryTransaction.count({where:{organizationId,paymentId:refundId}})).toBe(1);
          const entry=await prisma.enterpriseJournalEntry.findFirstOrThrow({where:{organizationId,sourceEntityType:"EnterprisePayment",sourceEntityId:refundId,postingEvent:"SUPPLIER_RETURN_REFUND_CONFIRMED",status:"POSTED"},include:{lines:true}});
          expect(entry.lines).toHaveLength(2);
          expect(entry.totalDebit.equals(refundAmount)&&entry.totalCredit.equals(refundAmount)).toBe(true);
          expect(entry.lines.some(line=>line.ledgerAccountId===fixture.bank.ledgerAccountId&&line.debit.equals(refundAmount)&&line.credit.isZero())).toBe(true);
          expect(entry.lines.some(line=>line.ledgerAccountId===claimAccountId&&line.credit.equals(refundAmount)&&line.debit.isZero())).toBe(true);
          expect(await prisma.enterpriseJournalEntry.count({where:{organizationId,sourceEntityType:"EnterprisePayment",sourceEntityId:refundId}})).toBe(1);
          expect(await prisma.enterprisePaymentAllocation.count({where:{organizationId,paymentId:refundId}})).toBe(0);
          const reverse=await post(context.owner,base+"/journal-entries/"+entry.id+"/reverse",{reason:"Attempt isolated claim refund reversal",accountingDate:returnBusinessContext.businessDate});
          expect(reverse.status,JSON.stringify(reverse.body)).toBe(409);
          expect(reverse.body.error).toBe("SUPPLIER_RETURN_REFUND_DOMAIN_WORKFLOW_REQUIRED");
          refundedAmount+=refundAmount;
          const summary=await context.owner.request.get(claimPath);
          expect(summary.status(),await summary.text()).toBe(200);
          expect((await summary.json()).claim).toMatchObject({refunded:String(refundedAmount),reserved:"0",remaining:String(paymentAmount-56-compensatedAmount-refundedAmount),available:String(paymentAmount-56-compensatedAmount-refundedAmount),canCreate:refundedAmount<paymentAmount-56-compensatedAmount});
          await expectCompensation(paymentAmount-56-compensatedAmount-refundedAmount);
        }
        expect((await prisma.enterpriseFinancialAccount.findUniqueOrThrow({where:{id:fixture.bank.id}})).operationalBalance.equals(initialBank.operationalBalance.plus(paymentAmount-56-compensatedAmount))).toBe(true);
        expect(await prisma.enterpriseSupplierInvoice.findUniqueOrThrow({where:{id:closedInvoice.id}})).toEqual(closedInvoice);
        expect(await prisma.enterprisePayable.findUniqueOrThrow({where:{id:closedRacePayable.id}})).toEqual(closedRacePayable);
        expect(await prisma.enterpriseSupplierReturnRequest.findUniqueOrThrow({where:{id:raceId}})).toEqual(closedRace);
        expect(await prisma.enterpriseSupplierInvoice.findUniqueOrThrow({where:{id:targetInvoice.id}})).toEqual(targetSnapshot);
        expect(await prisma.enterprisePayable.findUniqueOrThrow({where:{id:targetPayable.id}})).toEqual(targetPayable);
        expect(await prisma.enterpriseJournalEntry.findUniqueOrThrow({where:{id:targetJournal.id},include:{lines:true}})).toEqual(targetJournal);
        expect(await prisma.enterprisePayableAllocation.count({where:{organizationId,payableId:targetPayable.id}})).toBe(0);
        expect(await prisma.enterprisePaymentAllocation.count({where:{organizationId,payableId:targetPayable.id}})).toBe(0);
        // A second physical return against the same paid invoice is allowed
        // only after cumulative proof of all gross claims, not the net balance
        // left after the first refund. Exercise the real HTTP transitions.
        if(claimScenario){
          const secondSource=raceSibling||raceSource;
          const beforeSecondTreasury=await prisma.enterpriseTreasuryTransaction.count({where:{organizationId}});
          const beforeSecondPayments=await prisma.enterprisePayment.count({where:{organizationId}});
          const secondInput={movementId:secondSource.id,quantity:"1",reason:"Second proven physical return on the same paid receipt",approverUserId:fixture.settler.id,idempotencyKey:historyKey+"-second-claim-"+scenario};
          const second=await post(context.owner,racePurchasePath+"?action=submit-supplier-return",secondInput);
          expect(second.status,JSON.stringify(second.body)).toBe(201);
          const secondId=second.body.request.id;
          expect(second.body.request).toMatchObject({status:"PENDING_APPROVAL",quantity:"1"});
          const frozenSecond=await prisma.enterpriseSupplierReturnRequest.findUniqueOrThrow({where:{organizationId_id:{organizationId,id:secondId}}});
          expect(frozenSecond.settlementClaimAmount.equals(7)&&frozenSecond.settlementPayableAmount.isZero()).toBe(true);
          expect(frozenSecond.settlementClaimAccountId).toBe(claimAccountId);
          const secondReplay=await post(context.owner,racePurchasePath+"?action=submit-supplier-return",secondInput);
          expect(secondReplay.status).toBe(200);expect(secondReplay.body.idempotent).toBe(true);expect(secondReplay.body.request.id).toBe(secondId);
          const coord=await context.settler.request.get(base+"/approvals/"+second.body.approvalId+"/coordination");
          expect(coord.status()).toBe(200);
          const review=await coord.json();
          expect(review.versions[0].snapshotJson).toMatchObject({settlementClaimAmount:"7",settlementPayableAmount:"0",totalAmount:"7"});
          const decision=await post(context.settler,base+"/approvals/"+second.body.approvalId+"/actions",{action:"APPROVE",revision:review.approval.revision,reviewedVersionId:review.versions[0].id});
          expect(decision.status,JSON.stringify(decision.body)).toBe(200);
          const request=await prisma.enterpriseSupplierReturnRequest.findUniqueOrThrow({where:{id:secondId}});
          const shipment=await post(context.owner,shipPath,{requestId:secondId,revision:request.revision,dispatchReference:historyKey+"-SECOND-CLAIM-SHIP-"+scenario});
          expect(shipment.status,JSON.stringify(shipment.body)).toBe(200);
          const secondTrace=await context.owner.request.get(racePurchasePath+"?view=receipt-lots&movementId="+encodeURIComponent(secondSource.id));
          expect(secondTrace.status()).toBe(200);
          const secondDay=(await secondTrace.json()).items[0].supplierReturnRequest.dispatchBusinessDate;
          const note=await post(context.owner,base+"/supplier-credit-notes",{invoiceId:raceInvoice.id,supplierReturnId:secondId,supplierCreditReference:historyKey+"-SECOND-CLAIM-CREDIT-"+scenario,creditDate:secondDay,reason:"Second independently approved return",items:[{sourceInvoiceItemId:request.supplierInvoiceItemId,description:raceProduct.name,quantity:"1",unitPrice:"7"}]});
          expect(note.status,JSON.stringify(note.body)).toBe(201);
          const path=base+"/supplier-credit-notes/"+note.body.creditNote.id;
          const submitted=await post(context.owner,path+"/transition",{action:"SUBMIT",revision:note.body.creditNote.revision,approverUserId:fixture.settler.id});
          expect(submitted.status,JSON.stringify(submitted.body)).toBe(200);
          const approved=await post(context.settler,path+"/transition",{action:"APPROVE",revision:submitted.body.creditNote.revision});
          expect(approved.status,JSON.stringify(approved.body)).toBe(200);
          await ensureStepUp(context.owner,ownerPassword);
          const posted=await post(context.owner,path+"/post",{revision:approved.body.creditNote.revision});
          expect(posted.status,JSON.stringify(posted.body)).toBe(200);
          const finished=await prisma.enterpriseSupplierReturnRequest.findUniqueOrThrow({where:{id:secondId}});
          expect(finished.status).toBe("RECONCILED");
          const secondJournal=await prisma.enterpriseJournalEntry.findUniqueOrThrow({where:{id:finished.creditJournalEntryId},include:{lines:true}});
          expect(secondJournal.totalDebit.equals(7)&&secondJournal.totalCredit.equals(7)).toBe(true);
          expect(secondJournal.lines.some(line=>line.ledgerAccountId===claimAccountId&&line.debit.equals(7)&&line.credit.isZero())).toBe(true);
          expect(await prisma.enterprisePayableAllocation.count({where:{organizationId,payableId:racePayable.id,sourceType:"SUPPLIER_CREDIT_NOTE",sourceId:note.body.creditNote.id}})).toBe(0);
          expect((await prisma.enterpriseInventoryBalance.findFirstOrThrow({where:{organizationId,stockLotId:secondSource.stockLotId}})).quantityOnHand.equals(raceSibling?1:7)).toBe(true);
          if(raceSibling){
            expect(finished.sourceMovementId).not.toBe(closedRace.sourceMovementId);
            expect(finished.originCostLayerId).not.toBe(closedRace.originCostLayerId);
            expect(finished.receiptAccountingEventId).not.toBe(closedRace.receiptAccountingEventId);
            expect((await prisma.enterpriseInventoryBalance.findFirstOrThrow({where:{organizationId,stockLotId:raceSource.stockLotId}})).quantityOnHand.equals(6)).toBe(true);
          }
          expect((await prisma.enterpriseSupplierReturnRequest.aggregate({where:{organizationId,supplierInvoiceId:raceInvoice.id,status:"RECONCILED"},_sum:{settlementClaimAmount:true}}))._sum.settlementClaimAmount.equals(paymentAmount-56+7)).toBe(true);
          expect(await prisma.enterpriseTreasuryTransaction.count({where:{organizationId}})).toBe(beforeSecondTreasury);
          expect(await prisma.enterprisePayment.count({where:{organizationId}})).toBe(beforeSecondPayments);
          expect(await prisma.enterpriseSupplierReturnRequest.findUniqueOrThrow({where:{id:raceId}})).toEqual(closedRace);
          const secondPayable=await prisma.enterprisePayable.findUniqueOrThrow({where:{id:closedRacePayable.id}});
          expect(secondPayable.status).toBe(closedRacePayable.status);
          for(const field of ["originalAmount","allocatedAmount","creditedAmount","compensatedAmount","outstandingAmount"]){
            expect(secondPayable[field].equals(closedRacePayable[field])).toBe(true);
          }
          const firstSummary=await context.owner.request.get(claimPath);
          expect(firstSummary.status(),await firstSummary.text()).toBe(200);
          expect((await firstSummary.json()).claim).toMatchObject({id:raceId,original:String(paymentAmount-56),available:"0",remaining:"0"});
          const secondSummary=await context.owner.request.get(base+"/payments?supplierReturnClaimId="+encodeURIComponent(secondId));
          expect(secondSummary.status(),await secondSummary.text()).toBe(200);
          expect((await secondSummary.json()).claim).toMatchObject({id:secondId,original:"7",available:"7",refunded:"0",compensated:"0"});
          if(scenario===70){
            // The first partial refund remains booked; correct only the second
            // erroneous receipt, after proving both claims and their origins.
            const erroneous=await prisma.enterprisePayment.findFirstOrThrow({where:{organizationId,
              supplierReturnClaimId:raceId,reference:historyKey+"-REFUND-"+scenario+"-1",status:"CONFIRMED"}});
            const original=await prisma.enterpriseJournalEntry.findFirstOrThrow({where:{organizationId,
              sourceEntityType:"EnterprisePayment",sourceEntityId:erroneous.id,postingEvent:"SUPPLIER_RETURN_REFUND_CONFIRMED"},include:{lines:true}});
            const inversePath=base+"/payments/"+erroneous.id+"/transition";
            const inverseInput={action:"REVERSE_SUPPLIER_REFUND",revision:erroneous.revision,
              reason:"Duplicate bank credit recorded in error",accountingDate:returnBusinessContext.businessDate};
            const beforeBank=await prisma.enterpriseFinancialAccount.findUniqueOrThrow({where:{id:fixture.bank.id}});
            const stable=async()=>Promise.all([
              prisma.enterpriseSupplierReturnRequest.findUniqueOrThrow({where:{id:raceId}}),
              prisma.enterpriseSupplierReturnRequest.findUniqueOrThrow({where:{id:secondId}}),
              prisma.enterpriseSupplierInvoice.findUniqueOrThrow({where:{id:raceInvoice.id}}),
              prisma.enterprisePayable.findUniqueOrThrow({where:{id:racePayable.id}}),
              prisma.enterpriseStockMovement.findMany({where:{organizationId,inventoryItemId:raceSource.inventoryItemId},orderBy:{id:"asc"}}),
              prisma.enterpriseInventoryBalance.findMany({where:{organizationId,inventoryItemId:raceSource.inventoryItemId},orderBy:{id:"asc"}}),
              prisma.enterpriseInventoryCostLayer.findMany({where:{organizationId,inventoryItemId:raceSource.inventoryItemId},orderBy:{id:"asc"}}),
              prisma.enterpriseCashMovement.count({where:{organizationId,paymentId:erroneous.id}}),
              prisma.enterprisePaymentAllocation.count({where:{organizationId,paymentId:erroneous.id}}),
            ]);
            const beforeStable=await stable();
            // Capability is advisory; only the independent authorized manager
            // sees the specialized action. The server still proves the source
            // under lock on every mutation.
            const recordPath=base+"/payments?recordId="+encodeURIComponent(erroneous.id);
            for(const actor of [context.owner,context.settler,context.preparer]){
              const response=await actor.request.get(recordPath);
              expect(response.status()).toBe(200);
              const row=(await response.json()).items[0];
              expect(row.capabilities.canReverseSupplierRefund).toBe(false);
              expect(row.capabilities.canReverse).toBe(false);
            }
            const independentRecord=await context.returnSettler.request.get(recordPath);
            expect(independentRecord.status()).toBe(200);
            expect((await independentRecord.json()).items[0].capabilities).toMatchObject({canReverseSupplierRefund:true,canReverse:false});
            await ensureStepUp(context.owner,ownerPassword);
            await ensureStepUp(context.settler,cashierPassword);
            await ensureStepUp(context.preparer,cashierPassword);
            for(const actor of [context.owner,context.settler,context.preparer]){
              const denied=await post(actor,inversePath,inverseInput);
              expect(denied.status,JSON.stringify(denied.body)).toBe(409);
            }
            await ensureStepUp(context.returnSettler,cashierPassword);
            const wrong=await post(context.returnSettler,inversePath,{...inverseInput,revision:erroneous.revision+1});
            expect(wrong.status,JSON.stringify(wrong.body)).toBe(409);
            expect(await prisma.enterprisePayment.findUniqueOrThrow({where:{id:erroneous.id}})).toEqual(erroneous);
            expect(await prisma.enterpriseFinancialAccount.findUniqueOrThrow({where:{id:fixture.bank.id}})).toEqual(beforeBank);
            expect(await stable()).toEqual(beforeStable);
            const outcomes=await Promise.all([post(context.returnSettler,inversePath,inverseInput),post(context.returnSettler,inversePath,inverseInput)]);
            expect(outcomes.some(result=>result.status===200),JSON.stringify(outcomes)).toBe(true);
            expect(outcomes.every(result=>[200,409].includes(result.status)),JSON.stringify(outcomes)).toBe(true);
            const replay=await post(context.returnSettler,inversePath,inverseInput);
            expect(replay.status,JSON.stringify(replay.body)).toBe(200);
            expect(replay.body.payment).toMatchObject({id:erroneous.id,status:"REVERSED",revision:erroneous.revision+1});
            const bankAfter=await prisma.enterpriseFinancialAccount.findUniqueOrThrow({where:{id:fixture.bank.id}});
            expect(bankAfter.operationalBalance.equals(beforeBank.operationalBalance.minus(erroneous.amount))).toBe(true);
            expect(bankAfter.reconciledBalance.equals(beforeBank.reconciledBalance)).toBe(true);
            expect(bankAfter.revision).toBe(beforeBank.revision+1);
            const treasury=await prisma.enterpriseTreasuryTransaction.findMany({where:{organizationId,paymentId:erroneous.id}});
            expect(treasury).toHaveLength(1);expect(treasury[0].status).toBe("REVERSED");
            expect(treasury[0].reconciliationStatus).toBe("UNRECONCILED");
            const events=await prisma.enterprisePaymentEvent.findMany({where:{organizationId,paymentId:erroneous.id,eventType:"SUPPLIER_RETURN_REFUND_REVERSED"}});
            expect(events).toHaveLength(1);
            const links=await prisma.enterpriseJournalReversal.findMany({where:{organizationId,originalEntryId:original.id}});
            expect(links).toHaveLength(1);
            const opposite=await prisma.enterpriseJournalEntry.findUniqueOrThrow({where:{id:links[0].reversalEntryId},include:{lines:true}});
            expect(opposite.status).toBe("POSTED");expect(opposite.reversalOfEntryId).toBe(original.id);
            expect(opposite.lines).toHaveLength(2);
            for(const line of original.lines){
              const other=opposite.lines.find(row=>row.ledgerAccountId===line.ledgerAccountId);
              expect(other.debit.equals(line.credit)&&other.credit.equals(line.debit)).toBe(true);
              expect(other.transactionAmount.equals(line.transactionAmount)&&other.exchangeRate.equals(line.exchangeRate)).toBe(true);
            }
            const originalAfter=await prisma.enterpriseJournalEntry.findUniqueOrThrow({where:{id:original.id},include:{lines:true}});
            expect(originalAfter.status).toBe("REVERSED");
            expect(originalAfter.lines.sort((a,b)=>a.id.localeCompare(b.id))).toEqual(original.lines.sort((a,b)=>a.id.localeCompare(b.id)));
            for(const journalId of [original.id,opposite.id]){
              const denied=await post(context.returnSettler,base+"/journal-entries/"+journalId+"/reverse",{reason:"Generic correction must not bypass domain",accountingDate:inverseInput.accountingDate});
              expect(denied.status,JSON.stringify(denied.body)).toBe(409);
              expect(denied.body.error).toBe("SUPPLIER_RETURN_REFUND_DOMAIN_WORKFLOW_REQUIRED");
            }
            const after=await context.owner.request.get(claimPath);
            expect(after.status(),await after.text()).toBe(200);
            expect((await after.json()).claim).toMatchObject({refunded:"5",remaining:"8",available:"8",reserved:"0"});
            const sibling=await context.owner.request.get(base+"/payments?supplierReturnClaimId="+encodeURIComponent(secondId));
            expect(sibling.status()).toBe(200);
            expect((await sibling.json()).claim).toMatchObject({available:"7",refunded:"0"});
            expect(await stable()).toEqual(beforeStable);
            const correctedRecord=await context.returnSettler.request.get(recordPath);
            expect(correctedRecord.status()).toBe(200);
            expect((await correctedRecord.json()).items[0].capabilities).toMatchObject({canReverseSupplierRefund:false,canReverse:false});
          }
        }
      }
      if(freshAcquisition){
        // Rebuild all three historical states AFTER dispatch and credit posting.
        // Use actual recognition timestamps from committed evidence, not guessed
        // wall-clock dates or the currently depleted cost layer.
        const layer=await prisma.enterpriseInventoryCostLayer.findFirstOrThrow({where:{organizationId,sourceMovementId:raceSource.id}});
        const proof=await prisma.enterpriseInventoryAcquisitionCostSupplement.findFirstOrThrow({where:{organizationId,costLayerId:layer.id}});
        const [receiptEvent,invoiceJournal,dispatchMovement]=await Promise.all([
          prisma.enterpriseInventoryAccountingEvent.findUniqueOrThrow({where:{id:proof.receiptAccountingEventId}}),
          prisma.enterpriseJournalEntry.findUniqueOrThrow({where:{id:proof.invoiceJournalEntryId}}),
          prisma.enterpriseStockMovement.findUniqueOrThrow({where:{id:shipped.dispatchMovementId}}),
        ]);
        const receiptJournal=await prisma.enterpriseJournalEntry.findUniqueOrThrow({where:{id:receiptEvent.journalEntryId}});
        const latest=(...dates)=>new Date(Math.max(...dates.map(date=>date.getTime())));
        const receiptCutoff=latest(layer.effectiveAt,layer.createdAt,raceSource.occurredAt,raceSource.createdAt,receiptEvent.createdAt,receiptJournal.accountingDate,receiptJournal.postedAt);
        const capitalizedCutoff=latest(proof.effectiveAt,proof.createdAt,invoiceJournal.accountingDate,invoiceJournal.postedAt);
        const dispatchCutoff=latest(shipped.dispatchedAt,dispatchMovement.occurredAt,dispatchMovement.createdAt,shippedValue.createdAt,shippedJournal.accountingDate,shippedJournal.postedAt);
        expect(receiptJournal.postedAt.getTime()).toBeLessThan(invoiceJournal.postedAt.getTime());
        expect(invoiceJournal.postedAt.getTime()).toBeLessThan(shippedJournal.postedAt.getTime());
        const checkpoints=historicalCheckpoints([[receiptCutoff,"10","70"],[capitalizedCutoff,"10","81.2"],...(firstDispatchCutoff?[[firstDispatchCutoff,"8","64.96"]]:[]),[dispatchCutoff,repeatedReturn?"6":"8",repeatedReturn?"48.72":"64.96"]]);
        for(const [cutoff,quantity,value] of checkpoints){
          const report=await post(context.owner,base+"/financial-statements",{
            statementType:"INVENTORY_VALUATION",periodStart:new Date(receiptCutoff.getTime()-86400000).toISOString(),
            periodEnd:cutoff.toISOString(),currencyCode:fixture.currencyCode,publish:false,
          });
          expect(report.status,JSON.stringify(report.body)).toBe(201);
          const row=report.body.snapshot.find(entry=>entry.inventoryItemId===layer.inventoryItemId&&entry.warehouseId===layer.warehouseId&&entry.currencyCode===fixture.currencyCode);
          expect(row,JSON.stringify(report.body)).toBeTruthy();
          expect(new Prisma.Decimal(row.quantity).equals(quantity)).toBe(true);
          expect(new Prisma.Decimal(row.value).equals(value)).toBe(true);
          const persisted=await prisma.enterpriseFinancialStatementSnapshot.findUniqueOrThrow({where:{id:report.body.statement.id}});
          expect(persisted.snapshotJson).toEqual(report.body.snapshot);
        }
        expect(await prisma.enterpriseInventoryCostLayer.findUniqueOrThrow({where:{id:layer.id}})).toEqual(layer);
        expect(await prisma.enterpriseInventoryAcquisitionCostSupplement.findUniqueOrThrow({where:{id:proof.id}})).toEqual(proof);
      }
    }






    // New ordinary pool: differently priced receipts, then an approved
    // physical loss. Prove the past AFTER depletion, not with seeded layers.
    const mixedSku=historyKey+"-CUMP-HISTORY";
    const mixedProduct=await prisma.enterpriseCatalogItem.create({data:{organizationId,code:mixedSku,sku:mixedSku,name:"E2E mixed-cost history "+historyKey,normalizedName:mixedSku.toLowerCase(),itemType:"PRODUCT",unitOfMeasureId:fixture.product.unitOfMeasureId,indicativeSalePrice:20,indicativeCost:7,currency:fixture.currencyCode,taxable:false,trackInventory:true,createdByUserId:fixture.owner.id}});
    const mixedItem=await prisma.enterpriseInventoryItem.create({data:{organizationId,catalogItemId:mixedProduct.id,lotTracking:true,expiryTracking:true,createdByUserId:fixture.owner.id}});
    const recognized=(...dates)=>new Date(Math.max(...dates.map(date=>date.getTime())));
    const mixedReceipts=[];
    for(const [suffix,cost] of [["MIX-A",5],["MIX-B",9]]){
      const purchase=await orderForPurchase(mixedProduct,10,suffix,supplier.id);
      await prisma.enterprisePurchaseItem.update({where:{id:purchase.items[0].id},data:{unitPrice:cost,lineSubtotal:10*cost,lineTotal:10*cost}});
      await prisma.enterprisePurchase.update({where:{id:purchase.id},data:{subtotalAmount:10*cost,totalAmount:10*cost}});
      const received=await post(context.owner,base+"/purchases/"+purchase.id+"/receive",{revision:purchase.revision,receivedAt:new Date().toISOString(),warehouseId:fixture.warehouse.id,items:[{purchaseItemId:purchase.items[0].id,quantityReceived:10}],lotAllocations:[{purchaseItemId:purchase.items[0].id,batches:[{lotNumber:suffix,productionDate:null,expiryDate:allocationPayload.allocations[0].expiryDate,quantity:10}]}]});
      expect(received.status,JSON.stringify(received.body)).toBe(201);
      const movement=await prisma.enterpriseStockMovement.findFirstOrThrow({where:{organizationId,sourceEntityType:"EnterprisePurchaseReceipt",sourceEntityId:received.body.receipt.id},include:{stockLot:true}});
      const valued=await post(context.owner,base+"/stock-movements/"+movement.id+"/value-receipt",{unitCost:String(cost),currencyCode:fixture.currencyCode});
      expect(valued.status,JSON.stringify(valued.body)).toBe(200);
      const event=await prisma.enterpriseInventoryAccountingEvent.findFirstOrThrow({where:{organizationId,stockMovementId:movement.id,eventType:"RECEIPT",status:"POSTED"}});
      const journal=await prisma.enterpriseJournalEntry.findUniqueOrThrow({where:{id:event.journalEntryId}});
      const layer=await prisma.enterpriseInventoryCostLayer.findFirstOrThrow({where:{organizationId,sourceMovementId:movement.id}});
      mixedReceipts.push({movement,postedAt:journal.postedAt,cutoff:recognized(movement.occurredAt,movement.createdAt,event.createdAt,journal.accountingDate,journal.postedAt,layer.effectiveAt,layer.createdAt)});
    }
    const firstMixed=mixedReceipts[0].movement;
    const isolateMixed=await patchLot(context.owner,{id:firstMixed.stockLotId,revision:firstMixed.stockLot.revision,status:"QUARANTINED",qualityReason:"Mixed pool defect found before approved write-off"});
    expect(isolateMixed.status,JSON.stringify(isolateMixed.body)).toBe(200);
    const mixedLoss=await post(context.owner,base+"/stock-adjustments",{inventoryItemId:mixedItem.id,warehouseId:fixture.warehouse.id,stockLotId:firstMixed.stockLotId,adjustmentType:"OUT",lossReason:"DAMAGE",quantity:4,reason:"Independent destruction in a mixed weighted average cost pool",approverUserId:fixture.settler.id,idempotencyKey:mixedSku+"-loss"});
    expect(mixedLoss.status,JSON.stringify(mixedLoss.body)).toBe(201);
    const approvedMixedLoss=await post(context.settler,base+"/stock-adjustments/"+mixedLoss.body.adjustment.id+"/decision",{decision:"APPROVE",revision:mixedLoss.body.adjustment.revision});
    expect(approvedMixedLoss.status,JSON.stringify(approvedMixedLoss.body)).toBe(200);
    const mixedOut=await prisma.enterpriseStockMovement.findFirstOrThrow({where:{organizationId,sourceEntityType:"EnterpriseStockAdjustment",sourceEntityId:mixedLoss.body.adjustment.id,movementType:"LOT_WRITE_OFF"}});
    const mixedEvent=await prisma.enterpriseInventoryAccountingEvent.findFirstOrThrow({where:{organizationId,stockMovementId:mixedOut.id,eventType:"LOSS",status:"POSTED"}});
    expect(mixedEvent.unitCost.equals(7)&&mixedEvent.totalCost.equals(28)).toBe(true);
    const mixedJournal=await prisma.enterpriseJournalEntry.findUniqueOrThrow({where:{id:mixedEvent.journalEntryId}});
    const mixedCutoff=recognized(mixedOut.occurredAt,mixedOut.createdAt,mixedEvent.createdAt,mixedJournal.accountingDate,mixedJournal.postedAt);
    const beforeReports=await prisma.enterpriseInventoryCostLayer.findMany({where:{organizationId,inventoryItemId:mixedItem.id},orderBy:{id:"asc"}});
    expect(beforeReports.map(layer=>layer.remainingQuantity.toFixed())).toEqual(["8","8"]);
    const firstCutoff=mixedReceipts[0].cutoff,secondCutoff=mixedReceipts[1].cutoff;
    expect(mixedReceipts[0].postedAt.getTime()).toBeLessThan(mixedReceipts[1].postedAt.getTime());
    expect(mixedReceipts[1].postedAt.getTime()).toBeLessThan(mixedJournal.postedAt.getTime());
    for(const [cutoff,quantity,value] of historicalCheckpoints([[firstCutoff,"10","50"],[secondCutoff,"20","140"],[mixedCutoff,"16","112"]])){
      const report=await post(context.owner,base+"/financial-statements",{statementType:"INVENTORY_VALUATION",periodStart:new Date(firstCutoff.getTime()-86400000).toISOString(),periodEnd:cutoff.toISOString(),currencyCode:fixture.currencyCode,publish:false});
      expect(report.status,JSON.stringify(report.body)).toBe(201);
      const row=report.body.snapshot.find(r=>r.inventoryItemId===mixedItem.id&&r.warehouseId===fixture.warehouse.id);
      expect(row).toMatchObject({valuationBasis:"VERIFIED_HISTORY",inventoryItemName:mixedProduct.name,currencyCode:fixture.currencyCode});
      expect(new Prisma.Decimal(row.quantity).equals(quantity)).toBe(true);
      expect(new Prisma.Decimal(row.value).equals(value)).toBe(true);
      const legacy=report.body.snapshot.find(r=>r.inventoryItemId===historicalInventory.id&&r.warehouseId===fixture.warehouse.id);
      expect(legacy?.valuationBasis).toBe("CURRENT_LAYER_PROJECTION");
    }
    expect(await prisma.enterpriseInventoryCostLayer.findMany({where:{organizationId,inventoryItemId:mixedItem.id},orderBy:{id:"asc"}})).toEqual(beforeReports);

    // Untouched heterogeneous acquisitions: reverse the identifiable
    // purchase, not an ordinary CUMP consumption. Every receipt, valuation,
    // approval, shipment and credit runs through the actual HTTP services.
    const intactSku=historyKey+"-INTACT-MIXED";
    const intactProduct=await prisma.enterpriseCatalogItem.create({data:{organizationId,code:intactSku,sku:intactSku,name:"E2E intact mixed acquisition "+historyKey,normalizedName:intactSku.toLowerCase(),itemType:"PRODUCT",unitOfMeasureId:fixture.product.unitOfMeasureId,indicativeSalePrice:20,indicativeCost:7,currency:fixture.currencyCode,taxable:false,trackInventory:true,createdByUserId:fixture.owner.id}});
    const intactItem=await prisma.enterpriseInventoryItem.create({data:{organizationId,catalogItemId:intactProduct.id,lotTracking:true,expiryTracking:true,createdByUserId:fixture.owner.id}});
    const intact=[];
    for(const [suffix,cost] of [["INTACT-A",5],["INTACT-B",9]]){
      const purchase=await orderForPurchase(intactProduct,10,suffix,supplier.id);
      await prisma.enterprisePurchaseItem.update({where:{id:purchase.items[0].id},data:{unitPrice:cost,lineSubtotal:10*cost,lineTotal:10*cost}});
      await prisma.enterprisePurchase.update({where:{id:purchase.id},data:{subtotalAmount:10*cost,totalAmount:10*cost}});
      const path=base+"/purchases/"+purchase.id;
      const receipt=await post(context.owner,path+"/receive",{revision:purchase.revision,receivedAt:new Date().toISOString(),warehouseId:fixture.warehouse.id,items:[{purchaseItemId:purchase.items[0].id,quantityReceived:10}],lotAllocations:[{purchaseItemId:purchase.items[0].id,batches:[{lotNumber:suffix,productionDate:null,expiryDate:allocationPayload.allocations[0].expiryDate,quantity:10}]}]});
      expect(receipt.status,JSON.stringify(receipt.body)).toBe(201);
      const movement=await prisma.enterpriseStockMovement.findFirstOrThrow({where:{organizationId,sourceEntityType:"EnterprisePurchaseReceipt",sourceEntityId:receipt.body.receipt.id,movementType:"PURCHASE_RECEIPT"},include:{stockLot:true}});
      const valuation=await post(context.owner,base+"/stock-movements/"+movement.id+"/value-receipt",{unitCost:String(cost),currencyCode:fixture.currencyCode});
      expect(valuation.status,JSON.stringify(valuation.body)).toBe(200);
      const layer=await prisma.enterpriseInventoryCostLayer.findFirstOrThrow({where:{organizationId,sourceMovementId:movement.id}});
      const event=await prisma.enterpriseInventoryAccountingEvent.findFirstOrThrow({where:{organizationId,stockMovementId:movement.id,eventType:"RECEIPT",status:"POSTED"}});
      const journal=await prisma.enterpriseJournalEntry.findUniqueOrThrow({where:{id:event.journalEntryId}});
      const isolate=await patchLot(context.owner,{id:movement.stockLotId,revision:movement.stockLot.revision,status:"QUARANTINED",qualityReason:"Defect found in untouched receipt"});
      expect(isolate.status,JSON.stringify(isolate.body)).toBe(200);
      const invoice=await prisma.enterpriseSupplierInvoice.create({data:{organizationId,number:historyKey+"-"+suffix,supplierId:supplier.id,businessPartyId:supplierParty.id,purchaseId:purchase.id,purchaseReceiptId:receipt.body.receipt.id,status:"APPROVED",invoiceDate:new Date(returnBusinessContext.businessDate+"T00:00:00.000Z"),currencyCode:fixture.currencyCode,subtotal:10*cost,taxTotal:0,grandTotal:10*cost,outstandingAmount:10*cost,approvedAt:new Date(),approvedByUserId:fixture.settler.id,createdByUserId:fixture.owner.id,
        items:{create:{catalogItemId:intactProduct.id,description:intactProduct.name,quantity:10,unitPrice:cost,netAmount:10*cost,taxAmount:0,totalAmount:10*cost}},
        threeWayMatch:{create:{purchaseId:purchase.id,purchaseReceiptId:receipt.body.receipt.id,quantityVariance:0,priceVariance:0,taxVariance:0,currencyMatches:true,supplierMatches:true,withinTolerance:true,status:"MATCHED",checkedAt:new Date()}}}});
      await ensureStepUp(context.owner,ownerPassword);
      const posted=await post(context.owner,base+"/supplier-invoices/"+invoice.id+"/transition",{action:"POST",revision:invoice.revision});
      expect(posted.status,JSON.stringify(posted.body)).toBe(200);
      intact.push({path,invoice,movement,layer,cutoff:recognized(movement.occurredAt,movement.createdAt,event.createdAt,journal.accountingDate,journal.postedAt,layer.effectiveAt,layer.createdAt)});
    }
    const [cheap,expensive]=intact;
    const previewPath=cheap.path+"?view=supplier-return-preflight&movementId="+encodeURIComponent(cheap.movement.id)+"&quantity=2";
    const intactPreview=await context.owner.request.get(previewPath);
    expect(intactPreview.status(),await intactPreview.text()).toBe(200);
    expect(await intactPreview.json()).toMatchObject({remaining:"10",unitCost:"5",totalCost:"10",creditTotal:"10",canSubmitRequest:true});
    const intactRequest=await post(context.owner,cheap.path+"?action=submit-supplier-return",{movementId:cheap.movement.id,quantity:"2",reason:"Return untouched identifiable acquisition",approverUserId:fixture.settler.id,idempotencyKey:intactSku+"-return"});
    expect(intactRequest.status,JSON.stringify(intactRequest.body)).toBe(201);
    const intactId=intactRequest.body.request.id;
    const intactCoord=await context.settler.request.get(base+"/approvals/"+intactRequest.body.approvalId+"/coordination");
    expect(intactCoord.status()).toBe(200);const intactReview=await intactCoord.json();
    expect(intactReview.versions[0].snapshotJson).toMatchObject({unitCost:"5",stockValue:"10",totalAmount:"10"});
    const intactDecision=await post(context.settler,base+"/approvals/"+intactRequest.body.approvalId+"/actions",{action:"APPROVE",revision:intactReview.approval.revision,reviewedVersionId:intactReview.versions[0].id});
    expect(intactDecision.status,JSON.stringify(intactDecision.body)).toBe(200);
    const intactApproved=await prisma.enterpriseSupplierReturnRequest.findUniqueOrThrow({where:{id:intactId}});
    const intactDispatch=await post(context.owner,cheap.path+"?action=dispatch-supplier-return",{requestId:intactId,revision:intactApproved.revision,dispatchReference:intactSku+"-SHIP"});
    expect(intactDispatch.status,JSON.stringify(intactDispatch.body)).toBe(200);
    const intactDispatched=await prisma.enterpriseSupplierReturnRequest.findUniqueOrThrow({where:{id:intactId}});
    const intactMovement=await prisma.enterpriseStockMovement.findUniqueOrThrow({where:{id:intactDispatched.dispatchMovementId}});
    const intactEvent=await prisma.enterpriseInventoryAccountingEvent.findUniqueOrThrow({where:{id:intactDispatched.dispatchAccountingEventId}});
    const intactJournal=await prisma.enterpriseJournalEntry.findUniqueOrThrow({where:{id:intactEvent.journalEntryId}});
    expect(intactEvent.totalCost.equals(10)&&intactJournal.totalDebit.equals(10)&&intactJournal.totalCredit.equals(10)).toBe(true);
    const intactReceiptTrace=await context.owner.request.get(cheap.path+"?view=receipt-lots&movementId="+encodeURIComponent(cheap.movement.id));
    expect(intactReceiptTrace.status()).toBe(200);
    const creditDay=(await intactReceiptTrace.json()).items[0].supplierReturnRequest.dispatchBusinessDate;
    const intactCredit=await post(context.owner,base+"/supplier-credit-notes",{invoiceId:cheap.invoice.id,supplierReturnId:intactId,supplierCreditReference:intactSku+"-CREDIT",creditDate:creditDay,reason:"Exact original acquisition credit",items:[{sourceInvoiceItemId:intactApproved.supplierInvoiceItemId,description:intactProduct.name,quantity:"2",unitPrice:"5"}]});
    expect(intactCredit.status,JSON.stringify(intactCredit.body)).toBe(201);
    const intactCreditPath=base+"/supplier-credit-notes/"+intactCredit.body.creditNote.id;
    const intactSubmitted=await post(context.owner,intactCreditPath+"/transition",{action:"SUBMIT",revision:intactCredit.body.creditNote.revision,approverUserId:fixture.settler.id});
    expect(intactSubmitted.status,JSON.stringify(intactSubmitted.body)).toBe(200);
    const intactCreditApproved=await post(context.settler,intactCreditPath+"/transition",{action:"APPROVE",revision:intactSubmitted.body.creditNote.revision});
    expect(intactCreditApproved.status,JSON.stringify(intactCreditApproved.body)).toBe(200);
    const intactCreditPosted=await post(context.owner,intactCreditPath+"/post",{revision:intactCreditApproved.body.creditNote.revision});
    expect(intactCreditPosted.status,JSON.stringify(intactCreditPosted.body)).toBe(200);
    expect((await prisma.enterpriseSupplierReturnRequest.findUniqueOrThrow({where:{id:intactId}})).status).toBe("RECONCILED");
    expect((await prisma.enterprisePayable.findUniqueOrThrow({where:{supplierInvoiceId:cheap.invoice.id}})).outstandingAmount.equals(40)).toBe(true);
    expect((await prisma.enterprisePayable.findUniqueOrThrow({where:{supplierInvoiceId:expensive.invoice.id}})).outstandingAmount.equals(90)).toBe(true);
    expect((await prisma.enterpriseInventoryCostLayer.findUniqueOrThrow({where:{id:cheap.layer.id}})).remainingQuantity.equals(8)).toBe(true);
    expect(await prisma.enterpriseInventoryCostLayer.findUniqueOrThrow({where:{id:expensive.layer.id}})).toEqual(expensive.layer);
    const intactCutoff=recognized(intactMovement.occurredAt,intactMovement.createdAt,intactEvent.createdAt,intactJournal.accountingDate,intactJournal.postedAt);
    for(const [cutoff,quantity,value] of historicalCheckpoints([[cheap.cutoff,"10","50"],[expensive.cutoff,"20","140"],[intactCutoff,"18","130"]])){
      const report=await post(context.owner,base+"/financial-statements",{statementType:"INVENTORY_VALUATION",periodStart:new Date(cheap.cutoff.getTime()-86400000).toISOString(),periodEnd:cutoff.toISOString(),currencyCode:fixture.currencyCode,publish:false});
      expect(report.status,JSON.stringify(report.body)).toBe(201);
      const row=report.body.snapshot.find(r=>r.inventoryItemId===intactItem.id&&r.warehouseId===fixture.warehouse.id);
      expect(row).toMatchObject({valuationBasis:"VERIFIED_HISTORY"});
      expect(new Prisma.Decimal(row.quantity).equals(quantity)&&new Prisma.Decimal(row.value).equals(value)).toBe(true);
    }
    // The previous exact return is now fully reconciled. B remains eligible
    // at its own cost, not the pool's average; the preflight is read-only.
    const cheapAfterFirstReturn=await prisma.enterpriseInventoryCostLayer.findUniqueOrThrow({where:{id:cheap.layer.id}});
    const secondMixed=await context.owner.request.get(expensive.path+"?view=supplier-return-preflight&movementId="+encodeURIComponent(expensive.movement.id)+"&quantity=1");
    expect(secondMixed.status(),await secondMixed.text()).toBe(200);
    expect(await secondMixed.json()).toMatchObject({remaining:"10",unitCost:"9",totalCost:"9",creditTotal:"9",canSubmitRequest:true});
    expect(await prisma.enterpriseInventoryCostLayer.findUniqueOrThrow({where:{id:expensive.layer.id}})).toEqual(expensive.layer);
    const secondMixedRequest=await post(context.owner,expensive.path+"?action=submit-supplier-return",{movementId:expensive.movement.id,quantity:"1",reason:"Second acquisition return after reconciled first acquisition",approverUserId:fixture.settler.id,idempotencyKey:intactSku+"-return-B"});
    expect(secondMixedRequest.status,JSON.stringify(secondMixedRequest.body)).toBe(201);
    const secondMixedId=secondMixedRequest.body.request.id;
    const secondMixedCoord=await context.settler.request.get(base+"/approvals/"+secondMixedRequest.body.approvalId+"/coordination");
    expect(secondMixedCoord.status()).toBe(200);const secondMixedReview=await secondMixedCoord.json();
    const secondMixedDecision=await post(context.settler,base+"/approvals/"+secondMixedRequest.body.approvalId+"/actions",{action:"APPROVE",revision:secondMixedReview.approval.revision,reviewedVersionId:secondMixedReview.versions[0].id});
    expect(secondMixedDecision.status,JSON.stringify(secondMixedDecision.body)).toBe(200);
    const secondMixedApproved=await prisma.enterpriseSupplierReturnRequest.findUniqueOrThrow({where:{id:secondMixedId}});
    const secondMixedShip=await post(context.owner,expensive.path+"?action=dispatch-supplier-return",{requestId:secondMixedId,revision:secondMixedApproved.revision,dispatchReference:intactSku+"-SHIP-B"});
    expect(secondMixedShip.status,JSON.stringify(secondMixedShip.body)).toBe(200);
    const secondMixedDispatched=await prisma.enterpriseSupplierReturnRequest.findUniqueOrThrow({where:{id:secondMixedId}});
    const secondMixedEvent=await prisma.enterpriseInventoryAccountingEvent.findUniqueOrThrow({where:{id:secondMixedDispatched.dispatchAccountingEventId}});
    const secondMixedMovement=await prisma.enterpriseStockMovement.findUniqueOrThrow({where:{id:secondMixedDispatched.dispatchMovementId}});
    const secondMixedJournal=await prisma.enterpriseJournalEntry.findUniqueOrThrow({where:{id:secondMixedEvent.journalEntryId}});
    expect(secondMixedEvent.totalCost.equals(9)&&secondMixedJournal.totalDebit.equals(9)&&secondMixedJournal.totalCredit.equals(9)).toBe(true);
    const secondMixedTrace=await context.owner.request.get(expensive.path+"?view=receipt-lots&movementId="+encodeURIComponent(expensive.movement.id));
    expect(secondMixedTrace.status()).toBe(200);
    const secondMixedDay=(await secondMixedTrace.json()).items[0].supplierReturnRequest.dispatchBusinessDate;
    const secondMixedCredit=await post(context.owner,base+"/supplier-credit-notes",{invoiceId:expensive.invoice.id,supplierReturnId:secondMixedId,supplierCreditReference:intactSku+"-CREDIT-B",creditDate:secondMixedDay,reason:"Second exact acquisition credit",items:[{sourceInvoiceItemId:secondMixedApproved.supplierInvoiceItemId,description:intactProduct.name,quantity:"1",unitPrice:"9"}]});
    expect(secondMixedCredit.status,JSON.stringify(secondMixedCredit.body)).toBe(201);
    const secondMixedCreditPath=base+"/supplier-credit-notes/"+secondMixedCredit.body.creditNote.id;
    const secondMixedSubmitted=await post(context.owner,secondMixedCreditPath+"/transition",{action:"SUBMIT",revision:secondMixedCredit.body.creditNote.revision,approverUserId:fixture.settler.id});
    expect(secondMixedSubmitted.status,JSON.stringify(secondMixedSubmitted.body)).toBe(200);
    const secondMixedCreditApproved=await post(context.settler,secondMixedCreditPath+"/transition",{action:"APPROVE",revision:secondMixedSubmitted.body.creditNote.revision});
    expect(secondMixedCreditApproved.status,JSON.stringify(secondMixedCreditApproved.body)).toBe(200);
    await ensureStepUp(context.owner,ownerPassword);
    const secondMixedCreditPosted=await post(context.owner,secondMixedCreditPath+"/post",{revision:secondMixedCreditApproved.body.creditNote.revision});
    expect(secondMixedCreditPosted.status,JSON.stringify(secondMixedCreditPosted.body)).toBe(200);
    expect((await prisma.enterpriseSupplierReturnRequest.findUniqueOrThrow({where:{id:secondMixedId}})).status).toBe("RECONCILED");
    expect((await prisma.enterprisePayable.findUniqueOrThrow({where:{supplierInvoiceId:cheap.invoice.id}})).outstandingAmount.equals(40)).toBe(true);
    expect((await prisma.enterprisePayable.findUniqueOrThrow({where:{supplierInvoiceId:expensive.invoice.id}})).outstandingAmount.equals(81)).toBe(true);
    const mixedResidualLayers=await prisma.enterpriseInventoryCostLayer.findMany({where:{organizationId,inventoryItemId:intactItem.id}});
    expect(mixedResidualLayers.reduce((sum,row)=>sum.plus(row.remainingQuantity),new Prisma.Decimal(0)).equals(17)).toBe(true);
    expect(mixedResidualLayers.reduce((sum,row)=>sum.plus(row.remainingQuantity.times(row.unitCost)),new Prisma.Decimal(0)).equals(121)).toBe(true);
    expect(await prisma.enterpriseInventoryCostLayer.findUniqueOrThrow({where:{id:cheap.layer.id}})).toEqual(cheapAfterFirstReturn);
    expect((await prisma.enterpriseInventoryCostLayer.findUniqueOrThrow({where:{id:expensive.layer.id}})).remainingQuantity.equals(9)).toBe(true);
    const secondMixedCutoff=recognized(secondMixedMovement.occurredAt,secondMixedMovement.createdAt,secondMixedEvent.createdAt,secondMixedJournal.accountingDate,secondMixedJournal.postedAt);
    expect(secondMixedCutoff.getTime()).toBeGreaterThanOrEqual(intactCutoff.getTime());
    const secondMixedReport=await post(context.owner,base+"/financial-statements",{statementType:"INVENTORY_VALUATION",periodStart:new Date(cheap.cutoff.getTime()-86400000).toISOString(),periodEnd:secondMixedCutoff.toISOString(),currencyCode:fixture.currencyCode,publish:false});
    expect(secondMixedReport.status,JSON.stringify(secondMixedReport.body)).toBe(201);
    const secondMixedReportRow=secondMixedReport.body.snapshot.find(r=>r.inventoryItemId===intactItem.id&&r.warehouseId===fixture.warehouse.id);
    expect(secondMixedReportRow).toMatchObject({valuationBasis:"VERIFIED_HISTORY"});
    expect(new Prisma.Decimal(secondMixedReportRow.quantity).equals(17)&&new Prisma.Decimal(secondMixedReportRow.value).equals(121)).toBe(true);

    {
    // Independent purchase/loss/return pool: reverse the identifiable
    // remaining acquisition cost after a proved ordinary CUMP loss. Every receipt, valuation,
    // approval, shipment and credit runs through the actual HTTP services.
    const afterLossSku=historyKey+"-AFTERLOSS-MIXED";
    const afterLossProduct=await prisma.enterpriseCatalogItem.create({data:{organizationId,code:afterLossSku,sku:afterLossSku,name:"E2E purchase loss mixed acquisition "+historyKey,normalizedName:afterLossSku.toLowerCase(),itemType:"PRODUCT",unitOfMeasureId:fixture.product.unitOfMeasureId,indicativeSalePrice:20,indicativeCost:7,currency:fixture.currencyCode,taxable:false,trackInventory:true,createdByUserId:fixture.owner.id}});
    const afterLossItem=await prisma.enterpriseInventoryItem.create({data:{organizationId,catalogItemId:afterLossProduct.id,lotTracking:true,expiryTracking:true,createdByUserId:fixture.owner.id}});
    const afterLoss=[];
    for(const [suffix,cost] of [["AFTERLOSS-A",5],["AFTERLOSS-B",9]]){
      const purchase=await orderForPurchase(afterLossProduct,10,suffix,supplier.id);
      await prisma.enterprisePurchaseItem.update({where:{id:purchase.items[0].id},data:{unitPrice:cost,lineSubtotal:10*cost,lineTotal:10*cost}});
      await prisma.enterprisePurchase.update({where:{id:purchase.id},data:{subtotalAmount:10*cost,totalAmount:10*cost}});
      const path=base+"/purchases/"+purchase.id;
      const receipt=await post(context.owner,path+"/receive",{revision:purchase.revision,receivedAt:new Date().toISOString(),warehouseId:fixture.warehouse.id,items:[{purchaseItemId:purchase.items[0].id,quantityReceived:10}],lotAllocations:[{purchaseItemId:purchase.items[0].id,batches:[{lotNumber:suffix,productionDate:null,expiryDate:allocationPayload.allocations[0].expiryDate,quantity:10}]}]});
      expect(receipt.status,JSON.stringify(receipt.body)).toBe(201);
      const movement=await prisma.enterpriseStockMovement.findFirstOrThrow({where:{organizationId,sourceEntityType:"EnterprisePurchaseReceipt",sourceEntityId:receipt.body.receipt.id,movementType:"PURCHASE_RECEIPT"},include:{stockLot:true}});
      const valuation=await post(context.owner,base+"/stock-movements/"+movement.id+"/value-receipt",{unitCost:String(cost),currencyCode:fixture.currencyCode});
      expect(valuation.status,JSON.stringify(valuation.body)).toBe(200);
      const layer=await prisma.enterpriseInventoryCostLayer.findFirstOrThrow({where:{organizationId,sourceMovementId:movement.id}});
      const event=await prisma.enterpriseInventoryAccountingEvent.findFirstOrThrow({where:{organizationId,stockMovementId:movement.id,eventType:"RECEIPT",status:"POSTED"}});
      const journal=await prisma.enterpriseJournalEntry.findUniqueOrThrow({where:{id:event.journalEntryId}});
      const isolate=await patchLot(context.owner,{id:movement.stockLotId,revision:movement.stockLot.revision,status:"QUARANTINED",qualityReason:"Defect found before independent loss"});
      expect(isolate.status,JSON.stringify(isolate.body)).toBe(200);
      const invoice=await prisma.enterpriseSupplierInvoice.create({data:{organizationId,number:historyKey+"-"+suffix,supplierId:supplier.id,businessPartyId:supplierParty.id,purchaseId:purchase.id,purchaseReceiptId:receipt.body.receipt.id,status:"APPROVED",invoiceDate:new Date(returnBusinessContext.businessDate+"T00:00:00.000Z"),currencyCode:fixture.currencyCode,subtotal:10*cost,taxTotal:0,grandTotal:10*cost,outstandingAmount:10*cost,approvedAt:new Date(),approvedByUserId:fixture.settler.id,createdByUserId:fixture.owner.id,
        items:{create:{catalogItemId:afterLossProduct.id,description:afterLossProduct.name,quantity:10,unitPrice:cost,netAmount:10*cost,taxAmount:0,totalAmount:10*cost}},
        threeWayMatch:{create:{purchaseId:purchase.id,purchaseReceiptId:receipt.body.receipt.id,quantityVariance:0,priceVariance:0,taxVariance:0,currencyMatches:true,supplierMatches:true,withinTolerance:true,status:"MATCHED",checkedAt:new Date()}}}});
      await ensureStepUp(context.owner,ownerPassword);
      const posted=await post(context.owner,base+"/supplier-invoices/"+invoice.id+"/transition",{action:"POST",revision:invoice.revision});
      expect(posted.status,JSON.stringify(posted.body)).toBe(200);
      afterLoss.push({path,invoice,movement,layer,cutoff:recognized(movement.occurredAt,movement.createdAt,event.createdAt,journal.accountingDate,journal.postedAt,layer.effectiveAt,layer.createdAt)});
    }
    const [lossCheap,lossExpensive]=afterLoss;
    const afterLossAdjustment=await post(context.owner,base+"/stock-adjustments",{inventoryItemId:afterLossItem.id,warehouseId:fixture.warehouse.id,stockLotId:lossCheap.movement.stockLotId,adjustmentType:"OUT",lossReason:"DAMAGE",quantity:4,reason:"Independent approved loss before supplier return",approverUserId:fixture.settler.id,idempotencyKey:afterLossSku+"-loss"});
    expect(afterLossAdjustment.status,JSON.stringify(afterLossAdjustment.body)).toBe(201);
    const afterLossApprovedAdjustment=await post(context.settler,base+"/stock-adjustments/"+afterLossAdjustment.body.adjustment.id+"/decision",{decision:"APPROVE",revision:afterLossAdjustment.body.adjustment.revision});
    expect(afterLossApprovedAdjustment.status,JSON.stringify(afterLossApprovedAdjustment.body)).toBe(200);
    const afterLossExpensiveBefore=await prisma.enterpriseInventoryCostLayer.findUniqueOrThrow({where:{id:lossExpensive.layer.id}});
    expect(afterLossExpensiveBefore.remainingQuantity.equals(8)).toBe(true);
    const excessiveAfterLoss=await context.owner.request.get(lossCheap.path+"?view=supplier-return-preflight&movementId="+encodeURIComponent(lossCheap.movement.id)+"&quantity=7");
    expect(excessiveAfterLoss.status()).toBe(409);
    const afterLossPreviewPath=lossCheap.path+"?view=supplier-return-preflight&movementId="+encodeURIComponent(lossCheap.movement.id)+"&quantity=2";
    const afterLossPreview=await context.owner.request.get(afterLossPreviewPath);
    expect(afterLossPreview.status(),await afterLossPreview.text()).toBe(200);
    expect(await afterLossPreview.json()).toMatchObject({remaining:"6",unitCost:"5",totalCost:"10",creditTotal:"10",canSubmitRequest:true});
    const afterLossRequest=await post(context.owner,lossCheap.path+"?action=submit-supplier-return",{movementId:lossCheap.movement.id,quantity:"2",reason:"Return remaining acquisition after approved loss",approverUserId:fixture.settler.id,idempotencyKey:afterLossSku+"-return"});
    expect(afterLossRequest.status,JSON.stringify(afterLossRequest.body)).toBe(201);
    const afterLossId=afterLossRequest.body.request.id;
    const afterLossCoord=await context.settler.request.get(base+"/approvals/"+afterLossRequest.body.approvalId+"/coordination");
    expect(afterLossCoord.status()).toBe(200);const afterLossReview=await afterLossCoord.json();
    expect(afterLossReview.versions[0].snapshotJson).toMatchObject({unitCost:"5",stockValue:"10",totalAmount:"10"});
    const afterLossDecision=await post(context.settler,base+"/approvals/"+afterLossRequest.body.approvalId+"/actions",{action:"APPROVE",revision:afterLossReview.approval.revision,reviewedVersionId:afterLossReview.versions[0].id});
    expect(afterLossDecision.status,JSON.stringify(afterLossDecision.body)).toBe(200);
    const afterLossApproved=await prisma.enterpriseSupplierReturnRequest.findUniqueOrThrow({where:{id:afterLossId}});
    const afterLossDispatch=await post(context.owner,lossCheap.path+"?action=dispatch-supplier-return",{requestId:afterLossId,revision:afterLossApproved.revision,dispatchReference:afterLossSku+"-SHIP"});
    expect(afterLossDispatch.status,JSON.stringify(afterLossDispatch.body)).toBe(200);
    const afterLossDispatched=await prisma.enterpriseSupplierReturnRequest.findUniqueOrThrow({where:{id:afterLossId}});
    const afterLossMovement=await prisma.enterpriseStockMovement.findUniqueOrThrow({where:{id:afterLossDispatched.dispatchMovementId}});
    const afterLossEvent=await prisma.enterpriseInventoryAccountingEvent.findUniqueOrThrow({where:{id:afterLossDispatched.dispatchAccountingEventId}});
    const afterLossJournal=await prisma.enterpriseJournalEntry.findUniqueOrThrow({where:{id:afterLossEvent.journalEntryId}});
    expect(afterLossEvent.totalCost.equals(10)&&afterLossJournal.totalDebit.equals(10)&&afterLossJournal.totalCredit.equals(10)).toBe(true);
    const beforeReconciliation=await context.owner.request.get(lossExpensive.path+"?view=supplier-return-preflight&movementId="+encodeURIComponent(lossExpensive.movement.id)+"&quantity=1");
    expect(beforeReconciliation.status()).toBe(409);
    const afterLossReceiptTrace=await context.owner.request.get(lossCheap.path+"?view=receipt-lots&movementId="+encodeURIComponent(lossCheap.movement.id));
    expect(afterLossReceiptTrace.status()).toBe(200);
    const afterLossCreditDay=(await afterLossReceiptTrace.json()).items[0].supplierReturnRequest.dispatchBusinessDate;
    const afterLossCredit=await post(context.owner,base+"/supplier-credit-notes",{invoiceId:lossCheap.invoice.id,supplierReturnId:afterLossId,supplierCreditReference:afterLossSku+"-CREDIT",creditDate:afterLossCreditDay,reason:"Exact remaining acquisition credit after CUMP loss",items:[{sourceInvoiceItemId:afterLossApproved.supplierInvoiceItemId,description:afterLossProduct.name,quantity:"2",unitPrice:"5"}]});
    expect(afterLossCredit.status,JSON.stringify(afterLossCredit.body)).toBe(201);
    const afterLossCreditPath=base+"/supplier-credit-notes/"+afterLossCredit.body.creditNote.id;
    const afterLossSubmitted=await post(context.owner,afterLossCreditPath+"/transition",{action:"SUBMIT",revision:afterLossCredit.body.creditNote.revision,approverUserId:fixture.settler.id});
    expect(afterLossSubmitted.status,JSON.stringify(afterLossSubmitted.body)).toBe(200);
    const afterLossCreditApproved=await post(context.settler,afterLossCreditPath+"/transition",{action:"APPROVE",revision:afterLossSubmitted.body.creditNote.revision});
    expect(afterLossCreditApproved.status,JSON.stringify(afterLossCreditApproved.body)).toBe(200);
    const afterLossCreditPosted=await post(context.owner,afterLossCreditPath+"/post",{revision:afterLossCreditApproved.body.creditNote.revision});
    expect(afterLossCreditPosted.status,JSON.stringify(afterLossCreditPosted.body)).toBe(200);
    expect((await prisma.enterpriseSupplierReturnRequest.findUniqueOrThrow({where:{id:afterLossId}})).status).toBe("RECONCILED");
    expect((await prisma.enterprisePayable.findUniqueOrThrow({where:{supplierInvoiceId:lossCheap.invoice.id}})).outstandingAmount.equals(40)).toBe(true);
    expect((await prisma.enterprisePayable.findUniqueOrThrow({where:{supplierInvoiceId:lossExpensive.invoice.id}})).outstandingAmount.equals(90)).toBe(true);
    expect((await prisma.enterpriseInventoryCostLayer.findUniqueOrThrow({where:{id:lossCheap.layer.id}})).remainingQuantity.equals(6)).toBe(true);
    expect(await prisma.enterpriseInventoryCostLayer.findUniqueOrThrow({where:{id:lossExpensive.layer.id}})).toEqual(afterLossExpensiveBefore);
    const afterLossLayers=await prisma.enterpriseInventoryCostLayer.findMany({where:{organizationId,inventoryItemId:afterLossItem.id}});
    expect(afterLossLayers.reduce((sum,row)=>sum.plus(row.remainingQuantity),new Prisma.Decimal(0)).equals(14)).toBe(true);
    expect(afterLossLayers.reduce((sum,row)=>sum.plus(row.remainingQuantity.times(row.unitCost)),new Prisma.Decimal(0)).equals(102)).toBe(true);
    const afterLossCutoff=recognized(afterLossMovement.occurredAt,afterLossMovement.createdAt,afterLossEvent.createdAt,afterLossJournal.accountingDate,afterLossJournal.postedAt);
    const afterLossReport=await post(context.owner,base+"/financial-statements",{statementType:"INVENTORY_VALUATION",periodStart:new Date(lossCheap.cutoff.getTime()-86400000).toISOString(),periodEnd:afterLossCutoff.toISOString(),currencyCode:fixture.currencyCode,publish:false});
    expect(afterLossReport.status,JSON.stringify(afterLossReport.body)).toBe(201);
    const afterLossRow=afterLossReport.body.snapshot.find(r=>r.inventoryItemId===afterLossItem.id&&r.warehouseId===fixture.warehouse.id);
    expect(afterLossRow).toMatchObject({valuationBasis:"VERIFIED_HISTORY"});
    expect(new Prisma.Decimal(afterLossRow.quantity).equals(14)&&new Prisma.Decimal(afterLossRow.value).equals(102)).toBe(true);
    // A previous fully reconciled return permits another origin in the
    // same CUMP pool, but not more than either residual quantity.
    const nextAfterLoss=await context.owner.request.get(lossCheap.path+"?view=supplier-return-preflight&movementId="+encodeURIComponent(lossCheap.movement.id)+"&quantity=1");
    expect(nextAfterLoss.status(),await nextAfterLoss.text()).toBe(200);
    expect(await nextAfterLoss.json()).toMatchObject({remaining:"4",unitCost:"5",totalCost:"5",creditTotal:"5",canSubmitRequest:true});
    const overAccounting=await context.owner.request.get(lossExpensive.path+"?view=supplier-return-preflight&movementId="+encodeURIComponent(lossExpensive.movement.id)+"&quantity=9");
    expect(overAccounting.status()).toBe(409);
    const lossCheapAfterFirstReturn=await prisma.enterpriseInventoryCostLayer.findUniqueOrThrow({where:{id:lossCheap.layer.id}});
    const secondAfterLoss=await context.owner.request.get(lossExpensive.path+"?view=supplier-return-preflight&movementId="+encodeURIComponent(lossExpensive.movement.id)+"&quantity=1");
    expect(secondAfterLoss.status(),await secondAfterLoss.text()).toBe(200);
    expect(await secondAfterLoss.json()).toMatchObject({remaining:"10",unitCost:"9",totalCost:"9",creditTotal:"9",canSubmitRequest:true});
    expect(await prisma.enterpriseInventoryCostLayer.findUniqueOrThrow({where:{id:lossExpensive.layer.id}})).toEqual(afterLossExpensiveBefore);
    const secondAfterLossRequest=await post(context.owner,lossExpensive.path+"?action=submit-supplier-return",{movementId:lossExpensive.movement.id,quantity:"1",reason:"Second acquisition return after loss and reconciled first return",approverUserId:fixture.settler.id,idempotencyKey:afterLossSku+"-return-B"});
    expect(secondAfterLossRequest.status,JSON.stringify(secondAfterLossRequest.body)).toBe(201);
    const secondAfterLossId=secondAfterLossRequest.body.request.id;
    const secondAfterLossCoord=await context.settler.request.get(base+"/approvals/"+secondAfterLossRequest.body.approvalId+"/coordination");
    expect(secondAfterLossCoord.status()).toBe(200);const secondAfterLossReview=await secondAfterLossCoord.json();
    const secondAfterLossDecision=await post(context.settler,base+"/approvals/"+secondAfterLossRequest.body.approvalId+"/actions",{action:"APPROVE",revision:secondAfterLossReview.approval.revision,reviewedVersionId:secondAfterLossReview.versions[0].id});
    expect(secondAfterLossDecision.status,JSON.stringify(secondAfterLossDecision.body)).toBe(200);
    const secondAfterLossApproved=await prisma.enterpriseSupplierReturnRequest.findUniqueOrThrow({where:{id:secondAfterLossId}});
    const secondAfterLossShip=await post(context.owner,lossExpensive.path+"?action=dispatch-supplier-return",{requestId:secondAfterLossId,revision:secondAfterLossApproved.revision,dispatchReference:afterLossSku+"-SHIP-B"});
    expect(secondAfterLossShip.status,JSON.stringify(secondAfterLossShip.body)).toBe(200);
    const secondAfterLossDispatched=await prisma.enterpriseSupplierReturnRequest.findUniqueOrThrow({where:{id:secondAfterLossId}});
    const secondAfterLossEvent=await prisma.enterpriseInventoryAccountingEvent.findUniqueOrThrow({where:{id:secondAfterLossDispatched.dispatchAccountingEventId}});
    const secondAfterLossMovement=await prisma.enterpriseStockMovement.findUniqueOrThrow({where:{id:secondAfterLossDispatched.dispatchMovementId}});
    const secondAfterLossJournal=await prisma.enterpriseJournalEntry.findUniqueOrThrow({where:{id:secondAfterLossEvent.journalEntryId}});
    expect(secondAfterLossEvent.totalCost.equals(9)&&secondAfterLossJournal.totalDebit.equals(9)&&secondAfterLossJournal.totalCredit.equals(9)).toBe(true);
    const secondAfterLossTrace=await context.owner.request.get(lossExpensive.path+"?view=receipt-lots&movementId="+encodeURIComponent(lossExpensive.movement.id));
    expect(secondAfterLossTrace.status()).toBe(200);
    const secondAfterLossDay=(await secondAfterLossTrace.json()).items[0].supplierReturnRequest.dispatchBusinessDate;
    const secondAfterLossCredit=await post(context.owner,base+"/supplier-credit-notes",{invoiceId:lossExpensive.invoice.id,supplierReturnId:secondAfterLossId,supplierCreditReference:afterLossSku+"-CREDIT-B",creditDate:secondAfterLossDay,reason:"Second exact acquisition credit after loss",items:[{sourceInvoiceItemId:secondAfterLossApproved.supplierInvoiceItemId,description:afterLossProduct.name,quantity:"1",unitPrice:"9"}]});
    expect(secondAfterLossCredit.status,JSON.stringify(secondAfterLossCredit.body)).toBe(201);
    const secondAfterLossCreditPath=base+"/supplier-credit-notes/"+secondAfterLossCredit.body.creditNote.id;
    const secondAfterLossSubmitted=await post(context.owner,secondAfterLossCreditPath+"/transition",{action:"SUBMIT",revision:secondAfterLossCredit.body.creditNote.revision,approverUserId:fixture.settler.id});
    expect(secondAfterLossSubmitted.status,JSON.stringify(secondAfterLossSubmitted.body)).toBe(200);
    const secondAfterLossCreditApproved=await post(context.settler,secondAfterLossCreditPath+"/transition",{action:"APPROVE",revision:secondAfterLossSubmitted.body.creditNote.revision});
    expect(secondAfterLossCreditApproved.status,JSON.stringify(secondAfterLossCreditApproved.body)).toBe(200);
    await ensureStepUp(context.owner,ownerPassword);
    const secondAfterLossCreditPosted=await post(context.owner,secondAfterLossCreditPath+"/post",{revision:secondAfterLossCreditApproved.body.creditNote.revision});
    expect(secondAfterLossCreditPosted.status,JSON.stringify(secondAfterLossCreditPosted.body)).toBe(200);
    expect((await prisma.enterpriseSupplierReturnRequest.findUniqueOrThrow({where:{id:secondAfterLossId}})).status).toBe("RECONCILED");
    expect((await prisma.enterprisePayable.findUniqueOrThrow({where:{supplierInvoiceId:lossCheap.invoice.id}})).outstandingAmount.equals(40)).toBe(true);
    expect((await prisma.enterprisePayable.findUniqueOrThrow({where:{supplierInvoiceId:lossExpensive.invoice.id}})).outstandingAmount.equals(81)).toBe(true);
    const afterLossResidualLayers=await prisma.enterpriseInventoryCostLayer.findMany({where:{organizationId,inventoryItemId:afterLossItem.id}});
    expect(afterLossResidualLayers.reduce((sum,row)=>sum.plus(row.remainingQuantity),new Prisma.Decimal(0)).equals(13)).toBe(true);
    expect(afterLossResidualLayers.reduce((sum,row)=>sum.plus(row.remainingQuantity.times(row.unitCost)),new Prisma.Decimal(0)).equals(93)).toBe(true);
    expect(await prisma.enterpriseInventoryCostLayer.findUniqueOrThrow({where:{id:lossCheap.layer.id}})).toEqual(lossCheapAfterFirstReturn);
    expect((await prisma.enterpriseInventoryCostLayer.findUniqueOrThrow({where:{id:lossExpensive.layer.id}})).remainingQuantity.equals(7)).toBe(true);
    const secondAfterLossCutoff=recognized(secondAfterLossMovement.occurredAt,secondAfterLossMovement.createdAt,secondAfterLossEvent.createdAt,secondAfterLossJournal.accountingDate,secondAfterLossJournal.postedAt);
    expect(secondAfterLossCutoff.getTime()).toBeGreaterThanOrEqual(afterLossCutoff.getTime());
    const secondAfterLossReport=await post(context.owner,base+"/financial-statements",{statementType:"INVENTORY_VALUATION",periodStart:new Date(lossCheap.cutoff.getTime()-86400000).toISOString(),periodEnd:secondAfterLossCutoff.toISOString(),currencyCode:fixture.currencyCode,publish:false});
    expect(secondAfterLossReport.status,JSON.stringify(secondAfterLossReport.body)).toBe(201);
    const secondAfterLossReportRow=secondAfterLossReport.body.snapshot.find(r=>r.inventoryItemId===afterLossItem.id&&r.warehouseId===fixture.warehouse.id);
    expect(secondAfterLossReportRow).toMatchObject({valuationBasis:"VERIFIED_HISTORY"});
    expect(new Prisma.Decimal(secondAfterLossReportRow.quantity).equals(13)&&new Prisma.Decimal(secondAfterLossReportRow.value).equals(93)).toBe(true);
    const afterLossPhysical=await prisma.enterpriseInventoryBalance.findMany({where:{organizationId,inventoryItemId:afterLossItem.id,warehouseId:fixture.warehouse.id}});
    expect(afterLossPhysical.filter(row=>row.stockLotId===lossCheap.movement.stockLotId).reduce((sum,row)=>sum.plus(row.quantityOnHand),new Prisma.Decimal(0)).equals(4)).toBe(true);
    expect(afterLossPhysical.filter(row=>row.stockLotId===lossExpensive.movement.stockLotId).reduce((sum,row)=>sum.plus(row.quantityOnHand),new Prisma.Decimal(0)).equals(9)).toBe(true);

    }

    // First isolated historical FX supplier return. Actual receipt, valuation,
    // posting, independent approval, dispatch and credit HTTP transitions;
    // only master/source documents are fixture-created, never ledger proof.
    const fxBaselineOrganization=organizationId, fxBaselineFixture=fixture;
    for(const sharedExpense of [false,true]){
      // A deliberately isolated contract cannot be certified in a tenant
      // populated by the preceding tax/capitalization and manual GL cases.
      // Preserve all existing journals and use a separate disposable tenant.
      const key=historyKey+"-HISTORICAL-FX"+(sharedExpense?"-SHARED":"");
      const organizationId=key.toLowerCase();
      const base="/api/enterprise/"+organizationId;
      const {owner,settler,currencyCode}=fxBaselineFixture;
      const subscription=await prisma.organizationSubscription.findFirstOrThrow({where:{organizationId:fxBaselineOrganization,status:"ACTIVE"}});
      const enabledModules=await prisma.enterpriseModule.findMany({where:{organizationId:fxBaselineOrganization},select:{moduleCode:true,labelFr:true,labelEn:true,moduleCategory:true,isEnabled:true,isCore:true,requiresPlanLevel:true,sortOrder:true}});
      await prisma.organization.create({data:{id:organizationId,name:"Isolated historical FX acceptance",slug:organizationId,organizationType:"CLIENT",status:"ACTIVE",sector:"COMMERCE_RETAIL",sectorCode:"COMMERCE_RETAIL",timezone:"Africa/Kinshasa",createdByDtscUserId:owner.id}});
      await prisma.organizationMember.createMany({data:[{organizationId,userId:owner.id,role:"OWNER",status:"ACTIVE",joinedAt:new Date()},{organizationId,userId:settler.id,role:"ADMIN_ENTREPRISE",status:"ACTIVE",joinedAt:new Date()}]});
      await prisma.organizationSubscription.create({data:{organizationId,planId:subscription.planId,status:"ACTIVE",startedAt:new Date(Date.now()-86400000),expiresAt:new Date(Date.now()+86400000),createdByDtscUserId:owner.id,updatedByDtscUserId:owner.id}});
      await prisma.enterpriseModule.createMany({data:enabledModules.map(row=>({...row,organizationId}))});
      await prisma.enterpriseRetailConfiguration.create({data:{organizationId,createdByUserId:owner.id,settingsJson:{invoiceCheckoutEnabled:true,siteStaffIsolationEnabled:false}}});
      await prisma.enterpriseFinanceConfiguration.create({data:{organizationId,functionalCurrencyCode:currencyCode,inventoryValuationMethod:"WEIGHTED_AVERAGE",automaticPostingEnabled:true,createdByUserId:owner.id}});
      const setup=workflowTestLoader({"@/lib/prisma":{prisma},"@/lib/enterprise/workflows/domain-events":{enqueueWorkflowDomainEvent:async()=>{}}});
      const {ensureDefaultSystemAccountingBaselineTx}=setup("@/lib/enterprise/accounting/chart-template-application-service");
      await prisma.$transaction(tx=>ensureDefaultSystemAccountingBaselineTx(tx,organizationId,owner.id),{isolationLevel:"Serializable",timeout:30000});
      const now=new Date(),year=now.getUTCFullYear();
      const startDate=new Date(Date.UTC(year-1,11,31)),endDate=new Date(Date.UTC(year+1,0,2)-1);
      const fiscal=await prisma.enterpriseFiscalYear.create({data:{organizationId,code:"FX-ACCEPTANCE",startDate,endDate,status:"OPEN",createdByUserId:owner.id,openedAt:now}});
      await prisma.enterpriseFiscalPeriod.create({data:{organizationId,fiscalYearId:fiscal.id,code:"FX-OPEN",startDate,endDate,status:"OPEN",createdByUserId:owner.id}});
      const site=await prisma.enterpriseSite.create({data:{organizationId,code:"FX-SITE",name:"FX acceptance site",siteType:"STORE",timezone:"Africa/Kinshasa",createdByUserId:owner.id}});
      const warehouse=await prisma.enterpriseWarehouse.create({data:{organizationId,siteId:site.id,code:"FX-WH",name:"FX acceptance warehouse",createdByUserId:owner.id}});
      const unit=await prisma.enterpriseUnitOfMeasure.create({data:{organizationId,code:"UNIT",name:"Unit",decimalScale:0}});
      const fixture={owner,settler,currencyCode,site,warehouse,product:{unitOfMeasureId:unit.id}};
      const context={owner:await browser.newContext({baseURL:baseUrl}),settler:await browser.newContext({baseURL:baseUrl})};
      try {
      await Promise.all([signIn(context.owner,ownerEmail,ownerPassword,organizationId),signIn(context.settler,settlerEmail,cashierPassword,organizationId)]);
      expect(await prisma.enterpriseJournalEntry.count({where:{organizationId}})).toBe(0);
      const patchLot=async(ctx,data)=>{const res=await ctx.request.patch(base+"/inventory/lots",{data,headers:{origin:baseUrl,referer:baseUrl+"/enterprise-modules/INVENTORY_LOGISTICS"}});return {status:res.status(),body:await res.json().catch(()=>null)};};
      const fxCurrency=fixture.currencyCode==="CDF"?"USD":"CDF";
      const fxContextResponse=await context.owner.request.get(base+"/business-context");
      expect(fxContextResponse.status()).toBe(200);
      const fxDay=(await fxContextResponse.json()).businessDate;
      const fxCivil=new Date(fxDay+"T00:00:00.000Z");
      const fxRate=new Prisma.Decimal("2.5");
      // Choose the same rate at both original accounting dates. The fixture
      // is explicitly restricted to the disposable CI database above.
      const originalRate=await prisma.enterpriseExchangeRate.create({data:{organizationId,sourceCurrencyCode:fxCurrency,targetCurrencyCode:fixture.currencyCode,rate:fxRate,
        rateDate:new Date(Math.min(fxCivil.getTime(),Date.now())-1),source:key,status:"ACTIVE",createdByUserId:fixture.owner.id}});
      const label="Isolated FX supplier "+key;
      const fxSupplier=await prisma.enterpriseSupplier.create({data:{organizationId,legalName:label,displayName:label,normalizedName:label.toLowerCase(),status:"ACTIVE",createdByUserId:fixture.owner.id}});
      const fxParty=await prisma.enterpriseBusinessParty.create({data:{organizationId,partyType:"ORGANIZATION",legalName:label,displayName:label,normalizedName:label.toLowerCase(),code:key,status:"ACTIVE",createdByUserId:fixture.owner.id}});
      await prisma.enterpriseBusinessPartyRole.create({data:{organizationId,businessPartyId:fxParty.id,roleCode:"SUPPLIER",status:"ACTIVE",createdByUserId:fixture.owner.id}});
      await prisma.enterpriseSupplierPartyLink.create({data:{organizationId,supplierId:fxSupplier.id,businessPartyId:fxParty.id,createdByUserId:fixture.owner.id}});
      const product=await prisma.enterpriseCatalogItem.create({data:{organizationId,code:key,sku:key,name:"Isolated foreign acquisition",normalizedName:key.toLowerCase(),itemType:"PRODUCT",unitOfMeasureId:fixture.product.unitOfMeasureId,indicativeCost:7,currency:fxCurrency,taxable:false,trackInventory:true,createdByUserId:fixture.owner.id}});
      const stockItem=await prisma.enterpriseInventoryItem.create({data:{organizationId,catalogItemId:product.id,lotTracking:true,expiryTracking:true,createdByUserId:fixture.owner.id}});
      const purchase=await prisma.enterprisePurchase.create({data:{organizationId,reference:key,title:"Isolated FX receipt",status:"ORDERED",supplierId:fxSupplier.id,requestedByUserId:owner.id,buyerUserId:owner.id,currency:fxCurrency,subtotalAmount:70,totalAmount:70,orderedAt:new Date(),createdByUserId:owner.id,items:{create:{description:product.name,quantity:10,unit:"UNIT",unitPrice:7,lineSubtotal:70,taxAmount:0,lineTotal:70}}},include:{items:true}});
      await prisma.enterprisePurchaseItemCatalogLink.create({data:{organizationId,purchaseItemId:purchase.items[0].id,catalogItemId:product.id,unitOfMeasureId:unit.id,expectedItemType:"GOODS"}});
      const path=base+"/purchases/"+purchase.id;
      const received=await post(context.owner,path+"/receive",{revision:purchase.revision,receivedAt:new Date().toISOString(),warehouseId:fixture.warehouse.id,items:[{purchaseItemId:purchase.items[0].id,quantityReceived:10}],lotAllocations:[{purchaseItemId:purchase.items[0].id,batches:[{lotNumber:key,productionDate:null,expiryDate:allocationPayload.allocations[0].expiryDate,quantity:10}]}]});
      expect(received.status,JSON.stringify(received.body)).toBe(201);
      const origin=await prisma.enterpriseStockMovement.findFirstOrThrow({where:{organizationId,sourceEntityType:"EnterprisePurchaseReceipt",sourceEntityId:received.body.receipt.id},include:{stockLot:true}});
      const valuation=await post(context.owner,base+"/stock-movements/"+origin.id+"/value-receipt",{unitCost:"7",currencyCode:fxCurrency});
      expect(valuation.status,JSON.stringify(valuation.body)).toBe(200);
      const receiptEvent=await prisma.enterpriseInventoryAccountingEvent.findFirstOrThrow({where:{organizationId,stockMovementId:origin.id,eventType:"RECEIPT",status:"POSTED"}});
      const receiptJournal=await prisma.enterpriseJournalEntry.findUniqueOrThrow({where:{id:receiptEvent.journalEntryId},include:{lines:true}});
      expect(receiptJournal.totalDebit.eq(175)).toBe(true);
      const invoice=await prisma.enterpriseSupplierInvoice.create({data:{organizationId,number:key,supplierId:fxSupplier.id,businessPartyId:fxParty.id,purchaseId:purchase.id,purchaseReceiptId:received.body.receipt.id,status:"APPROVED",invoiceDate:fxCivil,currencyCode:fxCurrency,subtotal:70,taxTotal:0,grandTotal:70,outstandingAmount:70,approvedAt:new Date(),approvedByUserId:fixture.settler.id,createdByUserId:fixture.owner.id,
        items:{create:{catalogItemId:product.id,description:product.name,quantity:10,unitPrice:7,netAmount:70,taxAmount:0,totalAmount:70}},
        threeWayMatch:{create:{purchaseId:purchase.id,purchaseReceiptId:received.body.receipt.id,quantityVariance:0,priceVariance:0,taxVariance:0,currencyMatches:true,supplierMatches:true,withinTolerance:true,status:"MATCHED",checkedAt:new Date()}}}});
      await ensureStepUp(context.owner,ownerPassword);
      const posted=await post(context.owner,base+"/supplier-invoices/"+invoice.id+"/transition",{action:"POST",revision:invoice.revision});
      expect(posted.status,JSON.stringify(posted.body)).toBe(200);
      const billJournal=await prisma.enterpriseJournalEntry.findFirstOrThrow({where:{organizationId,sourceEntityType:"EnterpriseSupplierInvoice",sourceEntityId:invoice.id,postingEvent:"SUPPLIER_INVOICE_POSTED",status:"POSTED"},include:{lines:true}});
      expect(billJournal.totalDebit.eq(175)).toBe(true);
      expect(await prisma.enterpriseJournalEntry.count({where:{organizationId,status:"POSTED"}})).toBe(2);
      expect(receiptJournal.lines).toHaveLength(2);expect(billJournal.lines).toHaveLength(2);
      // Second scenario proves a pre-existing same-supplier expense debt,
      // not fabricated ledger rows. It must stay completely unchanged.
      let sharedInvoice=null,sharedJournal=null,sharedPayable=null;
      if(sharedExpense){
        sharedInvoice=await prisma.enterpriseSupplierInvoice.create({data:{organizationId,number:key+"-EXPENSE",supplierId:fxSupplier.id,businessPartyId:fxParty.id,
          status:"APPROVED",invoiceDate:fxCivil,currencyCode:fixture.currencyCode,subtotal:12,taxTotal:0,grandTotal:12,outstandingAmount:12,approvedAt:new Date(),approvedByUserId:settler.id,createdByUserId:owner.id,
          items:{create:{description:"Existing independent expense",quantity:1,unitPrice:12,netAmount:12,taxAmount:0,totalAmount:12}}},include:{items:true}});
        const expensePost=await post(context.owner,base+"/supplier-invoices/"+sharedInvoice.id+"/transition",{action:"POST",revision:sharedInvoice.revision});
        expect(expensePost.status,JSON.stringify(expensePost.body)).toBe(200);
        sharedJournal=await prisma.enterpriseJournalEntry.findFirstOrThrow({where:{organizationId,sourceEntityType:"EnterpriseSupplierInvoice",sourceEntityId:sharedInvoice.id,status:"POSTED"},include:{lines:true}});
        sharedPayable=await prisma.enterprisePayable.findUniqueOrThrow({where:{supplierInvoiceId:sharedInvoice.id}});
      }
      const isolate=await patchLot(context.owner,{id:origin.stockLotId,revision:origin.stockLot.revision,status:"QUARANTINED",qualityReason:"Defect isolated before FX supplier return"});
      expect(isolate.status,JSON.stringify(isolate.body)).toBe(200);
      // A different current rate must not reprice the receipt or the payable.
      const changedRate=await prisma.enterpriseExchangeRate.create({data:{organizationId,sourceCurrencyCode:fxCurrency,targetCurrencyCode:fixture.currencyCode,rate:3.5,rateDate:fxCivil,source:key+"-CHANGED",status:"ACTIVE",createdByUserId:fixture.owner.id}});
      const check=await context.owner.request.get(path+"?view=supplier-return-preflight&movementId="+encodeURIComponent(origin.id)+"&quantity=2");
      expect(check.status(),await check.text()).toBe(200);
      expect(await check.json()).toMatchObject({currencyCode:fxCurrency,unitCost:"7",totalCost:"14",creditTotal:"14",canSubmitRequest:true,
        historicalFx:{functionalCurrencyCode:fixture.currencyCode,rate:"2.5",functionalAmount:"35",basis:"ORIGINAL_ACQUISITION"}});
      if(!sharedExpense){const fxPage=await context.owner.newPage();
      try{
        for(const width of [320,1440]){
          await fxPage.setViewportSize({width,height:900});
          await fxPage.goto("/enterprise-modules/SUPPLIERS_PURCHASES?purchase="+encodeURIComponent(purchase.id)+"&returnMovement="+encodeURIComponent(origin.id));
          await fxPage.getByRole("button",{name:/^(Vérifier un retour fournisseur|Check supplier return)$/}).click();
          const form=fxPage.locator("[data-supplier-return-preflight]");
          await form.getByRole("textbox",{name:/Quantité à retourner|Quantity to return/}).fill("2");
          await form.getByRole("button",{name:/^(Vérifier|Check)$/}).click();
          const evidence=form.locator("[data-supplier-return-fx-basis]");
          await expect(evidence).toBeVisible();
          await expect(evidence.locator("[data-supplier-return-fx-rate]")).toHaveText(new RegExp("1 "+fxCurrency+" = 2[.,]5 "+fixture.currencyCode));
          await expect(evidence.locator("[data-supplier-return-fx-amount]")).toHaveText("35 "+fixture.currencyCode);
          expect(await fxPage.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
        }
      }finally{await fxPage.close();}}
      const submitted=await post(context.owner,path+"?action=submit-supplier-return",{movementId:origin.id,quantity:"2",reason:"Historical foreign acquisition return",approverUserId:fixture.settler.id,idempotencyKey:key});
      expect(submitted.status,JSON.stringify(submitted.body)).toBe(201);
      const id=submitted.body.request.id;
      const coordination=await context.settler.request.get(base+"/approvals/"+submitted.body.approvalId+"/coordination");
      expect(coordination.status()).toBe(200);
      const review=await coordination.json();
      expect(review.versions[0].snapshotJson.historicalFx).toMatchObject({functionalCurrencyCode:fixture.currencyCode,rate:"2.5",functionalAmount:"35",receiptJournalId:receiptJournal.id,invoiceJournalId:billJournal.id});
      const readTrace=async()=>{
        const response=await context.owner.request.get(path+"?view=receipt-lots&movementId="+encodeURIComponent(origin.id));
        expect(response.status()).toBe(200);return (await response.json()).items[0];
      };
      const expectedDisplay={functionalCurrencyCode:fixture.currencyCode,rate:"2.5",functionalAmount:"35",basis:"ORIGINAL_ACQUISITION"};
      expect((await readTrace()).supplierReturnRequest.historicalFx).toEqual(expectedDisplay);
      if(sharedExpense)expect(review.versions[0].snapshotJson.historicalFx.attributedExpenseJournals).toBe(JSON.stringify([sharedJournal.id]));
      if(!sharedExpense){const approvalPage=await context.settler.newPage();
      try{
        await approvalPage.setViewportSize({width:390,height:900});
        await approvalPage.goto("/enterprise-modules/VALIDATIONS?approval="+encodeURIComponent(submitted.body.approvalId));
        const evidence=approvalPage.locator("[data-supplier-return-fx-basis]");
        await expect(evidence).toBeVisible();
        await expect(evidence.locator("[data-supplier-return-fx-amount]")).toHaveText("35 "+fixture.currencyCode);
        expect(await approvalPage.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
      }finally{await approvalPage.close();}}
      const decision=await post(context.settler,base+"/approvals/"+submitted.body.approvalId+"/actions",{action:"APPROVE",revision:review.approval.revision,reviewedVersionId:review.versions[0].id});
      expect(decision.status,JSON.stringify(decision.body)).toBe(200);
      const approved=await prisma.enterpriseSupplierReturnRequest.findUniqueOrThrow({where:{id}});
      const shipment={requestId:id,revision:approved.revision,dispatchReference:key+"-SHIP"};
      const shipped=await post(context.owner,path+"?action=dispatch-supplier-return",shipment);
      expect(shipped.status,JSON.stringify(shipped.body)).toBe(200);
      const dispatched=await prisma.enterpriseSupplierReturnRequest.findUniqueOrThrow({where:{id}});
      const event=await prisma.enterpriseInventoryAccountingEvent.findUniqueOrThrow({where:{id:dispatched.dispatchAccountingEventId}});
      const journal=await prisma.enterpriseJournalEntry.findUniqueOrThrow({where:{id:event.journalEntryId},include:{lines:true}});
      expect(journal.totalDebit.eq(35)&&journal.totalCredit.eq(35)&&event.totalCost.eq(14)).toBe(true);
      expect(journal.lines.every(line=>line.exchangeRate.eq(fxRate)&&line.transactionAmount.eq(14))).toBe(true);
      const replay=await post(context.owner,path+"?action=dispatch-supplier-return",shipment);
      expect(replay.status,JSON.stringify(replay.body)).toBe(200);
      const layer=await prisma.enterpriseInventoryCostLayer.findFirstOrThrow({where:{organizationId,sourceMovementId:origin.id}});
      expect(layer.remainingQuantity.eq(8)).toBe(true);
      const pendingPayable=await prisma.enterprisePayable.findUniqueOrThrow({where:{supplierInvoiceId:invoice.id}});
      expect(pendingPayable.outstandingAmount.eq(70)).toBe(true);
      const financeProjection=async(reserved,available,pending)=>{
        for(const [endpoint,recordId] of [["payables",pendingPayable.id],["supplier-invoices",invoice.id]]){
          const response=await context.owner.request.get(base+"/"+endpoint+"?recordId="+encodeURIComponent(recordId));
          expect(response.status(),await response.text()).toBe(200);
          const payload=await response.json();
          expect(payload.items).toHaveLength(1);
          expect(payload.items[0]).toMatchObject({id:recordId,supplierReturnReservedAmount:reserved,
            supplierReturnAllocatableAmount:available,supplierReturn:{id,historicalFxPending:pending}});
        }
      };
      await financeProjection("70","0",true);
      if(sharedExpense){
        const forbiddenCredit=await post(context.owner,base+"/supplier-credit-notes",{invoiceId:sharedInvoice.id,creditDate:fxDay,reason:"Attempt competing expense credit during historical return",items:[{sourceInvoiceItemId:sharedInvoice.items[0].id,description:"Expense credit",quantity:"1",unitPrice:"12"}]});
        expect(forbiddenCredit.status,JSON.stringify(forbiddenCredit.body)).toBe(409);
        expect(forbiddenCredit.body.error).toBe("SUPPLIER_RETURN_FX_RECONCILIATION_PENDING");
        expect(await prisma.enterpriseSupplierCreditNote.count({where:{organizationId,supplierInvoiceId:sharedInvoice.id}})).toBe(0);
      }
      // Real PostgreSQL readers under a serializable transaction: both
      // allocation capacity and revaluation guards must refuse the pending
      // contract. These are additional assertions, not substitutes for HTTP.
      const {assertSupplierPaymentCapacityTx,assertNoPendingHistoricalFxRevaluationTx}=setup("@/lib/enterprise/accounting/supplier-return-credit-reconciliation");
      await expect(prisma.$transaction(tx=>assertSupplierPaymentCapacityTx(tx,organizationId,pendingPayable,new Prisma.Decimal(1)),{isolationLevel:"Serializable"}))
        .rejects.toMatchObject({code:"SUPPLIER_RETURN_PAYABLE_RESERVED",status:409});
      await expect(prisma.$transaction(tx=>assertNoPendingHistoricalFxRevaluationTx(tx,organizationId),{isolationLevel:"Serializable"}))
        .rejects.toMatchObject({code:"SUPPLIER_RETURN_FX_RECONCILIATION_PENDING",status:409});
      // A second real supplier invoice must not invalidate the exact
      // outstanding historical proof; a distinct supplier can still post.
      const draftExpense=async(supplierId,businessPartyId,suffix)=>prisma.enterpriseSupplierInvoice.create({data:{
        organizationId,number:key+suffix,supplierId,businessPartyId,status:"APPROVED",invoiceDate:fxCivil,
        currencyCode:fixture.currencyCode,subtotal:12,taxTotal:0,grandTotal:12,outstandingAmount:12,
        approvedAt:new Date(),approvedByUserId:settler.id,createdByUserId:owner.id,
        items:{create:{description:"Independent supplier invoice "+suffix,quantity:1,unitPrice:12,netAmount:12,taxAmount:0,totalAmount:12}},
      }});
      const intersecting=await draftExpense(fxSupplier.id,fxParty.id,"-BLOCKED");
      await ensureStepUp(context.owner,ownerPassword);
      const refused=await post(context.owner,base+"/supplier-invoices/"+intersecting.id+"/transition",{action:"POST",revision:intersecting.revision});
      expect(refused.status,JSON.stringify(refused.body)).toBe(409);
      expect(refused.body.error).toBe("SUPPLIER_RETURN_FX_RECONCILIATION_PENDING");
      expect((await prisma.enterpriseSupplierInvoice.findUniqueOrThrow({where:{id:intersecting.id}})).status).toBe("APPROVED");
      expect(await prisma.enterprisePayable.count({where:{organizationId,supplierInvoiceId:intersecting.id}})).toBe(0);
      expect(await prisma.enterpriseJournalEntry.count({where:{organizationId,sourceEntityType:"EnterpriseSupplierInvoice",sourceEntityId:intersecting.id}})).toBe(0);
      const independentLabel="Independent supplier "+key;
      const independentSupplier=await prisma.enterpriseSupplier.create({data:{organizationId,legalName:independentLabel,displayName:independentLabel,normalizedName:independentLabel.toLowerCase(),status:"ACTIVE",createdByUserId:owner.id}});
      const independentParty=await prisma.enterpriseBusinessParty.create({data:{organizationId,partyType:"ORGANIZATION",legalName:independentLabel,displayName:independentLabel,normalizedName:independentLabel.toLowerCase(),code:key+"-INDEPENDENT",status:"ACTIVE",createdByUserId:owner.id}});
      await prisma.enterpriseBusinessPartyRole.create({data:{organizationId,businessPartyId:independentParty.id,roleCode:"SUPPLIER",status:"ACTIVE",createdByUserId:owner.id}});
      await prisma.enterpriseSupplierPartyLink.create({data:{organizationId,supplierId:independentSupplier.id,businessPartyId:independentParty.id,createdByUserId:owner.id}});
      const independent=await draftExpense(independentSupplier.id,independentParty.id,"-ALLOWED");
      const allowed=await post(context.owner,base+"/supplier-invoices/"+independent.id+"/transition",{action:"POST",revision:independent.revision});
      expect(allowed.status,JSON.stringify(allowed.body)).toBe(200);
      const independentPayable=await prisma.enterprisePayable.findUniqueOrThrow({where:{supplierInvoiceId:independent.id}});
      expect(independentPayable.outstandingAmount.eq(12)).toBe(true);
      await prisma.$transaction(tx=>assertSupplierPaymentCapacityTx(tx,organizationId,independentPayable,new Prisma.Decimal(1)),{isolationLevel:"Serializable"});
      // Verify the read proof cannot accept a movement/invoice belonging to
      // the other authenticated organization, even with both memberships.
      const crossTenant=await context.owner.request.get("/api/enterprise/"+fxBaselineOrganization+"/purchases/"+purchase.id+"?view=supplier-return-preflight&movementId="+encodeURIComponent(origin.id)+"&quantity=2");
      expect([403,404]).toContain(crossTenant.status());
      const trace=await context.owner.request.get(path+"?view=receipt-lots&movementId="+encodeURIComponent(origin.id));
      expect(trace.status()).toBe(200);
      const creditDate=(await trace.json()).items[0].supplierReturnRequest.dispatchBusinessDate;
      const note=await post(context.owner,base+"/supplier-credit-notes",{invoiceId:invoice.id,supplierReturnId:id,supplierCreditReference:key+"-CREDIT",creditDate,reason:"Exact historical FX supplier credit",items:[{sourceInvoiceItemId:approved.supplierInvoiceItemId,description:product.name,quantity:"2",unitPrice:"7"}]});
      expect(note.status,JSON.stringify(note.body)).toBe(201);
      const notePath=base+"/supplier-credit-notes/"+note.body.creditNote.id;
      const sent=await post(context.owner,notePath+"/transition",{action:"SUBMIT",revision:note.body.creditNote.revision,approverUserId:fixture.settler.id});
      expect(sent.status,JSON.stringify(sent.body)).toBe(200);
      const checked=await post(context.settler,notePath+"/transition",{action:"APPROVE",revision:sent.body.creditNote.revision});
      expect(checked.status,JSON.stringify(checked.body)).toBe(200);
      await ensureStepUp(context.owner,ownerPassword);
      const credited=await post(context.owner,notePath+"/post",{revision:checked.body.creditNote.revision});
      expect(credited.status,JSON.stringify(credited.body)).toBe(200);
      const complete=await prisma.enterpriseSupplierReturnRequest.findUniqueOrThrow({where:{id}});
      expect(complete.status).toBe("RECONCILED");
      expect((await readTrace()).supplierReturnHistory.find(row=>row.id===id).historicalFx).toEqual(expectedDisplay);
      const creditJournal=await prisma.enterpriseJournalEntry.findUniqueOrThrow({where:{id:complete.creditJournalEntryId},include:{lines:true}});
      expect(creditJournal.totalDebit.eq(35)&&creditJournal.totalCredit.eq(35)&&creditJournal.lines.every(line=>line.exchangeRate.eq(fxRate)&&line.transactionAmount.eq(14))).toBe(true);
      const settledPayable=await prisma.enterprisePayable.findUniqueOrThrow({where:{supplierInvoiceId:invoice.id}});
      expect(settledPayable.outstandingAmount.eq(56)).toBe(true);
      await financeProjection("0","56",false);
      if(sharedExpense){
        expect(await prisma.enterprisePayable.findUniqueOrThrow({where:{id:sharedPayable.id}})).toEqual(sharedPayable);
        expect(await prisma.enterpriseJournalEntry.findUniqueOrThrow({where:{id:sharedJournal.id},include:{lines:true}})).toEqual(sharedJournal);
        const allowedCredit=await post(context.owner,base+"/supplier-credit-notes",{invoiceId:sharedInvoice.id,creditDate:fxDay,reason:"Expense credit after historical reconciliation",items:[{sourceInvoiceItemId:sharedInvoice.items[0].id,description:"Expense credit",quantity:"1",unitPrice:"12"}]});
        expect(allowedCredit.status,JSON.stringify(allowedCredit.body)).toBe(201);
      }
      await prisma.$transaction(tx=>assertSupplierPaymentCapacityTx(tx,organizationId,settledPayable,new Prisma.Decimal(56)),{isolationLevel:"Serializable"});
      await prisma.$transaction(tx=>assertNoPendingHistoricalFxRevaluationTx(tx,organizationId),{isolationLevel:"Serializable"});
      // The former competing invoice is now postable; the reservation
      // must not linger after successful reconciliation.
      const unblocked=await post(context.owner,base+"/supplier-invoices/"+intersecting.id+"/transition",{action:"POST",revision:intersecting.revision});
      expect(unblocked.status,JSON.stringify(unblocked.body)).toBe(200);
      expect((await prisma.enterprisePayable.findUniqueOrThrow({where:{supplierInvoiceId:intersecting.id}})).outstandingAmount.eq(12)).toBe(true);
      expect(await prisma.enterpriseStockMovement.count({where:{organizationId,inventoryItemId:stockItem.id}})).toBe(2);
      expect(await prisma.enterprisePayableAllocation.count({where:{organizationId,sourceType:"SUPPLIER_CREDIT_NOTE",sourceId:note.body.creditNote.id}})).toBe(1);
      const snapshots=await prisma.enterpriseExchangeRateSnapshot.findMany({where:{organizationId,sourceEntityId:{in:[id,event.id,note.body.creditNote.id]}}});
      expect(snapshots).toHaveLength(3);
      expect(snapshots.every(row=>row.rate.eq(fxRate)&&row.source==="SUPPLIER_RETURN_HISTORICAL:"+receiptJournal.id+":"+billJournal.id)).toBe(true);
      // Restore only disposable test rate rows, leaving immutable snapshots.
      await prisma.enterpriseExchangeRate.deleteMany({where:{organizationId,id:{in:[originalRate.id,changedRate.id]}}});
      console.log("#1212 historical FX: same-day real receipt, dispatch 14 / 35, credit 14 / 35, quantity 8 and payable 56; sharedExpense="+sharedExpense);
      }finally{await Promise.all([context.owner.close(),context.settler.close()]);}
    }

    // Three equal-cost lots of one unit: independent 3-decimal rounding
    // used to leave 2.001 in the cost pool after a real loss of one unit.
    const fractionalSku=historyKey+"-CUMP-RESIDUAL";
    const fractionalProduct=await prisma.enterpriseCatalogItem.create({data:{organizationId,code:fractionalSku,sku:fractionalSku,name:"E2E CUMP residual "+historyKey,normalizedName:fractionalSku.toLowerCase(),itemType:"PRODUCT",unitOfMeasureId:fixture.product.unitOfMeasureId,indicativeSalePrice:20,indicativeCost:7,currency:fixture.currencyCode,taxable:false,trackInventory:true,createdByUserId:fixture.owner.id}});
    const fractionalItem=await prisma.enterpriseInventoryItem.create({data:{organizationId,catalogItemId:fractionalProduct.id,lotTracking:true,expiryTracking:true,createdByUserId:fixture.owner.id}});
    const fractionalPurchase=await orderForPurchase(fractionalProduct,3,"RESIDUAL",supplier.id);
    const fractionalReceipt=await post(context.owner,base+"/purchases/"+fractionalPurchase.id+"/receive",{revision:fractionalPurchase.revision,receivedAt:new Date().toISOString(),warehouseId:fixture.warehouse.id,items:[{purchaseItemId:fractionalPurchase.items[0].id,quantityReceived:3}],lotAllocations:[{purchaseItemId:fractionalPurchase.items[0].id,batches:["A","B","C"].map(suffix=>({lotNumber:fractionalSku+"-"+suffix,productionDate:null,expiryDate:allocationPayload.allocations[0].expiryDate,quantity:1}))}]});
    expect(fractionalReceipt.status,JSON.stringify(fractionalReceipt.body)).toBe(201);
    const fractionalMovements=await prisma.enterpriseStockMovement.findMany({where:{organizationId,sourceEntityType:"EnterprisePurchaseReceipt",sourceEntityId:fractionalReceipt.body.receipt.id},include:{stockLot:true}});
    expect(fractionalMovements).toHaveLength(3);
    for(const movement of fractionalMovements){
      const valued=await post(context.owner,base+"/stock-movements/"+movement.id+"/value-receipt",{unitCost:"7",currencyCode:fixture.currencyCode});
      expect(valued.status,JSON.stringify(valued.body)).toBe(200);
    }
    const fractionalLot=fractionalMovements[0].stockLot;
    const fractionalIsolation=await patchLot(context.owner,{id:fractionalLot.id,revision:fractionalLot.revision,status:"QUARANTINED",qualityReason:"Isolate one defective unit before CUMP precision test"});
    expect(fractionalIsolation.status,JSON.stringify(fractionalIsolation.body)).toBe(200);
    const fractionalLoss=await post(context.owner,base+"/stock-adjustments",{inventoryItemId:fractionalItem.id,warehouseId:fixture.warehouse.id,stockLotId:fractionalLot.id,adjustmentType:"OUT",lossReason:"DAMAGE",quantity:1,reason:"Approved destruction of one unit in three-layer pool",approverUserId:fixture.settler.id,idempotencyKey:fractionalSku+"-loss"});
    expect(fractionalLoss.status,JSON.stringify(fractionalLoss.body)).toBe(201);
    const fractionalApprove=await post(context.settler,base+"/stock-adjustments/"+fractionalLoss.body.adjustment.id+"/decision",{decision:"APPROVE",revision:fractionalLoss.body.adjustment.revision});
    expect(fractionalApprove.status,JSON.stringify(fractionalApprove.body)).toBe(200);
    const fractionalLayers=await prisma.enterpriseInventoryCostLayer.findMany({where:{organizationId,inventoryItemId:fractionalItem.id},orderBy:{id:"asc"}});
    expect(fractionalLayers.map(row=>row.remainingQuantity.toFixed())).toEqual(["0.666667","0.666667","0.666666"]);
    const fractionalBalances=await prisma.enterpriseInventoryBalance.findMany({where:{organizationId,inventoryItemId:fractionalItem.id}});
    expect(fractionalBalances.reduce((sum,row)=>sum.plus(row.quantityOnHand),new Prisma.Decimal(0)).equals(2)).toBe(true);
    expect(fractionalLayers.reduce((sum,row)=>sum.plus(row.remainingQuantity),new Prisma.Decimal(0)).equals(2)).toBe(true);
    expect(fractionalLayers.reduce((sum,row)=>sum.plus(row.remainingQuantity.times(row.unitCost)),new Prisma.Decimal(0)).equals(14)).toBe(true);
    const fractionalOut=await prisma.enterpriseStockMovement.findFirstOrThrow({where:{organizationId,sourceEntityType:"EnterpriseStockAdjustment",sourceEntityId:fractionalLoss.body.adjustment.id,movementType:"LOT_WRITE_OFF"}});
    const fractionalEvent=await prisma.enterpriseInventoryAccountingEvent.findFirstOrThrow({where:{organizationId,stockMovementId:fractionalOut.id,eventType:"LOSS",status:"POSTED"}});
    expect(fractionalEvent.totalCost.equals(7)).toBe(true);

    // End-to-end valued transfer: a proven mixed CUMP pool (16 units / 112)
    // dispatches four units at 7 into a pristine destination. No purchase,
    // sale or new price is used. Historical snapshots must include transit
    // even AFTER the receipt has completed.
    const valuedTransferLot=mixedReceipts[1].movement.stockLotId;
    const valuedTransfer=await post(context.owner,transferPath,{sourceWarehouseId:fixture.warehouse.id,destinationWarehouseId:spareWarehouse.id,approverUserId:fixture.settler.id,lines:[{inventoryItemId:mixedItem.id,stockLotId:valuedTransferLot,quantity:4}]});
    expect(valuedTransfer.status,JSON.stringify(valuedTransfer.body)).toBe(201);
    const vtid=valuedTransfer.body.transfer.id,vtline=valuedTransfer.body.transfer.lines[0].id;
    const vtdispatch=await post(context.settler,transferPath+"/"+vtid+"/decision",{decision:"APPROVE",revision:valuedTransfer.body.transfer.revision});
    expect(vtdispatch.status,JSON.stringify(vtdispatch.body)).toBe(200);
    expect(vtdispatch.body.transfer.status).toBe("IN_TRANSIT");
    const transitProof=await prisma.enterpriseInventoryTransferValuation.findFirstOrThrow({where:{organizationId,transferLineId:vtline},include:{allocations:true,dispatchMovement:true,dispatchJournalEntry:{include:{lines:true}}}});
    expect(transitProof.status).toBe("IN_TRANSIT");
    expect(transitProof.quantity.equals(4)&&transitProof.unitCost.equals(7)&&transitProof.totalCost.equals(28)).toBe(true);
    expect(transitProof.sourceQuantityAfter.equals(12)&&transitProof.sourceValueAfter.equals(84)).toBe(true);
    expect(transitProof.allocations.map(x=>x.transferredQuantity.toFixed())).toEqual(["2","2"]);
    const transitEntry=transitProof.dispatchJournalEntry;
    expect(transitEntry.postingEvent).toBe("INVENTORY_TRANSFER_DISPATCHED");
    expect(transitEntry.lines).toHaveLength(2);
    expect(transitEntry.lines.find(x=>x.debit.equals(28))?.siteId).toBeNull();
    expect(transitEntry.lines.find(x=>x.credit.equals(28))?.siteId).toBe(fixture.site.id);
    expect(new Set(transitEntry.lines.map(x=>x.ledgerAccountId)).size).toBe(1);
    expect(await prisma.enterpriseInventoryCostLayer.count({where:{organizationId,inventoryItemId:mixedItem.id,warehouseId:spareWarehouse.id}})).toBe(0);
    const transitCutoff=recognized(transitProof.createdAt,transitProof.dispatchedAt,transitProof.dispatchMovement.createdAt,transitProof.dispatchMovement.occurredAt,transitEntry.accountingDate,transitEntry.postedAt);
    const checkTransferReport=async(cutoff,received)=>{
      const report=await post(context.owner,base+"/financial-statements",{statementType:"INVENTORY_VALUATION",periodStart:new Date(firstCutoff.getTime()-86400000).toISOString(),periodEnd:cutoff.toISOString(),currencyCode:fixture.currencyCode,publish:false});
      expect(report.status,JSON.stringify(report.body)).toBe(201);
      const rows=report.body.snapshot.filter(row=>row.inventoryItemId===mixedItem.id);
      const sourceRow=rows.find(row=>row.warehouseId===fixture.warehouse.id);
      const transferRow=rows.find(row=>received?row.warehouseId===spareWarehouse.id:row.warehouseId===null);
      expect(sourceRow?.valuationBasis).toBe("VERIFIED_HISTORY");
      expect(transferRow?.valuationBasis).toBe("VERIFIED_HISTORY");
      expect(new Prisma.Decimal(sourceRow.quantity).equals(12)&&new Prisma.Decimal(sourceRow.value).equals(84)).toBe(true);
      expect(new Prisma.Decimal(transferRow.quantity).equals(4)&&new Prisma.Decimal(transferRow.value).equals(28)).toBe(true);
      expect(rows.reduce((sum,row)=>sum.plus(row.value),new Prisma.Decimal(0)).equals(112)).toBe(true);
      if(received)expect(rows.some(row=>row.warehouseId===null)).toBe(false);
      else expect(transferRow.warehouseName).toContain("Stock en transit");
    };
    await checkTransferReport(transitCutoff,false);
    const vtreceive=await post(context.owner,transferPath+"/"+vtid+"/receive",{revision:vtdispatch.body.transfer.revision,comment:"Receive original valued CUMP stock"});
    expect(vtreceive.status,JSON.stringify(vtreceive.body)).toBe(200);
    expect(vtreceive.body.transfer.status).toBe("COMPLETED");
    const receivedProof=await prisma.enterpriseInventoryTransferValuation.findUniqueOrThrow({where:{id:transitProof.id},include:{receiptMovement:true,destinationCostLayer:true,receiptJournalEntry:{include:{lines:true}}}});
    expect(receivedProof.status).toBe("RECEIVED");
    expect(receivedProof.destinationQuantityAfter.equals(4)&&receivedProof.destinationValueAfter.equals(28)).toBe(true);
    const destLayer=receivedProof.destinationCostLayer,receiveEntry=receivedProof.receiptJournalEntry;
    expect(destLayer.quantity.equals(4)&&destLayer.remainingQuantity.equals(4)&&destLayer.unitCost.equals(7)&&destLayer.totalCost.equals(28)).toBe(true);
    expect(receiveEntry.postingEvent).toBe("INVENTORY_TRANSFER_RECEIVED");
    expect(receiveEntry.lines.find(x=>x.credit.equals(28))?.siteId).toBeNull();
    expect(receiveEntry.lines.find(x=>x.debit.equals(28))?.siteId).toBe(fixture.site.id);
    const receivingCutoff=recognized(receivedProof.receivedAt,receivedProof.receiptMovement.createdAt,receivedProof.receiptMovement.occurredAt,destLayer.createdAt,destLayer.effectiveAt,receiveEntry.accountingDate,receiveEntry.postedAt);
    expect(transitEntry.postedAt.getTime()).toBeLessThan(receiveEntry.postedAt.getTime());
    // Transit was checked before receipt. If both are recognized at the same
    // inclusive instant, a new historical report must now include receipt.
    for(const [cutoff,received] of historicalCheckpoints([[transitCutoff,false],[receivingCutoff,true]])){
      await checkTransferReport(cutoff,received);
    }
    const replayValued=await post(context.owner,transferPath+"/"+vtid+"/receive",{revision:vtdispatch.body.transfer.revision,comment:"Replay must not apply"});
    expect(replayValued.status).toBe(409);
    expect(await prisma.enterpriseInventoryTransferValuation.count({where:{organizationId,transferLineId:vtline}})).toBe(1);
    expect(await prisma.enterpriseInventoryCostLayer.count({where:{organizationId,inventoryItemId:mixedItem.id,warehouseId:spareWarehouse.id}})).toBe(1);
    expect(await prisma.enterpriseJournalEntry.count({where:{organizationId,sourceEntityType:"EnterpriseInventoryTransferValuation",sourceEntityId:transitProof.id}})).toBe(2);



  } finally {
    if (originalSettings !== undefined) await prisma.enterpriseRetailConfiguration.update({
      where: { organizationId }, data: { settingsJson: originalSettings === null ? Prisma.DbNull : originalSettings,
        revision: { increment: 1 } },
    });
    await Promise.all(Object.values(context).map((browserContext) => browserContext.close()));
    await prisma.$disconnect();
  }
});
