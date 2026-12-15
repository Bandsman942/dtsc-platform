import {Prisma} from "@prisma/client";
// A documentary MATCHED flag alone is not a canonical reconciliation proof.
// Qualify complete allocation chains, including split and grouped movements.
// No attribution of unrelated bank lines or assertion of available cash.
type ProofRow={scopeId:string;linkedLines:number;qualifiedLines:number;unqualifiedLines:number;qualifiedCredits:Prisma.Decimal;qualifiedReturns:Prisma.Decimal};
function summarizeProof(r?:ProofRow){
 const zero=new Prisma.Decimal(0),credits=r?.qualifiedCredits??zero,returns=r?.qualifiedReturns??zero;
 const linkedLines=r?.linkedLines??0,qualifiedLines=r?.qualifiedLines??0,unqualifiedLines=r?.unqualifiedLines??0;
 const complete=unqualifiedLines===0&&linkedLines>0;
 return {linkedLines,qualifiedLines,unqualifiedLines,complete,
  qualifiedCredits:credits.toFixed(6),qualifiedReturns:returns.toFixed(6),
  qualifiedNet:complete?credits.minus(returns).toFixed(6):null,scope:"CANONICAL_ALLOCATION_CHAIN" as const};
}
// Internal shared proof engine. Callers must first authorize their own scope.
// Neither a bank label nor a partial match establishes that money was received.
async function qualifyAttributedLines(tx:Prisma.TransactionClient,organizationId:string,attributed:Prisma.Sql){
 const rows=await tx.$queryRaw<ProofRow[]>(Prisma.sql`
 WITH attributed AS (
 ${attributed}
 ), active AS MATERIALIZED (
  SELECT m.* FROM "EnterpriseReconciliationMatch" m WHERE m."organizationId"=${organizationId} AND m.status IN ('RESERVED','CONFIRMED')
 ), relevant_sessions AS (
  SELECT DISTINCT m."reconciliationSessionId" AS id FROM active m JOIN attributed a ON a.id=m."bankStatementLineId"
 ), line_totals AS (
  SELECT "bankStatementLineId" AS id,SUM("matchedAmount") AS amount,COUNT(DISTINCT "reconciliationSessionId") AS sessions,
    BOOL_AND(status='CONFIRMED' AND "confirmedAt" IS NOT NULL AND "matchedAmount">0) AS valid
  FROM active WHERE "bankStatementLineId" IS NOT NULL GROUP BY "bankStatementLineId"
 ), movement_totals AS (
  SELECT "treasuryTransactionId" AS id,SUM("matchedAmount") AS amount,COUNT(DISTINCT "reconciliationSessionId") AS sessions,
    BOOL_AND(status='CONFIRMED' AND "confirmedAt" IS NOT NULL AND "matchedAmount">0) AS valid
  FROM active WHERE "treasuryTransactionId" IS NOT NULL GROUP BY "treasuryTransactionId"
 ), payment_totals AS (
  SELECT "paymentId" AS id,SUM("matchedAmount") AS amount,COUNT(DISTINCT "reconciliationSessionId") AS sessions,
    BOOL_AND(status='CONFIRMED' AND "confirmedAt" IS NOT NULL AND "matchedAmount">0) AS valid
  FROM active WHERE "paymentId" IS NOT NULL GROUP BY "paymentId"
 ), edges AS (
  SELECT m."reconciliationSessionId" AS session_id,m."bankStatementLineId" AS line_id,
   (m.status='CONFIRMED' AND m."confirmedAt" IS NOT NULL AND m."matchedAmount">0
    AND rs.status='COMPLETED' AND rs."completedAt" IS NOT NULL AND rs."approvedByUserId" IS NOT NULL AND rs."approvedByUserId"<>rs."preparedByUserId"
    AND rs."reconciledDifference"=0 AND rs."bankStatementId"=l."bankStatementId" AND rs."financialAccountId"=s."financialAccountId"
    AND s.status='RECONCILED' AND s."currencyCode"=l."currencyCode" AND l."reconciliationStatus"='MATCHED'
    AND rs."periodStart"=s."periodStart" AND rs."periodEnd"=s."periodEnd"
    AND t."financialAccountId"=s."financialAccountId" AND t.status='CONFIRMED' AND t."reconciliationStatus"='RECONCILED' AND t."reversedAt" IS NULL
    AND t."currencyCode"=l."currencyCode" AND ((t.direction='INBOUND' AND l.credit>0 AND l.debit=0) OR (t.direction='OUTBOUND' AND l.debit>0 AND l.credit=0))
    AND lt.valid AND lt.sessions=1 AND lt.amount=l.credit+l.debit
    AND mt.valid AND mt.sessions=1 AND mt.amount=t.amount AND t.amount>0
    AND m."paymentId" IS NOT DISTINCT FROM t."paymentId"
    AND (t."paymentId" IS NULL OR (p.id IS NOT NULL AND p.status='RECONCILED' AND p."reconciledAt" IS NOT NULL AND p."reversedAt" IS NULL
      AND p."financialAccountId"=t."financialAccountId" AND p.direction=t.direction AND p."currencyCode"=t."currencyCode"
      AND pt.valid AND pt.sessions=1 AND pt.amount=p.amount AND p.amount>0))
    AND NOT EXISTS(SELECT 1 FROM active other WHERE other.id<>m.id AND other."bankStatementLineId"=m."bankStatementLineId" AND other."treasuryTransactionId"=m."treasuryTransactionId")
   ) IS TRUE AS valid
  FROM active m JOIN relevant_sessions relevant ON relevant.id=m."reconciliationSessionId"
  LEFT JOIN "EnterpriseReconciliationSession" rs ON rs."organizationId"=m."organizationId" AND rs.id=m."reconciliationSessionId"
  LEFT JOIN "EnterpriseBankStatementLine" l ON l."organizationId"=m."organizationId" AND l.id=m."bankStatementLineId"
  LEFT JOIN "EnterpriseBankStatement" s ON s."organizationId"=l."organizationId" AND s.id=l."bankStatementId"
  LEFT JOIN "EnterpriseTreasuryTransaction" t ON t."organizationId"=m."organizationId" AND t.id=m."treasuryTransactionId"
  LEFT JOIN "EnterprisePayment" p ON p."organizationId"=t."organizationId" AND p.id=t."paymentId"
  LEFT JOIN line_totals lt ON lt.id=l.id LEFT JOIN movement_totals mt ON mt.id=t.id LEFT JOIN payment_totals pt ON pt.id=p.id
 ), session_checks AS (
  SELECT session_id,BOOL_AND(valid) AS valid FROM edges GROUP BY session_id
 ), checked AS (
  SELECT a.scope_id,a.id,a.direction,CASE WHEN a.direction='INBOUND' THEN l.credit ELSE l.debit END AS amount,
   (a.currency ~ '^[A-Z]{3}$' AND l."currencyCode"=a.currency
    AND ((a.direction='INBOUND' AND l.credit>0 AND l.debit=0) OR (a.direction='OUTBOUND' AND l.debit>0 AND l.credit=0))
    AND (SELECT COUNT(*) FROM attributed x WHERE x.id=a.id)=1
    AND NOT EXISTS(SELECT 1 FROM "EnterpriseNgoBankCreditLink" c JOIN "EnterpriseNgoBankReturnLink" b ON b."organizationId"=c."organizationId" AND b."bankStatementLineId"=c."bankStatementLineId" AND b.status='LINKED' WHERE c."organizationId"=${organizationId} AND c."bankStatementLineId"=a.id AND c.status='LINKED')
    AND EXISTS(SELECT 1 FROM edges e JOIN session_checks sc ON sc.session_id=e.session_id WHERE e.line_id=a.id AND e.valid AND sc.valid)
   ) IS TRUE AS valid
  FROM attributed a LEFT JOIN "EnterpriseBankStatementLine" l ON l."organizationId"=${organizationId} AND l.id=a.id
 )
 SELECT scope_id AS "scopeId",COUNT(*)::int AS "linkedLines",COUNT(*) FILTER(WHERE valid)::int AS "qualifiedLines",COUNT(*) FILTER(WHERE NOT valid)::int AS "unqualifiedLines",
 COALESCE(SUM(amount) FILTER(WHERE valid AND direction='INBOUND'),0) AS "qualifiedCredits",
 COALESCE(SUM(amount) FILTER(WHERE valid AND direction='OUTBOUND'),0) AS "qualifiedReturns"
 FROM checked GROUP BY scope_id`);
 return new Map(rows.map(row=>[row.scopeId,summarizeProof(row)]));
}
export type NgoCanonicalBankProof=ReturnType<typeof summarizeProof>;
export async function qualifyNgoConventionReconciliations(tx:Prisma.TransactionClient,organizationId:string,contractIds:readonly string[]){
 const ids=[...new Set(contractIds)];
 if(ids.length>200)throw Error("NGO_BANK_EVIDENCE_SCOPE_LIMIT");
 if(!ids.length)return new Map<string,NgoCanonicalBankProof>();
 const attributed=Prisma.sql`
 SELECT x."contractId" AS scope_id,x."bankStatementLineId" AS id,'INBOUND' AS direction,c.currency
 FROM "EnterpriseNgoBankCreditLink" x JOIN "EnterpriseContract" c ON c."organizationId"=x."organizationId" AND c.id=x."contractId"
 WHERE x."organizationId"=${organizationId} AND x."contractId" IN (${Prisma.join(ids)}) AND x.status='LINKED'
 UNION ALL
 SELECT x."contractId",x."bankStatementLineId",'OUTBOUND',c.currency
 FROM "EnterpriseNgoBankReturnLink" x JOIN "EnterpriseContract" c ON c."organizationId"=x."organizationId" AND c.id=x."contractId"
 WHERE x."organizationId"=${organizationId} AND x."contractId" IN (${Prisma.join(ids)}) AND x.status='LINKED'`;
 return qualifyAttributedLines(tx,organizationId,attributed);
}
export async function qualifyNgoBankReconciliation(tx:Prisma.TransactionClient,organizationId:string,contractId:string){
 return (await qualifyNgoConventionReconciliations(tx,organizationId,[contractId])).get(contractId)??summarizeProof();
}
// Bounded batch for already-authorized membership dues; no bank references returned.
export async function qualifyNgoMembershipDueReconciliation(tx:Prisma.TransactionClient,organizationId:string,dueIds:readonly string[]){
 const ids=[...new Set(dueIds)];
 if(ids.length>20)throw Error("NGO_DUE_METRICS_PAGE_LIMIT");
 if(!ids.length)return new Map<string,ReturnType<typeof summarizeProof>>();
 const attributed=Prisma.sql`
 SELECT x."membershipDueId" AS scope_id,x."bankStatementLineId" AS id,'INBOUND' AS direction,d."currencyCode" AS currency
 FROM "EnterpriseNgoBankCreditLink" x JOIN "EnterpriseNgoMembershipDue" d ON d."organizationId"=x."organizationId" AND d.id=x."membershipDueId"
 WHERE x."organizationId"=${organizationId} AND x."membershipDueId" IN (${Prisma.join(ids)}) AND x.status='LINKED'`;
 return qualifyAttributedLines(tx,organizationId,attributed);
}
