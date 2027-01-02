import { Prisma } from "@prisma/client";
import { EnterpriseDomainError } from "@/lib/enterprise/common/errors";
import { requireInventoryStockAuthorityTx } from "@/lib/enterprise/inventory/service";
import { resolveEnterpriseModuleAccess } from "@/lib/enterprise/module-access";
import { money, sumDecimals } from "@/lib/enterprise/accounting/helpers";
import { readActiveRetailInvoiceStockHoldsTx } from "@/lib/enterprise/retail/invoice-stock-holds";
import { resolveSemanticPostingAccount } from "@/lib/enterprise/accounting/semantic-account-resolver";
import { EnterpriseAccountingError } from "@/lib/enterprise/accounting/errors";
import { allocateHistoricalCreditLines } from "@/lib/enterprise/accounting/historical-credit-tax";
import { resolvePurchaseLineUnits } from "@/lib/enterprise/procurement/purchase-line-units";
import { exactInventoryQuantity } from "@/lib/enterprise/inventory/quantity-policy";
import { inventoryCostLayerValue } from "@/lib/enterprise/accounting/inventory-cost-basis";
import { proveOrdinaryPurchaseLossHistoryTx } from "@/lib/enterprise/accounting/inventory-purchase-loss-history-proof";
import { assertSupplierReturnSettlementCoveredTx } from "@/lib/enterprise/accounting/supplier-return-settlement";
import { assertSupplierReturnJournalBasisTx, assertReconciledMixedSupplierReturnPoolTx, hasHistoricalMixedSupplierReturnPoolTx, deriveCapitalizedSupplierReturnTx, deriveSupplierReturnTaxTx, readPriorReconciledSupplierReturnCreditsTx } from "@/lib/enterprise/accounting/supplier-return-credit-reconciliation";

export type SupplierReturnCoordinates = {
  inventoryItemId: string; warehouseId: string; storageLocationId?: string | null; stockLotId?: string | null;
  quantity: Prisma.Decimal.Value; supplierReturnSourceMovementId: string;
};

function blocked(code: string): never { throw new EnterpriseDomainError(code, 409); }

/** The first supported return is deliberately narrow: an identified, isolated
 * lot from a unique original receipt in its original warehouse, with a
 * posted matching supplier invoice and equal current/original unit costs.
 * Never guess allocation across suppliers, currencies or transferred stock.
 * Only proven historical independent recoverable standard VAT is supported.
 * Run this again in the same serializable transaction as any future dispatch. */
