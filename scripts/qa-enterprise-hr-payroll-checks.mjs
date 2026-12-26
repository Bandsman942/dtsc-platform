import { readFileSync } from "node:fs";
import { HR_SCREENS, hrDialogs, hrScreens, hrTexts, PAYROLL_SCREENS, payrollScreens, TIME_SCREENS, timeScreens } from "./lib/hr-screens.mjs";
import { forbidTokens, requirePaths, requireTokens, success } from "./qa-enterprise-common-domain-lib.mjs";

requirePaths([
  "prisma/enterprise-hr-payroll.prisma",
  "lib/enterprise/hr-payroll/contracts.ts",
  "lib/enterprise/hr-payroll/leave.ts",
  "lib/enterprise/hr-payroll/timesheets.ts",
  "lib/enterprise/hr-payroll/time-attendance.ts",
  "lib/enterprise/hr-payroll/time-schemas.ts",
  "lib/enterprise/hr-payroll/payroll.ts",
  "lib/forms/reference-catalog.ts",
  "components/enterprise/core-v2/erp-v2-ui.tsx",
  "components/ui/toast-provider.tsx",
  "app/api/enterprise/[organizationId]/employment-contracts/[contractId]/route.ts",
  "app/api/enterprise/[organizationId]/approval-eligibility/route.ts",
  "app/api/enterprise/[organizationId]/hr-payroll-lookups/route.ts",
  "app/api/enterprise/[organizationId]/work-schedules/route.ts",
  "app/api/enterprise/[organizationId]/work-schedules/[scheduleId]/end/route.ts",
  "app/api/enterprise/[organizationId]/attendance/route.ts",
  "app/api/enterprise/[organizationId]/leave-requests/[requestId]/cancel/handler.ts",
  "app/api/enterprise/[organizationId]/payroll-runs/route.ts",
  "app/api/enterprise/[organizationId]/payroll-runs/[payrollRunId]/decision/handler.ts",
  "app/api/enterprise/invitations/[id]/route.ts",
]);

requireTokens("lib/enterprise/hr-payroll/helpers.ts", [
  "STRICT_INDEPENDENT_APPROVAL_MODULES",
  '"HUMAN_RESOURCES"',
  '"TIME_ATTENDANCE"',
  '"PAYROLL_OPERATIONS"',
  "SELF_APPROVAL_FORBIDDEN",
  "APPROVER_PERMISSION_DENIED",
  "assertEnterpriseApprovalCandidate",
  "assertEnterpriseApprovalDecision",
]);

requireTokens("lib/enterprise/hr-payroll/schemas.ts", [
  "EMPLOYMENT_CONTRACT_TYPES",
  '"EMPLOYMENT"',
  '"INDEFINITE"',
  '"FIXED_TERM"',
  '"CONSULTING"',
  '"INTERNSHIP"',
  "contractType: z.enum(EMPLOYMENT_CONTRACT_TYPES)",
  "organizationMemberId: z.string().trim().min(1).optional().nullable()",
  "const hasEmployee = Boolean(value.employeeId)",
  "const hasMember = Boolean(value.organizationMemberId)",
  "if (hasEmployee === hasMember)",
  'omit({ employeeId: true, organizationMemberId: true })',
  "LEAVE_TYPES",
  "leaveType: z.enum(LEAVE_TYPES)",
  "entry.workDate < value.periodStart",
  "La fin de période de paie ne peut pas précéder son début.",
]);

requireTokens("lib/enterprise/hr-payroll/contracts.ts", [
  "EMPLOYMENT_CONTRACT_EDIT_FORBIDDEN",
  "EMPLOYMENT_CONTRACT_NOT_EDITABLE",
  "EMPLOYMENT_CONTRACT_UPDATED_RESUBMITTED",
  'status: "SUPERSEDED"',
  "resolveContractReferences",
  "resolveOrInitializeContractEmployee",
  "organizationMember.findFirst",
  'status: "ACTIVE"',
  "removedAt: null",
  "enterpriseEmployee.upsert",
  "organizationId_organizationMemberId",
  "hireDate: input.startDate",
  "EMPLOYEE_INITIALIZED_FROM_MEMBERSHIP",
  'source: "EMPLOYMENT_CONTRACT"',
  "enterprisePosition.findFirst",
  "EMPLOYMENT_CONTRACT_POSITION_DEPARTMENT_MISMATCH",
  "positionId: position?.id || null",
  "positionCode: position?.positionCode || null",
]);

