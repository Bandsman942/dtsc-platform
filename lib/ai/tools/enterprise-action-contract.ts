import { z } from "zod";
import type { AiToolDefinition } from "@/lib/ai/tool-registry";
import { enterpriseMeetingCreateSchema } from "@/lib/enterprise/core-v2/validators";
import { TASK_PRIORITIES } from "@/lib/enterprise/core-v2/constants";

export const enterpriseActionCodes = ["ERP_TASK_CREATE", "ERP_INTERNAL_REQUEST_DRAFT_CREATE", "ERP_MEETING_CREATE", "ERP_CRM_PROSPECT_CREATE", "ERP_BUDGET_DRAFT_CREATE", "ERP_PROCUREMENT_REPORT_GENERATE"] as const;
export type EnterpriseActionCode = typeof enterpriseActionCodes[number];

const common = {
  title: z.string().trim().min(3).max(180),
  description: z.string().trim().min(3).max(5000),
  priority: z.enum(TASK_PRIORITIES),
  dueAt: z.iso.datetime({ offset: true }).optional(),
};
const plannedAmount=z.string().regex(/^(?:0|[1-9]\d{0,8})(?:\.\d{1,2})?$/).refine(v=>Number(v)>0).transform(v=>Number(v).toFixed(2));
export const enterpriseActionInputs = {
  ERP_PROCUREMENT_REPORT_GENERATE:z.strictObject({title:common.title,description:common.description,periodStart:z.iso.date(),periodEnd:z.iso.date(),currency:z.string().regex(/^[A-Z]{3}$/)}).refine(v=>v.periodStart<=v.periodEnd&&Date.parse(v.periodEnd)-Date.parse(v.periodStart)<=365*86400000,{path:["periodEnd"],message:"Invalid report period"}),
  ERP_CRM_PROSPECT_CREATE:z.strictObject({legalName:z.string().trim().min(2).max(240).transform(v=>v.replace(/\s+/g," ")).refine(v=>v.length>=2),partyType:z.enum(["PERSON","ORGANIZATION"]),notes:z.string().trim().min(3).max(4000)}),
  ERP_BUDGET_DRAFT_CREATE:z.strictObject({title:common.title,description:common.description,periodStart:z.iso.date(),periodEnd:z.iso.date(),currency:z.string().regex(/^[A-Z]{3}$/),lineName:z.string().trim().min(2).max(240),plannedAmount}).refine(v=>v.periodStart<=v.periodEnd,{path:["periodEnd"],message:"Invalid budget period"}),
  ERP_TASK_CREATE: z.strictObject(common),
  ERP_INTERNAL_REQUEST_DRAFT_CREATE: z.strictObject({ ...common, requestType: z.enum(["GENERAL", "INFORMATION", "ACTION", "FOLLOW_UP"]) }),
  ERP_MEETING_CREATE:z.strictObject({title:common.title,description:common.description,startAt:z.iso.datetime({offset:true}),endAt:z.iso.datetime({offset:true}),physicalLocation:z.string().trim().min(1).max(500),newGroupName:z.string().trim().min(2).max(120)}).superRefine((value,ctx)=>{if(!enterpriseMeetingCreateSchema.safeParse({title:value.title,agenda:value.description,startAt:value.startAt,endAt:value.endAt,locationMode:"PHYSICAL",physicalLocation:value.physicalLocation,newGroupName:value.newGroupName,participants:[]}).success)ctx.addIssue({code:"custom",path:["endAt"],message:"Invalid meeting schedule"});}),
} as const;
export const enterpriseActionOutput = z.strictObject({
  entityType: z.enum(["EnterpriseTask", "EnterpriseRequest", "EnterpriseMeeting","EnterpriseLead","EnterpriseBudget","EnterpriseReport"]),
  entityId: z.string().min(1), status: z.enum(["TODO", "DRAFT", "SCHEDULED","NEW","GENERATED"]), revision: z.number().int().positive(),
  relatedPartyId:z.string().min(1).optional(),
}).refine(v=>v.entityType==="EnterpriseLead"?v.status==="NEW"&&!!v.relatedPartyId:!v.relatedPartyId&&v.status===(v.entityType==="EnterpriseTask"?"TODO":v.entityType==="EnterpriseMeeting"?"SCHEDULED":v.entityType==="EnterpriseReport"?"GENERATED":"DRAFT"));
export const enterpriseActionModules = {
  ERP_TASK_CREATE: "TASKS_OPERATIONS", ERP_INTERNAL_REQUEST_DRAFT_CREATE: "INTERNAL_REQUESTS", ERP_MEETING_CREATE:"MEETINGS", ERP_CRM_PROSPECT_CREATE:"CRM_PIPELINE", ERP_BUDGET_DRAFT_CREATE:"FINANCE_BUDGETS", ERP_PROCUREMENT_REPORT_GENERATE:"REPORTS",
} as const;
export const enterpriseActionOrganizationWide=(code:EnterpriseActionCode)=>code==="ERP_CRM_PROSPECT_CREATE"||code==="ERP_BUDGET_DRAFT_CREATE"||code==="ERP_PROCUREMENT_REPORT_GENERATE";
export const enterpriseActionAccessAction=(code:EnterpriseActionCode)=>code==="ERP_CRM_PROSPECT_CREATE"?"write" as const:"submit" as const;
export const enterpriseActionDefinitions: AiToolDefinition[] = enterpriseActionCodes.map(code => {
  const task = code === "ERP_TASK_CREATE";

  if(code==="ERP_PROCUREMENT_REPORT_GENERATE")return {code,labelKey:"ai.tools.erp.procurementReportGenerate.label",descriptionKey:"Générer une synthèse des achats depuis les données ERP autorisées, après confirmation, sans publication.",inputSchema:z.toJSONSchema(enterpriseActionInputs[code],{io:"input"}),outputSchema:{type:"object"},contexts:["ORGANIZATION"],requiredModuleCodes:["REPORTS","SUPPLIERS_PURCHASES"],requiredPermissions:["ENTERPRISE_AI.TOOLS.MUTATE"],mode:"MUTATE",requiresConfirmation:true,idempotent:true,auditLevel:"SENSITIVE"};
  if(code==="ERP_CRM_PROSPECT_CREATE"||code==="ERP_BUDGET_DRAFT_CREATE"){
    const crm=code==="ERP_CRM_PROSPECT_CREATE";
    return {code,labelKey:crm?"ai.tools.erp.crmProspectCreate.label":"ai.tools.erp.budgetDraftCreate.label",descriptionKey:crm?"Créer un nouveau tiers prospect et un lead personnel après confirmation, sans conversion.":"Créer un budget BASE en brouillon avec une ligne prévisionnelle, sans engagement ni paiement.",inputSchema:z.toJSONSchema(enterpriseActionInputs[code],{io:"input",unrepresentable:"any"}),outputSchema:{type:"object"},contexts:["ORGANIZATION"],requiredModuleCodes:[enterpriseActionModules[code]],requiredPermissions:["ENTERPRISE_AI.TOOLS.MUTATE"],mode:"MUTATE",requiresConfirmation:true,idempotent:true,auditLevel:"SENSITIVE"};
  }
  if(code==="ERP_MEETING_CREATE")return {code,labelKey:"ai.tools.erp.meetingCreate.label",descriptionKey:"Planifier une réunion physique avec un nouveau groupe privé nommé explicitement, sans inviter d’autres collaborateurs, après confirmation explicite.",inputSchema:{type:"object",additionalProperties:false,required:["title","description","startAt","endAt","physicalLocation","newGroupName"],properties:{title:{type:"string",minLength:3,maxLength:180},description:{type:"string",minLength:3,maxLength:5000},startAt:{type:"string",format:"date-time"},endAt:{type:"string",format:"date-time"},physicalLocation:{type:"string",minLength:1,maxLength:500},newGroupName:{type:"string",minLength:2,maxLength:120}}},outputSchema:{type:"object"},contexts:["ORGANIZATION"],requiredModuleCodes:["MEETINGS"],requiredPermissions:["ENTERPRISE_AI.TOOLS.MUTATE"],mode:"MUTATE",requiresConfirmation:true,idempotent:true,auditLevel:"SENSITIVE"};
  return {
    code, labelKey: task ? "ai.tools.erp.taskCreate.label" : "ai.tools.erp.internalRequestDraftCreate.label",
    descriptionKey: task
      ? "Créer une tâche pour soi-même après confirmation explicite. Aucun autre collaborateur assigné."
      : "Créer uniquement un brouillon de demande interne après confirmation explicite, sans soumission ni notification.",
    inputSchema: {
      type: "object", additionalProperties: false,
      required: ["title", "description", "priority", ...(!task ? ["requestType"] : [])],
      properties: {
        title: { type: "string", minLength: 3, maxLength: 180 },
        description: { type: "string", minLength: 3, maxLength: 5000 },
        priority: { type: "string", enum: [...TASK_PRIORITIES] },
        dueAt: { type: "string", format: "date-time" },
        ...(!task ? { requestType: { type: "string", enum: ["GENERAL", "INFORMATION", "ACTION", "FOLLOW_UP"] } } : {}),
      },
    },
    outputSchema: { type: "object" }, contexts: ["ORGANIZATION"],
    requiredModuleCodes: [enterpriseActionModules[code]],
    requiredPermissions: ["ENTERPRISE_AI.TOOLS.MUTATE"],
    mode: "MUTATE", requiresConfirmation: true, idempotent: true, auditLevel: "SENSITIVE",
  };
});

