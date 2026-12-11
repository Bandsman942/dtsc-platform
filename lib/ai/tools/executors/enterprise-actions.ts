import { buildAiToolIdempotencyScopeKey, hashAiToolArguments } from "@/lib/ai/tools/security";
import {canUseFeature,getOrganizationEntitlements} from "@/lib/billing/entitlements";
import {resolveEnterpriseModuleCapabilities,resolveEnterpriseActionTransactionAccess} from "@/lib/enterprise/module-access";
import { Prisma } from "@prisma/client";
import type { AiToolRuntimeContext } from "@/lib/ai/tools/types";
import { enterpriseActionModules, enterpriseActionAccessAction, enterpriseActionOrganizationWide, enterpriseActionPreview, enterpriseActionInputs, enterpriseActionOutput, type EnterpriseActionCode } from "@/lib/ai/tools/enterprise-action-contract";
import { getEnterpriseAiAccess } from "@/lib/enterprise-ai/access";
import { getEnterpriseCoreV2Access } from "@/lib/enterprise/core-v2/access";
import { createEnterpriseMeetingInTransaction, createEnterpriseTaskInTransaction, createEnterpriseRequestInTransaction } from "@/lib/enterprise/core-v2/service";
import { prisma } from "@/lib/prisma";
import {getEnterpriseCommonDomainAccess} from "@/lib/enterprise/common/access";
import {retailFinanceReadSiteScope} from "@/lib/enterprise/retail/site-access";
import {createCanonicalLeadOnboardingInTransaction} from "@/lib/enterprise/crm-sales/canonical-lead-onboarding";
import {leadCanonicalOnboardingSchema} from "@/lib/enterprise/crm-sales/schemas";
import {createEnterpriseBudgetInTransaction} from "@/lib/enterprise/finance/budget-service";
import {enterpriseBudgetCreateSchema,enterpriseReportGenerateSchema} from "@/lib/enterprise/finance/validators";
import {generateEnterpriseReportInTransaction} from "@/lib/enterprise/finance/report-service";
import {getEnterpriseFinanceAccess} from "@/lib/enterprise/finance/access";

