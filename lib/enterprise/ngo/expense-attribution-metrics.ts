import {Prisma} from "@prisma/client";
// Bounded to the authorized convention. No expense references or identities are returned.
// Historical/released links are excluded. Never add monetary amounts across currencies.
export async function expenseAttributionMetrics(tx:Prisma.TransactionClient,organizationId:string,contractId:string,currency:string|null,budgetAllocated:Prisma.Decimal){
 const rows=await tx.$queryRaw<{totalCount:number;anomalyCount:number;otherCurrencyCount:number;amount:Prisma.Decimal;consistent:Prisma.Decimal}[]>(Prisma.sql`
 WITH scoped AS (
  SELECT a."amount",a."currencyCode",
   (e."status"='APPROVED' AND e."archivedAt" IS NULL
    AND e."budgetLineId" IS NOT DISTINCT FROM a."budgetLineId"
    AND e."currency"=a."currencyCode" AND e."amount"=a."sourceAmount"
    AND shares."used"<=e."amount" AND shares."incompatible"=0
    AND l."projectId" IS NOT DISTINCT FROM a."projectId"
    AND b."currency"=a."currencyCode"
    AND e."expenseDate"::date BETWEEN b."periodStart"::date AND b."periodEnd"::date
    AND (c."startDate" IS NULL OR e."expenseDate"::date>=c."startDate"::date)
    AND (c."endDate" IS NULL OR e."expenseDate"::date<=c."endDate"::date)
    AND a."currencyCode"=${currency??""}) AS consistent
  FROM "EnterpriseNgoExpenseAttribution" a
  JOIN "EnterpriseExpense" e ON e."organizationId"=a."organizationId" AND e."id"=a."expenseId"
  CROSS JOIN LATERAL (
   SELECT COALESCE(SUM(s."amount"),0) AS "used",
    COUNT(*) FILTER (WHERE s."sourceAmount"<>e."amount" OR s."currencyCode"<>e."currency"
     OR s."budgetLineId"<>a."budgetLineId" OR s."projectId"<>a."projectId") AS "incompatible"
   FROM "EnterpriseNgoExpenseAttribution" s
   WHERE s."organizationId"=a."organizationId" AND s."expenseId"=a."expenseId" AND s."status"='LINKED'
  ) shares
  JOIN "EnterpriseBudgetLine" l ON l."organizationId"=a."organizationId" AND l."id"=a."budgetLineId"
  JOIN "EnterpriseBudget" b ON b."organizationId"=l."organizationId" AND b."id"=l."budgetId"
  JOIN "EnterpriseContract" c ON c."organizationId"=a."organizationId" AND c."id"=a."contractId"
  WHERE a."organizationId"=${organizationId} AND a."contractId"=${contractId} AND a."status"='LINKED'
 )
 SELECT COUNT(*)::int AS "totalCount",
 COUNT(*) FILTER(WHERE consistent IS NOT TRUE)::int AS "anomalyCount",
 COUNT(*) FILTER(WHERE "currencyCode"<>${currency??""})::int AS "otherCurrencyCount",
 COALESCE(SUM("amount") FILTER(WHERE "currencyCode"=${currency??""}),0) AS "amount",
 COALESCE(SUM("amount") FILTER(WHERE consistent IS TRUE),0) AS "consistent"
 FROM scoped`);
 const row=rows[0];
 const comparable=!!currency&&row.otherCurrencyCount===0;
 return {totalCount:row.totalCount,anomalyCount:row.anomalyCount,otherCurrencyCount:row.otherCurrencyCount,
 attributedAmount:comparable?row.amount.toFixed(2):null,consistentAmount:comparable?row.consistent.toFixed(2):null,
 disputedAmount:comparable?row.amount.minus(row.consistent).toFixed(2):null,
 notAttributedAmount:comparable?budgetAllocated.minus(row.amount).toFixed(2):null};
}
