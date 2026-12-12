import { Prisma } from "@prisma/client";
import { z } from "zod";
import { EnterpriseDomainError } from "@/lib/enterprise/common/errors";
import { resolveEnterpriseModuleCapabilities } from "@/lib/enterprise/module-access";
import { operationsReference } from "@/lib/enterprise/projects-assets/helpers";
import { isNonprofitProjectType } from "@/lib/enterprise/sector-experience";

export const ngoProgramCreateSchema = z.object({
  name: z.string().trim().min(2).max(240),
  description: z.string().trim().max(4000).nullable().optional(),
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
  const program = await tx.enterpriseNgoProgram.findFirst({ where: { organizationId, id: programId }, select: { id: true, reference: true, name: true } });
  if (!program) throw new EnterpriseDomainError("NGO_PROGRAM_NOT_FOUND", 404);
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
  const updated = await tx.enterpriseProject.updateMany({
    where: { id: projectId, organizationId, revision: input.revision, status: project.status, archivedAt: null },
    data: { programId: input.programId, updatedByUserId: userId, revision: { increment: 1 } },
  });
  if (updated.count !== 1) throw new EnterpriseDomainError("REVISION_CONFLICT", 409);
  await tx.auditLog.create({ data: { organizationId, userId, action: "ENTERPRISE_NGO_PROJECT_PROGRAM_UPDATED", entity: "EnterpriseProject", entityId: projectId, beforeJson: { programId: project.programId }, afterJson: { programId: input.programId, revision: input.revision + 1 } } });
  return { revision: input.revision + 1 };
}
