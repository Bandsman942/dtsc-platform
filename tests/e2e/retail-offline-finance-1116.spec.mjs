import { expect, test } from "./support/test.mjs";
import { Prisma, PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const baseUrl = process.env.E2E_BASE_URL || "http://127.0.0.1:3000";
const organizationId = process.env.E2E_ORGANIZATION_ID || "e2e-erp-professional-org";
const cashierEmail = process.env.E2E_USER_EMAIL || "erp-user@example.test";
const cashierPassword = process.env.E2E_USER_PASSWORD || "E2eUser2026!";

async function post(context, path, data) {
  const response = await context.request.post(path, {
    data, headers: { origin: baseUrl, referer: `${baseUrl}/enterprise-modules/RETAIL_POS` },
  });
  return { status: response.status(), body: await response.json().catch(() => null) };
}

test("offline Finance replay produces one DRAFT, no payment, posting or stock consumption #1116", async ({ browser }) => {
  if (process.env.CI !== "true" || !/\/dtsc_shop2_behavioral(?:\?|$)/.test(process.env.DATABASE_URL || "")) {
    throw new Error("RETAIL_1116_E2E_REQUIRES_EPHEMERAL_CI_DATABASE");
  }
  const context = await browser.newContext({ baseURL: baseUrl });
  let initialSettings;
  try {
    const [site, warehouse, item, config, finance] = await Promise.all([
      prisma.enterpriseSite.findFirstOrThrow({ where: { organizationId, code: "SHOP2-E2E-SITE-FINANCE" } }),
      prisma.enterpriseWarehouse.findFirstOrThrow({ where: { organizationId, code: "SHOP2-E2E-WH-FINANCE" } }),
      prisma.enterpriseCatalogItem.findFirstOrThrow({ where: { organizationId, code: "SHOP2-E2E-FINANCE-SKU" } }),
      prisma.enterpriseRetailConfiguration.findUniqueOrThrow({ where: { organizationId } }),
      prisma.enterpriseFinanceConfiguration.findUniqueOrThrow({ where: { organizationId } }),
    ]);
    initialSettings = config.settingsJson;
    await prisma.enterpriseRetailConfiguration.update({
      where: { organizationId },
      data: {
        settingsJson: { ...(initialSettings && typeof initialSettings === "object" && !Array.isArray(initialSettings) ? initialSettings : {}), invoiceCheckoutEnabled: true },
        revision: { increment: 1 },
      },
    });

    const signIn = await post(context, `${baseUrl}/api/auth/sign-in`, {
      email: cashierEmail, password: cashierPassword, organizationId, next: "/enterprise-modules/RETAIL_POS",
    });
    expect(signIn.status, JSON.stringify(signIn.body)).toBe(200);

    const base = `${baseUrl}/api/enterprise/${organizationId}/retail`;
    const snapshot = await post(context, `${base}/offline/snapshot`, {
      siteId: site.id, warehouseId: warehouse.id,
      currencyCode: finance.functionalCurrencyCode, maxItems: 500,
    });
    expect(snapshot.status, JSON.stringify(snapshot.body)).toBe(201);
    expect(snapshot.body?.policy?.draftOnly).toBe(true);
    expect(snapshot.body?.policy?.saleEnabled).toBe(true);
    expect(snapshot.body?.policy?.allowedTenderTypes).toEqual([]);
    const product = snapshot.body?.catalog?.items?.find((row) => row.catalogItemId === item.id);
    expect(product, "The Finance fixture product must be present in the offline snapshot").toBeTruthy();
    expect(product.offlineEligible, "Fixture must support a lot-free Finance draft").toBe(true);

    const inventory = await prisma.enterpriseInventoryItem.findFirstOrThrow({
      where: { organizationId, catalogItemId: item.id }, select: { id: true },
    });
    const before = {
      invoices: await prisma.enterpriseSalesInvoice.count({ where: { organizationId } }),
      payments: await prisma.enterprisePayment.count({ where: { organizationId } }),
      journals: await prisma.enterpriseJournalEntry.count({ where: { organizationId } }),
      stock: await prisma.enterpriseInventoryBalance.findFirstOrThrow({
        where: { organizationId, warehouseId: warehouse.id, inventoryItemId: inventory.id, stockLotId: null },
      }),
    };

    const operationUuid = crypto.randomUUID();
    const syncBody = {
      operationUuid, snapshotVersion: snapshot.body.version, siteId: site.id, warehouseId: warehouse.id,
      payload: {
        mode: "INVOICE_DRAFT", siteId: site.id, warehouseId: warehouse.id,
        soldAt: new Date().toISOString(), currencyCode: finance.functionalCurrencyCode,
        customerBusinessPartyId: null, tenders: [],
        lines: [{
          catalogItemId: item.id, quantity: 1,
          unitPrice: Number(product.serviceUnitPrice),
          discountAmount: Number(product.serviceUnitDiscountAmount || 0),
          taxAmount: Number(product.unitTaxAmount || 0),
        }],
      },
    };
    const created = await post(context, `${base}/offline/sync`, syncBody);
    expect(created.status, JSON.stringify(created.body)).toBe(200);
    expect(created.body?.operation?.status).toBe("SYNCED");
    expect(created.body?.operation?.serverEntityType).toBe("EnterpriseSalesInvoice");
    const invoiceId = created.body?.invoice?.id;
    expect(invoiceId).toBeTruthy();
    expect((await prisma.enterpriseSalesInvoice.findUniqueOrThrow({ where: { id: invoiceId } })).status).toBe("DRAFT");
    expect(await prisma.enterpriseSalesInvoice.count({ where: { organizationId } })).toBe(before.invoices + 1);

    const retried = await post(context, `${base}/offline/sync`, syncBody);
    expect(retried.status, JSON.stringify(retried.body)).toBe(200);
    expect(retried.body?.operation?.serverEntityId).toBe(invoiceId);
    expect(await prisma.enterpriseSalesInvoice.count({ where: { organizationId } })).toBe(before.invoices + 1);

    const modified = await post(context, `${base}/offline/sync`, {
      ...syncBody, payload: { ...syncBody.payload, lines: [{ ...syncBody.payload.lines[0], quantity: 2 }] },
    });
    expect(modified.status).toBe(409);
    expect(await prisma.enterpriseSalesInvoice.count({ where: { organizationId } })).toBe(before.invoices + 1);

    const tender = await post(context, `${base}/offline/sync`, {
      ...syncBody, operationUuid: crypto.randomUUID(),
      payload: { ...syncBody.payload, tenders: [{ methodType: "CASH", amount: 20 }] },
    });
    expect(tender.status, JSON.stringify(tender.body)).toBe(422);
    expect(tender.body?.operation?.status).toBe("REJECTED");

    expect(await prisma.enterprisePayment.count({ where: { organizationId } })).toBe(before.payments);
    expect(await prisma.enterpriseJournalEntry.count({ where: { organizationId } })).toBe(before.journals);
    const afterStock = await prisma.enterpriseInventoryBalance.findUniqueOrThrow({ where: { id: before.stock.id } });
    expect(new Prisma.Decimal(afterStock.quantityOnHand).eq(before.stock.quantityOnHand)).toBe(true);

    // #1228 — real offline snapshot and converted replay, not only a mock.
    const stockUnit = await prisma.enterpriseUnitOfMeasure.findUniqueOrThrow({where:{id:item.unitOfMeasureId}});
    const pack = await prisma.enterpriseUnitOfMeasure.create({data:{organizationId,code:"OFFLINE-BOX-"+Date.now(),name:"Offline package",decimalScale:0,createdByUserId:item.createdByUserId}});
    const definition={organizationId,catalogItemId:item.id,sourceUnitId:pack.id,targetUnitId:stockUnit.id,sourceCode:pack.code,targetCode:stockUnit.code,sourceScale:0,targetScale:stockUnit.decimalScale,createdByUserId:item.createdByUserId};
    const v1=await prisma.enterpriseCatalogUnitConversion.create({data:{...definition,version:1,factor:"2"}});
    const packagedSnapshot=await post(context,`${base}/offline/snapshot`,{siteId:site.id,warehouseId:warehouse.id,currencyCode:finance.functionalCurrencyCode,maxItems:500});
    expect(packagedSnapshot.status,JSON.stringify(packagedSnapshot.body)).toBe(201);
    const packagedItem=packagedSnapshot.body.catalog.items.find(row=>row.catalogItemId===item.id);
    expect(packagedItem.unitConversions).toEqual(expect.arrayContaining([expect.objectContaining({sourceUnitId:pack.id,version:1,factor:"2"})]));
    expect(Number(packagedItem.quantityAvailable)).toBeGreaterThanOrEqual(2);
    const storedSnapshot=await prisma.enterpriseRetailOfflineSnapshot.findFirstOrThrow({where:{organizationId,version:packagedSnapshot.body.version}});
    expect(storedSnapshot.unitConversionsJson[item.id]).toEqual(expect.arrayContaining([expect.objectContaining({sourceUnitId:pack.id,version:1,factor:"2"})]));
    const mul2=value=>Number(new Prisma.Decimal(value||0).times(2).toDecimalPlaces(6));
    const converted={...syncBody,operationUuid:crypto.randomUUID(),snapshotVersion:packagedSnapshot.body.version,payload:{...syncBody.payload,soldAt:new Date().toISOString(),lines:[{catalogItemId:item.id,quantity:1,commercialUnitId:pack.id,conversionVersion:1,physicalQuantity:2,unitPrice:Number(packagedItem.serviceUnitPrice),discountAmount:mul2(packagedItem.serviceUnitDiscountAmount),taxAmount:mul2(packagedItem.unitTaxAmount)}]}};
    const tampered=await post(context,`${base}/offline/sync`,{...converted,operationUuid:crypto.randomUUID(),payload:{...converted.payload,lines:[{...converted.payload.lines[0],physicalQuantity:3}]}});
    expect(tampered.status,JSON.stringify(tampered.body)).toBe(409);
    expect(tampered.body.operation.conflictCode).toBe("OFFLINE_CONVERSION_CHANGED");
    const unknown=await post(context,`${base}/offline/sync`,{...converted,operationUuid:crypto.randomUUID(),payload:{...converted.payload,lines:[{...converted.payload.lines[0],commercialUnitId:"not-in-snapshot"}]}});
    expect(unknown.status,JSON.stringify(unknown.body)).toBe(409);
    expect(unknown.body.operation.conflictCode).toBe("OFFLINE_CONVERSION_NOT_IN_SNAPSHOT");
    const packaged=await post(context,`${base}/offline/sync`,converted);
    expect(packaged.status,JSON.stringify(packaged.body)).toBe(200);
    const packagedId=packaged.body.invoice.id;
    const checkout=await prisma.enterpriseRetailInvoiceCheckout.findFirstOrThrow({where:{organizationId,salesInvoiceId:packagedId},include:{lines:{include:{invoiceItem:true}}}});
    expect(checkout.lines).toHaveLength(1);
    expect(checkout.lines[0].invoiceItem.quantity.eq(2)).toBe(true);
    expect(checkout.lines[0].unitConversionJson).toMatchObject({conversionId:v1.id,sourceQuantity:"1",stockQuantity:"2",factor:"2"});
    await prisma.enterpriseCatalogUnitConversion.create({data:{...definition,version:2,factor:"3"}});
    const stale=await post(context,`${base}/offline/sync`,{...converted,operationUuid:crypto.randomUUID()});
    expect(stale.status,JSON.stringify(stale.body)).toBe(409);
    expect(stale.body.operation.conflictCode).toBe("CATALOG_CONVERSION_REVISION_CONFLICT");
    const exactReplay=await post(context,`${base}/offline/sync`,converted);
    expect(exactReplay.status,JSON.stringify(exactReplay.body)).toBe(200);
    expect(exactReplay.body.operation.serverEntityId).toBe(packagedId);
    expect(await prisma.enterpriseSalesInvoice.count({where:{organizationId}})).toBe(before.invoices+2);
    expect(await prisma.enterprisePayment.count({where:{organizationId}})).toBe(before.payments);
    expect(await prisma.enterpriseJournalEntry.count({where:{organizationId}})).toBe(before.journals);
    expect((await prisma.enterpriseInventoryBalance.findUniqueOrThrow({where:{id:before.stock.id}})).quantityOnHand.eq(before.stock.quantityOnHand)).toBe(true);
  } finally {
    if (initialSettings !== undefined) {
      await prisma.enterpriseRetailConfiguration.update({
        where: { organizationId }, data: {
          settingsJson: initialSettings === null ? Prisma.DbNull : initialSettings,
          revision: { increment: 1 },
        },
      });
    }
    await context.close();
    await prisma.$disconnect();
  }
});
