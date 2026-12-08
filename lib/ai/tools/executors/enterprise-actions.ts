import { Prisma } from "@prisma/client";
import type { AiToolRuntimeContext } from "@/lib/ai/tools/types";
import { enterpriseActionModules, enterpriseActionPreview, enterpriseActionInputs, enterpriseActionOutput, type EnterpriseActionCode } from "@/lib/ai/tools/enterprise-action-contract";
import { getEnterpriseAiAccess } from "@/lib/enterprise-ai/access";
import { getEnterpriseCoreV2Access } from "@/lib/enterprise/core-v2/access";
import { createEnterpriseTaskInTransaction, createEnterpriseRequestInTransaction } from "@/lib/enterprise/core-v2/service";
import { prisma } from "@/lib/prisma";

async function actionOrganization(code: EnterpriseActionCode, context: AiToolRuntimeContext) {
  const organizationId = context.session.activeOrganizationId;
  if (!organizationId || context.session.activeContext !== "ORGANIZATION" || context.session.userId !== context.userId
    || (context.organizationId && context.organizationId !== organizationId)) throw new Error("ORGANIZATION_CONTEXT_REQUIRED");
  if (context.dataClassifications?.includes("SECRET")) throw new Error("ENTERPRISE_ACTION_SECRET_DENIED");
  const aiAccess = await getEnterpriseAiAccess(context.session, organizationId, "read");
  if (!aiAccess?.canUseActionDrafts) throw new Error("ENTERPRISE_ACTION_AI_ACCESS_DENIED");
  const access = await getEnterpriseCoreV2Access({
    session: context.session, organizationId, moduleCode: enterpriseActionModules[code], action: "submit",
  });
  if (!access?.canCreate) throw new Error("ENTERPRISE_ACTION_CREATE_DENIED");
  return organizationId;
}

export async function prepareEnterpriseAction(code: EnterpriseActionCode, args: unknown, context: AiToolRuntimeContext) {
  await actionOrganization(code, context);
  return enterpriseActionPreview(code, args);
}

/** INTERNAL CANDIDATE, intentionally not registered or routed. Only the
 * canonical confirmation/execution gateway may eventually call this adapter
 * after binding and consuming confirmation for the exact preview arguments.
 * Do not call it directly from a route or agent. No external assignments,
 * notification, request submission, money movement or accounting mutation.
 */
export async function executeEnterpriseActionCandidate(code: EnterpriseActionCode, args: unknown, context: AiToolRuntimeContext) {
  const organizationId = await actionOrganization(code, context);
  return prisma.$transaction(async tx => {
    const member = await tx.organizationMember.findFirst({ where: { organizationId, userId: context.userId, status: "ACTIVE", removedAt: null, user: { status: "ACTIVE" }, organization: { status: "ACTIVE", deletedAt: null, organizationType: "CLIENT" } }, select: { id: true } });
    if (!member) throw new Error("ENTERPRISE_ACTION_CREATE_DENIED");
    const settings = await tx.enterpriseAiSetting.findUnique({ where: { organizationId }, select: { enabled: true, allowActionDrafts: true } });
    if (!settings?.enabled || !settings.allowActionDrafts) throw new Error("ENTERPRISE_ACTION_AI_ACCESS_DENIED");
    if (code === "ERP_TASK_CREATE") {
      const input = enterpriseActionInputs.ERP_TASK_CREATE.parse(args);
      const row = await createEnterpriseTaskInTransaction(tx, organizationId, context.userId, {
        taskType: "TASK", title: input.title, description: input.description, priority: input.priority,
        assignedToUserId: context.userId, dueAt: input.dueAt ? new Date(input.dueAt) : null,
      });
      return enterpriseActionOutput.parse({ entityType: "EnterpriseTask", entityId: row.id, status: row.status, revision: row.revision });
    }
    const input = enterpriseActionInputs.ERP_INTERNAL_REQUEST_DRAFT_CREATE.parse(args);
    const row = await createEnterpriseRequestInTransaction(tx, organizationId, context.userId, {
      requestType: input.requestType, title: input.title, description: input.description, priority: input.priority,
      dueAt: input.dueAt ? new Date(input.dueAt) : null, initialStatus: "DRAFT",
    });
    return enterpriseActionOutput.parse({ entityType: "EnterpriseRequest", entityId: row.id, status: row.status, revision: row.revision });
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
}
