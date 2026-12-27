import { getSession } from "@/lib/auth";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { findPayslip, payslipPdf } from "@/lib/enterprise/hr-payroll/payslip-document";
import { getActiveEnterpriseSelfEmployee, hasEnterpriseSelfHrModule } from "@/lib/enterprise/hr-payroll/self-service";

type Params = { params: Promise<{ organizationId: string; payslipId: string }> };

export async function GET(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const session = await getSession();
  if (!session) return new Response(null, { status: 401 });
  const { organizationId, payslipId } = await params;
  const access = await hasEnterpriseSelfHrModule(session, organizationId, "PAYROLL_OPERATIONS");
  if (!access) return new Response(null, { status: 403 });
  const employee = await getActiveEnterpriseSelfEmployee(session, organizationId);
  if (!employee) return new Response(null, { status: 403 });
  // No existence disclosure for another person's payslip or non-approved payroll.
  const payslip = await findPayslip(organizationId, payslipId, { employeeId: employee.id });
  if (!payslip) return new Response(null, { status: 404 });
  const pdf = await payslipPdf(organizationId, payslip, new URL(req.url).searchParams.get("lang"));
  await writeAuditLog({
    userId: session.userId, action: "ENTERPRISE_SELF_PAYSLIP_DOWNLOADED",
    entity: "EnterprisePayslip", entityId: payslip.id, request: req,
    metadata: { organizationId, employeeId: employee.id },
  });
  await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, domain: "my-hr-payslip-pdf" } });
  return pdf;
}