async function actionOrganization(code: EnterpriseActionCode, context: AiToolRuntimeContext) {
  const organizationId = context.session.activeOrganizationId;
  if (!organizationId || context.session.activeContext !== "ORGANIZATION" || context.session.userId !== context.userId
    || (context.organizationId && context.organizationId !== organizationId)) throw new Error("ORGANIZATION_CONTEXT_REQUIRED");
  if (context.dataClassifications?.includes("SECRET")) throw new Error("ENTERPRISE_ACTION_SECRET_DENIED");
  const aiAccess = await getEnterpriseAiAccess(context.session, organizationId, "read");
  if (!aiAccess?.canUseActionDrafts) throw new Error("ENTERPRISE_ACTION_AI_ACCESS_DENIED");
  if(enterpriseActionOrganizationWide(code)){
    if(!["OWNER","ADMIN_ENTREPRISE","ADMIN_ENTERPRISE"].includes(aiAccess.role)||await retailFinanceReadSiteScope(organizationId,context.userId,"VIEW_SALES")!==null)throw Error("ENTERPRISE_ACTION_CREATE_DENIED");
  }
  if(code==="ERP_PROCUREMENT_REPORT_GENERATE"){
    const access=await getEnterpriseFinanceAccess({session:context.session,organizationId,moduleCode:"REPORTS",action:"submit"});
    const source=await resolveEnterpriseModuleCapabilities({userId:context.userId,organizationId,moduleCode:"SUPPLIERS_PURCHASES"});
    if(!access?.canCreate||!source.canRead)throw Error("ENTERPRISE_ACTION_CREATE_DENIED");
    return organizationId;
  }
  if(code==="ERP_CRM_PROSPECT_CREATE"){
    const access=await getEnterpriseCommonDomainAccess({session:context.session,organizationId,moduleCode:"CRM_PIPELINE",action:"write"});
    if(!access?.canWrite)throw Error("ENTERPRISE_ACTION_CREATE_DENIED");
    return organizationId;
  }
  const access = await getEnterpriseCoreV2Access({
    session: context.session, organizationId, moduleCode: enterpriseActionModules[code], action: "submit",
  });
  if (!access?.canCreate) throw new Error("ENTERPRISE_ACTION_CREATE_DENIED");
  if (code === "ERP_MEETING_CREATE" && !(await canUseFeature(organizationId, "collaborators")).allowed) throw new Error("ENTERPRISE_ACTION_CREATE_DENIED");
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
  if(enterpriseActionOrganizationWide(code))throw Error("ACTION_CONFIRMATION_CONTEXT_REQUIRED");
  const organizationId = await actionOrganization(code, context);
  return prisma.$transaction(tx => applyEnterpriseActionInTransaction(tx, organizationId, code, args, context), { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
}

async function applyEnterpriseActionInTransaction(tx: Prisma.TransactionClient, organizationId: string, code: EnterpriseActionCode, args: unknown, context: AiToolRuntimeContext) {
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
    if(code==="ERP_MEETING_CREATE"){
      const input=enterpriseActionInputs.ERP_MEETING_CREATE.parse(args);
      const row=await createEnterpriseMeetingInTransaction(tx,organizationId,context.userId,{title:input.title,agenda:input.description,startAt:new Date(input.startAt),endAt:new Date(input.endAt),locationMode:"PHYSICAL",physicalLocation:input.physicalLocation,newGroupName:input.newGroupName,participants:[]});
      return enterpriseActionOutput.parse({entityType:"EnterpriseMeeting",entityId:row.id,status:row.status,revision:row.revision});
    }
    if(code==="ERP_CRM_PROSPECT_CREATE"){
      const input=enterpriseActionInputs.ERP_CRM_PROSPECT_CREATE.parse(args);
      const normalized=leadCanonicalOnboardingSchema.parse({mode:"NEW",party:{partyType:input.partyType,legalName:input.legalName,contacts:[],addresses:[]},lead:{notes:input.notes,ownerUserId:context.userId}});
      const {party,lead}=await createCanonicalLeadOnboardingInTransaction(tx,organizationId,context.userId,normalized);
      return enterpriseActionOutput.parse({entityType:"EnterpriseLead",entityId:lead.id,status:lead.status,revision:lead.revision,relatedPartyId:party.id});
    }
    if(code==="ERP_PROCUREMENT_REPORT_GENERATE"){
      const input=enterpriseActionInputs.ERP_PROCUREMENT_REPORT_GENERATE.parse(args);
      const normalized=enterpriseReportGenerateSchema.parse({...input,reportType:"PROCUREMENT_SUMMARY",periodStart:input.periodStart+"T00:00:00.000Z",periodEnd:input.periodEnd+"T23:59:59.999Z"});
      const report=await generateEnterpriseReportInTransaction(tx,organizationId,context.userId,normalized);
      return enterpriseActionOutput.parse({entityType:"EnterpriseReport",entityId:report.id,status:report.status,revision:report.revision});
    }
    if(code==="ERP_BUDGET_DRAFT_CREATE"){
      const input=enterpriseActionInputs.ERP_BUDGET_DRAFT_CREATE.parse(args);
      const normalized=enterpriseBudgetCreateSchema.parse({title:input.title,description:input.description,periodStart:input.periodStart,periodEnd:input.periodEnd,currency:input.currency,scenarioCode:"BASE",ownerUserId:context.userId,lines:[{name:input.lineName,plannedAmount:input.plannedAmount}]});
      const {budget}=await createEnterpriseBudgetInTransaction(tx,organizationId,context.userId,normalized);
      return enterpriseActionOutput.parse({entityType:"EnterpriseBudget",entityId:budget.id,status:budget.status,revision:budget.revision});
    }
    const input = enterpriseActionInputs.ERP_INTERNAL_REQUEST_DRAFT_CREATE.parse(args);
    const row = await createEnterpriseRequestInTransaction(tx, organizationId, context.userId, {
      requestType: input.requestType, title: input.title, description: input.description, priority: input.priority,
      dueAt: input.dueAt ? new Date(input.dueAt) : null, initialStatus: "DRAFT",
    });
    return enterpriseActionOutput.parse({ entityType: "EnterpriseRequest", entityId: row.id, status: row.status, revision: row.revision });
}

/** Unregistered candidate for the future confirmation gateway. The receipt,
 * confirmation consumption and business write commit together. Do not route
 * until database failure/replay and module-revocation certification is complete. */
export async function executeConfirmedEnterpriseActionAtomically(code: EnterpriseActionCode, args: unknown, context: AiToolRuntimeContext, confirmationId: string) {
 return executeEnterpriseActionTransaction(code,args,context,confirmationId);
}

/** Explicit user approval in the Studio. The same transaction confirms, consumes and writes the receipt. */
export async function executePreparedEnterpriseActionAtomically(code:EnterpriseActionCode,args:unknown,context:AiToolRuntimeContext,confirmationId:string,sourceMessageId:string){
 if(context.turnId!=="artifact-action:"+sourceMessageId)throw Error("ACTION_CONFIRMATION_CONTEXT_REQUIRED");
 return executeEnterpriseActionTransaction(code,args,context,confirmationId,sourceMessageId);
}
async function executeEnterpriseActionTransaction(code: EnterpriseActionCode, args: unknown, context: AiToolRuntimeContext, confirmationId: string, sourceMessageId?:string) {
  if(enterpriseActionOrganizationWide(code)&&!sourceMessageId)throw Error("ACTION_CONFIRMATION_CONTEXT_REQUIRED");
  const organizationId = await actionOrganization(code, context);
  if (!context.conversationId || !context.turnId || !confirmationId) throw new Error("ACTION_CONFIRMATION_CONTEXT_REQUIRED");
  const normalized = enterpriseActionInputs[code].parse(args);
  const argumentsHash = hashAiToolArguments(normalized);
  const scope = buildAiToolIdempotencyScopeKey({userId:context.userId,organizationId,conversationId:context.conversationId,turnId:context.turnId,toolCode:code,argumentsHash});
  const binding = {userId:context.userId,organizationId,conversationId:context.conversationId,turnId:context.turnId,toolCode:code,argumentsHash};
  return prisma.$transaction(async tx=>{
    const member=await tx.organizationMember.findFirst({where:{organizationId,userId:context.userId,status:"ACTIVE",removedAt:null,user:{status:"ACTIVE"},organization:{status:"ACTIVE",deletedAt:null,organizationType:"CLIENT"}},select:{id:true,role:true}});
    const settings=await tx.enterpriseAiSetting.findUnique({where:{organizationId},select:{enabled:true,allowActionDrafts:true}});
    if(!member||!settings?.enabled||!settings.allowActionDrafts||!["OWNER","ADMIN_ENTREPRISE","ADMIN_ENTERPRISE","MANAGER"].includes(member.role))throw new Error("ENTERPRISE_ACTION_ACCESS_REVOKED");
    const entitlements=await getOrganizationEntitlements(organizationId,tx);
    if(!entitlements?.limits.enterpriseAiActionDraftsEnabled||!await resolveEnterpriseActionTransactionAccess(tx,context.userId,organizationId,enterpriseActionModules[code],enterpriseActionAccessAction(code)))throw new Error("ENTERPRISE_ACTION_ACCESS_REVOKED");
    if(enterpriseActionOrganizationWide(code)&&(!["OWNER","ADMIN_ENTREPRISE","ADMIN_ENTERPRISE"].includes(member.role)||await retailFinanceReadSiteScope(organizationId,context.userId,"VIEW_SALES",tx)!==null))throw Error("ENTERPRISE_ACTION_ACCESS_REVOKED");
    if(code==="ERP_PROCUREMENT_REPORT_GENERATE"&&!(await resolveEnterpriseModuleCapabilities({userId:context.userId,organizationId,moduleCode:"SUPPLIERS_PURCHASES",db:tx})).canRead)throw Error("ENTERPRISE_ACTION_ACCESS_REVOKED");
    const conversation=await tx.enterpriseAiConversation.findFirst({where:{id:context.conversationId!,organizationId,userId:context.userId,status:"ACTIVE",deletedAt:null,intelligenceProfileCode:null},select:{id:true}});
    const appSettings=await tx.appSetting.findUnique({where:{id:"global"},select:{chatbotEnabled:true,maintenanceMode:true}});
    if(!conversation||appSettings?.chatbotEnabled===false||appSettings?.maintenanceMode===true)throw new Error("ENTERPRISE_ACTION_ACCESS_REVOKED");
    if(sourceMessageId&&!await tx.enterpriseAiMessage.findFirst({where:{id:sourceMessageId,organizationId,conversationId:context.conversationId!,role:"assistant",deletedAt:null},select:{id:true}}))throw Error("ENTERPRISE_ACTION_ACCESS_REVOKED");
    const existing=await tx.aiToolExecution.findUnique({where:{idempotencyScopeKey:scope}});
    if(existing){
      if(existing.status!=="SUCCESS"||existing.confirmationId!==confirmationId||existing.userId!==binding.userId||existing.organizationId!==organizationId||existing.conversationId!==binding.conversationId||existing.turnId!==binding.turnId||existing.toolCode!==code||existing.argumentsHash!==argumentsHash)throw new Error("ACTION_EXECUTION_ALREADY_RECORDED");
      return {auditId:existing.id,result:enterpriseActionOutput.parse(existing.resultJson),replayed:true};
    }
    const consumed=await tx.aiToolConfirmation.updateMany({where:{id:confirmationId,...binding,status:sourceMessageId?"PENDING":"CONFIRMED",expiresAt:{gt:new Date()}},data:{status:"CONSUMED",...(sourceMessageId?{confirmedAt:new Date()}:{}),consumedAt:new Date(),argumentsJson:Prisma.DbNull}});
    if(consumed.count!==1)throw new Error("CONFIRMATION_INVALID_OR_EXPIRED");
    const result=enterpriseActionOutput.parse(await applyEnterpriseActionInTransaction(tx,organizationId,code,normalized,context));
    const receipt=await tx.aiToolExecution.create({data:{...binding,toolMode:"MUTATE",confirmationId,idempotencyScopeKey:scope,status:"SUCCESS",auditLevel:"SENSITIVE",resultJson:result,completedAt:new Date()},select:{id:true}});
    return {auditId:receipt.id,result,replayed:false};
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
}
