import { NextResponse } from "next/server";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { enterpriseDomainErrorResponse, enterpriseValidationErrorResponse } from "@/lib/enterprise/common/http";
import { createEnterpriseLeaveRequest } from "@/lib/enterprise/hr-payroll/leave";
import { PRIVATE_HEADERS } from "@/lib/enterprise/hr-payroll/route-tools";
import { leaveRequestCreateSchema } from "@/lib/enterprise/hr-payroll/schemas";
import { selfTimeRequest } from "@/lib/enterprise/hr-payroll/self-request";

type Params = { params: Promise<{ organizationId: string }> };

export async function POST(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const { organizationId } = await params;
  const { session, employee, response } = await selfTimeRequest(req, organizationId, "enterprise-self-leave", 50);
  if (!session) return response;
  const body = await req.json().catch(() => null);
  const parsed = leaveRequestCreateSchema.safeParse(body && typeof body === "object" ? { ...body, employeeId: employee.id } : null);
  if (!parsed.success) return enterpriseValidationErrorResponse(parsed.error, "LEAVE_REQUEST_INPUT_INVALID", req);
  try {
    const leaveRequest = await createEnterpriseLeaveRequest(organizationId, session.userId, parsed.data, { selfService: true });
    await writeAuditLog({ userId: session.userId, action: "ENTERPRISE_SELF_LEAVE_SUBMITTED", entity: "EnterpriseLeaveRequest", entityId: leaveRequest.id, request: req, metadata: { organizationId, employeeId: employee.id } });
    await writeApiLog({ request: req, statusCode: 201, userId: session.userId, startedAt, metadata: { organizationId, domain: "my-hr-leaves" } });
    return NextResponse.json({ ok: true, leaveRequest: { id: leaveRequest.id, reference: leaveRequest.reference, status: leaveRequest.status } }, { status: 201, headers: PRIVATE_HEADERS });
  } catch (error) {
    return enterpriseDomainErrorResponse(error, "LEAVE_REQUEST_CREATE_FAILED", req);
  }
}
