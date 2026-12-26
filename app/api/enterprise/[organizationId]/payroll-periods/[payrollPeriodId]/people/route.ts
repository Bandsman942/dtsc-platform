import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { writeApiLog } from "@/lib/audit";
import { getEnterpriseCommonDomainAccess } from "@/lib/enterprise/common/access";
import { contractInForce, paidDuring } from "@/lib/enterprise/hr-payroll/employment-life";
import { alreadyPaidDuring } from "@/lib/enterprise/hr-payroll/payroll";
import { PRIVATE_HEADERS } from "@/lib/enterprise/hr-payroll/route-tools";
import { prisma } from "@/lib/prisma";

type Params = { params: Promise<{ organizationId: string; payrollPeriodId: string }> };

/**
 * Who this period can pay, with what will be asked for: the currency and the pay of their contract, the payroll that
 * already holds them, and what a full pay hides, such as someone who arrived in the middle of the month.
 */
export async function GET(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { organizationId, payrollPeriodId } = await params;
  const access = await getEnterpriseCommonDomainAccess({ session, organizationId, moduleCode: "PAYROLL_OPERATIONS", action: "write" });
  if (!access) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const period = await prisma.enterprisePayrollPeriod.findFirst({ where: { id: payrollPeriodId, organizationId } });
  if (!period) return NextResponse.json({ error: "PAYROLL_PERIOD_NOT_FOUND" }, { status: 404 });
  const [employees, paid] = await Promise.all([
    prisma.enterpriseEmployee.findMany({
      where: { organizationId, ...paidDuring(period.periodStart) }, orderBy: { displayName: "asc" }, take: 2000,
      select: {
        id: true, employeeNumber: true, displayName: true, terminationDate: true,
        contracts: { where: contractInForce(period), orderBy: { versionNumber: "desc" }, take: 1, select: { startDate: true, endDate: true, endedAt: true, versionNumber: true, baseCompensation: true, compensationCurrency: true, payFrequency: true } },
      },
    }),
    prisma.enterprisePayrollItem.findMany({ where: alreadyPaidDuring(organizationId, period), select: { employeeId: true, payrollRun: { select: { reference: true, status: true } } } }),
  ]);
  const held = new Map(paid.map((item) => [item.employeeId, item.payrollRun]));
  const people = employees.map(({ contracts: [contract], ...employee }) => {
    const lastDay = [employee.terminationDate, contract?.endedAt, contract?.endDate].filter((day): day is Date => Boolean(day)).sort((left, right) => left.getTime() - right.getTime())[0];
    return {
      id: employee.id, employeeNumber: employee.employeeNumber, displayName: employee.displayName,
      currency: contract?.compensationCurrency || null, baseCompensation: contract?.baseCompensation ?? null, payFrequency: contract?.payFrequency || null,
      // A first contract that starts inside the period is an arrival; a later one only takes over from the former.
      arrivedOn: contract && contract.versionNumber === 1 && contract.startDate > period.periodStart ? contract.startDate : null,
      leftOn: lastDay && lastDay < period.periodEnd ? lastDay : null,
      run: held.get(employee.id) || null,
    };
  });
  await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, domain: "payroll-period-people" } });
  return NextResponse.json({ period, people }, { headers: PRIVATE_HEADERS });
}
