import { getSession } from "@/lib/auth";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { getEnterpriseCommonDomainAccess } from "@/lib/enterprise/common/access";
import { findPayslip, payslipPdf } from "@/lib/enterprise/hr-payroll/payslip-document";
import { enterprisePayrollRunReadScope } from "@/lib/enterprise/hr-payroll/read-scope";

type Params = { params: Promise<{ organizationId: string; payslipId: string }> };

/** For whoever prepares, approves or manages the payroll it belongs to: a person without an account still receives a payslip. */
export async function GET(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const session = await getSession();
  if (!session) return new Response(null, { status: 401 });
  const { organizationId, payslipId } = await params;
  const [readAccess, approvalAccess] = await Promise.all([
    getEnterpriseCommonDomainAccess({ session, organizationId, moduleCode: "PAYROLL_OPERATIONS", action: "read" }),
    getEnterpriseCommonDomainAccess({ session, organizationId, moduleCode: "PAYROLL_OPERATIONS", action: "approve" }),
  ]);
  if (!readAccess) return new Response(null, { status: 403 });
  const scope = enterprisePayrollRunReadScope({
    canManage: readAccess.canAdminister,
    approverUserId: approvalAccess ? session.userId : undefined,
    preparerUserId: readAccess.canWrite ? session.userId : undefined,
  });
  const payslip = await findPayslip(organizationId, payslipId, { payrollRun: { is: scope } });
  if (!payslip) return new Response(null, { status: 404 });
  const pdf = await payslipPdf(organizationId, payslip, new URL(req.url).searchParams.get("lang"));
  await writeAuditLog({
    userId: session.userId, action: "ENTERPRISE_PAYSLIP_DOWNLOADED", entity: "EnterprisePayslip", entityId: payslip.id, request: req,
    metadata: { organizationId, employeeId: payslip.payrollItem.employee.id },
  });
  await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, domain: "payslip-pdf" } });
  return pdf;
}
