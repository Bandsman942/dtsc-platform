import { Prisma } from "@prisma/client";
import { z } from "zod";
import { EnterpriseDomainError } from "@/lib/enterprise/common/errors";
import { resolveEnterpriseModuleCapabilities } from "@/lib/enterprise/module-access";
import { operationsReference } from "@/lib/enterprise/projects-assets/helpers";
import {ngoFinancialClosureReview,ngoOutstandingClosureReview,visibleNgoOutstandingClosureReview} from "@/lib/enterprise/ngo/financial-closure-review";
import { isNonprofitProjectType } from "@/lib/enterprise/sector-experience";

export const ngoProgramCreateSchema = z.object({
  name: z.string().trim().min(2).max(240),
  description: z.string().trim().max(4000).nullable().optional(),
}).strict();
export const ngoProgramUpdateSchema = z.object({
  action:z.literal("UPDATE_PROGRAM"),programId:z.string().trim().min(1).max(191),revision:z.number().int().positive(),
  name:z.string().trim().min(2).max(240),description:z.string().trim().max(4000).nullable(),status:z.enum(["ACTIVE","CLOSED"]),
}).strict();
export const ngoProgramAssignmentSchema = z.object({
  programId: z.string().trim().min(1).max(191).nullable(),
  revision: z.number().int().positive(),
}).strict();

export async function assertNgoProgramAccess(tx: Prisma.TransactionClient, organizationId: string, userId: string, action: "read" | "write" | "manage") {
  const org = await tx.organization.findFirst({ where: { id: organizationId, sectorCode: "NGO_ASBL", organizationType: "CLIENT", status: "ACTIVE", deletedAt: null }, select: { id: true } });
  if (!org) throw new EnterpriseDomainError("NGO_PROGRAM_ACCESS_DENIED", 403);
  const access = await resolveEnterpriseModuleCapabilities({ db: tx, userId, organizationId, moduleCode: "PROJECTS_SERVICES" });
  if (!(action === "read" ? access.canRead : action === "write" ? access.canWrite : access.canManage)) throw new EnterpriseDomainError("NGO_PROGRAM_ACCESS_DENIED", 403);
  return access;
}

export async function assertNgoProgramReference(tx: Prisma.TransactionClient, organizationId: string, programId: string) {
  const program = await tx.enterpriseNgoProgram.findFirst({ where: { organizationId, id: programId }, select: { id: true, reference: true, name: true, status:true } });
  if (!program) throw new EnterpriseDomainError("NGO_PROGRAM_NOT_FOUND", 404);
  if(program.status!=="ACTIVE")throw new EnterpriseDomainError("NGO_PROGRAM_CLOSED",409);
  return program;
}

export async function createNgoProgram(tx: Prisma.TransactionClient, organizationId: string, userId: string, input: z.infer<typeof ngoProgramCreateSchema>) {
  await assertNgoProgramAccess(tx, organizationId, userId, "write");
  const program = await tx.enterpriseNgoProgram.create({ data: { organizationId, reference: operationsReference("PGM"), name: input.name, description: input.description || null, createdByUserId: userId } });
  await tx.auditLog.create({ data: { organizationId, userId, action: "ENTERPRISE_NGO_PROGRAM_CREATED", entity: "EnterpriseNgoProgram", entityId: program.id, afterJson: { reference: program.reference, name: program.name } } });
  return program;
}

