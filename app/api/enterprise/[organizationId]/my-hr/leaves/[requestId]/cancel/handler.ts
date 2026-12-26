import { NextResponse } from "next/server";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { enterpriseDomainErrorResponse, enterpriseValidationErrorResponse } from "@/lib/enterprise/common/http";
import { cancelEnterpriseLeaveRequest } from "@/lib/enterprise/hr-payroll/leave";
import { PRIVATE_HEADERS } from "@/lib/enterprise/hr-payroll/route-tools";
import { selfTimeRequest } from "@/lib/enterprise/hr-payroll/self-request";
import { leaveRequestCancelSchema } from "@/lib/enterprise/hr-payroll/time-schemas";

type Params = { params: Promise<{ organizationId: string; requestId: string }> };

export async function POST(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const { organizationId, requestId } = await params;
  const { session, employee, response } = await selfTimeRequest(req, organizationId, "enterprise-self-leave-cancel", 50);
  if (!session) return response;
  const parsed = leaveRequestCancelSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return enterpriseValidationErrorResponse(parsed.error, "LEAVE_REQUEST_INPUT_INVALID", req);
  try {
    const leaveRequest = await cancelEnterpriseLeaveRequest(organizationId, requestId, session.userId, parsed.data, { employeeId: employee.id });
    await writeAuditLog({ userId: session.userId, action: "ENTERPRISE_SELF_LEAVE_CANCELLED", entity: "EnterpriseLeaveRequest", entityId: leaveRequest.id, request: req, metadata: { organizationId, employeeId: employee.id } });
    await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, domain: "my-hr-leaves", action: "CANCEL" } });
    return NextResponse.json({ ok: true, leaveRequest: { id: leaveRequest.id, status: leaveRequest.status } }, { headers: PRIVATE_HEADERS });
  } catch (error) {
    return enterpriseDomainErrorResponse(error, "LEAVE_REQUEST_CANCEL_FAILED", req);
  }
}
