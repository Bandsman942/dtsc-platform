import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = path => readFileSync(path, "utf8");
// #1532: the editor is a guided list of steps. Each step has its own form, and nobody writes a configuration by hand.
const editor = read("components/enterprise/professional/workflow-editor.tsx");
const stepForm = read("components/enterprise/professional/workflow-step-form.tsx");
const forms = read("components/enterprise/professional/workflow-forms.tsx");
const words = ["fr", "en"].map((locale) => JSON.parse(read(`locales/professional-erp-work.${locale}.json`)));
const api = read("app/api/enterprise/[organizationId]/workflows/[id]/versions/[versionId]/route.ts");
const members = read("app/api/enterprise/[organizationId]/workflows/[id]/assignees/route.ts");
const sources = read("app/api/enterprise/[organizationId]/workflow-runs/sources/route.ts");
const sourceOptions = read("lib/enterprise/workflows/manual-source-options.ts");
const resolver = read("lib/enterprise/workflows/adapters/index.ts");
const approval = read("lib/enterprise/workflows/steps/create-approval.ts");
const i18n = read("lib/enterprise/workflows/recovery-messages.ts");
const migration = read("prisma/migrations/20261016223500_workflow_schedule_inert_execution_receipts/migration.sql");
for (const [value, needle] of [
 [editor,"workflowVersionSchema.safeParse(next)"],
 [editor,"getWorkflowValidationFieldMessage"],
 [forms,"read.emptyReason"],
 [forms,"read.createModuleHref"],
 [stepForm,"people.roles.map"],
 [stepForm,"strategy: \"SPECIFIC_ROLE\", role"],
 [stepForm,"data-dtsc-guided-form"],
 [stepForm,"decides ? people.members : people.everyone"],
 [stepForm,"strategies.map"],
 [stepForm,"...people.departments"],
 [stepForm,"<Question value={configuration.condition"],
 [api,"issues: parsed.error.issues.slice"],
 [members,"getEnterpriseWorkflowAccess(session, organizationId)"],
 [members,"requireWorkflowDefinitionSourceAccess"],
 [members,"action: \"approve\""],
 [members,"organizationRoleAssignments"],
 [resolver,"requiredApprovalModuleCode"],
 [resolver,"positionCode: role"],
 [resolver,"WORKFLOW_APPROVER_MODULE_DENIED"],
 [approval,"workflowSourceModule(run.sourceEntityType)"],
 [approval,"WORKFLOW_SELF_APPROVAL_BLOCKED"],
 [approval,"WORKFLOW_APPROVAL_CONFLICT"],
 [sources,"NO_VISIBLE_RECORDS"],
 [sources,"enterprise-modules/FINANCE_BUDGETS"],
 [i18n,"WORKFLOW_APPROVER_MODULE_DENIED"],
 [i18n,"INVALID_WORKFLOW_VERSION_PAYLOAD"],
 [migration,"EW_Occurrence_inert_execution_check"]
]) assert.ok(value.includes(needle), "Missing #859 invariant: "+needle);
assert.ok(approval.includes('assignment.strategy === "DEPARTMENT_MANAGER" && !assignment.departmentId'), "fallback only for an unconfigured template manager");
assert.ok(approval.includes("mandate.allowed"), "a pre-existing ERP approver must keep approve rights");
assert.ok(approval.includes("existingPending.approverUserId"), "retain canonical ERP approver");
assert.ok(sourceOptions.includes('status: { in: ["DRAFT","PENDING_APPROVAL"] }'), "expense states must be approvable");
assert.ok(sourceOptions.includes('"PREPARING","CORRECTION_REQUESTED","PENDING_APPROVAL"'), "budget states must be approvable");
assert.ok(resolver.includes("enterprisePosition.findFirst"), "role matching must accept positionId and active positions");
assert.ok(resolver.includes("positionId: activePosition.id"), "a position ID must match its active position code");
assert.ok(members.includes("positionCodesById"), "dropdown must show effective active positions by ID");
assert.ok(!api.includes("message: parsed.error.issues[0]?.message"),"Do not return raw Zod English errors");
assert.ok(!stepForm.includes("<Input name=\"role\""),"Use guided role selection");
assert.ok(!/JSON\.(parse|stringify)/.test(editor + stepForm + forms),"Nobody writes a configuration by hand");
for (const reason of ["NO_RECORDS", "NO_ELIGIBLE_RECORDS", "NO_VISIBLE_RECORDS"]) assert.ok(words.every((list) => list[`wk.wf.s.none.${reason}`]), "An empty list of records must say why: " + reason);
assert.ok(!members.includes("email: member.user.email"),"Do not expose unrelated member email");
console.log("PASS #859: structured templates, approver RBAC, localized errors, expense empty states, unchanged scheduled guard");
