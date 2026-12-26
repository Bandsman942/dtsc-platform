import { NextResponse } from "next/server";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { enterpriseDomainErrorResponse, enterpriseValidationErrorResponse } from "@/lib/enterprise/common/http";
import { PRIVATE_HEADERS } from "@/lib/enterprise/hr-payroll/route-tools";
import { timesheetWithdrawSchema } from "@/lib/enterprise/hr-payroll/schemas";
import { selfTimeRequest } from "@/lib/enterprise/hr-payroll/self-request";
import { withdrawEnterpriseTimesheet } from "@/lib/enterprise/hr-payroll/timesheets";

type Params = { params: Promise<{ organizationId: string; timesheetId: string }> };

export async function POST(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const { organizationId, timesheetId } = await params;
  const { session, employee, response } = await selfTimeRequest(req, organizationId, "enterprise-self-report-withdraw", 50);
  if (!session) return response;
  const parsed = timesheetWithdrawSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return enterpriseValidationErrorResponse(parsed.error, "EMPLOYEE_WORK_REPORT_INPUT_INVALID", req);
  try {
    const timesheet = await withdrawEnterpriseTimesheet(organizationId, timesheetId, session.userId, parsed.data, { employeeId: employee.id });
    await writeAuditLog({ userId: session.userId, action: "ENTERPRISE_SELF_WORK_REPORT_WITHDRAWN", entity: "EnterpriseTimesheet", entityId: timesheet.id, request: req, metadata: { organizationId, employeeId: employee.id } });
    await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, domain: "my-hr-reports", action: "WITHDRAW" } });
    return NextResponse.json({ ok: true, timesheet: { id: timesheet.id, status: timesheet.status } }, { headers: PRIVATE_HEADERS });
  } catch (error) {
    return enterpriseDomainErrorResponse(error, "TIMESHEET_WITHDRAW_FAILED", req);
  }
}
