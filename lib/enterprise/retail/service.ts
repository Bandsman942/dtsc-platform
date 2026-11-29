import { assertNoPendingCashHandoverTx } from "@/lib/enterprise/accounting/cash-handover-service";
import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { ensureMobileMoneyTransactionLedgerMappingTx } from "@/lib/enterprise/accounting/mobile-money-ledger-provisioning";
import { createAccountingApprovalAssignment, decideAccountingApproval, requireAccountingApprovalDecision } from "@/lib/enterprise/accounting/accounting-approval-service";
import { postBusinessEventTx } from "@/lib/enterprise/accounting/posting-service";
import { money, publishFinanceEvent, sumDecimals } from "@/lib/enterprise/accounting/helpers";
import { publishEnterpriseEvent } from "@/lib/enterprise/crm-sales/helpers";
import { applyStockMovementTx } from "@/lib/enterprise/inventory/service";
import { requireInventoryQuantity } from "@/lib/enterprise/inventory/quantity-policy";
import { finalizeRetailSaleAccountingTx, finalizeRetailSaleReversalAccountingTx } from "@/lib/enterprise/retail/accounting";
import { RETAIL_PROFILE_CODE, RETAIL_SECTOR_CODE } from "@/lib/enterprise/retail/constants";
import { EnterpriseRetailError } from "@/lib/enterprise/retail/errors";
import { assertRetailLotPolicyTx } from "@/lib/enterprise/retail/inventory-policy";
import { requireRetailSiteCapability, retailFinanceReadSiteScope, retailStaffIsolationIsEnabled } from "@/lib/enterprise/retail/site-access";
import {
  applyRetailRelationshipBenefitEffectsTx,
  reverseRetailRelationshipBenefitEffectsTx,
  type RetailRelationshipBenefitEffect,
  type RetailRelationshipCashbackEffect,
  type RetailRelationshipLoyaltyEffect,
} from "@/lib/enterprise/relationship-benefits/retail-adapter";
import { applyRetailRelationshipLoyaltyTx, reverseRetailRelationshipLoyaltyTx } from "@/lib/enterprise/relationship-benefits/retail-loyalty";
import { applyRetailRelationshipCashbackTx, reverseRetailRelationshipCashbackTx } from "@/lib/enterprise/relationship-benefits/retail-cashback";
import { changeRelationalStoreCreditTx } from "@/lib/enterprise/retail/relationship-store-credit";
import { resolveMobileMoneyFloatAccountTx } from "@/lib/enterprise/retail/mobile-money-multicurrency-service";
import { assertMobileMoneyOperationAccess } from "@/lib/enterprise/retail/mobile-money-wallet-configuration-access";
import { resolveTelcoFloatAccountTx } from "@/lib/enterprise/retail/telco-multicurrency-service";
import type { mobileMoneyCreateSchema, retailDailyCloseCreateSchema, retailDailyCloseDecisionSchema, retailProviderUpsertSchema, retailSaleCreateSchema, retailSaleReverseSchema, telcoTopupCreateSchema } from "@/lib/enterprise/retail/schemas";
import { finalizeMobileMoneyReversalAccountingTx } from "@/lib/enterprise/retail/mobile-money-accounting";
import { prisma } from "@/lib/prisma";
import type { z } from "zod";

type RetailSaleInput = z.infer<typeof retailSaleCreateSchema>;
type RetailSaleReverseInput = z.infer<typeof retailSaleReverseSchema>;
type MobileMoneyInput = z.infer<typeof mobileMoneyCreateSchema>;
type TelcoTopupInput = z.infer<typeof telcoTopupCreateSchema>;
type RetailCloseInput = z.infer<typeof retailDailyCloseCreateSchema>;
type RetailCloseDecisionInput = z.infer<typeof retailDailyCloseDecisionSchema>;
type RetailProviderInput = z.infer<typeof retailProviderUpsertSchema>;

function retailReference(prefix: string) {
  return `${prefix}-${Date.now().toString(36).toUpperCase()}-${randomUUID().slice(0, 6).toUpperCase()}`;
}

function decimal(value: Prisma.Decimal.Value) {
  return new Prisma.Decimal(value);
}

function phoneForList(value: string) {
  if (value.length <= 6) return value;
  return `${value.slice(0, 3)}••••${value.slice(-3)}`;
}

async function assertRetailOrganization(tx: Prisma.TransactionClient, organizationId: string) {
  const organization = await tx.organization.findFirst({
    where: { id: organizationId, deletedAt: null, status: "ACTIVE", organizationType: "CLIENT" },
    select: { id: true, sectorCode: true },
  });
  if (!organization || organization.sectorCode !== RETAIL_SECTOR_CODE) throw new EnterpriseRetailError("RETAIL_SECTOR_REQUIRED", 409);
  return organization;
}

async function ensureRetailConfigurationTx(tx: Prisma.TransactionClient, organizationId: string, actorUserId: string) {
  const existing = await tx.enterpriseRetailConfiguration.findUnique({ where: { organizationId } });
  if (existing) return existing;
  const financeConfiguration = await tx.enterpriseFinanceConfiguration.findUnique({
    where: { organizationId },
    select: { functionalCurrencyCode: true },
  });
  return tx.enterpriseRetailConfiguration.create({
    data: {
      organizationId,
      profileCode: RETAIL_PROFILE_CODE,
      baseCurrencyCode: financeConfiguration?.functionalCurrencyCode || "CDF",
      createdByUserId: actorUserId,
    },
  });
}

async function assertFinancialAccount(
  tx: Prisma.TransactionClient,
  organizationId: string,
  accountId: string,
  currencyCode: string,
  allowedTypes?: string[],
) {
  const account = await tx.enterpriseFinancialAccount.findFirst({ where: { id: accountId, organizationId, status: "ACTIVE", archivedAt: null } });
  if (!account || account.currencyCode !== currencyCode || (allowedTypes?.length && !allowedTypes.includes(account.accountType))) {
    throw new EnterpriseRetailError("RETAIL_FINANCIAL_ACCOUNT_INVALID", 409, { accountId, currencyCode, allowedTypes });
  }
  return account;
}

async function assertOpenCashSession(tx: Prisma.TransactionClient, organizationId: string, financialAccountId: string, cashierUserId: string) {
  const session = await tx.enterpriseCashSession.findFirst({
    where: { organizationId, financialAccountId, cashierUserId, status: "OPEN" },
    orderBy: { openedAt: "desc" },
  });
  if (!session) throw new EnterpriseRetailError("RETAIL_OPEN_CASH_SESSION_REQUIRED", 409, { financialAccountId });
  return session;
}

function assertSufficientAccountEffect(
  account: { id: string; operationalBalance: Prisma.Decimal },
  effect: Prisma.Decimal,
  hideAvailableBalance = false,
) {
  if (effect.lessThan(0) && account.operationalBalance.lessThan(effect.abs())) {
    const requiredAmount = effect.abs().toFixed();
    throw new EnterpriseRetailError("RETAIL_INSUFFICIENT_BALANCE", 409, hideAvailableBalance
      ? { requiredAmount }
      : { financialAccountId: account.id, requiredAmount, availableBalance: account.operationalBalance.toFixed() });
  }
}

async function applyAccountEffectTx(
  tx: Prisma.TransactionClient,
  input: {
    organizationId: string;
    actorUserId: string;
    account: { id: string; accountType: string; currencyCode: string; operationalBalance: Prisma.Decimal };
    effect: Prisma.Decimal;
    transactionType: string;
    reference: string;
    transactionDate: Date;
    cashSessionId?: string | null;
    cashReason?: string | null;
    hideAvailableBalance?: boolean;
  },
) {
  if (input.effect.isZero()) return;
  const outbound = input.effect.isNegative();
  const amount = input.effect.abs();
  assertSufficientAccountEffect(input.account, input.effect, input.hideAvailableBalance);
  await tx.enterpriseFinancialAccount.update({
    where: { id: input.account.id },
    data: { operationalBalance: outbound ? { decrement: amount } : { increment: amount }, revision: { increment: 1 } },
  });
  await tx.enterpriseTreasuryTransaction.create({
    data: {
      organizationId: input.organizationId,
      financialAccountId: input.account.id,
      transactionType: input.transactionType,
      direction: outbound ? "OUTBOUND" : "INBOUND",
      currencyCode: input.account.currencyCode,
      amount,
      transactionDate: input.transactionDate,
      reference: input.reference,
      createdByUserId: input.actorUserId,
    },
  });
  if (input.account.accountType === "CASH" && input.cashSessionId) {
    await tx.enterpriseCashMovement.create({
      data: {
        organizationId: input.organizationId,
        cashSessionId: input.cashSessionId,
        movementType: input.transactionType,
        direction: outbound ? "OUTBOUND" : "INBOUND",
        amount,
        currencyCode: input.account.currencyCode,
        reference: input.reference,
        reason: input.cashReason || null,
        createdByUserId: input.actorUserId,
      },
    });
  }
}

