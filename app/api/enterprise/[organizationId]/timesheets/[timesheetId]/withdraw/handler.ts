import { NextResponse } from "next/server";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { getEnterpriseCommonDomainAccess } from "@/lib/enterprise/common/access";
import { enterpriseDomainErrorResponse, enterpriseValidationErrorResponse } from "@/lib/enterprise/common/http";
import { hrMutationSession, PRIVATE_HEADERS } from "@/lib/enterprise/hr-payroll/route-tools";
import { timesheetWithdrawSchema } from "@/lib/enterprise/hr-payroll/schemas";
import { getActiveEnterpriseSelfEmployee } from "@/lib/enterprise/hr-payroll/self-service";
import { withdrawEnterpriseTimesheet } from "@/lib/enterprise/hr-payroll/timesheets";

type Params = { params: Promise<{ organizationId: string; timesheetId: string }> };

export async function POST(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const { session, response } = await hrMutationSession(req, "enterprise-timesheet-withdraw", 100);
  if (!session) return response;
  const { organizationId, timesheetId } = await params;
  const access = await getEnterpriseCommonDomainAccess({ session, organizationId, moduleCode: "TIME_ATTENDANCE", action: "submit" });
  if (!access) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const parsed = timesheetWithdrawSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return enterpriseValidationErrorResponse(parsed.error, "TIMESHEETS_INPUT_INVALID", req);
  try {
    const employee = await getActiveEnterpriseSelfEmployee(session, organizationId);
    const timesheet = await withdrawEnterpriseTimesheet(organizationId, timesheetId, session.userId, parsed.data, { employeeId: employee?.id, canManage: access.canAdminister });
    await writeAuditLog({ userId: session.userId, action: "ENTERPRISE_TIMESHEET_WITHDRAWN", entity: "EnterpriseTimesheet", entityId: timesheet.id, request: req, metadata: { organizationId } });
    await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, domain: "timesheets", action: "WITHDRAW" } });
    return NextResponse.json({ ok: true, timesheet }, { headers: PRIVATE_HEADERS });
  } catch (error) {
    return enterpriseDomainErrorResponse(error, "TIMESHEET_WITHDRAW_FAILED", req);
  }
}
