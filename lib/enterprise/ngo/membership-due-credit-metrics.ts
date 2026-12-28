import {Prisma} from "@prisma/client";
import {qualifyNgoMembershipDueReconciliation} from "@/lib/enterprise/ngo/bank-reconciliation-proof";
// Shared read-only projection for administrators and the member's own account.
// Callers supply only due IDs authorized in their own transaction. No bank identities returned.
export async function getMembershipDueCreditMetrics(tx:Prisma.TransactionClient,organizationId:string,dueIds:readonly string[]){
 const ids=[...new Set(dueIds)];
 if(!ids.length)return new Map<string,{linked:Prisma.Decimal;matched:Prisma.Decimal;anomalyCount:number}>();
 if(ids.length>20)throw new Error("NGO_DUE_METRICS_PAGE_LIMIT");
 const rows=await tx.$queryRaw<{dueId:string;linked:Prisma.Decimal;matched:Prisma.Decimal;anomalyCount:number}[]>(Prisma.sql`
  WITH scoped AS (
   SELECT l."membershipDueId" AS "dueId", b."credit",
    (b."currencyCode"=d."currencyCode" AND b."credit">0 AND b."debit"=0) AS valid,
    (b."reconciliationStatus"='MATCHED' AND s."status"='RECONCILED') AS matched
   FROM "EnterpriseNgoBankCreditLink" l
   JOIN "EnterpriseNgoMembershipDue" d ON d."organizationId"=l."organizationId" AND d."id"=l."membershipDueId"
   JOIN "EnterpriseBankStatementLine" b ON b."organizationId"=l."organizationId" AND b."id"=l."bankStatementLineId"
   JOIN "EnterpriseBankStatement" s ON s."organizationId"=b."organizationId" AND s."id"=b."bankStatementId"
   WHERE l."organizationId"=${organizationId} AND l."status"='LINKED' AND l."membershipDueId" IN (${Prisma.join(ids)})
  )
  SELECT "dueId", COALESCE(SUM("credit") FILTER(WHERE valid IS TRUE),0) AS linked,
   COALESCE(SUM("credit") FILTER(WHERE valid IS TRUE AND matched IS TRUE),0) AS matched,
   COUNT(*) FILTER(WHERE valid IS NOT TRUE)::int AS "anomalyCount"
  FROM scoped GROUP BY "dueId"`);
 return new Map(rows.map(row=>[row.dueId,row]));
}
export function summarizeMembershipDueCredits(row:{amount:Prisma.Decimal;status:string},metrics?:{linked:Prisma.Decimal;matched:Prisma.Decimal;anomalyCount:number}){
 const linked=metrics?.linked??new Prisma.Decimal(0);
 const matched=metrics?.matched??new Prisma.Decimal(0);
 const anomalyCount=metrics?.anomalyCount??0;
 const overAttributed=linked.gt(row.amount);
 const comparable=anomalyCount===0&&!overAttributed;
 return {linked,matched,anomalyCount,overAttributed,comparable,
  linkedAmount:comparable?linked.toFixed(6):null,
  matchedAmount:comparable?matched.toFixed(6):null,
  unattributedAmount:comparable&&row.status==="PLANNED"?row.amount.minus(linked).toFixed(6):null};
}

// Read-only reconciliation coverage. This is not a payment receipt, accounting
// entry, entitlement decision, or a claim that all attributed funds are available.
export async function getMembershipDueQualifiedCredits(tx:Prisma.TransactionClient,organizationId:string,dueIds:readonly string[]){
 return qualifyNgoMembershipDueReconciliation(tx,organizationId,dueIds);
}
export function summarizeQualifiedMembershipDueCredits(row:{amount:Prisma.Decimal;status:string},amounts:ReturnType<typeof summarizeMembershipDueCredits>,proof?:Awaited<ReturnType<typeof getMembershipDueQualifiedCredits>> extends Map<string,infer P>?P:never){
 const qualified=new Prisma.Decimal(proof?.qualifiedCredits??"0");
 const comparable=amounts.comparable&&qualified.gte(0)&&qualified.lte(amounts.matched)&&qualified.lte(amounts.linked)&&qualified.lte(row.amount)&&(!amounts.linked.gt(0)||!!proof);
 return {qualifiedAmount:comparable?qualified.toFixed(6):null,
  remainingToVerify:comparable&&row.status==="PLANNED"?row.amount.minus(qualified).toFixed(6):null,
  reconciliationReviewRequired:!comparable||!!proof?.unqualifiedLines||qualified.lt(amounts.linked)};
}
