import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { getEnterpriseCommonDomainAccess } from "@/lib/enterprise/common/access";
import { enterpriseDomainErrorResponse, enterpriseValidationErrorResponse } from "@/lib/enterprise/common/http";
import { cancelEnterpriseLeaveRequest } from "@/lib/enterprise/hr-payroll/leave";
import { getActiveEnterpriseSelfEmployee } from "@/lib/enterprise/hr-payroll/self-service";
import { leaveRequestCancelSchema } from "@/lib/enterprise/hr-payroll/time-schemas";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";

type Params = { params: Promise<{ organizationId: string; requestId: string }> };

export async function POST(req: Request, { params }: Params) {
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const limited = await rateLimit(getRateLimitKey(req, `enterprise-leave-cancel:${session.userId}`), 100, 60 * 60 * 1000);
  if (!limited.ok) return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  const { organizationId, requestId } = await params;
  const access = await getEnterpriseCommonDomainAccess({ session, organizationId, moduleCode: "TIME_ATTENDANCE", action: "submit" });
  if (!access) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const parsed = leaveRequestCancelSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return enterpriseValidationErrorResponse(parsed.error, "LEAVE_REQUEST_INPUT_INVALID", req);
  try {
    const employee = await getActiveEnterpriseSelfEmployee(session, organizationId);
    const leaveRequest = await cancelEnterpriseLeaveRequest(organizationId, requestId, session.userId, parsed.data, { employeeId: employee?.id, canManage: access.canAdminister });
    await writeAuditLog({ userId: session.userId, action: "ENTERPRISE_LEAVE_CANCELLED", entity: "EnterpriseLeaveRequest", entityId: leaveRequest.id, request: req, metadata: { organizationId } });
    await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, domain: "leave-requests", action: "CANCEL" } });
    return NextResponse.json({ ok: true, leaveRequest });
  } catch (error) {
    return enterpriseDomainErrorResponse(error, "LEAVE_REQUEST_CANCEL_FAILED", req);
  }
}
