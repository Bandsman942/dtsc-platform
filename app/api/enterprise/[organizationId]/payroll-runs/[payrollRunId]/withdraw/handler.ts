import { NextResponse } from "next/server";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { getEnterpriseCommonDomainAccess } from "@/lib/enterprise/common/access";
import { enterpriseDomainErrorResponse, enterpriseValidationErrorResponse } from "@/lib/enterprise/common/http";
import { withdrawEnterprisePayrollRun } from "@/lib/enterprise/hr-payroll/payroll";
import { hrMutationSession, PRIVATE_HEADERS } from "@/lib/enterprise/hr-payroll/route-tools";
import { payrollRunWithdrawSchema } from "@/lib/enterprise/hr-payroll/schemas";

type Params = { params: Promise<{ organizationId: string; payrollRunId: string }> };

export async function POST(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const { session, response } = await hrMutationSession(req, "enterprise-payroll-run-withdraw", 50);
  if (!session) return response;
  const { organizationId, payrollRunId } = await params;
  const access = await getEnterpriseCommonDomainAccess({ session, organizationId, moduleCode: "PAYROLL_OPERATIONS", action: "write" });
  if (!access) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const parsed = payrollRunWithdrawSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return enterpriseValidationErrorResponse(parsed.error, "PAYROLL_INPUT_INVALID", req);
  try {
    const payrollRun = await withdrawEnterprisePayrollRun(organizationId, payrollRunId, session.userId, parsed.data, { canManage: access.canAdminister });
    await writeAuditLog({ userId: session.userId, action: "ENTERPRISE_PAYROLL_RUN_WITHDRAWN", entity: "EnterprisePayrollRun", entityId: payrollRun.id, request: req, metadata: { organizationId } });
    await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, domain: "payroll-runs", action: "WITHDRAW" } });
    return NextResponse.json({ ok: true, payrollRun }, { headers: PRIVATE_HEADERS });
  } catch (error) {
    return enterpriseDomainErrorResponse(error, "PAYROLL_RUN_WITHDRAW_FAILED", req);
  }
}
