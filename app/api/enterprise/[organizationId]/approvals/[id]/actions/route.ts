import { canReadMeetingSource } from "@/lib/enterprise/core-v2/meeting-source-access";
import { NextResponse } from "next/server";
import { financeDecisionIsTold } from "@/lib/enterprise/accounting/finance-notices";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { requiresApprovalStepUp } from "@/lib/auth/critical-actions";
import { hasRecentStepUp } from "@/lib/auth/step-up";
import { EnterpriseAccountingError } from "@/lib/enterprise/accounting/errors";
import { financeErrorResponse } from "@/lib/enterprise/accounting/http";
import { decideSalesInvoiceAssignedApproval } from "@/lib/enterprise/accounting/accounting-invoice-approval-orchestration";
import { validateCashSessionAssignedApproval } from "@/lib/enterprise/accounting/accounting-operations-approval-orchestration";
import { approveAssignedAccountTransfer, rejectAssignedAccountTransfer } from "@/lib/enterprise/accounting/treasury-approval-service";
import { approveAssignedFundingOperation, rejectAssignedFundingOperation } from "@/lib/enterprise/accounting/funding-service";
import { EnterpriseDomainError } from "@/lib/enterprise/common/errors";
import { getEnterpriseCoreV2Access } from "@/lib/enterprise/core-v2/access";
import { decideAssignedEnterpriseApproval } from "@/lib/enterprise/core-v2/approval-assignment-service";
import { enterpriseApprovalTargetDeepLink } from "@/lib/enterprise/approval-targets";
import { normalizeEnterpriseCoreV2Error } from "@/lib/enterprise/core-v2/errors";
import { enterpriseApprovalActionSchema } from "@/lib/enterprise/core-v2/validators";
import { decideEnterpriseBudgetApproval } from "@/lib/enterprise/finance/budget-service";
import { decideEnterpriseExpenseApproval } from "@/lib/enterprise/finance/expense-service";
import { decideEnterpriseEmploymentContract } from "@/lib/enterprise/hr-payroll/contracts";
import { cancelEnterpriseLeaveRequest, decideEnterpriseLeaveRequest } from "@/lib/enterprise/hr-payroll/leave";
import { decideEnterprisePayrollRun, withdrawEnterprisePayrollRun } from "@/lib/enterprise/hr-payroll/payroll";
import { decideEnterpriseTimesheet, withdrawEnterpriseTimesheet } from "@/lib/enterprise/hr-payroll/timesheets";
import { decideEnterpriseInventoryCount, decideEnterpriseStockTransfer } from "@/lib/enterprise/inventory/service";
import { decideStockLotReclassification, requireLotReclassificationOrganizationWideScope } from "@/lib/enterprise/inventory/lot-reclassification";
import { assertSupplierReturnReviewAccess, decideSupplierReturnRequest, SUPPLIER_RETURN_TARGET } from "@/lib/enterprise/inventory/supplier-return-request-service";
import { assertRecoveryReviewAccess, decideRecoveryAssessment, RECOVERY_ASSESSMENT_TARGET } from "@/lib/enterprise/inventory/custody-recovery-assessment";
import { enterpriseDomainErrorResponse } from "@/lib/enterprise/common/http";
import { decideEnterpriseStockAdjustment } from "@/lib/enterprise/inventory/adjustment-service";
import { cancelEnterpriseProjectMilestoneApproval } from "@/lib/enterprise/projects-assets/milestone-approval-cancel";
import { ensureProjectMilestoneApprovalSubmissionVersion, recordProjectMilestoneApprovalDecision } from "@/lib/enterprise/projects-assets/milestone-approval-coordination";
import { decideEnterpriseProjectMilestone } from "@/lib/enterprise/projects-assets/project-controls";
import { decideEnterprisePurchaseApproval } from "@/lib/enterprise/procurement/purchase-service";
import { notifyUser } from "@/lib/notifications";
import { prisma } from "@/lib/prisma";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";
import { applyProfessionalApprovalAction, ApprovalCoordinationError, ensureApprovalSubmissionVersion, recordApprovalDecision } from "@/lib/standard-work-coordination/approval-coordination";
import { workCoordinationDeepLink } from "@/lib/standard-work-coordination/deep-links";