/** The exact normalized arguments are the preview. Never omit the description,
 * priority or due date. A future confirmation UI must render every field.
 * Only the current actor can be assigned; no arbitrary source link or actor ID. */
export function enterpriseActionPreview(code: EnterpriseActionCode, args: unknown) {
  const input = enterpriseActionInputs[code].parse(args);
  return {
    toolCode: code, moduleCode: enterpriseActionModules[code], arguments: input,
    assignment: code === "ERP_TASK_CREATE" || enterpriseActionOrganizationWide(code) ? "SELF" as const : code==="ERP_MEETING_CREATE"?"NO_INVITEES" as const:"UNASSIGNED" as const,
    intendedStatus: code === "ERP_TASK_CREATE" ? "TODO" as const : code==="ERP_MEETING_CREATE"?"SCHEDULED" as const:code==="ERP_CRM_PROSPECT_CREATE"?"NEW" as const:code==="ERP_PROCUREMENT_REPORT_GENERATE"?"GENERATED" as const:"DRAFT" as const,
    ...(code==="ERP_PROCUREMENT_REPORT_GENERATE"?{reportType:"PROCUREMENT_SUMMARY" as const,reportDateBasis:"COMPANY_DAY" as const,reportPublished:false as const}:{}),
    ...(code==="ERP_CRM_PROSPECT_CREATE"?{createsProspectParty:true as const}:{}),
    ...(code==="ERP_BUDGET_DRAFT_CREATE"?{budgetScenario:"BASE" as const}:{}),
    ...(enterpriseActionOrganizationWide(code)?{mayTriggerConfiguredWorkflows:true as const}:{}),
    sendsNotification: false as const, submitsForApproval: false as const, businessRecordsChanged: false as const,
  };
}