export async function assignNgoProgram(tx: Prisma.TransactionClient, organizationId: string, userId: string, projectId: string, input: z.infer<typeof ngoProgramAssignmentSchema>) {
  await assertNgoProgramAccess(tx, organizationId, userId, "manage");
  const project = await tx.enterpriseProject.findFirst({ where: { id: projectId, organizationId, archivedAt: null }, select: { id: true, programId: true, projectType: true, status: true, revision: true } });
  if (!project) throw new EnterpriseDomainError("PROJECT_NOT_FOUND", 404);
  if (!isNonprofitProjectType(project.projectType)) throw new EnterpriseDomainError("NGO_PROGRAM_PROJECT_TYPE_INVALID", 409);
  if (!["DRAFT", "PLANNED", "ACTIVE", "IN_PROGRESS", "AT_RISK", "BLOCKED"].includes(project.status)) throw new EnterpriseDomainError("PROJECT_NOT_EDITABLE", 409);
  if (project.revision !== input.revision) throw new EnterpriseDomainError("REVISION_CONFLICT", 409);
  if (input.programId) await assertNgoProgramReference(tx, organizationId, input.programId);
  if (project.programId === input.programId) return { revision: project.revision };
  // Do not move open field workflows to another program implicitly.
  // A first assignment has no prior program ownership to preserve.
  if(project.programId){
    const scope={organizationId,projectId};
    const counts=await Promise.all([
      tx.enterpriseNgoAdmissionOffer.count({where:{...scope,isOpen:true}}),
      tx.enterpriseNgoAdmissionRequest.count({where:{organizationId,status:"PENDING",offer:scope}}),
      tx.enterpriseNgoBeneficiaryEnrollment.count({where:{...scope,status:"ACTIVE"}}),
      tx.enterpriseNgoFieldIntervention.count({where:{organizationId,status:"REPORTED",enrollment:scope}}),
      tx.enterpriseNgoDistribution.count({where:{organizationId,status:"REQUESTED",enrollment:scope}}),
      tx.enterpriseNgoVolunteerAssignment.count({where:{...scope,status:"ACTIVE"}}),
    ]);
    if(counts.some(count=>count>0))throw new EnterpriseDomainError("NGO_PROGRAM_REASSIGNMENT_ACTIVE",409);
  }
  const updated = await tx.enterpriseProject.updateMany({
    where: { id: projectId, organizationId, revision: input.revision, status: project.status, archivedAt: null },
    data: { programId: input.programId, updatedByUserId: userId, revision: { increment: 1 } },
  });
  if (updated.count !== 1) throw new EnterpriseDomainError("REVISION_CONFLICT", 409);
  await tx.auditLog.create({ data: { organizationId, userId, action: "ENTERPRISE_NGO_PROJECT_PROGRAM_UPDATED", entity: "EnterpriseProject", entityId: projectId, beforeJson: { programId: project.programId }, afterJson: { programId: input.programId, revision: input.revision + 1 } } });
  return { revision: input.revision + 1 };
}