requireTokens("lib/enterprise/common/http.ts", [
  "ORGANIZATION_MEMBER_NOT_FOUND",
  "EMPLOYEE_NOT_ACTIVE",
  "EMPLOYMENT_CONTRACT_POSITION_NOT_FOUND",
  "Administration entreprise",
]);

requireTokens("app/api/enterprise/invitations/[id]/route.ts", [
  'data: { status: "ACTIVE", joinedAt: now, removedAt: null }',
  'action: "ENTERPRISE_INVITATION_ACCEPTED"',
]);
forbidTokens("app/api/enterprise/invitations/[id]/route.ts", [
  "enterpriseEmployee.create",
  "enterpriseEmployee.upsert",
  "EnterpriseEmployee",
]);

requireTokens("lib/enterprise/hr-payroll/timesheets.ts", [
  "TIMESHEET_PERIOD_OVERLAP",
  "totalApprovedMinutes",
  '"TIME_ATTENDANCE"',
  "TIMESHEET_ENTRY_DURATION_INVALID",
  "enterpriseTask.findMany",
  "enterpriseProjectMilestone.findMany",
  "enterpriseProjectDeliverable.findMany",
  "enterpriseContract.findMany",
  "enterpriseBusinessParty.findMany",
  "enterpriseCatalogItem.findMany",
]);

requireTokens("lib/enterprise/hr-payroll/leave.ts", [
  "LEAVE_OVERLAP",
  "decidedAt",
  '"TIME_ATTENDANCE"',
  "cancelEnterpriseLeaveRequest",
  "LEAVE_REQUEST_NOT_CANCELLABLE",
]);

requireTokens("lib/enterprise/hr-payroll/time-attendance.ts", [
  "createEnterpriseWorkSchedule",
  "WORK_SCHEDULE_OVERLAP",
  "endEnterpriseWorkSchedule",
  "WORK_SCHEDULE_ENDED",
  'status: "ENDED"',
  "createEnterpriseAttendance",
  "ATTENDANCE_ALREADY_RECORDED",
  "ATTENDANCE_APPROVED_LEAVE_CONFLICT",
  "ATTENDANCE_ABSENT_WITH_OBSERVED_TIME",
  "ATTENDANCE_SITE_TIMEZONE_REQUIRED",
  "ATTENDANCE_SITE_TIMEZONE_INVALID",
  "zonedMinuteToUtc",
  "site?.timezone",
]);

requireTokens("lib/enterprise/hr-payroll/time-schemas.ts", [
  "workScheduleEndSchema",
  "observedStartMinute",
  "observedEndMinute",
  "Utilisez soit des instants absolus, soit des heures locales du site, pas les deux.",
]);

for (const path of [
  "app/api/enterprise/[organizationId]/work-schedules/route.ts",
  "app/api/enterprise/[organizationId]/work-schedules/[scheduleId]/end/route.ts",
  "app/api/enterprise/[organizationId]/attendance/route.ts",
  "app/api/enterprise/[organizationId]/leave-requests/[requestId]/cancel/handler.ts",
]) requireTokens(path, ["isSameOriginRequest", "rateLimit", "writeAuditLog", 'moduleCode: "TIME_ATTENDANCE"']);

requireTokens("app/api/enterprise/[organizationId]/hr-payroll-lookups/route.ts", [
  "listEnterpriseApprovalCandidates",
  "candidate.userId !== session.userId",
  "organizationMember.findMany",
  'status: "ACTIVE"',
  "removedAt: null",
  "positionCode: true",
  "enterpriseEmployee.findMany",
  'employmentStatus: "ACTIVE"',
  "enterprisePosition.findMany",
  "enterpriseSite.findMany",
  "timezone: true",
  "enterpriseTask.findMany",
  "enterprisePayrollPeriod.findMany",
]);

