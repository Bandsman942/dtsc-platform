import { canReadMeetingSource } from "@/lib/enterprise/core-v2/meeting-source-access";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { writeApiLog } from "@/lib/audit";
import { requiresApprovalStepUp } from "@/lib/auth/critical-actions";
import { listEnterpriseApprovalCandidates } from "@/lib/enterprise/approval-assignment";
import { approvalContext, mayReadApprovalDetail, readableApprovalTypes } from "@/lib/enterprise/approval-facts";
import { APPROVALS_DECIDED_ELSEWHERE, enterpriseApprovalModuleForTarget } from "@/lib/enterprise/approval-targets";
import { APPROVALS_TAKEN_BACK_HERE, presentApprovals } from "@/lib/enterprise/core-v2/approval-record";
import { peopleNames } from "@/lib/enterprise/core-v2/work-record";
import { enterpriseApprovalVisibilityWhere, getEnterpriseCoreV2Access } from "@/lib/enterprise/core-v2/access";
import { prisma } from "@/lib/prisma";
import { requireLotReclassificationOrganizationWideScope } from "@/lib/enterprise/inventory/lot-reclassification";
import { assertSupplierReturnReviewAccess, SUPPLIER_RETURN_TARGET } from "@/lib/enterprise/inventory/supplier-return-request-service";
import { assertRecoveryReviewAccess, RECOVERY_ASSESSMENT_TARGET } from "@/lib/enterprise/inventory/custody-recovery-assessment";
import { supportsProfessionalApprovalCorrection } from "@/lib/standard-work-coordination/approval-coordination";

type Params = { params: Promise<{ organizationId: string; id: string }> };

