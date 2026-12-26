import { NextResponse } from "next/server";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { enterpriseDomainErrorResponse, enterpriseValidationErrorResponse } from "@/lib/enterprise/common/http";
import { PRIVATE_HEADERS } from "@/lib/enterprise/hr-payroll/route-tools";
import { selfTimeRequest } from "@/lib/enterprise/hr-payroll/self-request";
import { closeForgottenClockSession } from "@/lib/enterprise/hr-payroll/time-attendance";
import { clockSessionCloseSchema } from "@/lib/enterprise/hr-payroll/time-schemas";

type Params = { params: Promise<{ organizationId: string; sessionId: string }> };

/** "I forgot to clock out": the person gives the time they left, and the history keeps that it was written afterwards. */
export async function POST(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const { organizationId, sessionId } = await params;
  const { session, employee, response } = await selfTimeRequest(req, organizationId, "enterprise-self-clock-close", 30);
  if (!session) return response;
  const parsed = clockSessionCloseSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return enterpriseValidationErrorResponse(parsed.error, "EMPLOYEE_CLOCK_INPUT_INVALID", req);
  try {
    const clock = await closeForgottenClockSession(organizationId, sessionId, session.userId, parsed.data, employee.id);
    await writeAuditLog({ userId: session.userId, action: "ENTERPRISE_SELF_CLOCK_CORRECTED", entity: "EnterpriseWorkClockSession", entityId: clock.id, request: req, metadata: { organizationId, employeeId: employee.id } });
    await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, domain: "my-hr-clock", action: "CLOSE" } });
    return NextResponse.json({ ok: true, clock }, { headers: PRIVATE_HEADERS });
  } catch (error) {
    return enterpriseDomainErrorResponse(error, "EMPLOYEE_CLOCK_FAILED", req);
  }
}