async function programClosureCounts(tx:Prisma.TransactionClient,organizationId:string,programId:string){
 // Include unresolved records even on terminal or archived projects.
 const projectScope={organizationId,programId};
 const [projects,enrollments,offers,pending,projectEnrollments,interventions,distributions,volunteerAssignments]=await Promise.all([
  tx.enterpriseProject.count({where:{organizationId,programId,status:{notIn:["COMPLETED","CLOSED","CANCELLED"]},archivedAt:null}}),
  tx.enterpriseNgoProgramEnrollment.count({where:{organizationId,programId,status:"ACTIVE"}}),
  tx.enterpriseNgoAdmissionOffer.count({where:{organizationId,OR:[{programId},{project:{programId}}],isOpen:true}}),
  tx.enterpriseNgoAdmissionRequest.count({where:{organizationId,status:"PENDING",offer:{OR:[{programId},{project:{programId}}]}}}),
  tx.enterpriseNgoBeneficiaryEnrollment.count({where:{organizationId,status:"ACTIVE",project:projectScope}}),
  tx.enterpriseNgoFieldIntervention.count({where:{organizationId,status:"REPORTED",enrollment:{organizationId,project:projectScope}}}),
  tx.enterpriseNgoDistribution.count({where:{organizationId,status:"REQUESTED",enrollment:{organizationId,project:projectScope}}}),
  tx.enterpriseNgoVolunteerAssignment.count({where:{organizationId,status:"ACTIVE",project:projectScope}}),
 ]);
 return {projects,enrollments,offers,pending,projectEnrollments,interventions,distributions,volunteerAssignments,clear:!(projects||enrollments||offers||pending||projectEnrollments||interventions||distributions||volunteerAssignments)};
}
export async function getNgoProgramClosureReadiness(tx:Prisma.TransactionClient,organizationId:string,userId:string,programId:string){
 await assertNgoProgramAccess(tx,organizationId,userId,"manage");
 const directory=await resolveEnterpriseModuleCapabilities({db:tx,organizationId,userId,moduleCode:"CRM_CUSTOMERS"});
 if(!directory.canRead)throw new EnterpriseDomainError("NGO_BENEFICIARY_ACCESS_DENIED",403);
 const row=await tx.enterpriseNgoProgram.findFirst({where:{organizationId,id:programId},select:{status:true,revision:true}});
 if(!row)throw new EnterpriseDomainError("NGO_PROGRAM_NOT_FOUND",404);
 const [counts,stock,admin,finance,financialReview,outstandingReview]=await Promise.all([
  programClosureCounts(tx,organizationId,programId),
  resolveEnterpriseModuleCapabilities({db:tx,organizationId,userId,moduleCode:"INVENTORY_LOGISTICS"}),
  resolveEnterpriseModuleCapabilities({db:tx,organizationId,userId,moduleCode:"ADMIN_DASHBOARD"}),
  resolveEnterpriseModuleCapabilities({db:tx,organizationId,userId,moduleCode:"FINANCE_BUDGETS"}),
  ngoFinancialClosureReview(tx,organizationId,{programId}),
  visibleNgoOutstandingClosureReview(tx,organizationId,userId,{programId}),
 ]);
 // Redact restricted counts, never the underlying closure guard.
 return {...counts,clear:counts.clear&&financialReview.budgetCommitmentsClear&&outstandingReview.clear,outstandingReview,financialReview:finance.canRead?financialReview:null,distributions:stock.canRead?counts.distributions:null,volunteerAssignments:admin.canRead?counts.volunteerAssignments:null,...row};
}
export async function updateNgoProgram(tx:Prisma.TransactionClient,organizationId:string,userId:string,input:z.infer<typeof ngoProgramUpdateSchema>){
 await assertNgoProgramAccess(tx,organizationId,userId,"manage");
 const row=await tx.enterpriseNgoProgram.findFirst({where:{organizationId,id:input.programId},select:{id:true,name:true,description:true,status:true,revision:true}});
 if(!row)throw new EnterpriseDomainError("NGO_PROGRAM_NOT_FOUND",404);
 if(row.revision!==input.revision)throw new EnterpriseDomainError("REVISION_CONFLICT",409);
 if(row.status==="ACTIVE"&&input.status==="CLOSED"){
  if(!(await programClosureCounts(tx,organizationId,row.id)).clear)throw new EnterpriseDomainError("NGO_PROGRAM_DEPENDENCIES_ACTIVE",409);
  if(!(await ngoFinancialClosureReview(tx,organizationId,{programId:row.id})).budgetCommitmentsClear)throw new EnterpriseDomainError("NGO_PROGRAM_BUDGET_CLOSURE_REQUIRED",409);
  if(!(await ngoOutstandingClosureReview(tx,organizationId,{programId:row.id})).clear)throw new EnterpriseDomainError("NGO_PROGRAM_OUTSTANDING_CLOSURE_REQUIRED",409);
 }
 if(row.name===input.name&&row.description===input.description&&row.status===input.status)return {revision:row.revision};
 const changed=await tx.enterpriseNgoProgram.updateMany({where:{organizationId,id:row.id,revision:input.revision},data:{name:input.name,description:input.description,status:input.status,revision:{increment:1},updatedByUserId:userId}});
 if(changed.count!==1)throw new EnterpriseDomainError("REVISION_CONFLICT",409);
 await tx.auditLog.create({data:{organizationId,userId,action:"ENTERPRISE_NGO_PROGRAM_UPDATED",entity:"EnterpriseNgoProgram",entityId:row.id,beforeJson:{name:row.name,description:row.description,status:row.status,revision:row.revision},afterJson:{name:input.name,description:input.description,status:input.status,revision:input.revision+1}}});
 return {revision:input.revision+1};
}