export async function GET(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  const { organizationId, id } = await params;
  const access = await getEnterpriseCoreV2Access({ session, organizationId, moduleCode: "VALIDATIONS", action: "read" });
  if (!access) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  const approval = await prisma.enterpriseApproval.findFirst({
    where: { id, ...enterpriseApprovalVisibilityWhere({ organizationId, userId: session.userId, canSeeAll: access.canSeeAll }) },
  });
  if (!approval) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  if(approval.targetEntityType==="EnterpriseMeeting"&&!await canReadMeetingSource({organizationId,userId:session.userId,meetingId:approval.targetEntityId}))return NextResponse.json({error:"NOT_FOUND"},{status:404});
  if (approval.targetEntityType === RECOVERY_ASSESSMENT_TARGET) {
    try { await assertRecoveryReviewAccess(organizationId,session.userId,approval); } catch { return NextResponse.json({error:"FORBIDDEN"},{status:403}); }
  }
  if (approval.targetEntityType === SUPPLIER_RETURN_TARGET) {
    try { await assertSupplierReturnReviewAccess(organizationId, session.userId, approval); }
    catch { return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 }); }
  }
  if (approval.targetEntityType === "EnterpriseStockLotReclassification") {
    try { await requireLotReclassificationOrganizationWideScope(prisma, organizationId, session.userId); }
    catch { return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 }); }
  }

  const supplierReturn = approval.targetEntityType === SUPPLIER_RETURN_TARGET
    ? await prisma.enterpriseSupplierReturnRequest.findFirst({ where: { organizationId, id: approval.targetEntityId }, select: { purchaseId: true, sourceMovementId: true, status:true, cancelledAfterApprovalAt:true, cancellationReason:true } })
    : null;
  if (approval.targetEntityType === SUPPLIER_RETURN_TARGET && !supplierReturn) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  const readable = await readableApprovalTypes(organizationId, session.userId);
  const detail = mayReadApprovalDetail(approval, session.userId, readable);
  const [versions, decisions] = await Promise.all([
    prisma.enterpriseApprovalSubmissionVersion.findMany({ where: { organizationId, approvalId: id }, orderBy: { versionNumber: "desc" }, take: 100 }),
    prisma.enterpriseApprovalDecision.findMany({ where: { organizationId, approvalId: id }, orderBy: { createdAt: "desc" }, take: 100 }),
  ]);

  const moduleCode = enterpriseApprovalModuleForTarget(approval.targetEntityType);
  const recoveryAssessment=approval.targetEntityType===RECOVERY_ASSESSMENT_TARGET?await prisma.enterpriseInventoryReturnRecoveryAssessment.findFirst({where:{organizationId,id:approval.targetEntityId},select:{custodyId:true,status:true,custody:{select:{status:true,revision:true}},custodyRevision:true,withdrawnAt:true,withdrawalReason:true,executedAt:true,recoveryJournalEntryId:true}}):null;
  if(approval.targetEntityType===RECOVERY_ASSESSMENT_TARGET&&!recoveryAssessment)return NextResponse.json({error:"NOT_FOUND"},{status:404});
  const candidateResult = moduleCode && approval.status === "PENDING" && approval.targetEntityType !== SUPPLIER_RETURN_TARGET && approval.targetEntityType !== RECOVERY_ASSESSMENT_TARGET
    ? await listEnterpriseApprovalCandidates({ organizationId, requesterUserId: approval.requestedByUserId, moduleCode })
    : { candidates: [], selfApprovalOverrideAvailable: false };
  const delegates = candidateResult.candidates.filter((candidate) => candidate.userId !== approval.approverUserId && candidate.userId !== approval.requestedByUserId);
  const isAssignedValidator = approval.approverUserId === session.userId;
  const isRequester = approval.requestedByUserId === session.userId;
  const selfApprovalAllowed = candidateResult.candidates.some((candidate) => candidate.userId === session.userId && candidate.selfApprovalOverride);
  const requiresIndependentReview = ["EnterpriseStockLotReclassification", SUPPLIER_RETURN_TARGET, RECOVERY_ASSESSMENT_TARGET].includes(approval.targetEntityType);
  const canDecide = approval.status === "PENDING" && isAssignedValidator && (!isRequester || (!requiresIndependentReview && selfApprovalAllowed));
  // Some kinds are judged with what their own screen shows: Validations opens it instead of deciding without it.
  const elsewhere = APPROVALS_DECIDED_ELSEWHERE.includes(approval.targetEntityType);
  const decides = canDecide && !elsewhere;
  const correctionSupported = supportsProfessionalApprovalCorrection(approval.targetEntityType);
  const capabilities = {
    canView: true,
    canComment: true,
    canApprove: decides,
    canReject: decides,
    canDecideElsewhere: canDecide && elsewhere,
    // Asked by the panel before it sends the decision; the server checks it again.
    approveNeedsIdentity: decides && requiresApprovalStepUp(approval.targetEntityType, "APPROVE"),
    rejectNeedsIdentity: decides && requiresApprovalStepUp(approval.targetEntityType, "REJECT"),
    canRequestCorrection: decides && (correctionSupported || approval.targetEntityType === "EnterpriseSalesInvoice"),
    canCancel: approval.status === "PENDING" && isRequester && APPROVALS_TAKEN_BACK_HERE.includes(approval.targetEntityType),
    canDelegate: !requiresIndependentReview && approval.status === "PENDING" && Boolean(moduleCode) && delegates.length > 0 && (access.canManage || (isAssignedValidator && !isRequester)),
    canResubmit: correctionSupported && approval.status === "CORRECTION_REQUESTED" && (access.canManage || isRequester),
  };

  await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, approvalId: id, domain: "approval-coordination", moduleCode } });
  const [[shown], name, context] = await Promise.all([
    presentApprovals(organizationId, [approval], session.userId, readable), peopleNames([...versions.map((version) => version.submittedByUserId), ...decisions.map((decision) => decision.actorUserId)]),
    detail && approval.status === "PENDING" ? approvalContext(organizationId, approval, session.userId) : {},
  ]);
  return NextResponse.json({
    approval: shown, context, sourceDeepLink: shown.recordUrl,
    // What was submitted holds amounts, dates and names: without the right to read the record, it stays there.
    versions: detail ? versions.map((version) => ({ id: version.id, versionNumber: version.versionNumber, submittedAt: version.submittedAt, submissionComment: version.submissionComment, submittedByName: name(version.submittedByUserId), snapshotJson: version.snapshotJson })) : [],
    decisions: detail ? decisions.map((decision) => ({ id: decision.id, decision: decision.decision, reason: decision.reason === "SELF_APPROVAL_OVERRIDE" ? null : decision.reason, actorName: name(decision.actorUserId), createdAt: decision.createdAt })) : [],
    delegates: delegates.map((candidate) => ({ id: candidate.userId, label: candidate.positionTitle ? `${candidate.name} · ${candidate.positionTitle}` : candidate.name })),
    capabilities,
    recoveryAssessment:recoveryAssessment&&detail?{status:recoveryAssessment.status,withdrawnAt:recoveryAssessment.withdrawnAt,withdrawalReason:recoveryAssessment.withdrawalReason,custodyStatus:recoveryAssessment.custody.status,executedAt:recoveryAssessment.executedAt,recoveryJournalEntryId:recoveryAssessment.recoveryJournalEntryId,stale:recoveryAssessment.status!=="EXECUTED"&&recoveryAssessment.custodyRevision!==recoveryAssessment.custody.revision,physicalReleaseAuthorized:false,accountingRecognitionAuthorized:false}:null,
    supplierReturn: supplierReturn && detail ? { status:supplierReturn.status,cancelledAfterApprovalAt:supplierReturn.cancelledAfterApprovalAt,cancellationReason:supplierReturn.cancellationReason } : null,
  });
}
