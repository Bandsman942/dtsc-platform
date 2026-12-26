import { NextResponse } from "next/server";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { getEnterpriseCommonDomainAccess } from "@/lib/enterprise/common/access";
import { enterpriseDomainErrorResponse, enterpriseValidationErrorResponse } from "@/lib/enterprise/common/http";
import { transitionEnterprisePayrollPeriod } from "@/lib/enterprise/hr-payroll/payroll";
import { hrMutationSession, PRIVATE_HEADERS } from "@/lib/enterprise/hr-payroll/route-tools";
import { payrollPeriodTransitionSchema } from "@/lib/enterprise/hr-payroll/schemas";

type Params = { params: Promise<{ organizationId: string; payrollPeriodId: string }> };

export async function POST(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const { session, response } = await hrMutationSession(req, "enterprise-payroll-period-transition", 50);
  if (!session) return response;
  const { organizationId, payrollPeriodId } = await params;
  const access = await getEnterpriseCommonDomainAccess({ session, organizationId, moduleCode: "PAYROLL_OPERATIONS", action: "manage" });
  if (!access) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const parsed = payrollPeriodTransitionSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return enterpriseValidationErrorResponse(parsed.error, "PAYROLL_INPUT_INVALID", req);
  try {
    const payrollPeriod = await transitionEnterprisePayrollPeriod(organizationId, payrollPeriodId, session.userId, parsed.data);
    await writeAuditLog({ userId: session.userId, action: `ENTERPRISE_PAYROLL_PERIOD_${parsed.data.action}`, entity: "EnterprisePayrollPeriod", entityId: payrollPeriod.id, request: req, metadata: { organizationId } });
    await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, domain: "payroll-periods", action: parsed.data.action } });
    return NextResponse.json({ ok: true, payrollPeriod }, { headers: PRIVATE_HEADERS });
  } catch (error) {
    return enterpriseDomainErrorResponse(error, "PAYROLL_PERIOD_TRANSITION_FAILED", req);
  }
}