type Params = { params: Promise<{ organizationId: string; id: string }> };
type CurrentApproval = { id: string; organizationId: string; targetEntityType: string; targetEntityId: string; requestedByUserId: string; approverUserId: string; status: string; revision: number };

const professionalApprovalActionSchema = z.object({ action: z.enum(["REQUEST_CORRECTION", "RESUBMIT", "DELEGATE"]), revision: z.coerce.number().int().min(1), decisionComment: z.string().trim().max(3000).optional(), delegateUserId: z.string().trim().max(160).optional(), idempotencyKey: z.string().trim().max(240).optional() });
const prepareReviewSchema = z.object({ action: z.literal("PREPARE_REVIEW"), revision: z.coerce.number().int().min(1) });

async function targetRevision(organizationId: string, approval: CurrentApproval) {
  if (approval.targetEntityType === "EnterpriseSalesInvoice") return (await prisma.enterpriseSalesInvoice.findFirst({ where: { id: approval.targetEntityId, organizationId }, select: { revision: true } }))?.revision ?? null;
  if (approval.targetEntityType === "EnterpriseAccountTransfer") return (await prisma.enterpriseAccountTransfer.findFirst({ where: { id: approval.targetEntityId, organizationId }, select: { revision: true } }))?.revision ?? null;
  if (approval.targetEntityType === "EnterpriseFundingOperation") return (await prisma.enterpriseFundingOperation.findFirst({ where: { id: approval.targetEntityId, organizationId }, select: { revision: true } }))?.revision ?? null;
  if (approval.targetEntityType === "EnterpriseCashSession") return (await prisma.enterpriseCashSession.findFirst({ where: { id: approval.targetEntityId, organizationId }, select: { revision: true } }))?.revision ?? null;
  if (approval.targetEntityType === "EnterpriseLeaveRequest") return (await prisma.enterpriseLeaveRequest.findFirst({ where: { id: approval.targetEntityId, organizationId, archivedAt: null }, select: { revision: true } }))?.revision ?? null;
  if (approval.targetEntityType === "EnterpriseEmploymentContract") return (await prisma.enterpriseEmploymentContract.findFirst({ where: { id: approval.targetEntityId, organizationId, archivedAt: null }, select: { revision: true } }))?.revision ?? null;
  if (approval.targetEntityType === "EnterpriseTimesheet") return (await prisma.enterpriseTimesheet.findFirst({ where: { id: approval.targetEntityId, organizationId, archivedAt: null }, select: { revision: true } }))?.revision ?? null;
  if (approval.targetEntityType === "EnterprisePayrollRun") return (await prisma.enterprisePayrollRun.findFirst({ where: { id: approval.targetEntityId, organizationId, archivedAt: null }, select: { revision: true } }))?.revision ?? null;
  if (approval.targetEntityType === "EnterpriseStockTransfer") return (await prisma.enterpriseStockTransfer.findFirst({ where: { id: approval.targetEntityId, organizationId, archivedAt: null }, select: { revision: true } }))?.revision ?? null;
  if (approval.targetEntityType === "EnterpriseInventoryCount") return (await prisma.enterpriseInventoryCount.findFirst({ where: { id: approval.targetEntityId, organizationId, archivedAt: null }, select: { revision: true } }))?.revision ?? null;
  if (approval.targetEntityType === "EnterpriseStockAdjustment") return (await prisma.enterpriseStockAdjustment.findFirst({ where: { id: approval.targetEntityId, organizationId }, select: { revision: true } }))?.revision ?? null;
  if (approval.targetEntityType === "EnterpriseProjectMilestone") return (await prisma.enterpriseProjectMilestone.findFirst({ where: { id: approval.targetEntityId, organizationId }, select: { revision: true } }))?.revision ?? null;
  return null;
}

