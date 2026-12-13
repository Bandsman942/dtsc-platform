import {Prisma} from "@prisma/client";

// Advisory financial scope: all historical budget lines attached to this
// project, including archived budgets. Never infer payment from APPROVED.
export async function ngoFinancialClosureReview(tx:Prisma.TransactionClient,organizationId:string,scope:{projectId:string}|{programId:string}){
 const projectScope="projectId" in scope?Prisma.sql`l."projectId"=${scope.projectId}`:Prisma.sql`EXISTS (SELECT 1 FROM "EnterpriseProject" p WHERE p."organizationId"=l."organizationId" AND p.id=l."projectId" AND p."programId"=${scope.programId})`;
 const rows=await tx.$queryRaw<{budgetLines:number;remainingCommitmentLines:number;inconsistentCommitmentLines:number;approvedExpenses:number;otherExpenseRecords:number}[]>(Prisma.sql`
 WITH scoped AS (
  SELECT l.id FROM "EnterpriseBudgetLine" l
  WHERE l."organizationId"=${organizationId} AND ${projectScope}
 ), commitment AS (
  SELECT c."budgetLineId",SUM(GREATEST(c."committedAmount"-c."realizedAmount"-c."releasedAmount",0)) AS remaining,
   BOOL_OR(c."committedAmount"<0 OR c."realizedAmount"<0 OR c."releasedAmount"<0 OR c."realizedAmount"+c."releasedAmount">c."committedAmount") AS inconsistent
  FROM "EnterpriseBudgetCommitment" c JOIN scoped l ON l.id=c."budgetLineId"
  WHERE c."organizationId"=${organizationId} GROUP BY c."budgetLineId"
 ), expense AS (
  SELECT COUNT(*) FILTER(WHERE e.status='APPROVED')::int AS approved,
   COUNT(*) FILTER(WHERE e.status<>'APPROVED')::int AS other
  FROM "EnterpriseExpense" e JOIN scoped l ON l.id=e."budgetLineId"
  WHERE e."organizationId"=${organizationId} AND e."archivedAt" IS NULL
 )
 SELECT (SELECT COUNT(*)::int FROM scoped) AS "budgetLines",
  (SELECT COUNT(*)::int FROM commitment WHERE remaining>0) AS "remainingCommitmentLines",
  (SELECT COUNT(*)::int FROM commitment WHERE inconsistent OR remaining<0) AS "inconsistentCommitmentLines",
  expense.approved AS "approvedExpenses",expense.other AS "otherExpenseRecords" FROM expense`);
 const row=rows[0];
 return {...row,budgetCommitmentsClear:row.remainingCommitmentLines===0&&row.inconsistentCommitmentLines===0,financialClosureCertified:false as const};
}
