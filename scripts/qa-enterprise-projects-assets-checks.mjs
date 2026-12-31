import assert from "node:assert/strict";
import { ASSET_SCREENS, assetScreens } from "./lib/asset-screens.mjs";
import { DELIVERABLE_SCREENS, deliverableScreens, PROJECT_SCREENS, projectAddresses, projectDialogs, projectScreens } from "./lib/project-screens.mjs";
import { forbidTokens, requirePaths, requireTokens, success } from "./qa-enterprise-common-domain-lib.mjs";

requirePaths([
  "prisma/enterprise-projects-assets.prisma",
  "lib/enterprise/projects-assets/projects.ts",
  "lib/enterprise/projects-assets/project-lifecycle.ts",
  "lib/enterprise/projects-assets/project-controls.ts",
  "lib/enterprise/projects-assets/milestone-approval-coordination.ts",
  "lib/enterprise/projects-assets/milestone-approval-cancel.ts",
  "lib/enterprise/projects-assets/assets.ts",
  "app/api/enterprise/[organizationId]/projects/route.ts",
  "app/api/enterprise/[organizationId]/projects/[projectId]/transition/handler.ts",
  "app/api/enterprise/[organizationId]/projects/[projectId]/deliverables/handler.ts",
  "app/api/enterprise/[organizationId]/projects/[projectId]/milestones/[milestoneId]/transition/handler.ts",
  "app/api/enterprise/[organizationId]/project-risks/[riskId]/transition/route.ts",
  "app/api/enterprise/[organizationId]/project-issues/[issueId]/transition/route.ts",
  "app/api/enterprise/[organizationId]/deliverables/route.ts",
  "app/api/enterprise/[organizationId]/assets/route.ts",
  "app/api/enterprise/[organizationId]/approvals/route.ts",
  "app/api/enterprise/[organizationId]/projects-assets-lookups/route.ts",
  ...PROJECT_SCREENS,
  ...DELIVERABLE_SCREENS,
  ...ASSET_SCREENS,
]);