export async function upsertRetailProvider(organizationId: string, actorUserId: string, input: RetailProviderInput) {
  return prisma.$transaction(async (tx) => {
    await assertRetailOrganization(tx, organizationId);
    await ensureRetailConfigurationTx(tx, organizationId, actorUserId);
    if (input.mobileMoneyFloatAccountId) await assertFinancialAccount(tx, organizationId, input.mobileMoneyFloatAccountId, (await tx.enterpriseFinancialAccount.findUniqueOrThrow({ where: { id: input.mobileMoneyFloatAccountId }, select: { currencyCode: true } })).currencyCode, ["MOBILE_MONEY"]);
    if (input.telcoFloatAccountId) await assertFinancialAccount(tx, organizationId, input.telcoFloatAccountId, (await tx.enterpriseFinancialAccount.findUniqueOrThrow({ where: { id: input.telcoFloatAccountId }, select: { currencyCode: true } })).currencyCode, ["MOBILE_MONEY", "CLEARING"]);
    return tx.enterpriseRetailProvider.upsert({
      where: { organizationId_providerCode: { organizationId, providerCode: input.providerCode } },
      update: { label: input.label, providerType: input.providerType, mobileMoneyFloatAccountId: input.mobileMoneyFloatAccountId || null, telcoFloatAccountId: input.telcoFloatAccountId || null, settingsJson: input.settingsJson ? input.settingsJson as Prisma.InputJsonValue : Prisma.JsonNull, isActive: input.isActive, revision: { increment: 1 } },
      create: { organizationId, providerCode: input.providerCode, label: input.label, providerType: input.providerType, mobileMoneyFloatAccountId: input.mobileMoneyFloatAccountId || null, telcoFloatAccountId: input.telcoFloatAccountId || null, settingsJson: input.settingsJson ? input.settingsJson as Prisma.InputJsonValue : undefined, isActive: input.isActive },
    });
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

export async function createRetailSale(
  organizationId: string,
  actorUserId: string,
  input: RetailSaleInput,
  relationshipBenefitEffects: RetailRelationshipBenefitEffect[] = [],
  relationshipLoyaltyEffects: RetailRelationshipLoyaltyEffect[] = [],
  relationshipCashbackEffects: RetailRelationshipCashbackEffect[] = [],
) {
  return prisma.$transaction(async (tx) => {
    await assertRetailOrganization(tx, organizationId);
    const configuration = await ensureRetailConfigurationTx(tx, organizationId, actorUserId);
    const existing = await tx.enterpriseRetailSale.findFirst({ where: { organizationId, idempotencyKey: input.idempotencyKey }, include: { lines: true, tenders: true } });
    if (existing) {
      if (existing.warehouseId !== input.warehouseId) throw new EnterpriseRetailError("RETAIL_SALE_IDEMPOTENCY_COLLISION", 409);
      if(input.lines.some(line=>line.commercialUnitId)||existing.lines.some(line=>line.unitConversionJson!=null)){
        if(existing.lines.length!==input.lines.length || input.lines.some(line=>{const previous=existing.lines.find(old=>old.catalogItemId===line.catalogItemId);const proof=previous?.unitConversionJson;return !previous || !previous.quantity.eq(line.quantity) || (proof && typeof proof==="object" && !Array.isArray(proof) ? proof.sourceUnitId!==line.commercialUnitId || proof.version!==line.conversionVersion || String(proof.sourceQuantity)!==String(line.commercialQuantity) : Boolean(line.commercialUnitId));})) throw new EnterpriseRetailError("RETAIL_SALE_IDEMPOTENCY_COLLISION",409);
      }
      const replayWarehouse = await tx.enterpriseWarehouse.findFirst({ where: { id: existing.warehouseId, organizationId, status: "ACTIVE", archivedAt: null }, select: { siteId: true } });
      if (!replayWarehouse || (existing.siteId && existing.siteId !== replayWarehouse.siteId)) throw new EnterpriseRetailError("RETAIL_SITE_ACCESS_DENIED", 403);
      await requireRetailSiteCapability(organizationId, actorUserId, replayWarehouse.siteId, "COLLECT_PAYMENT", tx);
      // The relationship-benefit ledger is written atomically with the original
      // sale. A replay must return that committed sale as-is: re-resolving
      // today's eligibility could otherwise attach a different benefit to an
      // old receipt after quotas, audiences or promotions changed.
      await finalizeRetailSaleAccountingTx(tx, organizationId, actorUserId, existing.id);
      return { sale: existing, idempotent: true };
    }

    const catalogItemIds = Array.from(new Set(input.lines.map((line) => line.catalogItemId)));
    const tenderAccountIds = Array.from(new Set(input.tenders.map((tender) => tender.financialAccountId).filter((value): value is string => Boolean(value))));
    const storedValueAccountIds = Array.from(new Set(input.tenders.map((tender) => tender.storedValueAccountId).filter((value): value is string => Boolean(value))));
    const [warehouse, site, location, customer, catalogItems, inventoryItems, financialAccounts] = await Promise.all([
      tx.enterpriseWarehouse.findFirst({ where: { id: input.warehouseId, organizationId, status: "ACTIVE", archivedAt: null }, select: { id: true, siteId: true } }),
      input.siteId ? tx.enterpriseSite.findFirst({ where: { id: input.siteId, organizationId, status: "ACTIVE", archivedAt: null }, select: { id: true } }) : Promise.resolve(null),
      input.storageLocationId ? tx.enterpriseStorageLocation.findFirst({ where: { id: input.storageLocationId, organizationId, warehouseId: input.warehouseId, status: "ACTIVE", archivedAt: null }, select: { id: true } }) : Promise.resolve(null),
      input.customerBusinessPartyId ? tx.enterpriseBusinessParty.findFirst({ where: { id: input.customerBusinessPartyId, organizationId, status: "ACTIVE", archivedAt: null }, select: { id: true } }) : Promise.resolve(null),
      tx.enterpriseCatalogItem.findMany({
        where: { id: { in: catalogItemIds }, organizationId, status: "ACTIVE", archivedAt: null },
        select: { id: true, name: true, currency: true, trackInventory: true, unitOfMeasure: { select: { decimalScale: true } } },
      }),
      tx.enterpriseInventoryItem.findMany({
        where: { organizationId, catalogItemId: { in: catalogItemIds }, status: "ACTIVE", archivedAt: null },
        select: { id: true, catalogItemId: true },
      }),
      tx.enterpriseFinancialAccount.findMany({
        where: { organizationId, id: { in: tenderAccountIds }, status: "ACTIVE", archivedAt: null },
      }),
    ]);
    if (!warehouse || (input.siteId && !site) || (input.storageLocationId && !location) || (input.customerBusinessPartyId && !customer)) throw new EnterpriseRetailError("RETAIL_REFERENCE_INVALID", 409);
    if (input.siteId && warehouse.siteId !== input.siteId) throw new EnterpriseRetailError("RETAIL_REFERENCE_INVALID", 409, { field: "siteId" });
    await requireRetailSiteCapability(organizationId, actorUserId, warehouse.siteId, "COLLECT_PAYMENT", tx);
    if (catalogItems.length !== catalogItemIds.length) throw new EnterpriseRetailError("RETAIL_CATALOG_ITEM_INVALID", 409);
    if (financialAccounts.length !== tenderAccountIds.length) throw new EnterpriseRetailError("RETAIL_FINANCIAL_ACCOUNT_INVALID", 409);

    const catalogById = new Map(catalogItems.map((item) => [item.id, item]));
    const inventoryByCatalogId = new Map(inventoryItems.map((item) => [item.catalogItemId, item]));
    const accountById = new Map(financialAccounts.map((account) => [account.id, account]));

    const preparedLines: Array<{
      catalogItemId: string; inventoryItemId: string | null; stockLotId: string | null; description: string; quantity: Prisma.Decimal; unitConversionJson?: Prisma.InputJsonValue; unitPrice: Prisma.Decimal; discountAmount: Prisma.Decimal; taxAmount: Prisma.Decimal; lineTotal: Prisma.Decimal; trackInventory: boolean;
    }> = [];
    for (const line of input.lines) {
      const catalogItem = catalogById.get(line.catalogItemId);
      if (!catalogItem) throw new EnterpriseRetailError("RETAIL_CATALOG_ITEM_INVALID", 409, { catalogItemId: line.catalogItemId });
      if (catalogItem.currency && catalogItem.currency !== input.currencyCode) throw new EnterpriseRetailError("RETAIL_CURRENCY_MISMATCH", 409, { catalogItemId: line.catalogItemId });
      let inventoryItemId: string | null = null;
      if (catalogItem.trackInventory) {
        const inventoryItem = inventoryByCatalogId.get(catalogItem.id);
        if (!inventoryItem || (line.inventoryItemId && line.inventoryItemId !== inventoryItem.id)) {
          throw new EnterpriseRetailError("RETAIL_INVENTORY_ITEM_REQUIRED", 409, { catalogItemId: catalogItem.id });
        }
        inventoryItemId = inventoryItem.id;
      }
      const quantity = requireInventoryQuantity(line.quantity, catalogItem.unitOfMeasure.decimalScale, { positive: true });
      let unitConversionJson: Prisma.InputJsonValue | undefined;
      let description = catalogItem.name;
      if (line.commercialUnitId || line.commercialQuantity !== undefined || line.conversionVersion !== undefined) {
        if (!inventoryItemId || !line.commercialQuantity || !line.commercialUnitId || !line.conversionVersion) throw new EnterpriseRetailError("INVENTORY_UNIT_CONVERSION_REQUIRED",409);
        const {projectRetailInvoiceQuantity}=await import("@/lib/enterprise/retail/invoice-commercial-quantity");
        const proof=await projectRetailInvoiceQuantity(tx,organizationId,{catalogItemId:line.catalogItemId,quantity:line.commercialQuantity,commercialUnitId:line.commercialUnitId,conversionVersion:line.conversionVersion});
        if(!proof.conversion || !quantity.eq(proof.quantity)) throw new EnterpriseRetailError("CATALOG_CONVERSION_REVISION_CONFLICT",409);
        unitConversionJson=proof.conversion;
        description+=` (${proof.conversion.sourceQuantity} ${proof.conversion.sourceCode} = ${proof.conversion.stockQuantity} ${proof.conversion.targetCode})`;
      }
      const unitPrice = decimal(line.unitPrice);
      const discountAmount = decimal(line.discountAmount || 0);
      const taxAmount = decimal(line.taxAmount || 0);
      const gross = quantity.times(unitPrice);
      if (discountAmount.greaterThan(gross.plus(taxAmount))) throw new EnterpriseRetailError("RETAIL_LINE_TOTAL_INVALID", 409, { catalogItemId: catalogItem.id });
      preparedLines.push({ catalogItemId: catalogItem.id, inventoryItemId, stockLotId: line.stockLotId || null, description, quantity, ...(unitConversionJson?{unitConversionJson}:{}), unitPrice, discountAmount, taxAmount, lineTotal: money(gross.minus(discountAmount).plus(taxAmount)), trackInventory: catalogItem.trackInventory });
    }

    const organization = await tx.organization.findUniqueOrThrow({ where: { id: organizationId }, select: { timezone: true } });
    await assertRetailLotPolicyTx(tx, {
      organizationId,
      warehouseId: input.warehouseId,
      timezone: organization.timezone || "UTC",
      settings: configuration.settingsJson,
      lines: preparedLines,
    });

    const subtotal = money(sumDecimals(preparedLines.map((line) => line.quantity.times(line.unitPrice))));
    const discountTotal = money(sumDecimals(preparedLines.map((line) => line.discountAmount)));
    const taxTotal = money(sumDecimals(preparedLines.map((line) => line.taxAmount)));
    const grandTotal = money(subtotal.minus(discountTotal).plus(taxTotal));
    const tenderTotal = money(sumDecimals(input.tenders.map((tender) => decimal(tender.amount))));
    if (!tenderTotal.equals(grandTotal)) throw new EnterpriseRetailError("RETAIL_TENDER_TOTAL_MISMATCH", 409, { tenderTotal: tenderTotal.toFixed(), grandTotal: grandTotal.toFixed() });

    const cashAccountIds: string[] = [];
    const sellingSiteId = input.siteId || warehouse.siteId;
    for (const tender of input.tenders) {
      if (tender.methodType === "STORE_CREDIT") {
        if (!input.customerBusinessPartyId || !tender.storedValueAccountId || tender.financialAccountId) {
          throw new EnterpriseRetailError("RETAIL_STORED_VALUE_CUSTOMER_REQUIRED", 409);
        }
        continue;
      }
      const account = accountById.get(tender.financialAccountId!);
      const expectedTypes = tender.methodType === "CASH" ? ["CASH"] : tender.methodType === "MOBILE_MONEY" ? ["MOBILE_MONEY"] : ["BANK", "CLEARING"];
      if (!account || account.currencyCode !== input.currencyCode || !expectedTypes.includes(account.accountType)) {
        throw new EnterpriseRetailError("RETAIL_FINANCIAL_ACCOUNT_INVALID", 409, { accountId: tender.financialAccountId, currencyCode: input.currencyCode, allowedTypes: expectedTypes });
      }
      // A shop-scoped cash/bank/wallet account cannot receive a tender from
      // another boutique, even when the caller knows its organization ID.
      if ((retailStaffIsolationIsEnabled(configuration.settingsJson) && account.siteId !== sellingSiteId) || (account.siteId && account.siteId !== sellingSiteId)) {
        throw new EnterpriseRetailError("RETAIL_FINANCIAL_ACCOUNT_SITE_MISMATCH", 409, { accountId: account.id, sellingSiteId });
      }
      if (account.accountType === "CASH") cashAccountIds.push(account.id);
    }
    const openCashSessions = cashAccountIds.length
      ? await tx.enterpriseCashSession.findMany({
          where: { organizationId, financialAccountId: { in: cashAccountIds }, cashierUserId: actorUserId, status: "OPEN" },
          orderBy: { openedAt: "desc" },
        })
      : [];
    const cashSessionByAccountId = new Map<string, (typeof openCashSessions)[number]>();
    for (const session of openCashSessions) {
      if (!cashSessionByAccountId.has(session.financialAccountId)) cashSessionByAccountId.set(session.financialAccountId, session);
    }
    for (const accountId of cashAccountIds) {
      if (!cashSessionByAccountId.has(accountId)) throw new EnterpriseRetailError("RETAIL_OPEN_CASH_SESSION_REQUIRED", 409, { financialAccountId: accountId });
    }
    const storedValueAccounts = storedValueAccountIds.length ? await tx.enterpriseRetailStoredValueAccount.findMany({
      where: { organizationId, id: { in: storedValueAccountIds }, archivedAt: null },
    }) : [];
    if (storedValueAccounts.length !== storedValueAccountIds.length) throw new EnterpriseRetailError("RETAIL_STORED_VALUE_NOT_FOUND", 409);
    const storeCreditById = new Map(storedValueAccounts.map((account) => [account.id, account]));

    const sale = await tx.enterpriseRetailSale.create({
      data: {
        organizationId,
        number: retailReference("POS"),
        customerBusinessPartyId: input.customerBusinessPartyId || null,
        siteId: input.siteId || warehouse.siteId,
        warehouseId: input.warehouseId,
        storageLocationId: input.storageLocationId || null,
        currencyCode: input.currencyCode,
        subtotal,
        discountTotal,
        taxTotal,
        grandTotal,
        soldAt: input.soldAt || new Date(),
        cashierUserId: actorUserId,
        idempotencyKey: input.idempotencyKey,
        lines: { create: preparedLines },
        tenders: { create: input.tenders.map((tender) => ({ methodType: tender.methodType, financialAccountId: tender.financialAccountId || null, storedValueAccountId: tender.storedValueAccountId || null, currencyCode: input.currencyCode, amount: decimal(tender.amount), reference: tender.reference || null })) },
      },
      include: { lines: true, tenders: true },
    });

    await applyRetailRelationshipBenefitEffectsTx({
      tx,
      organizationId,
      actorUserId,
      saleId: sale.id,
      effects: relationshipBenefitEffects,
    });
    await applyRetailRelationshipLoyaltyTx({
      tx, organizationId, actorUserId, saleId: sale.id, effects: relationshipLoyaltyEffects,
    });

    for (const line of sale.lines) {
      if (!line.trackInventory || !line.inventoryItemId) continue;
      await applyStockMovementTx(tx, organizationId, actorUserId, {
        inventoryItemId: line.inventoryItemId,
        warehouseId: sale.warehouseId,
        storageLocationId: sale.storageLocationId,
        stockLotId: line.stockLotId,
        movementType: "SALE_FULFILLMENT",
        direction: "OUT",
        quantity: line.quantity.toFixed(),
        sourceEntityType: "EnterpriseRetailSale",
        sourceEntityId: sale.id,
        sourceLineId: line.id,
        idempotencyKey: `retail-sale:${sale.id}:${line.id}:out`,
        reason: `Ticket ${sale.number}`,
      });
    }

    for (const tender of sale.tenders) {
      if (tender.methodType === "STORE_CREDIT") {
        const account = tender.storedValueAccountId ? storeCreditById.get(tender.storedValueAccountId) : null;
        if (!account || !sale.customerBusinessPartyId) throw new EnterpriseRetailError("RETAIL_STORED_VALUE_CUSTOMER_REQUIRED", 409);
        await changeRelationalStoreCreditTx({
          tx, organizationId, actorUserId, accountId: account.id,
          customerBusinessPartyId: sale.customerBusinessPartyId, currencyCode: sale.currencyCode,
          amount: tender.amount.negated(), entryType: "REDEEM", saleId: sale.id,
          idempotencyKey: `retail-sale:${sale.id}:store-credit:${tender.id}`,
          reason: `Avoir magasin consommé sur ${sale.number}`,
        });
        continue;
      }
      const account = accountById.get(tender.financialAccountId!);
      if (!account) throw new EnterpriseRetailError("RETAIL_FINANCIAL_ACCOUNT_INVALID", 409, { accountId: tender.financialAccountId });
      const cashSession = account.accountType === "CASH" ? cashSessionByAccountId.get(account.id) || null : null;
      await applyAccountEffectTx(tx, { organizationId, actorUserId, account, effect: tender.amount, transactionType: "RETAIL_POS_SALE", reference: sale.number, transactionDate: sale.soldAt, cashSessionId: cashSession?.id, cashReason: `Vente ${sale.number}` });
    }

    // Credit is awarded only after confirming all tenders, so a customer
    // cannot use the cashback of this ticket to pay for the same ticket.
    await applyRetailRelationshipCashbackTx({
      tx, organizationId, actorUserId, saleId: sale.id, effects: relationshipCashbackEffects,
    });

    await publishEnterpriseEvent(tx, { organizationId, entityType: "EnterpriseRetailSale", entityId: sale.id, eventType: "RETAIL_POS_SALE_COMPLETED", summary: `Ticket ${sale.number} terminé`, actorUserId, toStatus: "COMPLETED", metadataJson: { total: sale.grandTotal.toFixed(), currency: sale.currencyCode, lineCount: sale.lines.length } });
    await finalizeRetailSaleAccountingTx(tx, organizationId, actorUserId, sale.id);
    return { sale, idempotent: false };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, maxWait: 10000, timeout: 30000 });
}

export async function reverseRetailSale(organizationId: string, saleId: string, actorUserId: string, input: RetailSaleReverseInput) {
  return prisma.$transaction(async (tx) => {
    await assertRetailOrganization(tx, organizationId);
    await tx.$executeRaw(Prisma.sql`SELECT id FROM "EnterpriseRetailSale" WHERE id = ${saleId} AND "organizationId" = ${organizationId} FOR UPDATE`);
    const sale = await tx.enterpriseRetailSale.findFirst({ where: { id: saleId, organizationId }, include: { lines: true, tenders: true } });
    if (!sale) throw new EnterpriseRetailError("RETAIL_SALE_NOT_FOUND", 404);
    const warehouse = await tx.enterpriseWarehouse.findFirst({ where: { id: sale.warehouseId, organizationId, archivedAt: null }, select: { siteId: true } });
    if (!warehouse || (sale.siteId && sale.siteId !== warehouse.siteId)) throw new EnterpriseRetailError("RETAIL_SITE_ACCESS_DENIED", 403);
    await requireRetailSiteCapability(organizationId, actorUserId, warehouse.siteId, "COLLECT_PAYMENT", tx);
    if (sale.lines.some((line) => line.trackInventory && line.inventoryItemId)) {
      await requireRetailSiteCapability(organizationId, actorUserId, warehouse.siteId, "MANAGE_STOCK", tx);
    }
    if (sale.status === "REVERSED") {
      await finalizeRetailSaleReversalAccountingTx(tx, organizationId, actorUserId, sale.id);
      return sale;
    }
    if (sale.status !== "COMPLETED" || sale.revision !== input.revision) throw new EnterpriseRetailError("RETAIL_SALE_ALREADY_REVERSED", 409);
    const confirmedReturns = await tx.enterpriseRetailReturn.count({ where: { organizationId, saleId: sale.id, status: "COMPLETED" } });
    if (confirmedReturns > 0) throw new EnterpriseRetailError("RETAIL_SALE_HAS_CONFIRMED_RETURNS", 409);

    for (const line of sale.lines) {
      if (!line.trackInventory || !line.inventoryItemId) continue;
      await applyStockMovementTx(tx, organizationId, actorUserId, {
        inventoryItemId: line.inventoryItemId,
        warehouseId: sale.warehouseId,
        storageLocationId: sale.storageLocationId,
        stockLotId: line.stockLotId,
        movementType: "RETURN_IN",
        direction: "IN",
        quantity: line.quantity.toFixed(),
        sourceEntityType: "EnterpriseRetailSale",
        sourceEntityId: sale.id,
        sourceLineId: line.id,
        idempotencyKey: `retail-sale:${sale.id}:${line.id}:reverse`,
        reason: input.reason,
      });
    }
    for (const tender of sale.tenders.filter((item) => item.status === "CONFIRMED")) {
      if (tender.methodType === "STORE_CREDIT") {
        if (!sale.customerBusinessPartyId || !tender.storedValueAccountId) throw new EnterpriseRetailError("RETAIL_STORED_VALUE_CUSTOMER_REQUIRED", 409);
        await changeRelationalStoreCreditTx({
          tx, organizationId, actorUserId, accountId: tender.storedValueAccountId,
          customerBusinessPartyId: sale.customerBusinessPartyId, currencyCode: tender.currencyCode,
          amount: tender.amount, entryType: "REFUND", saleId: sale.id,
          idempotencyKey: `retail-sale-reverse:${sale.id}:store-credit:${tender.id}`,
          reason: `Remboursement avoir, ticket ${sale.number}`,
        });
        continue;
      }
      const account = await assertFinancialAccount(tx, organizationId, tender.financialAccountId!, tender.currencyCode);
      const configuration = await tx.enterpriseRetailConfiguration.findUnique({ where: { organizationId }, select: { settingsJson: true } });
      if (retailStaffIsolationIsEnabled(configuration?.settingsJson) && account.siteId !== warehouse.siteId) {
        throw new EnterpriseRetailError("RETAIL_FINANCIAL_ACCOUNT_SITE_MISMATCH", 403);
      }
      const cashSession = account.accountType === "CASH" ? await assertOpenCashSession(tx, organizationId, account.id, actorUserId) : null;
      await applyAccountEffectTx(tx, { organizationId, actorUserId, account, effect: tender.amount.negated(), transactionType: "RETAIL_POS_REVERSAL", reference: sale.number, transactionDate: new Date(), cashSessionId: cashSession?.id, cashReason: input.reason });
    }
    await reverseRetailRelationshipBenefitEffectsTx({ tx, organizationId, saleId: sale.id });
    await reverseRetailRelationshipLoyaltyTx({ tx, organizationId, saleId: sale.id, actorUserId });
    await reverseRetailRelationshipCashbackTx({ tx, organizationId, saleId: sale.id, actorUserId });
    await tx.enterpriseRetailTender.updateMany({ where: { organizationId, saleId: sale.id, status: "CONFIRMED" }, data: { status: "REVERSED" } });
    const updated = await tx.enterpriseRetailSale.update({ where: { id: sale.id }, data: { status: "REVERSED", reversalReason: input.reason, reversedAt: new Date(), reversedByUserId: actorUserId, revision: { increment: 1 } } });
    await publishEnterpriseEvent(tx, { organizationId, entityType: "EnterpriseRetailSale", entityId: sale.id, eventType: "RETAIL_POS_SALE_REVERSED", summary: `Ticket ${sale.number} annulé`, actorUserId, fromStatus: "COMPLETED", toStatus: "REVERSED", metadataJson: { reason: input.reason.slice(0, 500) } });
    await finalizeRetailSaleReversalAccountingTx(tx, organizationId, actorUserId, sale.id);
    return updated;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, maxWait: 10000, timeout: 30000 });
}

async function getRetailProviderTx(tx: Prisma.TransactionClient, organizationId: string, providerCode: string) {
  const provider = await tx.enterpriseRetailProvider.findFirst({ where: { organizationId, providerCode, isActive: true } });
  if (!provider) throw new EnterpriseRetailError("RETAIL_PROVIDER_NOT_FOUND", 409, { providerCode });
  return provider;
}

async function resolveMobileMoneyOperationAccountsTx(
  tx: Prisma.TransactionClient,
  organizationId: string,
  actorUserId: string,
  input: MobileMoneyInput,
) {
  const provider = await getRetailProviderTx(tx, organizationId, input.providerCode);
  if (!["MOBILE_MONEY", "BOTH"].includes(provider.providerType)) throw new EnterpriseRetailError("RETAIL_PROVIDER_NOT_FOUND", 409, { providerCode: input.providerCode });
  const cashAccount = await assertFinancialAccount(tx, organizationId, input.cashAccountId, input.currencyCode, ["CASH"]);
  const resolvedFloatAccount = await resolveMobileMoneyFloatAccountTx(tx, organizationId, provider, input.currencyCode);
  const floatAccount = resolvedFloatAccount.account;
  if (cashAccount.id === floatAccount.id) throw new EnterpriseRetailError("RETAIL_FINANCIAL_ACCOUNT_INVALID", 409);
  const authority = await assertMobileMoneyOperationAccess(tx, organizationId, actorUserId, cashAccount.id, floatAccount.id);
  return { provider, cashAccount, floatAccount, authority };
}

async function prepareMobileMoneyTransactionTx(
  tx: Prisma.TransactionClient,
  organizationId: string,
  actorUserId: string,
  input: MobileMoneyInput,
) {
  const accounts = await resolveMobileMoneyOperationAccountsTx(tx, organizationId, actorUserId, input);
  const cashSession = await assertOpenCashSession(tx, organizationId, accounts.cashAccount.id, actorUserId);
  const principal = decimal(input.principalAmount);
  const cashFee = input.feeCollectionMode === "CASH" ? decimal(input.customerFeeAmount || 0) : decimal(0);
  const cashEffect = input.transactionType === "DEPOSIT" ? principal.plus(cashFee) : principal.negated().plus(cashFee);
  const floatEffect = input.transactionType === "DEPOSIT" ? principal.negated() : principal;
  return { ...accounts, cashSession, principal, cashEffect, floatEffect };
}

export async function assertConnectedMobileMoneyIntentTx(
  tx: Prisma.TransactionClient,
  organizationId: string,
  actorUserId: string,
  input: MobileMoneyInput,
  replay: boolean,
) {
  await assertRetailOrganization(tx, organizationId);
  const existing = await tx.enterpriseMobileMoneyTransaction.findFirst({
    where: { organizationId, idempotencyKey: input.idempotencyKey },
    select: { cashAccountId: true, floatAccountId: true },
  });
  if (replay) {
    if (existing) await assertMobileMoneyOperationAccess(tx, organizationId, actorUserId, existing.cashAccountId, existing.floatAccountId);
    else await resolveMobileMoneyOperationAccountsTx(tx, organizationId, actorUserId, input);
    return;
  }
  if (existing) throw new EnterpriseRetailError("RETAIL_IDEMPOTENCY_CONFLICT", 409);
  const { cashAccount, floatAccount, cashEffect, floatEffect, authority } = await prepareMobileMoneyTransactionTx(tx, organizationId, actorUserId, input);
  assertSufficientAccountEffect(cashAccount, cashEffect);
  assertSufficientAccountEffect(floatAccount, floatEffect, authority.hideFloatBalance);
}

async function createMobileMoneyTransactionTx(
  tx: Prisma.TransactionClient,
  organizationId: string,
  actorUserId: string,
  input: MobileMoneyInput,
) {
  await assertRetailOrganization(tx, organizationId);
  await ensureRetailConfigurationTx(tx, organizationId, actorUserId);
  const existing = await tx.enterpriseMobileMoneyTransaction.findFirst({ where: { organizationId, idempotencyKey: input.idempotencyKey } });
  if (existing) {
    await assertMobileMoneyOperationAccess(tx, organizationId, actorUserId, existing.cashAccountId, existing.floatAccountId);
    return { transaction: existing, idempotent: true };
  }
  const { provider, cashAccount, floatAccount, authority, cashSession, principal, cashEffect, floatEffect } =
    await prepareMobileMoneyTransactionTx(tx, organizationId, actorUserId, input);
  const occurredAt = input.occurredAt || new Date();
  const number = retailReference("MM");
  const transaction = await tx.enterpriseMobileMoneyTransaction.create({ data: { organizationId, number, providerCode: provider.providerCode, transactionType: input.transactionType, customerPhone: input.customerPhone, currencyCode: input.currencyCode, principalAmount: principal, customerFeeAmount: decimal(input.customerFeeAmount || 0), providerCommissionAmount: decimal(input.providerCommissionAmount || 0), feeCollectionMode: input.feeCollectionMode, cashAccountId: cashAccount.id, floatAccountId: floatAccount.id, cashEffectAmount: cashEffect, floatEffectAmount: floatEffect, externalReference: input.externalReference || null, occurredAt, agentUserId: actorUserId, idempotencyKey: input.idempotencyKey } });
  await applyAccountEffectTx(tx, { organizationId, actorUserId, account: cashAccount, effect: cashEffect, transactionType: `MOBILE_MONEY_${input.transactionType}_CASH`, reference: number, transactionDate: occurredAt, cashSessionId: cashSession.id, cashReason: `${provider.label} ${input.transactionType}` });
  await applyAccountEffectTx(tx, { organizationId, actorUserId, account: floatAccount, effect: floatEffect, transactionType: `MOBILE_MONEY_${input.transactionType}_FLOAT`, reference: number, transactionDate: occurredAt, hideAvailableBalance: authority.hideFloatBalance });
  await publishFinanceEvent(tx, { organizationId, entityType: "EnterpriseMobileMoneyTransaction", entityId: transaction.id, eventType: `MOBILE_MONEY_${input.transactionType}_CONFIRMED`, summary: `${provider.label} ${input.transactionType} ${number}`, actorUserId, toStatus: "CONFIRMED", metadataJson: { principal: principal.toFixed(), customerFee: transaction.customerFeeAmount.toFixed(), providerCommission: transaction.providerCommissionAmount.toFixed(), currency: input.currencyCode, cashAccountId: cashAccount.id, floatAccountId: floatAccount.id } });
  return { transaction, idempotent: false };
}

export async function createMobileMoneyTransactionWithPostingTx(tx: Prisma.TransactionClient, organizationId: string, actorUserId: string, input: MobileMoneyInput) {
  const result = await createMobileMoneyTransactionTx(tx, organizationId, actorUserId, input);
  await ensureMobileMoneyTransactionLedgerMappingTx(tx, organizationId, actorUserId, result.transaction.id);
  const accounting = await postBusinessEventTx(tx, organizationId, actorUserId, {
    postingEvent: "RETAIL_MOBILE_MONEY_POSTED",
    sourceEntityType: "EnterpriseMobileMoneyTransaction",
    sourceEntityId: result.transaction.id,
  });
  return { ...result, accounting };
}

export async function createMobileMoneyTransactionWithPosting(organizationId: string, actorUserId: string, input: MobileMoneyInput) {
  return prisma.$transaction(
    tx => createMobileMoneyTransactionWithPostingTx(tx, organizationId, actorUserId, input),
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, maxWait: 10000, timeout: 30000 },
  );
}

async function reverseMobileMoneyTransactionTx(
  tx: Prisma.TransactionClient,
  organizationId: string,
  transactionId: string,
  actorUserId: string,
  input: RetailSaleReverseInput,
) {
  await assertRetailOrganization(tx, organizationId);
  await tx.$executeRaw(Prisma.sql`SELECT id FROM "EnterpriseMobileMoneyTransaction" WHERE id = ${transactionId} AND "organizationId" = ${organizationId} FOR UPDATE`);
  const transaction = await tx.enterpriseMobileMoneyTransaction.findFirst({ where: { id: transactionId, organizationId } });
  if (!transaction) throw new EnterpriseRetailError("RETAIL_TRANSACTION_NOT_FOUND", 404);
  const authority = await assertMobileMoneyOperationAccess(tx, organizationId, actorUserId, transaction.cashAccountId, transaction.floatAccountId);
  if (transaction.status === "REVERSED") return transaction;
  if (transaction.status !== "CONFIRMED" || transaction.revision !== input.revision) throw new EnterpriseRetailError("RETAIL_TRANSACTION_CONFLICT", 409);
  const cashAccount = await assertFinancialAccount(tx, organizationId, transaction.cashAccountId, transaction.currencyCode, ["CASH"]);
  const floatAccount = await assertFinancialAccount(tx, organizationId, transaction.floatAccountId, transaction.currencyCode, ["MOBILE_MONEY"]);
  const cashSession = await assertOpenCashSession(tx, organizationId, cashAccount.id, actorUserId);
  const reversedAt = new Date();
  await applyAccountEffectTx(tx, { organizationId, actorUserId, account: cashAccount, effect: transaction.cashEffectAmount.negated(), transactionType: "MOBILE_MONEY_REVERSAL_CASH", reference: transaction.number, transactionDate: reversedAt, cashSessionId: cashSession.id, cashReason: input.reason });
  await applyAccountEffectTx(tx, { organizationId, actorUserId, account: floatAccount, effect: transaction.floatEffectAmount.negated(), transactionType: "MOBILE_MONEY_REVERSAL_FLOAT", reference: transaction.number, transactionDate: reversedAt, hideAvailableBalance: authority.hideFloatBalance });
  const updated = await tx.enterpriseMobileMoneyTransaction.update({ where: { id: transaction.id }, data: { status: "REVERSED", reversalReason: input.reason, reversedAt, reversedByUserId: actorUserId, revision: { increment: 1 } } });
  await publishFinanceEvent(tx, { organizationId, entityType: "EnterpriseMobileMoneyTransaction", entityId: transaction.id, eventType: "MOBILE_MONEY_REVERSED", summary: `Opération ${transaction.number} annulée`, actorUserId, fromStatus: "CONFIRMED", toStatus: "REVERSED", metadataJson: { reason: input.reason.slice(0, 500) } });
  return updated;
}

export async function reverseMobileMoneyTransactionWithPosting(
  organizationId: string,
  transactionId: string,
  actorUserId: string,
  input: RetailSaleReverseInput,
) {
  return prisma.$transaction(async tx => {
    const transaction = await reverseMobileMoneyTransactionTx(tx, organizationId, transactionId, actorUserId, input);
    const accounting = await finalizeMobileMoneyReversalAccountingTx(tx, organizationId, actorUserId, transaction.id);
    return { transaction, accounting };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, maxWait: 10000, timeout: 30000 });
}

export async function createTelcoTopupTx(
  tx: Prisma.TransactionClient,
  organizationId: string,
  actorUserId: string,
  input: TelcoTopupInput,
) {
  await assertRetailOrganization(tx, organizationId);
  await ensureRetailConfigurationTx(tx, organizationId, actorUserId);
  const existing = await tx.enterpriseTelcoTopup.findFirst({ where: { organizationId, idempotencyKey: input.idempotencyKey } });
  if (existing) return { topup: existing, idempotent: true };
  const provider = await getRetailProviderTx(tx, organizationId, input.providerCode);
  if (!["TELCO", "BOTH"].includes(provider.providerType)) throw new EnterpriseRetailError("RETAIL_PROVIDER_NOT_FOUND", 409, { providerCode: input.providerCode });
  const catalogItem = input.catalogItemId
    ? await tx.enterpriseCatalogItem.findFirst({ where: { id: input.catalogItemId, organizationId, status: "ACTIVE", archivedAt: null }, select: { id: true, currency: true } })
    : null;
  if (input.catalogItemId && !catalogItem) throw new EnterpriseRetailError("RETAIL_CATALOG_ITEM_INVALID", 409, { catalogItemId: input.catalogItemId });
  const tenderAccount = await assertFinancialAccount(tx, organizationId, input.tenderFinancialAccountId, input.currencyCode, ["CASH", "MOBILE_MONEY", "BANK", "CLEARING"]);
  if (catalogItem?.currency && catalogItem.currency !== tenderAccount.currencyCode) throw new EnterpriseRetailError("RETAIL_CURRENCY_MISMATCH", 409, { catalogItemId: catalogItem.id });
  const operatorFloatAccount = (await resolveTelcoFloatAccountTx(tx, organizationId, provider, tenderAccount.currencyCode)).account;
  if (tenderAccount.id === operatorFloatAccount.id) throw new EnterpriseRetailError("RETAIL_FINANCIAL_ACCOUNT_INVALID", 409);
  const cashSession = tenderAccount.accountType === "CASH" ? await assertOpenCashSession(tx, organizationId, tenderAccount.id, actorUserId) : null;
  const saleAmount = decimal(input.saleAmount);
  const operatorCost = decimal(input.operatorCost);
  const marginAmount = money(saleAmount.minus(operatorCost));
  const occurredAt = input.occurredAt || new Date();
  const number = retailReference("TEL");
  const topup = await tx.enterpriseTelcoTopup.create({ data: { organizationId, number, providerCode: provider.providerCode, destinationPhone: input.destinationPhone, catalogItemId: input.catalogItemId || null, offerLabel: input.offerLabel, currencyCode: input.currencyCode, saleAmount, operatorCost, marginAmount, tenderFinancialAccountId: tenderAccount.id, operatorFloatAccountId: operatorFloatAccount.id, externalReference: input.externalReference || null, status: input.status, failureReason: input.failureReason || null, occurredAt, agentUserId: actorUserId, idempotencyKey: input.idempotencyKey } });
  if (input.status === "SUCCESS") {
    await applyAccountEffectTx(tx, { organizationId, actorUserId, account: tenderAccount, effect: saleAmount, transactionType: "TELCO_TOPUP_TENDER", reference: number, transactionDate: occurredAt, cashSessionId: cashSession?.id, cashReason: `${provider.label} ${input.offerLabel}` });
    await applyAccountEffectTx(tx, { organizationId, actorUserId, account: operatorFloatAccount, effect: operatorCost.negated(), transactionType: "TELCO_TOPUP_FLOAT", reference: number, transactionDate: occurredAt });
    await publishFinanceEvent(tx, { organizationId, entityType: "EnterpriseTelcoTopup", entityId: topup.id, eventType: "TELCO_TOPUP_SUCCESS", summary: `Recharge ${number} réussie`, actorUserId, toStatus: "SUCCESS", metadataJson: { saleAmount: saleAmount.toFixed(), operatorCost: operatorCost.toFixed(), margin: marginAmount.toFixed(), currency: input.currencyCode } });
  }
  return { topup, idempotent: false };
}

export async function createTelcoTopup(organizationId: string, actorUserId: string, input: TelcoTopupInput) {
  return prisma.$transaction(
    (tx) => createTelcoTopupTx(tx, organizationId, actorUserId, input),
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, maxWait: 10000, timeout: 30000 },
  );
}

export async function createTelcoTopupWithPosting(organizationId: string, actorUserId: string, input: TelcoTopupInput) {
  return prisma.$transaction(async (tx) => {
    const result = await createTelcoTopupTx(tx, organizationId, actorUserId, input);
    if (result.topup.status !== "SUCCESS") return { ...result, accounting: null };
    const accounting = await postBusinessEventTx(tx, organizationId, actorUserId, {
      postingEvent: "RETAIL_TELCO_TOPUP_POSTED",
      sourceEntityType: "EnterpriseTelcoTopup",
      sourceEntityId: result.topup.id,
    });
    return { ...result, accounting };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, maxWait: 10000, timeout: 30000 });
}

export async function reverseTelcoTopup(organizationId: string, topupId: string, actorUserId: string, input: RetailSaleReverseInput) {
  return prisma.$transaction(async (tx) => {
    await assertRetailOrganization(tx, organizationId);
    await tx.$executeRaw(Prisma.sql`SELECT id FROM "EnterpriseTelcoTopup" WHERE id = ${topupId} AND "organizationId" = ${organizationId} FOR UPDATE`);
    const topup = await tx.enterpriseTelcoTopup.findFirst({ where: { id: topupId, organizationId } });
    if (!topup) throw new EnterpriseRetailError("RETAIL_TOPUP_NOT_FOUND", 404);
    if (topup.status === "REVERSED") return topup;
    if (topup.status !== "SUCCESS" || topup.revision !== input.revision) throw new EnterpriseRetailError("RETAIL_TOPUP_CONFLICT", 409);
    const tenderAccount = await assertFinancialAccount(tx, organizationId, topup.tenderFinancialAccountId, topup.currencyCode);
    const operatorFloatAccount = await assertFinancialAccount(tx, organizationId, topup.operatorFloatAccountId, topup.currencyCode);
    const cashSession = tenderAccount.accountType === "CASH" ? await assertOpenCashSession(tx, organizationId, tenderAccount.id, actorUserId) : null;
    await applyAccountEffectTx(tx, { organizationId, actorUserId, account: tenderAccount, effect: topup.saleAmount.negated(), transactionType: "TELCO_TOPUP_REVERSAL_TENDER", reference: topup.number, transactionDate: new Date(), cashSessionId: cashSession?.id, cashReason: input.reason });
    await applyAccountEffectTx(tx, { organizationId, actorUserId, account: operatorFloatAccount, effect: topup.operatorCost, transactionType: "TELCO_TOPUP_REVERSAL_FLOAT", reference: topup.number, transactionDate: new Date() });
    const updated = await tx.enterpriseTelcoTopup.update({ where: { id: topup.id }, data: { status: "REVERSED", reversalReason: input.reason, reversedAt: new Date(), reversedByUserId: actorUserId, revision: { increment: 1 } } });
    await publishFinanceEvent(tx, { organizationId, entityType: "EnterpriseTelcoTopup", entityId: topup.id, eventType: "TELCO_TOPUP_REVERSED", summary: `Recharge ${topup.number} annulée`, actorUserId, fromStatus: "SUCCESS", toStatus: "REVERSED", metadataJson: { reason: input.reason.slice(0, 500) } });
    return updated;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 30000 });
}

export async function createRetailDailyClose(organizationId: string, actorUserId: string, input: RetailCloseInput) {
  return prisma.$transaction(async (tx) => {
    await assertRetailOrganization(tx, organizationId);
    const configuration = await ensureRetailConfigurationTx(tx, organizationId, actorUserId);
    const strictSites = retailStaffIsolationIsEnabled(configuration.settingsJson);
    const closeScope = await retailFinanceReadSiteScope(organizationId, actorUserId, "CLOSE_CASH", tx);
    const existing = await tx.enterpriseRetailDailyClose.findFirst({ where: { organizationId, idempotencyKey: input.idempotencyKey }, include: { lines: true } });
    if (existing) {
      // Permission checks must run even when a request is replayed after the
      // submitter's site assignment was revoked.
      if (existing.submittedByUserId !== actorUserId || (input.siteId && existing.siteId !== input.siteId)) {
        throw new EnterpriseRetailError("RETAIL_CLOSE_CONFLICT", 409);
      }
      if (closeScope !== null && (!existing.siteId || !closeScope.includes(existing.siteId))) {
        throw new EnterpriseRetailError("RETAIL_SITE_ACCESS_DENIED", 403);
      }
      return { close: existing, idempotent: true };
    }
    const accountSites = new Set<string>();
    // A single daily close must never group assigned and unassigned accounts or different stores.
    const accountSiteIdentities = new Set<string | null>();
    const seen = new Set<string>();
    const preparedLines: Array<{ financialAccountId: string; accountType: string; currencyCode: string; cashSessionId: string | null; systemClosingBalance: Prisma.Decimal; declaredBalance: Prisma.Decimal; differenceAmount: Prisma.Decimal; varianceReason: string | null; countDetailsJson?: Prisma.InputJsonValue }> = [];
    for (const line of input.lines) {
      if (seen.has(line.financialAccountId)) throw new EnterpriseRetailError("RETAIL_DUPLICATE", 409);
      seen.add(line.financialAccountId);
      const account = await tx.enterpriseFinancialAccount.findFirst({ where: { id: line.financialAccountId, organizationId, status: "ACTIVE", archivedAt: null } });
      if (!account || account.accountType !== line.accountType) throw new EnterpriseRetailError("RETAIL_FINANCIAL_ACCOUNT_INVALID", 409, { financialAccountId: line.financialAccountId });
      if (input.siteId && account.siteId !== input.siteId) throw new EnterpriseRetailError("RETAIL_CLOSE_ACCOUNT_SITE_MISMATCH", 409);
      if (closeScope !== null && (!account.siteId || !closeScope.includes(account.siteId))) {
        throw new EnterpriseRetailError("RETAIL_SITE_ACCESS_DENIED", 403);
      }
      if (account.siteId) accountSites.add(account.siteId);
      accountSiteIdentities.add(account.siteId);
      const declared = money(decimal(line.declaredBalance));
      if (account.accountType === "CASH") {
        await tx.$executeRaw(Prisma.sql`SELECT id FROM "EnterpriseCashSession" WHERE "organizationId" = ${organizationId} AND "financialAccountId" = ${account.id} AND "cashierUserId" = ${actorUserId} AND status = 'OPEN' FOR UPDATE`);
        const cashSession = await tx.enterpriseCashSession.findFirst({ where: { organizationId, financialAccountId: account.id, cashierUserId: actorUserId, status: "OPEN", ...(line.cashSessionId ? { id: line.cashSessionId } : {}) }, include: { movements: true } });
        if (!cashSession) throw new EnterpriseRetailError("RETAIL_OPEN_CASH_SESSION_REQUIRED", 409, { financialAccountId: account.id });
        await assertNoPendingCashHandoverTx(tx,organizationId,cashSession.id);
        if (strictSites && (!cashSession.siteId || cashSession.siteId !== account.siteId)) {
          throw new EnterpriseRetailError("RETAIL_CLOSE_ACCOUNT_SITE_MISMATCH", 409);
        }
        const inflows = sumDecimals(cashSession.movements.filter((movement) => movement.direction === "INBOUND").map((movement) => movement.amount));
        const outflows = sumDecimals(cashSession.movements.filter((movement) => movement.direction === "OUTBOUND").map((movement) => movement.amount));
        const expected = money(cashSession.openingAmount.plus(inflows).minus(outflows));
        if (line.cashSessionRevision !== undefined && cashSession.revision !== line.cashSessionRevision) throw new EnterpriseRetailError("RETAIL_CLOSE_CONFLICT",409,{cashSessionId:cashSession.id});
        if (line.expectedSessionAmount !== undefined && !expected.equals(money(decimal(line.expectedSessionAmount)))) {
          throw new EnterpriseRetailError("RETAIL_CLOSE_CONFLICT", 409, { financialAccountId: account.id });
        }
        const countTotal = money(sumDecimals(line.denominations.map((count) => decimal(count.denomination).times(count.quantity))));
        if (!countTotal.equals(declared)) throw new EnterpriseRetailError("RETAIL_CASH_COUNT_TOTAL_MISMATCH", 409, { financialAccountId: account.id, countTotal: countTotal.toFixed(), declared: declared.toFixed() });
        const difference = money(declared.minus(expected));
        if (!difference.isZero() && !line.varianceReason) throw new EnterpriseRetailError("RETAIL_VARIANCE_REASON_REQUIRED", 409, { financialAccountId: account.id, difference: difference.toFixed() });
        if (!input.approverUserId) throw new EnterpriseRetailError("RETAIL_CLOSE_APPROVER_REQUIRED", 400);
        const approval = await createAccountingApprovalAssignment(tx, {
          organizationId,
          targetEntityType: "EnterpriseCashSession",
          targetEntityId: cashSession.id,
          requesterUserId: actorUserId,
          approverUserId: input.approverUserId,
        });
        await tx.enterpriseCashCount.deleteMany({ where: { organizationId, cashSessionId: cashSession.id } });
        if (line.denominations.length) await tx.enterpriseCashCount.createMany({ data: line.denominations.map((count) => ({ organizationId, cashSessionId: cashSession.id, denomination: decimal(count.denomination), quantity: count.quantity, amount: decimal(count.denomination).times(count.quantity), countedByUserId: actorUserId })) });
        if (!difference.isZero()) await tx.enterpriseCashDiscrepancy.create({ data: { organizationId, cashSessionId: cashSession.id, amount: difference, reason: line.varianceReason as string, createdByUserId: actorUserId } });
        await tx.enterpriseCashSession.update({ where: { id: cashSession.id }, data: { status: "PENDING_VALIDATION", expectedClosingAmount: expected, countedClosingAmount: declared, discrepancyAmount: difference, closingReason: line.varianceReason || null, submittedAt: new Date(), revision: { increment: 1 } } });
        await publishFinanceEvent(tx, {
          organizationId,
          entityType: "EnterpriseCashSession",
          entityId: cashSession.id,
          eventType: "CASH_SESSION_SUBMITTED",
          summary: `Cash session ${cashSession.number} submitted from daily close`,
          actorUserId,
          fromStatus: "OPEN",
          toStatus: "PENDING_VALIDATION",
          metadataJson: { approvalId: approval.id, approverUserId: input.approverUserId, dailyClose: true },
        });
        preparedLines.push({ financialAccountId: account.id, accountType: account.accountType, currencyCode: account.currencyCode, cashSessionId: cashSession.id, systemClosingBalance: expected, declaredBalance: declared, differenceAmount: difference, varianceReason: line.varianceReason || null, countDetailsJson: line.denominations as Prisma.InputJsonValue });
      } else {
        const expected = money(account.operationalBalance);
        const difference = money(declared.minus(expected));
        if (!difference.isZero() && !line.varianceReason) throw new EnterpriseRetailError("RETAIL_VARIANCE_REASON_REQUIRED", 409, { financialAccountId: account.id, difference: difference.toFixed() });
        preparedLines.push({ financialAccountId: account.id, accountType: account.accountType, currencyCode: account.currencyCode, cashSessionId: null, systemClosingBalance: expected, declaredBalance: declared, differenceAmount: difference, varianceReason: line.varianceReason || null });
      }
    }
    if (accountSiteIdentities.size > 1 || (strictSites && accountSites.size !== 1)) {
      throw new EnterpriseRetailError("RETAIL_CLOSE_MULTISITE_FORBIDDEN", 409);
    }
    const canonicalSite = accountSites.size === 1 ? [...accountSites][0] : null;
    const close = await tx.enterpriseRetailDailyClose.create({ data: { organizationId, number: retailReference("CLOSE"), businessDate: input.businessDate, siteId: input.siteId || canonicalSite, status: "SUBMITTED", submittedByUserId: actorUserId, notes: input.notes || null, idempotencyKey: input.idempotencyKey, lines: { create: preparedLines } }, include: { lines: true } });
    await publishFinanceEvent(tx, { organizationId, entityType: "EnterpriseRetailDailyClose", entityId: close.id, eventType: "RETAIL_DAILY_CLOSE_SUBMITTED", summary: `Clôture ${close.number} soumise`, actorUserId, toStatus: "SUBMITTED", metadataJson: { businessDate: close.businessDate.toISOString(), lineCount: close.lines.length, totalVariance: money(sumDecimals(close.lines.map((line) => line.differenceAmount.abs()))).toFixed() } });
    return { close, idempotent: false };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 30000 });
}

export async function decideRetailDailyClose(organizationId: string, closeId: string, actorUserId: string, input: RetailCloseDecisionInput) {
  const result = await prisma.$transaction(async (tx) => {
    await assertRetailOrganization(tx, organizationId);
    await tx.$executeRaw(Prisma.sql`SELECT id FROM "EnterpriseRetailDailyClose" WHERE id = ${closeId} AND "organizationId" = ${organizationId} FOR UPDATE`);
    const close = await tx.enterpriseRetailDailyClose.findFirst({ where: { id: closeId, organizationId }, include: { lines: true } });
    if (!close) throw new EnterpriseRetailError("RETAIL_CLOSE_NOT_FOUND", 404);
    const closeScope = await retailFinanceReadSiteScope(organizationId, actorUserId, "CLOSE_CASH", tx);
    if (closeScope !== null && (!close.siteId || !closeScope.includes(close.siteId))) {
      throw new EnterpriseRetailError("RETAIL_SITE_ACCESS_DENIED", 403);
    }
    if (close.submittedByUserId === actorUserId) throw new EnterpriseRetailError("RETAIL_CLOSE_SELF_VALIDATION_FORBIDDEN", 409);
    if (close.status !== "SUBMITTED" || close.revision !== input.revision) throw new EnterpriseRetailError("RETAIL_CLOSE_CONFLICT", 409);
    for (const line of close.lines.filter((item) => item.cashSessionId)) {
      const cashSession = await tx.enterpriseCashSession.findFirst({ where: { id: line.cashSessionId as string, organizationId } });
      if (!cashSession || cashSession.cashierUserId !== close.submittedByUserId) throw new EnterpriseRetailError("RETAIL_CLOSE_CONFLICT", 409, { cashSessionId: line.cashSessionId });

      if (cashSession.status !== "PENDING_VALIDATION") {
        const alreadyDecided = (input.decision === "APPROVE" && cashSession.status === "CLOSED")
          || (input.decision === "REJECT" && cashSession.status === "REJECTED");
        if (alreadyDecided) continue;
        throw new EnterpriseRetailError("RETAIL_CLOSE_CONFLICT", 409, { cashSessionId: line.cashSessionId });
      }

      const { approval, decision } = await requireAccountingApprovalDecision({
        organizationId,
        targetEntityType: "EnterpriseCashSession",
        targetEntityId: cashSession.id,
        actorUserId,
      });
      await decideAccountingApproval(tx, {
        organizationId,
        approvalId: approval.id,
        approvalRevision: approval.revision,
        actorUserId,
        status: input.decision === "APPROVE" ? "APPROVED" : "REJECTED",
        decisionComment: input.reason,
        selfApprovalOverride: decision.selfApprovalOverride,
      });
      if (input.decision === "APPROVE") {
        await tx.enterpriseCashDiscrepancy.updateMany({ where: { organizationId, cashSessionId: cashSession.id, status: "PENDING" }, data: { status: "PENDING_QUALIFICATION" } });
      }
      const nextCashStatus = input.decision === "APPROVE" ? "CLOSED" : "REJECTED";
      await tx.enterpriseCashSession.update({
        where: { id: cashSession.id },
        data: input.decision === "APPROVE"
          ? { status: nextCashStatus, validatedByUserId: actorUserId, validatedAt: new Date(), rejectedAt: null, revision: { increment: 1 } }
          : { status: nextCashStatus, validatedByUserId: actorUserId, validatedAt: null, rejectedAt: new Date(), revision: { increment: 1 } },
      });
      await publishFinanceEvent(tx, {
        organizationId,
        entityType: "EnterpriseCashSession",
        entityId: cashSession.id,
        eventType: input.decision === "APPROVE" ? "CASH_SESSION_CLOSED" : "CASH_SESSION_REJECTED",
        summary: `Cash session ${cashSession.number}: ${nextCashStatus}`,
        actorUserId,
        fromStatus: "PENDING_VALIDATION",
        toStatus: nextCashStatus,
        metadataJson: { approvalId: approval.id, dailyClose: true, ...(input.reason ? { reason: input.reason.slice(0, 500) } : {}) },
      });
    }
    const nextStatus = input.decision === "APPROVE" ? "APPROVED" : "REJECTED";
    const updated = await tx.enterpriseRetailDailyClose.update({ where: { id: close.id }, data: { status: nextStatus, validatedByUserId: actorUserId, validatedAt: input.decision === "APPROVE" ? new Date() : null, rejectedAt: input.decision === "REJECT" ? new Date() : null, rejectionReason: input.decision === "REJECT" ? input.reason || null : null, revision: { increment: 1 } } });
    await publishFinanceEvent(tx, { organizationId, entityType: "EnterpriseRetailDailyClose", entityId: close.id, eventType: `RETAIL_DAILY_CLOSE_${nextStatus}`, summary: `Clôture ${close.number}: ${nextStatus}`, actorUserId, fromStatus: close.status, toStatus: nextStatus, metadataJson: input.reason ? { reason: input.reason.slice(0, 500) } : undefined });
    return updated;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 30000 });
  return result;
}

export async function getRetailDashboard(organizationId: string, from?: Date, to?: Date) {
  const dateFrom = from || new Date(new Date().setHours(0, 0, 0, 0));
  const dateTo = to || new Date();
  const dateFilter = { gte: dateFrom, lte: dateTo };
  const [configuration, providers, accounts, warehouses, catalogItems, inventoryItems, sales, mobileMoney, topups, closes] = await Promise.all([
    prisma.enterpriseRetailConfiguration.findUnique({ where: { organizationId } }),
    prisma.enterpriseRetailProvider.findMany({ where: { organizationId, isActive: true }, orderBy: { label: "asc" } }),
    prisma.enterpriseFinancialAccount.findMany({ where: { organizationId, status: "ACTIVE", archivedAt: null, accountType: { in: ["CASH", "MOBILE_MONEY", "BANK", "CLEARING"] } }, orderBy: [{ accountType: "asc" }, { name: "asc" }], select: { id: true, code: true, name: true, accountType: true, currencyCode: true, operationalBalance: true, siteId: true } }),
    prisma.enterpriseWarehouse.findMany({ where: { organizationId, status: "ACTIVE", archivedAt: null }, orderBy: { name: "asc" }, include: { site: { select: { id: true, name: true } }, storageLocations: { where: { status: "ACTIVE", archivedAt: null }, select: { id: true, code: true, name: true } } } }),
    prisma.enterpriseCatalogItem.findMany({ where: { organizationId, status: "ACTIVE", archivedAt: null }, orderBy: { name: "asc" }, take: 400, select: { id: true, code: true, sku: true, name: true, itemType: true, indicativeSalePrice: true, indicativeCost: true, currency: true, trackInventory: true } }),
    prisma.enterpriseInventoryItem.findMany({ where: { organizationId, status: "ACTIVE", archivedAt: null }, select: { id: true, catalogItemId: true, balances: { select: { warehouseId: true, storageLocationId: true, stockLotId: true, quantityOnHand: true, quantityReserved: true } } } }),
    prisma.enterpriseRetailSale.findMany({ where: { organizationId, soldAt: dateFilter }, orderBy: { soldAt: "desc" }, take: 100, include: { lines: true, tenders: true } }),
    prisma.enterpriseMobileMoneyTransaction.findMany({ where: { organizationId, occurredAt: dateFilter }, orderBy: { occurredAt: "desc" }, take: 100 }),
    prisma.enterpriseTelcoTopup.findMany({ where: { organizationId, occurredAt: dateFilter }, orderBy: { occurredAt: "desc" }, take: 100 }),
    prisma.enterpriseRetailDailyClose.findMany({ where: { organizationId, businessDate: dateFilter }, orderBy: { businessDate: "desc" }, take: 30, include: { lines: true } }),
  ]);
  const activeSales = sales.filter((item) => item.status === "COMPLETED");
  const confirmedMobile = mobileMoney.filter((item) => item.status === "CONFIRMED");
  const successfulTopups = topups.filter((item) => item.status === "SUCCESS");
  return {
    configuration,
    providers,
    accounts,
    warehouses,
    catalogItems,
    inventoryItems,
    metrics: {
      salesCount: activeSales.length,
      salesRevenue: money(sumDecimals(activeSales.map((item) => item.grandTotal))).toFixed(),
      mobileMoneyDeposits: money(sumDecimals(confirmedMobile.filter((item) => item.transactionType === "DEPOSIT").map((item) => item.principalAmount))).toFixed(),
      mobileMoneyWithdrawals: money(sumDecimals(confirmedMobile.filter((item) => item.transactionType === "WITHDRAWAL").map((item) => item.principalAmount))).toFixed(),
      mobileMoneyCommission: money(sumDecimals(confirmedMobile.map((item) => item.providerCommissionAmount))).toFixed(),
      topupRevenue: money(sumDecimals(successfulTopups.map((item) => item.saleAmount))).toFixed(),
      topupMargin: money(sumDecimals(successfulTopups.map((item) => item.marginAmount))).toFixed(),
      pendingCloses: closes.filter((item) => item.status === "SUBMITTED").length,
    },
    recent: {
      sales,
      mobileMoney: mobileMoney.map((item) => ({ ...item, customerPhoneMasked: phoneForList(item.customerPhone) })),
      topups: topups.map((item) => ({ ...item, destinationPhoneMasked: phoneForList(item.destinationPhone) })),
      closes,
    },
    range: { from: dateFrom.toISOString(), to: dateTo.toISOString() },
  };
}
