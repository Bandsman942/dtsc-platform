import { Prisma } from "@prisma/client";

/** Read-only tenant-scoped diagnostic. No account, mapping or journal is
 * changed. A zero count does not authorize cutover: dataset and operational
 * certification are independent, mandatory prerequisites. */
export async function readSyscohadaCutoverPreflightTx(tx:Prisma.TransactionClient,organizationId:string) {
  const [config,versions,pendingBatches,pendingEvents,openReturns,openTransfers,unissuedInvoices,pools]=await Promise.all([
    tx.enterpriseFinanceConfiguration.findUnique({where:{organizationId},select:{functionalCurrencyCode:true,inventoryValuationMethod:true,revision:true}}),
    tx.enterpriseJournalEntry.groupBy({by:["postingVersion","status"],where:{organizationId,status:{in:["POSTED","REVERSED"]}},_count:{_all:true},orderBy:[{postingVersion:"asc"},{status:"asc"}]}),
    tx.enterprisePostingBatch.count({where:{organizationId,status:{in:["PENDING","PROCESSING","FAILED"]}}}),
    tx.enterpriseInventoryAccountingEvent.count({where:{organizationId,status:{in:["PENDING","APPROVED"]}}}),
    tx.enterpriseSupplierReturnRequest.count({where:{organizationId,status:{in:["PENDING_APPROVAL","APPROVED","DISPATCHED"]}}}),
    tx.enterpriseInventoryTransferValuation.count({where:{organizationId,status:{in:["PREPARED","IN_TRANSIT"]}}}),
    tx.enterpriseSupplierInvoice.count({where:{organizationId,purchaseReceiptId:{not:null},status:{notIn:["POSTED","PARTIALLY_PAID","PAID","CANCELLED","REJECTED"]}}}),
    tx.$queryRaw<Array<{currencyCode:string;activePools:bigint;residualPools:bigint;mixedCostPools:bigint;capitalizedPools:bigint;capitalizedResidualPools:bigint}>>(Prisma.sql`
      WITH pools AS (
        SELECT l."inventoryItemId",l."warehouseId",l."currencyCode",
          BOOL_OR(l."exactTotalCostBasis") AS residual,
          COUNT(DISTINCT l."unitCost")>1 AS mixed,
          BOOL_OR(s.id IS NOT NULL) AS capitalized
        FROM "EnterpriseInventoryCostLayer" l
        LEFT JOIN "EnterpriseInventoryAcquisitionCostSupplement" s
          ON s."organizationId"=l."organizationId" AND s."costLayerId"=l.id
        WHERE l."organizationId"=${organizationId} AND l."remainingQuantity">0
        GROUP BY l."inventoryItemId",l."warehouseId",l."currencyCode"
      )
      SELECT "currencyCode",COUNT(*) AS "activePools",
        COUNT(*) FILTER(WHERE residual) AS "residualPools",
        COUNT(*) FILTER(WHERE mixed) AS "mixedCostPools",
        COUNT(*) FILTER(WHERE capitalized) AS "capitalizedPools",
        COUNT(*) FILTER(WHERE capitalized AND residual) AS "capitalizedResidualPools"
      FROM pools GROUP BY "currencyCode" ORDER BY "currencyCode"
    `),
  ]);
  const inventoryPools=pools.map(row=>({currencyCode:row.currencyCode,activePools:row.activePools.toString(),residualPools:row.residualPools.toString(),mixedCostPools:row.mixedCostPools.toString(),capitalizedPools:row.capitalizedPools.toString(),capitalizedResidualPools:row.capitalizedResidualPools.toString()}));
  const operationalBlockers=[
    ...(!config||config.inventoryValuationMethod!=="WEIGHTED_AVERAGE"?["CUMP_CONFIGURATION_REQUIRED"]:[]),
    ...(pendingBatches?["POSTING_BATCHES_TO_RECONCILE"]:[]),
    ...(pendingEvents?["INVENTORY_EVENTS_TO_RECONCILE"]:[]),
    ...(openReturns?["SUPPLIER_RETURNS_TO_RECONCILE"]:[]),
    ...(openTransfers?["TRANSFERS_TO_RECONCILE"]:[]),
    ...(unissuedInvoices?["PURCHASE_INVOICES_TO_RECONCILE"]:[]),
    ...(pools.length?["OPEN_COST_POOLS_REQUIRE_POLICY_ORIGIN_PROOF"]:[]),
    ...(pools.some(row=>row.mixedCostPools>BigInt(0))?["MIXED_COST_POOLS_REQUIRE_ALLOCATION_PROOF"]:[]),
    ...(pools.some(row=>row.capitalizedResidualPools>BigInt(0))?["CAPITALIZED_RESIDUAL_POOLS_REQUIRE_ALLOCATION_PROOF"]:[]),
  ];
  return {mode:"READ_ONLY" as const,configuration:config,historyByPostingVersion:versions.map(row=>({postingVersion:row.postingVersion,status:row.status,count:row._count._all})),inventoryPools,pendingBatches,pendingEvents,openReturns,openTransfers,unissuedInvoices,operationalBlockers,canActivate:false as const};
}