async function reviewVersion(organizationId: string, current: CurrentApproval) {
  if(current.targetEntityType===RECOVERY_ASSESSMENT_TARGET){
    const version=await prisma.enterpriseApprovalSubmissionVersion.findFirst({where:{organizationId,approvalId:current.id,versionNumber:1}});
    if(!version)throw new EnterpriseDomainError("INVENTORY_RETURN_RECOVERY_CONFLICT",409);
    return version;
  }
  return current.targetEntityType === "EnterpriseProjectMilestone"
    ? ensureProjectMilestoneApprovalSubmissionVersion({ organizationId, approvalId: current.id, actorUserId: current.requestedByUserId })
    : ensureApprovalSubmissionVersion({ organizationId, approvalId: current.id, actorUserId: current.requestedByUserId });
}

async function decideDomainApproval(organizationId: string, current: CurrentApproval, actorUserId: string, data: { action: "APPROVE" | "REJECT" | "CANCEL"; revision: number; decisionComment?: string; reviewedVersionId?: string }, canManage: boolean) {
  if (current.targetEntityType === "EnterpriseSalesInvoice") {
    if (data.action === "CANCEL") throw new ApprovalCoordinationError("INVALID_STATE", 409, "Utilisez le registre des factures pour annuler cette facture.");
    const revision = await targetRevision(organizationId, current);
    if (revision === null) throw new ApprovalCoordinationError("TARGET_NOT_FOUND", 404, "Cette facture est introuvable.");
    return decideSalesInvoiceAssignedApproval(organizationId, current.targetEntityId, actorUserId, { action: data.action, revision, reason: data.decisionComment });
  }
  const args = { organizationId, approvalId: current.id, actorUserId, action: data.action, revision: data.revision, decisionComment: data.decisionComment || undefined, canManage };
  if (current.targetEntityType === "EnterpriseStockLotReclassification") return decideStockLotReclassification(args);
  if (current.targetEntityType === SUPPLIER_RETURN_TARGET) return decideSupplierReturnRequest({ ...args, reviewedVersionId: data.reviewedVersionId });
  if (current.targetEntityType === RECOVERY_ASSESSMENT_TARGET) return decideRecoveryAssessment({...args,reviewedVersionId:data.reviewedVersionId});
  if (current.targetEntityType === "EnterprisePurchase") return decideEnterprisePurchaseApproval(args);
  if (current.targetEntityType === "EnterpriseBudget") return decideEnterpriseBudgetApproval(args);
  if (current.targetEntityType === "EnterpriseExpense") return decideEnterpriseExpenseApproval(args);
  if (current.targetEntityType === "EnterpriseProjectMilestone" && data.action === "CANCEL") {
    return cancelEnterpriseProjectMilestoneApproval({ organizationId, approvalId: current.id, actorUserId, approvalRevision: data.revision, canManage });
  }
  const revision = await targetRevision(organizationId, current);
  if (data.action === "CANCEL") {
    // Cancelling the request alone would leave its record waiting for a decision that nobody can take any more.
    if (current.revision !== data.revision) throw new ApprovalCoordinationError("VERSION_MISMATCH", 409, "Cette validation a changé. Actualisez avant de continuer.");
    // What is already decided is given up in its own module, by whoever has the right to there.
    if (current.status !== "PENDING") throw new ApprovalCoordinationError("INVALID_STATE", 409, "Cette validation n’est plus en attente.");
    const reason = data.decisionComment?.trim() || "Annulée depuis Validations";
    if (current.targetEntityType === "EnterpriseLeaveRequest" && revision !== null) return cancelEnterpriseLeaveRequest(organizationId, current.targetEntityId, actorUserId, { revision, reason }, { canManage });
    if (current.targetEntityType === "EnterpriseTimesheet" && revision !== null) return withdrawEnterpriseTimesheet(organizationId, current.targetEntityId, actorUserId, { revision, reason }, { canManage });
    if (current.targetEntityType === "EnterprisePayrollRun" && revision !== null) return withdrawEnterprisePayrollRun(organizationId, current.targetEntityId, actorUserId, { revision }, { canManage });
    if (current.targetEntityType === "EnterpriseEmploymentContract") throw new ApprovalCoordinationError("TARGET_ACTION_NOT_SUPPORTED", 409, "Ce contrat se modifie depuis sa fiche, dans Ressources humaines.");
    return decideAssignedEnterpriseApproval(args);
  }

  const revisionedTargets = ["EnterpriseAccountTransfer", "EnterpriseFundingOperation", "EnterpriseCashSession", "EnterpriseLeaveRequest", "EnterpriseEmploymentContract", "EnterpriseTimesheet", "EnterprisePayrollRun", "EnterpriseStockTransfer", "EnterpriseInventoryCount", "EnterpriseStockAdjustment", "EnterpriseProjectMilestone"];
  if (revisionedTargets.includes(current.targetEntityType) && revision === null) throw new ApprovalCoordinationError("TARGET_NOT_FOUND", 404, "L’objet métier lié à cette validation est introuvable.");
  if (current.targetEntityType === "EnterpriseAccountTransfer") return data.action === "APPROVE" ? approveAssignedAccountTransfer(organizationId, current.targetEntityId, actorUserId, revision!) : rejectAssignedAccountTransfer(organizationId, current.targetEntityId, actorUserId, revision!, data.decisionComment || "");
  if (current.targetEntityType === "EnterpriseFundingOperation") return data.action === "APPROVE" ? approveAssignedFundingOperation(organizationId, current.targetEntityId, actorUserId, revision!) : rejectAssignedFundingOperation(organizationId, current.targetEntityId, actorUserId, revision!, data.decisionComment || "");
  if (current.targetEntityType === "EnterpriseCashSession") return validateCashSessionAssignedApproval(organizationId, current.targetEntityId, actorUserId, { approve: data.action === "APPROVE", reason: data.decisionComment, revision: revision! });
  if (current.targetEntityType === "EnterpriseLeaveRequest") return decideEnterpriseLeaveRequest(organizationId, current.targetEntityId, actorUserId, { decision: data.action, revision: revision!, comment: data.decisionComment });
  if (current.targetEntityType === "EnterpriseEmploymentContract") return decideEnterpriseEmploymentContract(organizationId, current.targetEntityId, actorUserId, { decision: data.action, revision: revision!, comment: data.decisionComment });
  if (current.targetEntityType === "EnterpriseTimesheet") return decideEnterpriseTimesheet(organizationId, current.targetEntityId, actorUserId, { decision: data.action, revision: revision!, comment: data.decisionComment });
  if (current.targetEntityType === "EnterprisePayrollRun") return decideEnterprisePayrollRun(organizationId, current.targetEntityId, actorUserId, { decision: data.action, revision: revision!, comment: data.decisionComment });
  if (current.targetEntityType === "EnterpriseStockTransfer") return decideEnterpriseStockTransfer(organizationId, current.targetEntityId, actorUserId, { decision: data.action, revision: revision!, comment: data.decisionComment });
  if (current.targetEntityType === "EnterpriseInventoryCount") return decideEnterpriseInventoryCount(organizationId, current.targetEntityId, actorUserId, { decision: data.action, revision: revision!, comment: data.decisionComment });
  if (current.targetEntityType === "EnterpriseStockAdjustment") return decideEnterpriseStockAdjustment(organizationId, current.targetEntityId, actorUserId, { decision: data.action, revision: revision!, comment: data.decisionComment });
  if (current.targetEntityType === "EnterpriseProjectMilestone") return decideEnterpriseProjectMilestone(organizationId, current.targetEntityId, actorUserId, { decision: data.action, revision: revision!, comment: data.decisionComment });
  return decideAssignedEnterpriseApproval(args);
}

