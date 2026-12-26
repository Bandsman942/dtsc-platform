import { NextResponse } from "next/server";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { getEnterpriseCommonDomainAccess } from "@/lib/enterprise/common/access";
import { enterpriseDomainErrorResponse, enterpriseValidationErrorResponse } from "@/lib/enterprise/common/http";
import { hrMutationSession, PRIVATE_HEADERS } from "@/lib/enterprise/hr-payroll/route-tools";
import { correctEnterpriseAttendance } from "@/lib/enterprise/hr-payroll/time-attendance";
import { attendanceCorrectSchema } from "@/lib/enterprise/hr-payroll/time-schemas";

type Params = { params: Promise<{ organizationId: string; attendanceId: string }> };

export async function POST(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const { session, response } = await hrMutationSession(req, "enterprise-attendance-correct", 200);
  if (!session) return response;
  const { organizationId, attendanceId } = await params;
  const access = await getEnterpriseCommonDomainAccess({ session, organizationId, moduleCode: "TIME_ATTENDANCE", action: "manage" });
  if (!access) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const parsed = attendanceCorrectSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return enterpriseValidationErrorResponse(parsed.error, "ATTENDANCE_INPUT_INVALID", req);
  try {
    const attendance = await correctEnterpriseAttendance(organizationId, attendanceId, session.userId, parsed.data);
    await writeAuditLog({ userId: session.userId, action: "ENTERPRISE_ATTENDANCE_CORRECTED", entity: "EnterpriseAttendance", entityId: attendance.id, request: req, metadata: { organizationId } });
    await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, domain: "attendance", action: "CORRECT" } });
    return NextResponse.json({ ok: true, attendance }, { headers: PRIVATE_HEADERS });
  } catch (error) {
    return enterpriseDomainErrorResponse(error, "ATTENDANCE_CORRECT_FAILED", req);
  }
}
