import {Prisma} from "@prisma/client";
// Separate from documentary flags. Deliberately conservative: qualify only an
// exclusive full-line/full-movement canonical match. Split/grouped matches
// require separate review. This is not available cash or accounting recognition.
export async function qualifyNgoBankReconciliation(tx:Prisma.TransactionClient,organizationId:string,contractId:string){
 const [r]=await tx.$queryRaw<{linkedLines:number;qualifiedLines:number;unqualifiedLines:number;qualifiedCredits:Prisma.Decimal;qualifiedReturns:Prisma.Decimal}[]>(Prisma.sql`
 WITH attributed AS (
  SELECT x."bankStatementLineId" AS id,'INBOUND' AS direction,c.currency
  FROM "EnterpriseNgoBankCreditLink" x JOIN "EnterpriseContract" c ON c."organizationId"=x."organizationId" AND c.id=x."contractId"
  WHERE x."organizationId"=${organizationId} AND x."contractId"=${contractId} AND x.status='LINKED'
  UNION ALL
  SELECT x."bankStatementLineId",'OUTBOUND',c.currency
  FROM "EnterpriseNgoBankReturnLink" x JOIN "EnterpriseContract" c ON c."organizationId"=x."organizationId" AND c.id=x."contractId"
  WHERE x."organizationId"=${organizationId} AND x."contractId"=${contractId} AND x.status='LINKED'
 ), lines AS (
  SELECT a.direction,a.currency,l.id,l."bankStatementId",l.credit,l.debit,l."currencyCode",l."reconciliationStatus",s."financialAccountId",s.status AS statement_status,s."currencyCode" AS statement_currency
  FROM attributed a JOIN "EnterpriseBankStatementLine" l ON l."organizationId"=${organizationId} AND l.id=a.id
  JOIN "EnterpriseBankStatement" s ON s."organizationId"=l."organizationId" AND s.id=l."bankStatementId"
 ), checked AS (
  SELECT l.*,CASE WHEN l.direction='INBOUND' THEN l.credit ELSE l.debit END AS amount,
  (l.currency ~ '^[A-Z]{3}$' AND l."currencyCode"=l.currency AND l.statement_currency=l.currency
   AND l."reconciliationStatus"='MATCHED' AND l.statement_status='RECONCILED'
   AND ((l.direction='INBOUND' AND l.credit>0 AND l.debit=0) OR (l.direction='OUTBOUND' AND l.debit>0 AND l.credit=0))
   AND (SELECT COUNT(*) FROM attributed a WHERE a.id=l.id)=1
   AND NOT EXISTS(SELECT 1 FROM "EnterpriseNgoBankCreditLink" c JOIN "EnterpriseNgoBankReturnLink" b ON b."organizationId"=c."organizationId" AND b."bankStatementLineId"=c."bankStatementLineId" AND b.status='LINKED' WHERE c."organizationId"=${organizationId} AND c."bankStatementLineId"=l.id AND c.status='LINKED')
   AND EXISTS(
    SELECT 1 FROM "EnterpriseReconciliationMatch" m
    JOIN "EnterpriseReconciliationSession" rs ON rs."organizationId"=m."organizationId" AND rs.id=m."reconciliationSessionId"
    JOIN "EnterpriseTreasuryTransaction" t ON t."organizationId"=m."organizationId" AND t.id=m."treasuryTransactionId"
    WHERE m."organizationId"=${organizationId} AND m."bankStatementLineId"=l.id AND m.status='CONFIRMED' AND m."confirmedAt" IS NOT NULL
      AND rs.status='COMPLETED' AND rs."completedAt" IS NOT NULL AND rs."approvedByUserId" IS NOT NULL AND rs."approvedByUserId"<>rs."preparedByUserId"
      AND rs."reconciledDifference"=0 AND rs."bankStatementId"=l."bankStatementId" AND rs."financialAccountId"=l."financialAccountId"
      AND t."financialAccountId"=l."financialAccountId" AND t.status='CONFIRMED' AND t."reconciliationStatus"='RECONCILED' AND t."reversedAt" IS NULL
      AND t.direction=l.direction AND t."currencyCode"=l.currency AND t.amount=m."matchedAmount"
      AND m."matchedAmount"=CASE WHEN l.direction='INBOUND' THEN l.credit ELSE l.debit END
      AND m."paymentId" IS NOT DISTINCT FROM t."paymentId"
      AND NOT EXISTS(SELECT 1 FROM "EnterpriseReconciliationMatch" other WHERE other."organizationId"=m."organizationId" AND other.id<>m.id AND other.status IN ('RESERVED','CONFIRMED') AND (other."bankStatementLineId"=l.id OR other."treasuryTransactionId"=t.id OR (t."paymentId" IS NOT NULL AND other."paymentId"=t."paymentId")))
      AND (t."paymentId" IS NULL OR EXISTS(SELECT 1 FROM "EnterprisePayment" p WHERE p."organizationId"=t."organizationId" AND p.id=t."paymentId" AND p.status='RECONCILED' AND p."reconciledAt" IS NOT NULL AND p."reversedAt" IS NULL AND p."financialAccountId"=t."financialAccountId" AND p.direction=t.direction AND p."currencyCode"=t."currencyCode" AND p.amount=t.amount))
   )) AS valid
  FROM lines l
 )
 SELECT COUNT(*)::int AS "linkedLines",COUNT(*) FILTER(WHERE valid IS TRUE)::int AS "qualifiedLines",COUNT(*) FILTER(WHERE valid IS NOT TRUE)::int AS "unqualifiedLines",
 COALESCE(SUM(amount) FILTER(WHERE valid IS TRUE AND direction='INBOUND'),0) AS "qualifiedCredits",
 COALESCE(SUM(amount) FILTER(WHERE valid IS TRUE AND direction='OUTBOUND'),0) AS "qualifiedReturns"
 FROM checked`);
 const complete=r.unqualifiedLines===0&&r.linkedLines>0;
 return {linkedLines:r.linkedLines,qualifiedLines:r.qualifiedLines,unqualifiedLines:r.unqualifiedLines,complete,
  qualifiedCredits:r.qualifiedCredits.toFixed(6),qualifiedReturns:r.qualifiedReturns.toFixed(6),
  qualifiedNet:complete?r.qualifiedCredits.minus(r.qualifiedReturns).toFixed(6):null,scope:"EXACT_CANONICAL_MATCH_ONLY" as const};
}
