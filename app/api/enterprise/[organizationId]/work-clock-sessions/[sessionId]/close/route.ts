import { NextResponse } from "next/server";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { getEnterpriseCommonDomainAccess } from "@/lib/enterprise/common/access";
import { enterpriseDomainErrorResponse, enterpriseValidationErrorResponse } from "@/lib/enterprise/common/http";
import { hrMutationSession, PRIVATE_HEADERS } from "@/lib/enterprise/hr-payroll/route-tools";
import { closeForgottenClockSession } from "@/lib/enterprise/hr-payroll/time-attendance";
import { clockSessionCloseSchema } from "@/lib/enterprise/hr-payroll/time-schemas";

type Params = { params: Promise<{ organizationId: string; sessionId: string }> };

export async function POST(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const { session, response } = await hrMutationSession(req, "enterprise-clock-close", 200);
  if (!session) return response;
  const { organizationId, sessionId } = await params;
  const access = await getEnterpriseCommonDomainAccess({ session, organizationId, moduleCode: "TIME_ATTENDANCE", action: "manage" });
  if (!access) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const parsed = clockSessionCloseSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return enterpriseValidationErrorResponse(parsed.error, "EMPLOYEE_CLOCK_INPUT_INVALID", req);
  try {
    const clock = await closeForgottenClockSession(organizationId, sessionId, session.userId, parsed.data);
    await writeAuditLog({ userId: session.userId, action: "ENTERPRISE_WORK_CLOCK_CORRECTED", entity: "EnterpriseWorkClockSession", entityId: clock.id, request: req, metadata: { organizationId } });
    await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, domain: "work-clock-sessions", action: "CLOSE" } });
    return NextResponse.json({ ok: true, clock }, { headers: PRIVATE_HEADERS });
  } catch (error) {
    return enterpriseDomainErrorResponse(error, "EMPLOYEE_CLOCK_FAILED", req);
  }
}