requireTokens("app/api/enterprise/[organizationId]/leave-requests/route.ts", ["canDecide", "canCancel", "item.approverUserId === session.userId", "leaveCanBeCancelled(item, actor, today)", "requestedByUserId: session.userId"]);
requireTokens("lib/enterprise/hr-payroll/leave.ts", ["request.requestedByUserId !== actor.userId", "LEAVE_CANCEL_FORBIDDEN"]);
requireTokens("app/api/enterprise/[organizationId]/timesheets/route.ts", ["canDecide", "item.approverUserId === session.userId"]);
requireTokens("app/api/enterprise/[organizationId]/employment-contracts/route.ts", ["canDecide", "approverByContract.get(item.id) === session.userId"]);
requireTokens("app/api/enterprise/[organizationId]/payroll-runs/route.ts", ["canDecide"]);

requireTokens("lib/enterprise/hr-payroll/payroll.ts", [
  "ACTIVE_EMPLOYMENT_CONTRACT_REQUIRED",
  "assertOrganizationApprovalDecision",
  "enterprisePayslip",
  "paymentCreated: false",
  "PAYROLL_RUN_ALREADY_EXISTS",
  "CANCELLED",
  '"PAYROLL_OPERATIONS"',
  "enterpriseTimesheetEntry.findMany",
  "approvedTimeMinutes",
  "PAYROLL_BONUS_REASON_REQUIRED",
  "PAYROLL_DEDUCTION_REASON_REQUIRED",
  "PAYROLL_ADJUSTMENT_EMPLOYEE_OUTSIDE_POPULATION",
]);

requireTokens("lib/enterprise/accounting/payments-service.ts", [
  'input.paymentType === "PAYROLL_PAYMENT"',
  "PAYROLL_RUN_REQUIRED",
  "PAYROLL_PAYMENT_TYPE_REQUIRED",
  "PAYROLL_PAYMENT_DIRECTION_INVALID",
  "PAYROLL_PAYMENT_CURRENCY_MISMATCH",
  "PAYROLL_PAYMENT_EXCEEDS_REMAINING",
  'status: { notIn: ["CANCELLED", "REVERSED"] }',
  'input.paymentType === "PAYROLL_PAYMENT" ? new Prisma.Decimal(0) : amount',
]);

requireTokens("components/enterprise/core-v2/erp-v2-ui.tsx", [
  "effectiveRequired",
  "childProps?.required === true",
  "hasExplicitEmptyChoice",
  'items.some((item) => item.id === "")',
]);
requireTokens("lib/forms/reference-catalog.ts", [
  "PROFESSIONAL_FIELD_HELP",
  "employeeId:",
  "approverUserId:",
  "contractType:",
  "payrollPeriodId:",
  "/^(bonusReason_|deductionReason_)/",
]);
requireTokens("components/ui/toast-provider.tsx", ["z-[1200]", "env(safe-area-inset-top)"]);

// #1431: their views, forms and records have their own files, and their dialogs are those of the HR module.
for (const path of [...TIME_SCREENS, ...PAYROLL_SCREENS]) forbidTokens(path, ["window.prompt"]);

// #1416: the HR module is one workspace whose views, forms and records have their own files; its words are in the catalogue.
function need(content, tokens, where) { for (const token of tokens) if (!content.includes(token)) throw new Error(`${where} is missing required token: ${token}`); }
need(hrDialogs(), ['presentation={editor ? "editor" : undefined}', "disabled={busy || disabled}", "ProfessionalError message={error}"], "HR dialogs");
for (const path of HR_SCREENS) forbidTokens(path, ["window.prompt"]);
need(hrScreens(), [
  "FinanceFormDialog",
  "useToastMessage",
  "ProfessionalError",
  "busy={saving}",
  "if (saving) return false;",
  "contract.canDecide",
  'hr.newContractDialog")',
  't("hr.orgTab")',
  "CONTRACT_TYPES",
  "applyCollaboratorSelection",
  "selectedOrganizationMemberId",
  "contractCandidateItems",
  '`member:${member.membershipId}`',
  "selectedPositionCode",
  "selectedDepartmentId",
  "selectedSiteId",
  "membersWithoutHrRecord",
  't("hr.form.noApprover")',
  't("hr.form.noPerson")',
], "HR screens");
need(hrTexts("fr")["hr.form.noApprover"], ["Aucun validateur indépendant", "Administration entreprise"], "hr.form.noApprover");
need(hrTexts("fr")["hr.form.noPerson"], ["Administration entreprise"], "hr.form.noPerson");
for (const path of HR_SCREENS) forbidTokens(path, [
  'contractType: String(data.get("contractType") || "EMPLOYEE")',
  "Employés et collaborateurs",
  "Aucun dossier collaborateur RH actif n’est disponible",
]);

