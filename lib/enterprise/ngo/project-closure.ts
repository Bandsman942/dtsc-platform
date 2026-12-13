import {Prisma} from "@prisma/client";
import {EnterpriseDomainError} from "@/lib/enterprise/common/errors";
import {assertNgoProgramAccess} from "@/lib/enterprise/ngo/programs";
import {resolveEnterpriseModuleCapabilities} from "@/lib/enterprise/module-access";
import {isNonprofitProjectType} from "@/lib/enterprise/sector-experience";

/** Operational prerequisites only. No financial settlement or automatic
 * disposal of open records. Must be called in the lifecycle transaction. */
export async function ngoProjectClosureCounts(tx:Prisma.TransactionClient,organizationId:string,projectId:string){
 const scope={organizationId,projectId};
 const [offers,pending,enrollments,interventions,distributions,volunteers]=await Promise.all([
  tx.enterpriseNgoAdmissionOffer.count({where:{...scope,isOpen:true}}),
  tx.enterpriseNgoAdmissionRequest.count({where:{organizationId,status:"PENDING",offer:scope}}),
  tx.enterpriseNgoBeneficiaryEnrollment.count({where:{...scope,status:"ACTIVE"}}),
  tx.enterpriseNgoFieldIntervention.count({where:{organizationId,status:"REPORTED",enrollment:scope}}),
  tx.enterpriseNgoDistribution.count({where:{organizationId,status:"REQUESTED",enrollment:scope}}),
  tx.enterpriseNgoVolunteerAssignment.count({where:{...scope,status:"ACTIVE"}}),
 ]);
 return {offers,pending,enrollments,interventions,distributions,volunteers,clear:!(offers||pending||enrollments||interventions||distributions||volunteers)};
}
export async function assertNgoProjectOperationalClosure(tx:Prisma.TransactionClient,organizationId:string,projectId:string){
 if(!(await ngoProjectClosureCounts(tx,organizationId,projectId)).clear)throw new EnterpriseDomainError("NGO_PROJECT_DEPENDENCIES_ACTIVE",409);
}
// Advisory financial scope: all historical budget lines attached to this
// project, including archived budgets. Never infer payment from APPROVED.
export async function ngoProjectFinancialClosureReview(tx:Prisma.TransactionClient,organizationId:string,projectId:string){
 const rows=await tx.$queryRaw<{budgetLines:number;remainingCommitmentLines:number;inconsistentCommitmentLines:number;approvedExpenses:number;otherExpenseRecords:number}[]>(Prisma.sql`
 WITH scoped AS (
  SELECT l.id FROM "EnterpriseBudgetLine" l
  WHERE l."organizationId"=${organizationId} AND l."projectId"=${projectId}
 ), commitment AS (
  SELECT c."budgetLineId",SUM(c."committedAmount"-c."realizedAmount"-c."releasedAmount") AS remaining,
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
 return {...rows[0],financialClosureCertified:false as const};
}
export async function getNgoProjectClosureReadiness(tx:Prisma.TransactionClient,organizationId:string,userId:string,projectId:string){
 await assertNgoProgramAccess(tx,organizationId,userId,"manage");
 const project=await tx.enterpriseProject.findFirst({where:{organizationId,id:projectId,archivedAt:null},select:{status:true,revision:true,projectType:true}});
 if(!project||!isNonprofitProjectType(project.projectType))throw new EnterpriseDomainError("PROJECT_NOT_FOUND",404);
 const [counts,crm,stock,admin,finance]=await Promise.all([
  ngoProjectClosureCounts(tx,organizationId,projectId),
  resolveEnterpriseModuleCapabilities({db:tx,organizationId,userId,moduleCode:"CRM_CUSTOMERS"}),
  resolveEnterpriseModuleCapabilities({db:tx,organizationId,userId,moduleCode:"INVENTORY_LOGISTICS"}),
  resolveEnterpriseModuleCapabilities({db:tx,organizationId,userId,moduleCode:"ADMIN_DASHBOARD"}),
  resolveEnterpriseModuleCapabilities({db:tx,organizationId,userId,moduleCode:"FINANCE_BUDGETS"}),
 ]);
 const financialReview=finance.canRead?await ngoProjectFinancialClosureReview(tx,organizationId,projectId):null;
 return {status:project.status,revision:project.revision,clear:counts.clear,financialReview,
  offers:crm.canRead?counts.offers:null,pending:crm.canRead?counts.pending:null,enrollments:crm.canRead?counts.enrollments:null,
  interventions:crm.canRead?counts.interventions:null,distributions:crm.canRead&&stock.canRead?counts.distributions:null,
  volunteers:crm.canRead&&admin.canRead?counts.volunteers:null};
}
