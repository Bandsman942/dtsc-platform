import { MEETING_STATUSES, REQUEST_STATUSES, TASK_STATUSES } from "@/lib/enterprise/core-v2/constants";
import { ENTERPRISE_BUDGET_STATUSES, ENTERPRISE_EXPENSE_STATUSES, ENTERPRISE_REPORT_STATUSES } from "@/lib/enterprise/finance/constants";
import { ENTERPRISE_PURCHASE_STATUSES } from "@/lib/enterprise/procurement/constants";
import { getWorkflowEntityAdapter } from "@/lib/enterprise/workflows/adapters";
import type { WorkflowAssignmentStrategy } from "@/lib/enterprise/workflows/constants";

const STATUSES: Record<string, readonly string[]> = {
  EnterpriseTask: TASK_STATUSES, EnterpriseRequest: REQUEST_STATUSES, EnterpriseMeeting: MEETING_STATUSES, EnterprisePurchase: ENTERPRISE_PURCHASE_STATUSES,
  EnterpriseBudget: ENTERPRISE_BUDGET_STATUSES, EnterpriseExpense: ENTERPRISE_EXPENSE_STATUSES, EnterpriseReport: ENTERPRISE_REPORT_STATUSES,
};
const PRIORITIES = ["LOW", "NORMAL", "HIGH", "CRITICAL"];

export type WorkflowChoices = {
  fields: Array<{ id: string; type: "STRING" | "NUMBER" | "DATE" | "BOOLEAN"; values?: readonly string[] }>;
  actions: string[]; people: WorkflowAssignmentStrategy[]; canAskApproval: boolean;
};
/**
 * What the editor proposes for the record of a workflow. It is read from the adapter that the engine and the publication
 * use: nothing is proposed that they would refuse. An identifier is not proposed as a field: nobody knows one by heart.
 */
export function workflowChoices(entityType: string | null): WorkflowChoices {
  if (!entityType) return { fields: [], actions: [], people: ["SPECIFIC_USER", "SPECIFIC_ROLE"], canAskApproval: false };
  const adapter = getWorkflowEntityAdapter(entityType);
  const has = (field: string) => adapter.conditionFields.has(field);
  return {
    fields: [...adapter.conditionFields].filter(([id]) => id === "departmentId" || !/(Id|EntityType)$/.test(id)).map(([id, type]) => ({ id, type, ...(id === "status" && STATUSES[entityType] ? { values: STATUSES[entityType] } : id === "priority" ? { values: PRIORITIES } : {}) })),
    actions: [...adapter.domainActions],
    people: ["DEPARTMENT_MANAGER", "SPECIFIC_USER", "SPECIFIC_ROLE", ...(has("requestedByUserId") ? ["ENTITY_REQUESTER" as const] : []), "ENTITY_CREATOR", ...(has("assignedToUserId") ? ["ENTITY_ASSIGNEE" as const] : []), ...(has("buyerUserId") ? ["ENTITY_BUYER" as const] : []), "PREVIOUS_STEP_ACTOR"],
    canAskApproval: Boolean(adapter.createApproval) || entityType === "EnterpriseMeetingMinutesVersion",
  };
}
