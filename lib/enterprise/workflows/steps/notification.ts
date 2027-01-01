import { notifyUser } from "@/lib/notifications";
import { resolveWorkflowAssignment } from "@/lib/enterprise/workflows/adapters";
import { beginWorkflowActionAttempt, completeWorkflowActionAttempt, failWorkflowActionAttempt, workflowActionIdempotencyKey } from "@/lib/enterprise/workflows/action-attempts";
import { renderWorkflowTemplate } from "@/lib/enterprise/workflows/template";
import { resolveWorkflowExecutionUser } from "@/lib/enterprise/workflows/runtime-utils";
import { workflowStepSchema } from "@/lib/enterprise/workflows/validators";
import { workflowSourceLink } from "@/lib/enterprise/workflows/source-names";
import type { WorkflowStepHandler } from "@/lib/enterprise/workflows/steps/types";

/**
 * Where the notice leads. The front page of a module is not an answer to "your request was approved": the record itself opens.
 * An address that someone chose inside a module is kept.
 */
export function workflowNoticeLink(chosen: string | undefined, run: { id: string; sourceEntityType: string; sourceEntityId: string }) {
  const front = !chosen || /^\/enterprise-modules\/[A-Z_]+\/?$/.test(chosen);
  return (front ? workflowSourceLink(run.sourceEntityType, run.sourceEntityId) : null) || chosen || `/enterprise-modules/WORKFLOWS?run=${encodeURIComponent(run.id)}`;
}

export const executeNotificationStep: WorkflowStepHandler = async ({ run, step, stepRun, workflowName, adapter, entity, previousStepActorUserId }) => {
  const parsed = workflowStepSchema.parse({ code: step.code, name: step.name, stepType: "NOTIFICATION", position: 0, configuration: step.configurationJson });
  if (parsed.stepType !== "NOTIFICATION") throw new Error("Invalid NOTIFICATION configuration");
  const action = await beginWorkflowActionAttempt({ organizationId: run.organizationId, stepRunId: stepRun.id, runId: run.id, stepId: step.id, executionToken: run.executionToken, actionType: "NOTIFICATION" });
  if (action.alreadySucceeded) return { kind: "SUCCEEDED", outcome: "DEFAULT", output: { notificationId: action.attempt.resultEntityId, idempotent: true } };
  try {
    // A notification is an external side effect: a revoked run mandate must
    // not notify a user under a substituted identity after restart.
    await resolveWorkflowExecutionUser({ organizationId: run.organizationId, startedByUserId: run.startedByUserId, adapter, entity });
    const recipient = parsed.configuration.recipient;
    const userId = await resolveWorkflowAssignment({ organizationId: run.organizationId, strategy: recipient.strategy, entity, userId: recipient.userId, role: recipient.role, departmentId: recipient.departmentId, previousStepActorUserId });
    const values = adapter.getTemplateValues(entity, workflowName);
    const notification = await notifyUser({
      userId,
      organizationId: run.organizationId,
      title: renderWorkflowTemplate(parsed.configuration.titleTemplate, values, adapter.placeholders),
      body: renderWorkflowTemplate(parsed.configuration.bodyTemplate, values, adapter.placeholders),
      type: "WORKFLOW",
      targetUrl: workflowNoticeLink(parsed.configuration.targetUrl, run),
      idempotencyKey: workflowActionIdempotencyKey(run.id, step.id, "NOTIFICATION"),
    });
    await completeWorkflowActionAttempt(action.attempt, { entityType: "Notification", entityId: notification?.id || null });
    return { kind: "SUCCEEDED", outcome: "DEFAULT", assignedUserId: userId, output: { notificationId: notification?.id || null, recipientUserId: userId } };
  } catch (error) {
    await failWorkflowActionAttempt(action.attempt, error, true);
    throw error;
  }
};