requireTokens("lib/enterprise/projects-assets/helpers.ts", [
  "departmentId",
  "budgetId",
  "documentId",
  "DEPARTMENT_NOT_FOUND",
  "BUDGET_NOT_FOUND",
  "DOCUMENT_NOT_FOUND",
]);
requireTokens("lib/enterprise/projects-assets/projects.ts", [
  "PROJECT_MEMBER_DUPLICATE",
  "PROJECT_DATE_RANGE_INVALID",
  "MILESTONE_AFTER_PROJECT_END",
  "DELIVERABLE_AFTER_PROJECT_END",
  "DELIVERABLE_REVIEW_COMMENT_REQUIRED",
  "SELF_APPROVAL_FORBIDDEN",
  "revision",
]);
requireTokens("lib/enterprise/projects-assets/project-lifecycle.ts", [
  "PROJECT_TRANSITIONS",
  "PROJECT_DELIVERABLES_INCOMPLETE",
  "PROJECT_MILESTONES_INCOMPLETE",
  "PROJECT_RISKS_OPEN",
  "PROJECT_ISSUES_OPEN",
  "enterpriseProjectMilestone.count",
  "enterpriseProjectRisk.count",
  "enterpriseProjectIssue.count",
  "updateMany",
  "revision: input.revision",
  "PROJECT_${targetStatus}",
]);
requireTokens("lib/enterprise/projects-assets/project-controls.ts", [
  "transitionEnterpriseProjectMilestone",
  "transitionEnterpriseProjectRisk",
  "transitionEnterpriseProjectIssue",
  "SUBMIT_APPROVAL",
  "EnterpriseProjectMilestone",
  "assertEnterpriseApprovalCandidate",
  "assertEnterpriseApprovalDecision",
  "SELF_APPROVAL_FORBIDDEN",
  "PENDING_APPROVAL_EXISTS",
  "PROJECT_RISK_CLOSED",
  "PROJECT_RISK_REOPENED",
  "PROJECT_ISSUE_${targetStatus}",
  "revision: input.revision",
]);
requireTokens("lib/enterprise/projects-assets/milestone-approval-coordination.ts", [
  "ensureProjectMilestoneApprovalSubmissionVersion",
  "recordProjectMilestoneApprovalDecision",
  "EnterpriseProjectMilestone",
  "enterpriseApprovalSubmissionVersion",
  "enterpriseApprovalDecision",
  "idempotencyKey",
]);
requireTokens("lib/enterprise/projects-assets/milestone-approval-cancel.ts", [
  "cancelEnterpriseProjectMilestoneApproval",
  "APPROVAL_CANCEL_DENIED",
  "PROJECT_MILESTONE_APPROVAL_CANCELLED",
  "status: \"PLANNED\"",
  "approvalRevision",
]);
for (const path of [
  "app/api/enterprise/[organizationId]/projects/[projectId]/milestones/[milestoneId]/transition/handler.ts",
  "app/api/enterprise/[organizationId]/project-risks/[riskId]/transition/route.ts",
  "app/api/enterprise/[organizationId]/project-issues/[issueId]/transition/route.ts",
]) requireTokens(path, ["isSameOriginRequest", "rateLimit", "writeAuditLog", 'moduleCode: "PROJECTS_SERVICES"', 'action: "write"']);
requireTokens("app/api/enterprise/[organizationId]/projects/[projectId]/transition/handler.ts", ['moduleCode: "PROJECTS_SERVICES"', 'action: "manage"']);
requireTokens("app/api/enterprise/[organizationId]/approvals/[id]/actions/route.ts", [
  "EnterpriseProjectMilestone",
  "ensureProjectMilestoneApprovalSubmissionVersion",
  "recordProjectMilestoneApprovalDecision",
  "decideEnterpriseProjectMilestone",
  "cancelEnterpriseProjectMilestoneApproval",
]);
// #1513: what an approval bears on is read from one table, whatever its kind.
requireTokens("app/api/enterprise/[organizationId]/approvals/route.ts", ["presentApprovals("]);
requireTokens("lib/enterprise/approval-facts.ts", [
  "EnterpriseProjectMilestone",
  "enterpriseProjectMilestone.findMany",
  "reference: true",
  "row.project.name",
]);
requireTokens("lib/enterprise/approval-targets.ts", [
  'EnterpriseProjectMilestone: "PROJECTS_SERVICES"',
  'targetEntityType === "EnterpriseProjectMilestone"',
  "PROJECTS_SERVICES?milestone=",
]);
requireTokens("app/api/enterprise/[organizationId]/deliverables/route.ts", [
  "TIME_DELIVERABLES",
  "approvedMinutes",
  "enterpriseTimesheetEntry.findMany",
  "timesheet: { status: \"APPROVED\", archivedAt: null }",
  // #1440: the rule on who decides is shared by the list, the record of the project and the write.
  "deliverableRights(item, item.project.status, submitters.get(item.id), session.userId",
]);
requireTokens("lib/enterprise/projects-assets/project-rules.ts", ["deliverable.createdByUserId !== userId && submittedByUserId !== userId"]);
requireTokens("lib/enterprise/projects-assets/project-record.ts", ["export function deliverableRights(", "canSubmit:", "canAccept:", "canRequestChanges:", "canReject:"]);
for (const path of ["lib/enterprise/projects-assets/project-record.ts", "lib/enterprise/projects-assets/projects.ts"]) requireTokens(path, ["mayReviewDeliverable("]);
// Every address of a project is still served, by one file.
for (const operation of ["overview", "members", "milestones", '"milestones/:milestoneId/transition"', "deliverables", "risks", "issues", "transition"]) {
  assert.match(projectAddresses(), new RegExp(`^  ${operation}: \\{ `, "m"), `The address ${operation} of a project is no longer served`);
}
requireTokens("app/api/enterprise/[organizationId]/projects/[projectId]/deliverables/handler.ts", [
  "getEnterpriseProcurementAccess",
  "canAccessEnterpriseDocument",
  "moduleCode: \"DOCUMENTS\"",
  "documentAccess.canManage",
]);
requireTokens("app/api/enterprise/[organizationId]/projects-assets-lookups/route.ts", [
  "enterpriseDocumentVisibilityWhere",
  "enterprisePurchaseVisibilityWhere",
  "getEnterpriseProcurementAccess",
  "canReadDocuments",
  "canReadProcurement",
]);
requireTokens("app/api/enterprise/[organizationId]/assets/route.ts", [
  "getEnterpriseProcurementAccess",
  "enterprisePurchaseVisibilityWhere",
  "moduleCode: \"SUPPLIERS_PURCHASES\"",
]);
requireTokens("lib/enterprise/projects-assets/assets.ts", [
  "synchronizeAssetOperationalStatus",
  "ASSET_ALREADY_ASSIGNED",
  "ASSET_PURCHASE_SUPPLIER_MISMATCH",
  "ASSET_MAINTENANCE_IN_PROGRESS",
  "OUT_OF_SERVICE",
  "MAINTENANCE",
  "ASSIGNED",
  "AVAILABLE",
  "ASSET_INCIDENT_RESOLVED",
]);
requireTokens("components/enterprise/enterprise-approver-select.tsx", ["approval-candidates?moduleCode=", "!candidate.isRequester && !candidate.selfApprovalOverride"]);
// #1440: the four families of decisions, each sent to its own address, live in one file for both screens.
requireTokens("components/enterprise/professional/project-acts.tsx", ["project-risks/${item.id}/transition", "project-issues/${item.id}/transition", "milestones/${item.id}/transition", "deliverables/${item.id}/transition", 'approver: "PROJECTS_SERVICES", approverIndependent: true', "SUBMIT_APPROVAL", "revision: item.revision", "useProfessionalErpLocale"]);
// #1440: what each person can do on a project and on each of its elements is computed by the server, then only shown.
const need = (content, tokens, scope) => { for (const token of tokens) assert.ok(content.includes(token), `${scope}: missing ${token}`); };
need(projectScreens(), [
  "project.actions.map", "project.canEdit", "item.canComplete", "item.canSubmit", "item.canWithdraw", "item.canClose", "item.canReopen", "canWrite ?",
  "RegisterPager", "useToastMessage", "FinanceFormDialog", "useHrSaver", "budgetId", "contractId", "ISSUE",
], "projects");
need(deliverableScreens(), ["RegisterPager", "useToastMessage", "FinanceFormDialog", "approvedMinutes", "item.canSubmit", "item.canAccept", "item.canRequestChanges", "item.canReject"], "deliverables");
need(projectDialogs(), ['presentation={editor ? "editor"', "footer={<"], "project dialogs");
requireTokens("lib/enterprise/projects-assets/project-record.ts", ["canEdit: canWrite", "manage ? PROJECT_TRANSITIONS[project.status]", "const canWrite = Boolean(write) && open"]);
// #1501: the same guarantees in the files of the new screen. What each person can do on a record is computed by the server, then only shown.
need(assetScreens(), ["RegisterPager", "useToastMessage", "FinanceFormDialog", "rights.canWrite ?", "rights.canManage ?", "purchaseId", "employeeId", "departmentId", "asset.canAssign", "asset.canReturn", "asset.canRetire", "work.actions.map", "incident.canResolve"], "assets");
requireTokens("lib/enterprise/projects-assets/asset-record.ts", ["canEdit: here && access.write", "canAssign: access.manage", "mayHandle(item, userId, access)", "canResolve: handles"]);
for (const path of new Set([...PROJECT_SCREENS, ...DELIVERABLE_SCREENS, ...ASSET_SCREENS])) forbidTokens(path, ["window.prompt", "window.alert", "window.confirm"]);
requireTokens("components/enterprise/enterprise-common-domain-workspace.tsx", ["PROJECTS_SERVICES", "TIME_DELIVERABLES", "ASSETS_MAINTENANCE"]);
success("enterprise project, deliverable and asset professional lifecycles");