export async function inspectSupplierReturnTx(tx: Prisma.TransactionClient, organizationId: string, actorUserId: string, input: SupplierReturnCoordinates, options?: { historicalIntent?: { requestId:string;status:"PENDING_APPROVAL"|"APPROVED" }; at?:Date }) {
  await requireInventoryStockAuthorityTx(tx, organizationId, actorUserId, input.warehouseId);
  const qty = new Prisma.Decimal(input.quantity);
  if (!qty.gt(0) || qty.decimalPlaces() > 6 || !input.stockLotId) blocked("SUPPLIER_RETURN_QUANTITY_INVALID");
  const origin = await tx.enterpriseStockMovement.findFirst({
    where: { organizationId, id: input.supplierReturnSourceMovementId, movementType: "PURCHASE_RECEIPT", direction: "IN",
      sourceEntityType: "EnterprisePurchaseReceipt", inventoryItemId: input.inventoryItemId, warehouseId: input.warehouseId,
      storageLocationId: input.storageLocationId || null, stockLotId: input.stockLotId },
    include: { inventoryItem: { include: { catalogItem: { select: { id: true, trackInventory: true, status: true, archivedAt: true, unitOfMeasure: { select: { id: true, code: true, decimalScale: true, status: true, archivedAt: true } } } } } },
      stockLot: true, warehouse: { select: { status: true, archivedAt: true } } },
  });
  if (!origin?.stockLot || !origin.sourceEntityId || !origin.sourceLineId || origin.inventoryItem.status !== "ACTIVE" ||
    origin.inventoryItem.archivedAt || !origin.inventoryItem.lotTracking || !origin.inventoryItem.catalogItem.trackInventory ||
    origin.inventoryItem.catalogItem.status !== "ACTIVE" || origin.inventoryItem.catalogItem.archivedAt ||
    origin.stockLot.archivedAt || origin.warehouse.status !== "ACTIVE" || origin.warehouse.archivedAt) blocked("SUPPLIER_RETURN_ORIGIN_INVALID");
  if (!["BLOCKED", "QUARANTINED"].includes(origin.stockLot.status)) blocked("SUPPLIER_RETURN_ISOLATE_FIRST");
  const catalogItemId = origin.inventoryItem.catalogItemId;
  const coordinates = { organizationId, inventoryItemId: origin.inventoryItemId, warehouseId: origin.warehouseId };
  const [reservations, holds, pendingAdjustment, transfer, count] = await Promise.all([
    tx.enterpriseInventoryReservation.count({ where: { ...coordinates, status: "ACTIVE", OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] } }),
    readActiveRetailInvoiceStockHoldsTx(tx, { organizationId, warehouseId: origin.warehouseId, inventoryItemIds: [origin.inventoryItemId] }),
    tx.enterpriseStockAdjustment.count({ where: { ...coordinates, status: "PENDING_APPROVAL" } }),
    tx.enterpriseStockTransfer.count({ where: { organizationId, status: { in: ["DRAFT", "PENDING_APPROVAL", "APPROVED", "IN_TRANSIT"] }, OR: [{ sourceWarehouseId: origin.warehouseId }, { destinationWarehouseId: origin.warehouseId }], lines: { some: { inventoryItemId: origin.inventoryItemId } } } }),
    tx.enterpriseInventoryCount.count({ where: { organizationId, warehouseId: origin.warehouseId, status: { in: ["DRAFT", "IN_PROGRESS", "SUBMITTED", "APPROVED"] }, lines: { some: { inventoryItemId: origin.inventoryItemId } } } }),
  ]);
  if (reservations || holds.length || pendingAdjustment || transfer || count) blocked("SUPPLIER_RETURN_OPEN_OPERATIONS");
  const [pharmacy, sector, receipt, receiptLink, lotMovements, balance, physical, config, layers, receiptValue] = await Promise.all([
    tx.pharmacyProductExtension.count({ where: { organizationId, catalogItemId } }),
    tx.enterpriseSectorInventoryEvent.count({ where: { organizationId, catalogItemId } }),
    tx.enterprisePurchaseReceipt.findFirst({ where: { organizationId, id: origin.sourceEntityId }, include: { purchase: true, items: { where: { id: origin.sourceLineId }, include: { purchaseItem: true } } } }),
    tx.enterprisePurchaseReceiptOperationalLink.findFirst({ where: { organizationId, purchaseReceiptId: origin.sourceEntityId, status: "POSTED", warehouseId: origin.warehouseId } }),
    tx.enterpriseStockMovement.groupBy({ by: ["direction", "movementType"], where: { organizationId, stockLotId: origin.stockLotId }, _sum: { quantity: true }, _count: { _all: true } }),
    tx.enterpriseInventoryBalance.findMany({ where: { organizationId, inventoryItemId: origin.inventoryItemId, warehouseId: origin.warehouseId, stockLotId: origin.stockLotId, storageLocationId: origin.storageLocationId }, select: { quantityOnHand: true, quantityReserved: true }, take: 2 }),
    tx.enterpriseInventoryBalance.aggregate({ where: { organizationId, inventoryItemId: origin.inventoryItemId, warehouseId: origin.warehouseId }, _sum: { quantityOnHand: true } }),
    tx.enterpriseFinanceConfiguration.findUnique({ where: { organizationId }, select: { automaticPostingEnabled: true, inventoryValuationMethod: true, functionalCurrencyCode: true } }),
    tx.enterpriseInventoryCostLayer.findMany({ where: { organizationId, inventoryItemId: origin.inventoryItemId, warehouseId: origin.warehouseId, remainingQuantity: { gt: 0 } } }),
    tx.enterpriseInventoryAccountingEvent.findFirst({ where: { organizationId, stockMovementId: origin.id, eventType: "RECEIPT", status: "POSTED", journalEntryId: { not: null } } }),
  ]);
  if (pharmacy || sector) blocked("STOCK_RECLASS_SECTOR_AUTHORITY");
  const receiptItem = receipt?.items[0];
  if (!receipt || !receiptItem || !receiptLink || !receipt.purchase.supplierId || receipt.purchase.archivedAt ||
    receipt.purchase.status === "CANCELLED" || receipt.purchase.status === "REJECTED") blocked("SUPPLIER_RETURN_ORIGIN_INVALID");
  // The whole local lot must have one incoming receipt. Transferred, mixed and
  // re-entered batches need an explicit provenance allocation workflow.
  const incoming = lotMovements.filter((row) => row.direction === "IN");
  const outgoing = lotMovements.filter((row) => row.direction === "OUT");
  if (incoming.length !== 1 || incoming[0].movementType !== "PURCHASE_RECEIPT" || incoming[0]._count._all !== 1 ||
    !new Prisma.Decimal(incoming[0]._sum.quantity || 0).equals(origin.quantity) ||
    outgoing.some((row) => !["SUPPLIER_RETURN_OUT","LOT_WRITE_OFF"].includes(row.movementType))) blocked("SUPPLIER_RETURN_PROVENANCE_AMBIGUOUS");
  const alreadyReturned = sumDecimals(outgoing.filter(row=>row.movementType==="SUPPLIER_RETURN_OUT").map(row=>row._sum.quantity || 0));
  const alreadyLost = sumDecimals(outgoing.filter(row=>row.movementType==="LOT_WRITE_OFF").map(row=>row._sum.quantity || 0));
  const remaining = origin.quantity.minus(alreadyReturned).minus(alreadyLost);
  if (balance.length !== 1 || !balance[0].quantityOnHand.equals(remaining) || qty.gt(remaining) ||
    !balance[0].quantityReserved.isZero() || qty.gt(balance[0].quantityOnHand.minus(balance[0].quantityReserved))) blocked("SUPPLIER_RETURN_QUANTITY_INVALID");
  if (!config?.automaticPostingEnabled || config.inventoryValuationMethod !== "WEIGHTED_AVERAGE" || !receiptValue ||
    !receiptValue.quantity.equals(origin.quantity) ||
    receiptValue.currencyCode !== receipt.purchase.currency || !receiptValue.unitCost.gt(0) ||
    (!receiptValue.exactTotalCostBasis && !receiptValue.totalCost.equals(money(origin.quantity.times(receiptValue.unitCost))))) blocked("SUPPLIER_RETURN_VALUATION_REQUIRED");
  const originLayer = layers.find((layer) => layer.sourceMovementId === origin.id);
  // First foreign-currency contract: no tax, conversion, prior movement,
  // residual valuation, payment, or other GL attribution. The dedicated
  // historical reader proves both original journal pairs and exact amount.
  // Never pass foreign amounts to the identity-currency path below.
  if(receiptValue.currencyCode!==config.functionalCurrencyCode){
    if(!originLayer||outgoing.length||receiptValue.exactTotalCostBasis||originLayer.exactTotalCostBasis||
      layers.length!==1||!originLayer.remainingQuantity.eq(origin.quantity))blocked("SUPPLIER_RETURN_VALUATION_REQUIRED");
    const [invoices,itemLink]=await Promise.all([
      tx.enterpriseSupplierInvoice.findMany({where:{organizationId,purchaseReceiptId:receipt.id,purchaseId:receipt.purchaseId,supplierId:receipt.purchase.supplierId,
        archivedAt:null,status:{notIn:["CANCELLED","REJECTED"]}},include:{items:true,threeWayMatch:true},take:2}),
      tx.enterprisePurchaseItemCatalogLink.findFirst({where:{organizationId,purchaseItemId:receiptItem.purchaseItemId,catalogItemId,expectedItemType:"GOODS"}}),
    ]);
    if(invoices.length!==1||!itemLink)blocked("SUPPLIER_RETURN_INVOICE_REQUIRED");
    const invoice=invoices[0],invoiceItem=invoice.items[0];
    if(invoice.items.length!==1||!invoiceItem||invoiceItem.catalogItemId!==catalogItemId||!invoice.taxTotal.isZero()||!invoiceItem.taxAmount.isZero())
      blocked("SUPPLIER_RETURN_VALUATION_REQUIRED");
    const units=resolvePurchaseLineUnits(organizationId,itemLink,origin.inventoryItem.catalogItem.unitOfMeasure,receiptItem.purchaseItem.quantity);
    if(units.conversion||!units.toStock(receiptItem.quantityReceived).eq(origin.quantity)||!units.toCommercial(qty).eq(qty))
      blocked("SUPPLIER_RETURN_VALUATION_REQUIRED");
    try{
      const [{prepareUntouchedSupplierReturnFxJournalsTx},{resolveEnterpriseBusinessDate},{assertPostingDateCovered}]=await Promise.all([
        import("@/lib/enterprise/accounting/supplier-return-fx-journal-plan"),
        import("@/lib/enterprise/business-context"),
        import("@/lib/enterprise/accounting/periods"),
      ]);
      const date=new Date((await resolveEnterpriseBusinessDate(tx,organizationId,options?.at??new Date()))+"T00:00:00.000Z");
      await assertPostingDateCovered(tx,organizationId,date,{allowSoftClosed:false});
      const intent=options?.historicalIntent;
      const preview=await prepareUntouchedSupplierReturnFxJournalsTx(tx,organizationId,{
        sourceMovementId:origin.id,supplierInvoiceId:invoice.id,quantity:qty,dispatchDate:date,creditDate:date,
        ...(intent?.status==="PENDING_APPROVAL"?{pendingRequestId:intent.requestId}:intent?.status==="APPROVED"?{approvedRequestId:intent.requestId}:{}),
      });
      const {source}=preview;
      if(source.ledgerEvidence.originalLedgerLines!==4||source.ledgerEvidence.otherAcquisitionIds.length||
    (source.ledgerEvidence.basis!=="ISOLATED_ORIGINAL_ENTRIES"&&source.ledgerEvidence.basis!=="ATTRIBUTED_OPEN_EXPENSE_INVOICES")||
    source.ledgerEvidence.otherLedgerLines!==source.ledgerEvidence.otherInvoiceIds.length||
    source.ledgerEvidence.expenseJournalIds.length!==source.ledgerEvidence.otherInvoiceIds.length||
        source.originCostLayerId!==originLayer.id||source.receiptEventId!==receiptValue.id||
        !source.plan.transactionAmount.eq(exactInventoryQuantity(qty).times(receiptValue.unitCost)))
        blocked("SUPPLIER_RETURN_VALUATION_REQUIRED");
      const totalCost=source.plan.transactionAmount,zero=new Prisma.Decimal(0);
      return {origin,receipt,receiptItem,invoice,invoiceItem,originLayer,receiptValue,remaining,currencyCode:receiptValue.currencyCode,
        unitCost:receiptValue.unitCost,creditUnitPrice:invoiceItem.unitPrice,commercial:null,exactTotalCostBasis:false,
        totalCost,recoverableTaxAmount:zero,nonrecoverableTaxAmount:zero,creditTotal:totalCost,historicalFx:true as const,
        historicalFxAccountingDate:date,historicalFxRate:source.historicalRates.receipt,historicalFxFunctionalCurrencyCode:config.functionalCurrencyCode,
        historicalFxFunctionalAmount:source.plan.stockFunctional,
        historicalFxReview:{functionalCurrencyCode:source.plan.functionalCurrencyCode,rate:source.historicalRates.receipt.toFixed(),
          functionalAmount:source.plan.stockFunctional.toFixed(),receiptJournalId:source.receiptJournalId,invoiceJournalId:source.invoiceJournalId,
          stockAccountId:source.stockAccountId,clearingAccountId:source.clearingAccountId,payableAccountId:source.payableAccountId,...(source.ledgerEvidence.expenseJournalIds.length?{attributedExpenseJournals:JSON.stringify(source.ledgerEvidence.expenseJournalIds)}:{})}};
    }catch(error){
      if(error instanceof EnterpriseAccountingError)blocked("SUPPLIER_RETURN_VALUATION_REQUIRED");
      throw error;
    }
  }
  const supplement = originLayer ? await tx.enterpriseInventoryAcquisitionCostSupplement.findFirst({
    where: { organizationId, costLayerId: originLayer.id },
  }) : null;
  const poolUnitCost = supplement?.unitCost || receiptValue.unitCost;
  const residualBasis=Boolean(receiptValue.exactTotalCostBasis);
  if(residualBasis){const [poolMovements,poolLayers]=await Promise.all([tx.enterpriseStockMovement.count({where:coordinates}),tx.enterpriseInventoryCostLayer.count({where:coordinates})]);if(supplement || poolLayers!==1 || poolMovements!==1+outgoing.reduce((sum,row)=>sum+row._count._all,0) || !originLayer?.exactTotalCostBasis || !originLayer.remainingQuantity.eq(remaining))blocked("SUPPLIER_RETURN_VALUATION_REQUIRED");}
  if (supplement) {
    // Sequential capitalized returns may consume only the original receipt
    // and previously coordinated returns. Mixed pools, issues and transfers
    // still require a separate provenance and cost reconciliation.
    const [poolMovements,poolLayers] = await Promise.all([
      tx.enterpriseStockMovement.count({ where: coordinates }),
      tx.enterpriseInventoryCostLayer.count({ where: coordinates }),
    ]);
    const priorMovementCount=outgoing.reduce((sum,row)=>sum+row._count._all,0);
    if (poolMovements !== 1+priorMovementCount || poolLayers !== 1 ||
        !originLayer?.remainingQuantity.equals(remaining) ||
        !supplement.originalUnitCost.equals(receiptValue.unitCost) ||
        !supplement.originalTotalCost.equals(receiptValue.totalCost)) blocked("SUPPLIER_RETURN_NONRECOVERABLE_COST_RECONCILIATION_REQUIRED");
  }
  if (!originLayer || !originLayer.quantity.equals(origin.quantity) || originLayer.remainingQuantity.lt(qty) ||
    !originLayer.totalCost.equals(supplement?.totalCost || receiptValue.totalCost) || !layers.length ||
    layers.some((layer) => layer.currencyCode !== receiptValue.currencyCode || layer.valuationMethod !== "WEIGHTED_AVERAGE") ||
    !sumDecimals(layers.map((layer) => layer.remainingQuantity)).equals(physical._sum.quantityOnHand || 0)) blocked("SUPPLIER_RETURN_VALUATION_REQUIRED");
  // A depleted layer can hide a historical mixed pool from the active-layer
  // query. Until ordinary CUMP consumption has explicit allocation proof,
  // route it through the same full-history guard, not the same-cost path.
  const mixedPool=layers.some(layer=>!layer.unitCost.equals(poolUnitCost))||
    await hasHistoricalMixedSupplierReturnPoolTx(tx,organizationId,{
      inventoryItemId:origin.inventoryItemId,warehouseId:origin.warehouseId,unitCost:poolUnitCost,
    });
  // A loss anywhere in the pool can consume the accounting layer of an
  // otherwise physically untouched lot. Authenticate the entire purchase,
  // loss and reconciled debt-only return history before permitting another.
  const poolLoss=await tx.enterpriseStockMovement.findFirst({where:{...coordinates,direction:"OUT",movementType:"LOT_WRITE_OFF"},select:{id:true}});
  if(poolLoss||!alreadyLost.isZero()){
    if(supplement||residualBasis)blocked("SUPPLIER_RETURN_VALUATION_REQUIRED");
    try{
      await proveOrdinaryPurchaseLossHistoryTx(tx,organizationId,{
        inventoryItemId:origin.inventoryItemId,warehouseId:origin.warehouseId,currencyCode:receiptValue.currencyCode,
      });
      const raw=exactInventoryQuantity(qty).times(poolUnitCost);
      const before=layers.reduce((sum,layer)=>sum.plus(exactInventoryQuantity(layer.remainingQuantity).times(layer.unitCost)),exactInventoryQuantity(0));
      const after=layers.reduce((sum,layer)=>sum.plus(exactInventoryQuantity(layer.id===originLayer.id?layer.remainingQuantity.minus(qty):layer.remainingQuantity).times(layer.unitCost)),exactInventoryQuantity(0));
      if(!raw.eq(money(raw))||!before.minus(after).eq(raw)||!money(before).minus(money(after)).eq(raw))blocked("SUPPLIER_RETURN_VALUATION_REQUIRED");
    }catch(error){if(error instanceof EnterpriseAccountingError)blocked("SUPPLIER_RETURN_VALUATION_REQUIRED");throw error;}
  }else if(mixedPool){
    if(supplement||residualBasis)blocked("SUPPLIER_RETURN_VALUATION_REQUIRED");
    try{
      await assertReconciledMixedSupplierReturnPoolTx(tx,organizationId,{inventoryItemId:origin.inventoryItemId,warehouseId:origin.warehouseId,
        currencyCode:receiptValue.currencyCode,originMovementId:origin.id,originLayerId:originLayer.id});
      // An ordinary lot can be reversed at its own exact purchase cost only.
      // Do not create a rounding residual in a heterogeneous pool.
      if(!exactInventoryQuantity(qty).times(poolUnitCost).eq(money(exactInventoryQuantity(qty).times(poolUnitCost))))blocked("SUPPLIER_RETURN_VALUATION_REQUIRED");
    }catch(error){if(error instanceof EnterpriseAccountingError)blocked("SUPPLIER_RETURN_VALUATION_REQUIRED");throw error;}
  }
  const [journal, invoices, itemLink] = await Promise.all([
    tx.enterpriseJournalEntry.findFirst({ where: { organizationId, id: receiptValue.journalEntryId!, status: "POSTED", postingEvent: "INVENTORY_RECEIPT_VALUED", sourceEntityType: "EnterpriseInventoryAccountingEvent", sourceEntityId: receiptValue.id }, include: { lines: true } }),
    tx.enterpriseSupplierInvoice.findMany({ where: { organizationId, purchaseReceiptId: receipt.id, purchaseId: receipt.purchaseId, supplierId: receipt.purchase.supplierId,
      archivedAt: null, status: { notIn: ["CANCELLED", "REJECTED"] } }, include: { items: true, threeWayMatch: true }, take: 2 }),
    tx.enterprisePurchaseItemCatalogLink.findFirst({ where: { organizationId, purchaseItemId: receiptItem.purchaseItemId, catalogItemId, expectedItemType: "GOODS" } }),
  ]);
  if (!journal || !itemLink) blocked("SUPPLIER_RETURN_VALUATION_REQUIRED");
  const units = resolvePurchaseLineUnits(organizationId, itemLink, origin.inventoryItem.catalogItem.unitOfMeasure, receiptItem.purchaseItem.quantity);
  const receivedStock = units.toStock(receiptItem.quantityReceived);
  if (origin.quantity.gt(receivedStock)) blocked("SUPPLIER_RETURN_ORIGIN_INVALID");
  // A split lot can hold a fractional package, but a return must be exactly
  // representable in the original invoice unit. Never use today’s factor.
  const commercialQuantity = units.toCommercial(qty);
  const factor = new Prisma.Decimal(units.conversion?.factor ?? 1);
  const creditUnitPrice = receiptItem.purchaseItem.unitPrice;
  if (units.conversion) {
    // Restrict this first path to exact, homogeneous physical unit costs.
    // Capitalized VAT and residual-total layers need separate allocation proof.
    if ((supplement && residualBasis) || (residualBasis ? !receiptValue.totalCost.eq(money(exactInventoryQuantity(units.toCommercial(origin.quantity)).times(creditUnitPrice))) : layers.some(layer=>layer.exactTotalCostBasis) || !exactInventoryQuantity(receiptValue.unitCost).times(factor).eq(creditUnitPrice))) blocked("SUPPLIER_RETURN_VALUATION_REQUIRED");
  } else {
    if(residualBasis)blocked("SUPPLIER_RETURN_VALUATION_REQUIRED");
    units.toCommercial(origin.quantity);
  }
  const commercial = units.conversion ? { commercialQuantity, commercialUnitPrice: creditUnitPrice,
    commercialUnitCode: units.conversion.sourceCode, commercialConversionId: units.conversion.conversionId,
    commercialConversionFactor: factor } : null;
  if (invoices.length !== 1) blocked("SUPPLIER_RETURN_INVOICE_REQUIRED");
  const invoice = invoices[0];
  const invoiceItems = invoice.items.filter((line) => line.catalogItemId === catalogItemId);
  if (!["POSTED", "PARTIALLY_PAID", "PAID"].includes(invoice.status) || !invoice.postedAt || invoice.currencyCode !== receiptValue.currencyCode ||
    invoice.threeWayMatch?.status !== "MATCHED" ||
    invoice.items.length !== 1 || invoiceItems.length !== 1 || !invoiceItems[0].quantity.equals(receiptItem.quantityReceived) ||
    !invoiceItems[0].unitPrice.equals(creditUnitPrice) || (!residualBasis && !exactInventoryQuantity(receiptValue.unitCost).times(factor).eq(creditUnitPrice)) ||
    !invoiceItems[0].netAmount.equals(money(exactInventoryQuantity(receiptItem.quantityReceived).times(creditUnitPrice)))) blocked("SUPPLIER_RETURN_INVOICE_REQUIRED");
  if(poolLoss&&(!invoice.taxTotal.isZero()||commercial))blocked("SUPPLIER_RETURN_VALUATION_REQUIRED");
  const [invoiceJournal, credits] = await Promise.all([
    tx.enterpriseJournalEntry.findFirst({ where: { organizationId, sourceEntityType: "EnterpriseSupplierInvoice", sourceEntityId: invoice.id, postingEvent: "SUPPLIER_INVOICE_POSTED", status: "POSTED" }, include: { lines: true } }),
    tx.enterpriseSupplierCreditNote.count({ where: { organizationId, supplierInvoiceId: invoice.id, status: { notIn: ["CANCELLED", "REJECTED"] } } }),
  ]);
  if (!invoiceJournal || !invoice.subtotal.equals(invoiceItems[0].netAmount) || !invoice.taxTotal.equals(invoiceItems[0].taxAmount) || !invoice.taxTotal.equals(receiptItem.purchaseItem.taxAmount) || !invoice.grandTotal.equals(invoice.subtotal.plus(invoice.taxTotal))) blocked("SUPPLIER_RETURN_INVOICE_REQUIRED");
  let prior: Awaited<ReturnType<typeof readPriorReconciledSupplierReturnCreditsTx>> = [];
  try {
    if(credits || invoice.amountCredited.gt(0) || !alreadyReturned.isZero()){
      const reconciledReturns=await tx.enterpriseSupplierReturnRequest.findMany({where:{organizationId,supplierInvoiceId:invoice.id,status:"RECONCILED"},orderBy:[{dispatchedAt:"asc"},{id:"asc"}]});
      prior=await readPriorReconciledSupplierReturnCreditsTx(tx,organizationId,{
        supplierInvoiceId:invoice.id,sourceMovementId:origin.id,originCostLayerId:originLayer.id,
        receiptAccountingEventId:receiptValue.id,original:invoiceItems[0],currencyCode:invoice.currencyCode,
        commercialConversionId:commercial?.commercialConversionId, stockFactor:factor,
        ...(supplement||residualBasis?{}:{receiptScope:{receiptId:receipt.id,receiptItemId:receiptItem.id,purchaseId:receipt.purchaseId,
          inventoryItemId:origin.inventoryItemId,warehouseId:origin.warehouseId,supplierId:invoice.supplierId}}),
      },reconciledReturns);
      const sameOriginReturns=reconciledReturns.filter(row=>row.sourceMovementId===origin.id);
      if(prior.length!==credits || !sumDecimals(sameOriginReturns.map(row=>row.quantity)).equals(alreadyReturned) ||
          !sumDecimals(reconciledReturns.map(row=>row.settlementPayableAmount ?? row.totalCost.plus(row.recoverableTaxAmount))).equals(invoice.amountCredited)) blocked("SUPPLIER_RETURN_INVOICE_REQUIRED");
    }
  } catch(error) { if(error instanceof EnterpriseAccountingError) blocked("SUPPLIER_RETURN_INVOICE_REQUIRED"); throw error; }
  // Nonrecoverable VAT is part of stock acquisition cost. The invoice
  // journal can already debit INVENTORY without a matching cost supplement
  // on the receipt layer. Never infer that the tax is in CUMP from a journal.
  // A historical reconciliation and capitalized-cost proof are required first.
  const nonrecoverable = invoice.taxTotal.gt(0) && !invoiceItems[0].taxRecoveryRequested;
  if (nonrecoverable !== Boolean(supplement)) blocked("SUPPLIER_RETURN_NONRECOVERABLE_COST_RECONCILIATION_REQUIRED");
  if (invoice.taxTotal.lt(0) || (invoice.taxTotal.gt(0) && !nonrecoverable && (!invoice.taxRecoveryVerifiedAt || !invoice.taxRecoveryVerifiedByUserId))) blocked("SUPPLIER_RETURN_TAX_PROOF_REQUIRED");
  // The return must reverse the very same stock and clearing accounts, not a
  // newly remapped account or a sales/expense journal. VAT must be recorded
  // in the historical INPUT register and recoverable tax account.
  let recoverableTaxAmount = new Prisma.Decimal(0);
  let nonrecoverableTaxAmount = new Prisma.Decimal(0);
  try {
    const date = new Date();
    await assertSupplierReturnJournalBasisTx(tx,organizationId,journal,{
      sourceEntityType:"EnterpriseInventoryAccountingEvent",sourceEntityId:receiptValue.id,
      postingEvent:"INVENTORY_RECEIPT_VALUED",currencyCode:invoice.currencyCode,total:receiptValue.totalCost,
    });
    await assertSupplierReturnJournalBasisTx(tx,organizationId,invoiceJournal,{
      sourceEntityType:"EnterpriseSupplierInvoice",sourceEntityId:invoice.id,
      postingEvent:"SUPPLIER_INVOICE_POSTED",currencyCode:invoice.currencyCode,total:invoice.grandTotal,
    });
    if (supplement) {
      nonrecoverableTaxAmount = (await deriveCapitalizedSupplierReturnTx(tx, organizationId, invoiceItems[0], supplement, {
        originCostLayerId: originLayer.id, receiptAccountingEventId: receiptValue.id, invoiceJournalEntryId: invoiceJournal.id,
        currencyCode: invoice.currencyCode, quantity: qty, commercialQuantity, stockFactor:factor,
      }, date, prior)).tax.amount;
    } else if (invoice.taxTotal.gt(0)) {
      try { recoverableTaxAmount = (await deriveSupplierReturnTaxTx(tx, organizationId, invoiceItems[0], invoice.currencyCode, commercialQuantity, date, prior)).amount; }
      catch (error) { if (error instanceof EnterpriseAccountingError) blocked("SUPPLIER_RETURN_TAX_PROOF_REQUIRED"); throw error; }
    }
    const [stockAccount, clearingAccount, payableAccount] = await Promise.all([
      resolveSemanticPostingAccount(tx, { organizationId, mappingKey: "INVENTORY", accountingDate: date }),
      resolveSemanticPostingAccount(tx, { organizationId, mappingKey: "GOODS_RECEIVED_CLEARING", accountingDate: date }),
      resolveSemanticPostingAccount(tx, { organizationId, mappingKey: "ACCOUNTS_PAYABLE", accountingDate: date }),
    ]);
    const balanced = (lines: typeof journal.lines, debitId: string, creditId: string, amount: Prisma.Decimal) =>
      lines.length === 2 && lines.some((line) => line.ledgerAccountId === debitId && line.debit.equals(amount) && line.credit.isZero()) &&
      lines.some((line) => line.ledgerAccountId === creditId && line.credit.equals(amount) && line.debit.isZero());
    if (!balanced(journal.lines, stockAccount.id, clearingAccount.id, receiptValue.totalCost) ||
        journal.functionalCurrencyCode !== invoice.currencyCode || invoiceJournal.functionalCurrencyCode !== invoice.currencyCode) blocked("SUPPLIER_RETURN_VALUATION_REQUIRED");
    if (invoice.taxTotal.isZero()) {
      if (!balanced(invoiceJournal.lines, clearingAccount.id, payableAccount.id, invoice.subtotal)) blocked("SUPPLIER_RETURN_VALUATION_REQUIRED");
    } else {
      const taxAccount=supplement ? stockAccount : await resolveSemanticPostingAccount(tx,{organizationId,mappingKey:"TAX_RECEIVABLE",accountingDate:date});
      if(new Set([stockAccount.id,clearingAccount.id,payableAccount.id,taxAccount.id]).size!==(supplement ? 3 : 4) ||
        invoiceJournal.lines.length!==3 ||
        !invoiceJournal.lines.some(l=>l.ledgerAccountId===clearingAccount.id&&l.debit.equals(invoice.subtotal)&&l.credit.isZero()) ||
        !invoiceJournal.lines.some(l=>l.ledgerAccountId===taxAccount.id&&l.debit.equals(invoice.taxTotal)&&l.credit.isZero()) ||
        !invoiceJournal.lines.some(l=>l.ledgerAccountId===payableAccount.id&&l.credit.equals(invoice.grandTotal)&&l.debit.isZero())) blocked("SUPPLIER_RETURN_TAX_PROOF_REQUIRED");
    }
  } catch (error) {
    if (error instanceof EnterpriseAccountingError) blocked("SUPPLIER_RETURN_VALUATION_REQUIRED");
    throw error;
  }
  const totalCost = residualBasis ? money(inventoryCostLayerValue(originLayer).minus(inventoryCostLayerValue(originLayer,originLayer.remainingQuantity.minus(qty)))) : money(exactInventoryQuantity(qty).times(poolUnitCost));
  const unitCost = residualBasis ? money(exactInventoryQuantity(totalCost).div(qty)) : poolUnitCost;
  if (commercial && !residualBasis && !money(exactInventoryQuantity(originLayer.remainingQuantity).times(unitCost)).minus(money(exactInventoryQuantity(originLayer.remainingQuantity.minus(qty)).times(unitCost))).eq(totalCost)) blocked("SUPPLIER_RETURN_VALUATION_REQUIRED");
  // The prospective credit and physical valuation must still agree after
  // cumulative residual tax/net rounding. Never dispatch a residual that
  // cannot be settled by the current exact-cost posting contract.
  try {
    const [next]=allocateHistoricalCreditLines([invoiceItems[0]],prior,[{sourceInvoiceItemId:invoiceItems[0].id,description:invoiceItems[0].description,quantity:commercialQuantity.toFixed(),unitPrice:creditUnitPrice.toFixed()}],new Date());
    if(!next.netAmount.equals(residualBasis?totalCost:money(exactInventoryQuantity(qty).times(receiptValue.unitCost))) || !next.taxAmount.equals(supplement?nonrecoverableTaxAmount:recoverableTaxAmount) || !next.totalAmount.equals(totalCost.plus(recoverableTaxAmount))) blocked("SUPPLIER_RETURN_VALUATION_REQUIRED");
  } catch(error) { if(error instanceof EnterpriseAccountingError) blocked("SUPPLIER_RETURN_VALUATION_REQUIRED"); throw error; }
  if (!unitCost.gt(0) || (residualBasis && !totalCost.eq(money(exactInventoryQuantity(commercialQuantity).times(creditUnitPrice)))) || !totalCost.gt(0) || totalCost.plus(recoverableTaxAmount).gt("99999999999999.999999")) blocked("SUPPLIER_RETURN_VALUATION_REQUIRED");
  // This combined replay does not yet authenticate claim-based credits.
  // Do not create a new claim that would strand the pool on the next return.
  if(poolLoss)await assertSupplierReturnSettlementCoveredTx(tx,organizationId,invoice,totalCost,invoice.currencyCode);
  const commercialEvidence = commercial ? {...commercial, commercialCapitalizedTax:nonrecoverableTaxAmount} : null;
  return { origin, receipt, receiptItem, invoice, invoiceItem: invoiceItems[0], originLayer, receiptValue,
    remaining, currencyCode: receiptValue.currencyCode, unitCost, creditUnitPrice, commercial:commercialEvidence, exactTotalCostBasis:residualBasis, totalCost, recoverableTaxAmount, nonrecoverableTaxAmount, creditTotal: money(totalCost.plus(recoverableTaxAmount)), historicalFx:false as const };
}

/** No stock-only or global DTSC role may authorize a financial return. */
export async function assertSupplierReturnAccess(organizationId: string, userId: string, approve: boolean) {
  const checks = await Promise.all([
    resolveEnterpriseModuleAccess({ organizationId, userId, moduleCode: "SUPPLIERS_PURCHASES", action: approve ? "approve" : "write" }),
    resolveEnterpriseModuleAccess({ organizationId, userId, moduleCode: "INVENTORY_LOGISTICS", action: approve ? "manage" : "write" }),
    resolveEnterpriseModuleAccess({ organizationId, userId, moduleCode: "FINANCE_INVENTORY", action: approve ? "manage" : "read" }),
    resolveEnterpriseModuleAccess({ organizationId, userId, moduleCode: "FINANCE_PAYABLES", action: "read" }),
  ]);
  if (checks.some((check) => !check.allowed)) throw new EnterpriseDomainError("SUPPLIER_RETURN_PERMISSION_DENIED", 403);
}
