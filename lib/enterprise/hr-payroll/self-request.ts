import { NextResponse } from "next/server";
import { EnterpriseDomainError } from "@/lib/enterprise/common/errors";
import { enterpriseDomainErrorResponse } from "@/lib/enterprise/common/http";
import { hrMutationSession } from "@/lib/enterprise/hr-payroll/route-tools";
import { getActiveEnterpriseSelfEmployee, hasEnterpriseSelfHrModule } from "@/lib/enterprise/hr-payroll/self-service";

/** A write from "My HR space": the employee is the one linked to the account, never one named by the request. */
export async function selfTimeRequest(req: Request, organizationId: string, name: string, limit: number) {
  const { session, response } = await hrMutationSession(req, name, limit);
  if (!session) return { response };
  if (!await hasEnterpriseSelfHrModule(session, organizationId, "TIME_ATTENDANCE")) return { response: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  const employee = await getActiveEnterpriseSelfEmployee(session, organizationId);
  if (!employee) return { response: enterpriseDomainErrorResponse(new EnterpriseDomainError("EMPLOYEE_SELF_LINK_REQUIRED", 403), "EMPLOYEE_SELF_LINK_REQUIRED", req) };
  return { session, employee };
}
