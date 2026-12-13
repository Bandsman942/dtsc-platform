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
 const [row]=await tx.$queryRaw<{openReceivables:number;openPayables:number;openDirectExpenses:number;receivableIntegrityIssues:number;payableIntegrityIssues:number;pendingPurchases:number;pendingExpenses:number;pendingSalesInvoices:number;pendingSupplierInvoices:number}[]>(Prisma.sql`
 WITH projects AS (
  SELECT p.id FROM "EnterpriseProject" p WHERE p."organizationId"=${organizationId} AND ${projectScope}
 ), expenses AS (
  SELECT e.id,e."supplierInvoiceId",e."purchaseId",e."supplierId",e."accountingTreatment",e.status,e.currency,e.amount,e."archivedAt" FROM "EnterpriseExpense" e
  JOIN "EnterpriseBudgetLine" l ON l."organizationId"=e."organizationId" AND l.id=e."budgetLineId"
  JOIN projects p ON p.id=l."projectId" WHERE e."organizationId"=${organizationId}
 ), purchases AS (
  SELECT x.id,x.status,x."archivedAt" FROM "EnterprisePurchase" x
  JOIN "EnterpriseBudgetLine" l ON l."organizationId"=x."organizationId" AND l.id=x."budgetLineId"
  JOIN projects p ON p.id=l."projectId" WHERE x."organizationId"=${organizationId}
 ), sales AS (
  SELECT i.id,i.status,i."postedAt",i."currencyCode",i."businessPartyId",i."archivedAt"
  FROM "EnterpriseSalesInvoice" i WHERE i."organizationId"=${organizationId}
   AND (EXISTS(SELECT 1 FROM projects p WHERE p.id=i."projectId")
    OR EXISTS(SELECT 1 FROM "EnterpriseSalesInvoiceItem" x JOIN projects p ON p.id=x."projectId"
      WHERE x."organizationId"=i."organizationId" AND x."salesInvoiceId"=i.id))
 ), suppliers AS (
  SELECT i.id,i.status,i."postedAt",i."currencyCode",i."supplierId",i."archivedAt"
  FROM "EnterpriseSupplierInvoice" i WHERE i."organizationId"=${organizationId}
   AND (EXISTS(SELECT 1 FROM projects p WHERE p.id=i."projectId")
    OR EXISTS(SELECT 1 FROM expenses e WHERE e.id=i."expenseId" OR e."supplierInvoiceId"=i.id)
    OR EXISTS(SELECT 1 FROM purchases x WHERE x.id=i."purchaseId")
    OR EXISTS(SELECT 1 FROM "EnterprisePurchaseReceipt" pr JOIN purchases x ON x.id=pr."purchaseId" WHERE pr."organizationId"=i."organizationId" AND pr.id=i."purchaseReceiptId")
    OR EXISTS(SELECT 1 FROM "EnterpriseSupplierInvoiceItem" x JOIN projects p ON p.id=x."projectId"
      WHERE x."organizationId"=i."organizationId" AND x."supplierInvoiceId"=i.id))
 ), direct_expenses AS (
  SELECT e.id,e.amount,COALESCE(SUM(m.amount) FILTER(WHERE m.status IN ('CONFIRMED','RECONCILED') AND m."paymentType"='EXPENSE_SETTLEMENT' AND m.direction='OUTBOUND' AND m."currencyCode"=e.currency AND m.amount>0),0) AS settled,
   COALESCE(BOOL_OR(m.id IS NOT NULL AND m.status NOT IN ('CANCELLED','REVERSED') AND (m.status NOT IN ('CONFIRMED','RECONCILED') OR m."paymentType"<>'EXPENSE_SETTLEMENT' OR m.direction<>'OUTBOUND' OR m."currencyCode"<>e.currency OR m.amount<=0)),false) AS unresolved_payment
  FROM expenses e LEFT JOIN "EnterprisePayment" m ON m."organizationId"=${organizationId} AND m."expenseId"=e.id
  WHERE e.status='APPROVED' AND e."supplierInvoiceId" IS NULL AND e."purchaseId" IS NULL AND e."supplierId" IS NULL
    AND e."accountingTreatment" IN ('DIRECT_EXPENSE','EMPLOYEE_REIMBURSEMENT','PETTY_CASH')
  GROUP BY e.id,e.amount
 )
 SELECT
 (SELECT COUNT(*)::int FROM sales i JOIN "EnterpriseReceivable" r ON r."organizationId"=${organizationId} AND r."salesInvoiceId"=i.id
  WHERE r."outstandingAmount"<>0) AS "openReceivables",
 (SELECT COUNT(*)::int FROM suppliers i JOIN "EnterprisePayable" r ON r."organizationId"=${organizationId} AND r."supplierInvoiceId"=i.id
  WHERE r."outstandingAmount"<>0) AS "openPayables",
 (SELECT COUNT(*)::int FROM sales i LEFT JOIN "EnterpriseReceivable" r ON r."organizationId"=${organizationId} AND r."salesInvoiceId"=i.id
  WHERE (r.id IS NULL AND (i."postedAt" IS NOT NULL OR i.status IN ('ISSUED','PARTIALLY_PAID','PAID','OVERDUE','VOIDED')))
   OR (r.id IS NOT NULL AND (r."currencyCode" IS DISTINCT FROM i."currencyCode" OR r."businessPartyId" IS DISTINCT FROM i."businessPartyId"))) AS "receivableIntegrityIssues",
 (SELECT COUNT(*)::int FROM suppliers i LEFT JOIN "EnterprisePayable" r ON r."organizationId"=${organizationId} AND r."supplierInvoiceId"=i.id
  WHERE (r.id IS NULL AND (i."postedAt" IS NOT NULL OR i.status IN ('POSTED','PARTIALLY_PAID','PAID','OVERDUE')))
   OR (r.id IS NOT NULL AND (r."currencyCode" IS DISTINCT FROM i."currencyCode" OR r."supplierId" IS DISTINCT FROM i."supplierId"))) AS "payableIntegrityIssues",
 (SELECT COUNT(*)::int FROM direct_expenses WHERE amount<0 OR settled<>amount OR unresolved_payment) AS "openDirectExpenses",
 (SELECT COUNT(*)::int FROM purchases WHERE status IN ('PENDING_APPROVAL','APPROVED','ORDERED','PARTIALLY_RECEIVED','RECEIVED') OR (status='DRAFT' AND "archivedAt" IS NULL)) AS "pendingPurchases",
 (SELECT COUNT(*)::int FROM expenses WHERE status='PENDING_APPROVAL' OR (status='DRAFT' AND "archivedAt" IS NULL)) AS "pendingExpenses",
 (SELECT COUNT(*)::int FROM sales WHERE status IN ('PENDING_APPROVAL','APPROVED') OR (status='DRAFT' AND "archivedAt" IS NULL)) AS "pendingSalesInvoices",
 (SELECT COUNT(*)::int FROM suppliers WHERE status IN ('PENDING_REVIEW','PENDING_APPROVAL','APPROVED') OR (status='DRAFT' AND "archivedAt" IS NULL)) AS "pendingSupplierInvoices"`);
 return {...row,clear:row.openReceivables===0&&row.openPayables===0&&row.openDirectExpenses===0&&row.receivableIntegrityIssues===0&&row.payableIntegrityIssues===0&&row.pendingPurchases===0&&row.pendingExpenses===0&&row.pendingSalesInvoices===0&&row.pendingSupplierInvoices===0};
}
export async function visibleNgoOutstandingClosureReview(tx:Prisma.TransactionClient,organizationId:string,userId:string,scope:{projectId:string}|{programId:string}){
 const [review,receivables,payables,budgets,payments,purchases]=await Promise.all([
  ngoOutstandingClosureReview(tx,organizationId,scope),
  resolveEnterpriseModuleCapabilities({db:tx,organizationId,userId,moduleCode:"FINANCE_RECEIVABLES"}),
  resolveEnterpriseModuleCapabilities({db:tx,organizationId,userId,moduleCode:"FINANCE_PAYABLES"}),
  resolveEnterpriseModuleCapabilities({db:tx,organizationId,userId,moduleCode:"FINANCE_BUDGETS"}),
  resolveEnterpriseModuleCapabilities({db:tx,organizationId,userId,moduleCode:"FINANCE_PAYMENTS"}),
  resolveEnterpriseModuleCapabilities({db:tx,organizationId,userId,moduleCode:"SUPPLIERS_PURCHASES"}),
 ]);
 return {clear:review.clear,openReceivables:receivables.canRead?review.openReceivables:null,openPayables:payables.canRead?review.openPayables:null,receivableIntegrityIssues:receivables.canRead?review.receivableIntegrityIssues:null,payableIntegrityIssues:payables.canRead?review.payableIntegrityIssues:null,openDirectExpenses:budgets.canRead&&payments.canRead?review.openDirectExpenses:null,
  pendingPurchases:purchases.canRead?review.pendingPurchases:null,pendingExpenses:budgets.canRead?review.pendingExpenses:null,
  pendingSalesInvoices:receivables.canRead?review.pendingSalesInvoices:null,pendingSupplierInvoices:payables.canRead?review.pendingSupplierInvoices:null};
}
