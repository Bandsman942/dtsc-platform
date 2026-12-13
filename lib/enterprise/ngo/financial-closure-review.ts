import {Prisma} from "@prisma/client";
import {resolveEnterpriseModuleCapabilities} from "@/lib/enterprise/module-access";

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

// Use the canonical subledgers, not invoice totals or an assumed cash balance.
// Historical positive outstanding amounts must not disappear when an invoice
// is archived or a project becomes terminal. No sums across currencies.
export async function ngoOutstandingClosureReview(tx:Prisma.TransactionClient,organizationId:string,scope:{projectId:string}|{programId:string}){
 const projectScope="projectId" in scope?Prisma.sql`p.id=${scope.projectId}`:Prisma.sql`p."programId"=${scope.programId}`;
 const [row]=await tx.$queryRaw<{openReceivables:number;openPayables:number}[]>(Prisma.sql`
 WITH projects AS (
  SELECT p.id FROM "EnterpriseProject" p WHERE p."organizationId"=${organizationId} AND ${projectScope}
 ), expenses AS (
  SELECT e.id,e."supplierInvoiceId" FROM "EnterpriseExpense" e
  JOIN "EnterpriseBudgetLine" l ON l."organizationId"=e."organizationId" AND l.id=e."budgetLineId"
  JOIN projects p ON p.id=l."projectId" WHERE e."organizationId"=${organizationId}
 )
 SELECT
 (SELECT COUNT(*)::int FROM "EnterpriseReceivable" r
  JOIN "EnterpriseSalesInvoice" i ON i."organizationId"=r."organizationId" AND i.id=r."salesInvoiceId"
  JOIN projects p ON p.id=i."projectId"
  WHERE r."organizationId"=${organizationId} AND r."outstandingAmount"<>0) AS "openReceivables",
 (SELECT COUNT(*)::int FROM "EnterprisePayable" r
  JOIN "EnterpriseSupplierInvoice" i ON i."organizationId"=r."organizationId" AND i.id=r."supplierInvoiceId"
  WHERE r."organizationId"=${organizationId} AND r."outstandingAmount"<>0
  AND (EXISTS(SELECT 1 FROM projects p WHERE p.id=i."projectId")
    OR EXISTS(SELECT 1 FROM expenses e WHERE e.id=i."expenseId" OR e."supplierInvoiceId"=i.id))) AS "openPayables"`);
 return {...row,clear:row.openReceivables===0&&row.openPayables===0};
}
export async function visibleNgoOutstandingClosureReview(tx:Prisma.TransactionClient,organizationId:string,userId:string,scope:{projectId:string}|{programId:string}){
 const [review,receivables,payables]=await Promise.all([
  ngoOutstandingClosureReview(tx,organizationId,scope),
  resolveEnterpriseModuleCapabilities({db:tx,organizationId,userId,moduleCode:"FINANCE_RECEIVABLES"}),
  resolveEnterpriseModuleCapabilities({db:tx,organizationId,userId,moduleCode:"FINANCE_PAYABLES"}),
 ]);
 return {clear:review.clear,openReceivables:receivables.canRead?review.openReceivables:null,openPayables:payables.canRead?review.openPayables:null};
}