export async function POST(req: Request, { params }: Params) {
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  const session = await getSession(); if (!session) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  const limited = await rateLimit(getRateLimitKey(req, `enterprise-approval-action:${session.userId}`), 120, 60 * 60 * 1000); if (!limited.ok) return NextResponse.json({ error: "RATE_LIMITED" }, { status: 429 });
  const { organizationId, id } = await params;
  const access = await getEnterpriseCoreV2Access({ session, organizationId, moduleCode: "VALIDATIONS", action: "submit" }); if (!access) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  const payload = await req.json().catch(() => null); const action = typeof payload?.action === "string" ? payload.action : ""; const prepareReview = action === "PREPARE_REVIEW"; const professional = ["REQUEST_CORRECTION", "RESUBMIT", "DELEGATE"].includes(action);
  const parsed = prepareReview ? prepareReviewSchema.safeParse(payload) : professional ? professionalApprovalActionSchema.safeParse(payload) : enterpriseApprovalActionSchema.safeParse(payload);
  if (!parsed.success) return NextResponse.json({ error: "VALIDATION_ERROR", message: parsed.error.issues[0]?.message || "La décision demandée est invalide." }, { status: 400 });
  const current = await prisma.enterpriseApproval.findFirst({ where: { id, organizationId, archivedAt: null } }); if (!current||current.targetEntityType==="EnterpriseMeetingMinutesVersion") return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });

  try {
    if(current.targetEntityType==="EnterpriseMeeting"&&!await canReadMeetingSource({organizationId,userId:session.userId,meetingId:current.targetEntityId}))return NextResponse.json({error:"NOT_FOUND"},{status:404});
    if (current.targetEntityType === SUPPLIER_RETURN_TARGET) await assertSupplierReturnReviewAccess(organizationId, session.userId, current);
    if (current.targetEntityType === RECOVERY_ASSESSMENT_TARGET) await assertRecoveryReviewAccess(organizationId,session.userId,current);
    if (current.targetEntityType === "EnterpriseStockLotReclassification") {
      await requireLotReclassificationOrganizationWideScope(prisma, organizationId, session.userId);
    }
    if (prepareReview) {
      const data = prepareReviewSchema.parse(payload);
      if (current.status !== "PENDING") throw new ApprovalCoordinationError("INVALID_STATE", 409, "Cette validation n’est plus en attente de revue.");
      if (current.revision !== data.revision) throw new ApprovalCoordinationError("VERSION_MISMATCH", 409, "Cette validation a changé. Actualisez avant de préparer la revue.");
      if (!access.canManage && current.approverUserId !== session.userId && current.requestedByUserId !== session.userId) throw new ApprovalCoordinationError("FORBIDDEN", 403, "Vous ne pouvez pas préparer la revue de cette validation.");
      const version = await reviewVersion(organizationId, current);
      await writeAuditLog({ userId: session.userId, action: "ENTERPRISE_APPROVAL_REVIEW_PREPARED", entity: "EnterpriseApproval", entityId: id, request: req, metadata: { organizationId, submissionVersionId: version.id, versionNumber: version.versionNumber } });
      await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, domain: "approvals", approvalId: id, action } });
      return NextResponse.json({ ok: true, submissionVersion: version });
    }
    if (professional) {
      const data = professionalApprovalActionSchema.parse(payload);
      if (current.targetEntityType === SUPPLIER_RETURN_TARGET) throw new EnterpriseDomainError("SUPPLIER_RETURN_CONFLICT", 409);
      if (current.targetEntityType === RECOVERY_ASSESSMENT_TARGET) throw new EnterpriseDomainError("INVENTORY_RETURN_RECOVERY_CONFLICT",409);
      if (current.targetEntityType === "EnterpriseStockLotReclassification") throw new ApprovalCoordinationError("TARGET_ACTION_NOT_SUPPORTED", 409, "Annulez ou rejetez cette répartition avant d’en soumettre une nouvelle.");
      if (current.targetEntityType === "EnterpriseSalesInvoice") {
        if (data.action !== "REQUEST_CORRECTION" || current.approverUserId !== session.userId) throw new ApprovalCoordinationError("FORBIDDEN", 403, "La correction de cette facture doit être demandée par son validateur désigné.");
        const revision = await targetRevision(organizationId, current);
        if (revision === null) throw new ApprovalCoordinationError("TARGET_NOT_FOUND", 404, "Cette facture est introuvable.");
        await decideSalesInvoiceAssignedApproval(organizationId, current.targetEntityId, session.userId, { action: "REQUEST_CORRECTION", revision, reason: data.decisionComment });
        const updated = await prisma.enterpriseApproval.findFirst({ where: { id, organizationId, archivedAt: null } });
        if (current.requestedByUserId !== session.userId) await notifyUser({ userId: current.requestedByUserId, organizationId, type: "ENTERPRISE_APPROVAL", title: "Correction de facture demandée", body: data.decisionComment || "Corrigez puis soumettez de nouveau la facture.", targetUrl: `/enterprise-modules/FINANCE_RECEIVABLES?invoiceId=${encodeURIComponent(current.targetEntityId)}` });
        await writeAuditLog({ userId: session.userId, action: "ENTERPRISE_APPROVAL_REQUEST_CORRECTION", entity: "EnterpriseApproval", entityId: id, request: req, metadata: { organizationId, targetEntityType: current.targetEntityType, targetEntityId: current.targetEntityId } });
        await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, domain: "approvals", approvalId: id, action: data.action } });
        return NextResponse.json({ ok: true, approval: updated });
      }
      const result = await applyProfessionalApprovalAction({ organizationId, approvalId: id, actorUserId: session.userId, canManage: access.canManage, action: data.action, reason: data.decisionComment, delegateUserId: data.delegateUserId, revision: data.revision });
      const recipientId = data.action === "REQUEST_CORRECTION" ? current.requestedByUserId : data.action === "DELEGATE" ? result.approval.approverUserId : current.approverUserId;
      if (recipientId !== session.userId) await notifyUser({ userId: recipientId, organizationId, type: "ENTERPRISE_APPROVAL", title: data.action === "REQUEST_CORRECTION" ? "Correction demandée" : data.action === "DELEGATE" ? "Validation déléguée" : "Correction soumise", body: data.decisionComment || "Une action est attendue sur cette validation.", targetUrl: workCoordinationDeepLink("APPROVAL", id) });
      await writeAuditLog({ userId: session.userId, action: `ENTERPRISE_APPROVAL_${data.action}`, entity: "EnterpriseApproval", entityId: id, request: req, metadata: { organizationId, targetEntityType: current.targetEntityType, targetEntityId: current.targetEntityId, fromStatus: current.status, toStatus: result.approval.status } });
      await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, domain: "approvals", approvalId: id, action: data.action } });
      return NextResponse.json({ ok: true, ...result });
    }

    const data = enterpriseApprovalActionSchema.parse(payload);
    if (data.action === "REJECT" && !(data.decisionComment || "").trim()) throw new ApprovalCoordinationError("REJECTION_REASON_REQUIRED", 400, "Un motif est obligatoire pour rejeter une validation.");
    if (["APPROVE", "REJECT"].includes(data.action)) {
      if (current.approverUserId !== session.userId) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
      const version = await reviewVersion(organizationId, current);
      if (!data.reviewedVersionId || data.reviewedVersionId !== version.id) throw new ApprovalCoordinationError("APPROVAL_REVIEW_REQUIRED", 409, "Ouvrez la validation et relisez la version soumise avant de prendre une décision.");
    }
    if (requiresApprovalStepUp(current.targetEntityType, data.action) && !(await hasRecentStepUp(session))) {
      await writeAuditLog({ userId: session.userId, action: "AUTH_CRITICAL_MUTATION_STEPUP_DENIED", entity: "EnterpriseApproval", entityId: id, request: req, result: "DENIED", reasonCode: "STEP_UP_REQUIRED", riskLevel: "CRITICAL", metadata: { organizationId, targetEntityType: current.targetEntityType, targetEntityId: current.targetEntityId } });
      return NextResponse.json({ error: "STEP_UP_REQUIRED", reasonCode: "STEP_UP_REQUIRED", message: "Confirmez votre identité avant cette décision." }, { status: 428 });
    }
    await decideDomainApproval(organizationId, current, session.userId, data, access.canManage);
    // The invoice orchestrator has already committed the approval decision
    // alongside the Finance invoice. A second generic decision would conflict.
    if ((data.action === "APPROVE" || data.action === "REJECT") && current.targetEntityType !== "EnterpriseSalesInvoice" && current.targetEntityType !== SUPPLIER_RETURN_TARGET && current.targetEntityType !== RECOVERY_ASSESSMENT_TARGET) {
      const decisionArgs = { organizationId, approvalId: id, actorUserId: session.userId, decision: data.action, reason: data.decisionComment, idempotencyKey: typeof payload?.idempotencyKey === "string" ? payload.idempotencyKey : null };
      if (current.targetEntityType === "EnterpriseProjectMilestone") await recordProjectMilestoneApprovalDecision(decisionArgs);
      else await recordApprovalDecision(decisionArgs);
    }
    const approval = await prisma.enterpriseApproval.findFirst({ where: { id, organizationId, archivedAt: null } });
    // A Finance refusal, or a decision on time and pay, has already told its author in its own transaction.
    const told = financeDecisionIsTold(current.targetEntityType, data.action);
    if (!told && current.requestedByUserId !== session.userId) await notifyUser({ userId: current.requestedByUserId, organizationId, type: "ENTERPRISE_APPROVAL", title: data.action === "APPROVE" ? "Validation approuvée" : data.action === "REJECT" ? "Validation rejetée" : "Validation annulée", body: data.decisionComment || "Une décision a été prise sur votre demande de validation.", targetUrl: current.targetEntityType === "EnterpriseSalesInvoice" ? `/enterprise-modules/FINANCE_RECEIVABLES?invoiceId=${encodeURIComponent(current.targetEntityId)}` : current.targetEntityType === "EnterprisePurchase" ? enterpriseApprovalTargetDeepLink(current.targetEntityType, current.targetEntityId) : workCoordinationDeepLink("APPROVAL", id) });
    await writeAuditLog({ userId: session.userId, action: `ENTERPRISE_APPROVAL_${data.action}`, entity: "EnterpriseApproval", entityId: id, request: req, metadata: { organizationId, targetEntityType: current.targetEntityType, targetEntityId: current.targetEntityId, fromStatus: current.status, toStatus: approval?.status, reviewedVersionId: data.reviewedVersionId || null } });
    await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, domain: "approvals", approvalId: id, action: data.action } });
    return NextResponse.json({ ok: true, approval });
  } catch (error) {
    if (current.targetEntityType === RECOVERY_ASSESSMENT_TARGET && error instanceof EnterpriseDomainError) { await writeApiLog({ request:req,statusCode:error.status,userId:session.userId,startedAt,metadata:{organizationId,domain:"approvals",approvalId:id,action,error:error.code} }); return enterpriseDomainErrorResponse(error,"INVENTORY_RETURN_CUSTODY_FAILED",req); }
    if (current.targetEntityType === SUPPLIER_RETURN_TARGET && error instanceof EnterpriseDomainError) { await writeApiLog({ request: req, statusCode: error.status, userId: session.userId, startedAt, metadata: { organizationId, domain: "approvals", approvalId: id, action, error: error.code } }); return enterpriseDomainErrorResponse(error, "SUPPLIER_RETURN_SUBMIT_FAILED", req); }
    if (error instanceof ApprovalCoordinationError) { await writeApiLog({ request: req, statusCode: error.status, userId: session.userId, startedAt, metadata: { organizationId, domain: "approvals", approvalId: id, action, error: error.code } }); return NextResponse.json({ error: error.code, message: /^[A-Z][A-Z0-9_]+$/.test(error.message) ? "L’opération n’a pas pu être terminée." : error.message }, { status: error.status }); }
    if (error instanceof EnterpriseDomainError || error instanceof EnterpriseAccountingError) { await writeApiLog({ request: req, statusCode: error.status, userId: session.userId, startedAt, metadata: { organizationId, domain: "approvals", approvalId: id, action, error: error.code } }); return error instanceof EnterpriseAccountingError ? financeErrorResponse(error, "ENTERPRISE_APPROVAL_FAILED") : enterpriseDomainErrorResponse(error, "ENTERPRISE_APPROVAL_FAILED", req); }
    const normalized = normalizeEnterpriseCoreV2Error(error); await writeApiLog({ request: req, statusCode: normalized.status, userId: session.userId, startedAt, metadata: { organizationId, domain: "approvals", approvalId: id, action, error: normalized.code } }); return NextResponse.json({ error: normalized.code, message: normalized.message }, { status: normalized.status });
  }
}