need(timeScreens(), [
  "FinanceFormDialog",
  "useToastMessage",
  "ProfessionalError",
  "busy={saving}",
  '"SCHEDULES"',
  '"ATTENDANCE"',
  "/work-schedules",
  "${base.schedules}/${act.schedule.id}/end",
  "/attendance",
  "observedStartMinute",
  "observedEndMinute",
  "hourAt(presence.observedStartAt, zone)",
  "leave.canDecide",
  "leave.canCancel",
  "${base.leaves}/${act.leave.id}/cancel",
  // A refusal cannot be sent without its reason, so no default one is written in its place.
  'const needsReason = kind !== "APPROVE";',
  "required={needsReason}",
  // The site of the person gives the time zone, for a schedule as for a presence.
  "lookups.employees.find((entry) => entry.id === person)?.siteId)?.timezone",
  "setSiteId(lookups.employees.find((entry) => entry.id === id)?.siteId",
  't("tm.noEmployee")',
  't("tm.noApprover")',
], "Time screens");
need(payrollScreens(), [
  "FinanceFormDialog",
  "ProfessionalError",
  "busy={saving}",
  "bonusReason_",
  "deductionReason_",
  "required={Number(line.bonus) > 0}",
  "required={Number(line.deduction) > 0}",
  "run.canDecide",
  'const needsReason = kind === "REJECT" || kind === "CANCEL";',
  '"Paie contrôlée"',
  "FINANCE_PAYMENTS?payrollRunId=",
  't("pr.noApprover")',
  't("pr.noOpenPeriod")',
  "pr.withoutContract",
], "Payroll screens");
need(readFileSync("components/enterprise/professional/hr-contracts-view.tsx", "utf8"), ['useToastMessage(notice, "success")', 'useToastMessage(error, "error")', "if (saving) return false;"], "HR saver");
need(hrTexts("fr")["tm.noEmployee"], ["Ressources humaines"], "tm.noEmployee");
need(hrTexts("fr")["tm.noApprover"], ["Administration entreprise"], "tm.noApprover");
need(hrTexts("fr")["pr.noApprover"], ["Administration entreprise"], "pr.noApprover");
for (const path of [...TIME_SCREENS, ...PAYROLL_SCREENS]) forbidTokens(path, ["useToastMessage(message)", 'value="Variable de paie"']);

requireTokens("app/api/enterprise/[organizationId]/employment-contracts/[contractId]/route.ts", [
  "employmentContractUpdateSchema",
  'action: "write"',
  "isSameOriginRequest",
  "rateLimit",
  "writeAuditLog",
]);
requireTokens("app/api/enterprise/[organizationId]/approval-eligibility/route.ts", [
  "SELF_APPROVAL_FORBIDDEN",
  "APPROVER_PERMISSION_DENIED",
  'action: "approve"',
]);
for (const path of [
  "app/api/enterprise/[organizationId]/employment-contracts/[contractId]/decision/route.ts",
  "app/api/enterprise/[organizationId]/leave-requests/[requestId]/decision/handler.ts",
  "app/api/enterprise/[organizationId]/timesheets/[timesheetId]/decision/handler.ts",
  "app/api/enterprise/[organizationId]/payroll-runs/[payrollRunId]/decision/handler.ts",
]) requireTokens(path, ['action: "approve"']);

forbidTokens("app/api/enterprise/[organizationId]/employment-contracts/[contractId]/decision/route.ts", ['moduleCode: "HUMAN_RESOURCES", action: "manage"']);
forbidTokens("app/api/enterprise/[organizationId]/payroll-runs/[payrollRunId]/decision/handler.ts", ['moduleCode: "PAYROLL_OPERATIONS", action: "manage"']);
forbidTokens("lib/enterprise/hr-payroll/payroll.ts", ["status: \"PAID\"", "financialTransaction.create", "ledger", "bankAccount"]);

success("enterprise HR, time/attendance and operational payroll boundaries #562/#564/#566");