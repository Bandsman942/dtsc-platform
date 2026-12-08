import { z } from "zod";
import type { AiToolDefinition } from "@/lib/ai/tool-registry";
import { TASK_PRIORITIES } from "@/lib/enterprise/core-v2/constants";

export const enterpriseActionCodes = ["ERP_TASK_CREATE", "ERP_INTERNAL_REQUEST_DRAFT_CREATE"] as const;
export type EnterpriseActionCode = typeof enterpriseActionCodes[number];

const common = {
  title: z.string().trim().min(3).max(180),
  description: z.string().trim().min(3).max(5000),
  priority: z.enum(TASK_PRIORITIES),
  dueAt: z.iso.datetime({ offset: true }).optional(),
};
export const enterpriseActionInputs = {
  ERP_TASK_CREATE: z.strictObject(common),
  ERP_INTERNAL_REQUEST_DRAFT_CREATE: z.strictObject({ ...common, requestType: z.enum(["GENERAL", "INFORMATION", "ACTION", "FOLLOW_UP"]) }),
} as const;
export const enterpriseActionOutput = z.strictObject({
  entityType: z.enum(["EnterpriseTask", "EnterpriseRequest"]),
  entityId: z.string().min(1), status: z.enum(["TODO", "DRAFT"]), revision: z.number().int().positive(),
});
export const enterpriseActionModules = {
  ERP_TASK_CREATE: "TASKS_OPERATIONS", ERP_INTERNAL_REQUEST_DRAFT_CREATE: "INTERNAL_REQUESTS",
} as const;
export const enterpriseActionDefinitions: AiToolDefinition[] = enterpriseActionCodes.map(code => {
  const task = code === "ERP_TASK_CREATE";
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
    assignment: code === "ERP_TASK_CREATE" ? "SELF" as const : "UNASSIGNED" as const,
    intendedStatus: code === "ERP_TASK_CREATE" ? "TODO" as const : "DRAFT" as const,
    sendsNotification: false as const, submitsForApproval: false as const, businessRecordsChanged: false as const,
  };
}
