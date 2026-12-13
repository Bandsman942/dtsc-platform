import type {Prisma} from "@prisma/client";
import {ngoFinancialClosureReview,ngoOutstandingClosureReview,visibleNgoOutstandingClosureReview} from "@/lib/enterprise/ngo/financial-closure-review";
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
// Final administrative closure must not silently abandon budget commitments.
// This is a necessary condition, not a certification of all financial liabilities.
export async function assertNgoProjectBudgetClosure(tx:Prisma.TransactionClient,organizationId:string,projectId:string){
 const review=await ngoFinancialClosureReview(tx,organizationId,{projectId});
 if(!review.budgetCommitmentsClear)throw new EnterpriseDomainError("NGO_PROJECT_BUDGET_CLOSURE_REQUIRED",409);
 if(!(await ngoOutstandingClosureReview(tx,organizationId,{projectId})).clear)throw new EnterpriseDomainError("NGO_PROJECT_OUTSTANDING_CLOSURE_REQUIRED",409);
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
 const [financialReview,outstandingReview]=await Promise.all([finance.canRead?ngoFinancialClosureReview(tx,organizationId,{projectId}):null,visibleNgoOutstandingClosureReview(tx,organizationId,userId,{projectId})]);
 return {status:project.status,revision:project.revision,clear:counts.clear,financialReview,outstandingReview,
  offers:crm.canRead?counts.offers:null,pending:crm.canRead?counts.pending:null,enrollments:crm.canRead?counts.enrollments:null,
  interventions:crm.canRead?counts.interventions:null,distributions:crm.canRead&&stock.canRead?counts.distributions:null,
  volunteers:crm.canRead&&admin.canRead?counts.volunteers:null};
}
