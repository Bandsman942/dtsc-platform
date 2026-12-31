import type { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { writeApiLog } from "@/lib/audit";
import { enterpriseBusinessToday } from "@/lib/enterprise/business-context";
import { leaveCanBeCancelled } from "@/lib/enterprise/hr-payroll/leave";
import { getActiveEnterpriseSelfEmployee, hasEnterpriseSelfHrModule } from "@/lib/enterprise/hr-payroll/self-service";
import { prisma } from "@/lib/prisma";

type Params = { params: Promise<{ organizationId: string }> };
const privateHeaders = { "Cache-Control": "private, no-store, max-age=0" };

const sheetSelect = { id: true, reference: true, periodStart: true, periodEnd: true, status: true, totalDeclaredMinutes: true, totalApprovedMinutes: true, submittedAt: true, approvedAt: true, correctionComment: true, rejectionComment: true, revision: true, approverUserId: true, entries: { orderBy: [{ workDate: "asc" }, { createdAt: "asc" }], select: { workDate: true, startAt: true, endAt: true, breakMinutes: true, declaredMinutes: true, projectId: true, milestoneId: true, deliverableId: true, taskId: true, contractId: true, businessPartyId: true, catalogItemId: true, serviceDescription: true, billable: true, notes: true } } } satisfies Prisma.EnterpriseTimesheetSelect;
const leaveSelect = { id: true, reference: true, leaveType: true, startDate: true, endDate: true, partialDay: true, startMinute: true, endMinute: true, status: true, reason: true, decisionComment: true, decidedAt: true, revision: true, employeeId: true, requestedByUserId: true } satisfies Prisma.EnterpriseLeaveRequestSelect;

export async function GET(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: privateHeaders });
  const { organizationId } = await params;
  const [payAccess, timeAccess] = await Promise.all([
    hasEnterpriseSelfHrModule(session, organizationId, "PAYROLL_OPERATIONS"),
    hasEnterpriseSelfHrModule(session, organizationId, "TIME_ATTENDANCE"),
  ]);
  if (!payAccess && !timeAccess) return NextResponse.json({ error: "Forbidden" }, { status: 403, headers: privateHeaders });
  const employee = await getActiveEnterpriseSelfEmployee(session, organizationId);
  if (!employee) return NextResponse.json({
    linked: false, payrollEnabled: Boolean(payAccess), timeEnabled: Boolean(timeAccess),
    canClock: false, canSubmitReport: false, canRequestLeave: false, payslips: [], timesheets: [], clockSessions: [], leaves: [],
    message: "EMPLOYEE_SELF_LINK_REQUIRED",
  }, { headers: privateHeaders });
  const url = new URL(req.url);
  const boundedPage = (key: string) => Math.max(1, Math.min(10000, Math.floor(Number(url.searchParams.get(key)) || 1)));
  const named = (key: string) => url.searchParams.get(key)?.trim().slice(0, 80) || "";
  const page = boundedPage("page");
  const reportPage = boundedPage("reportPage");
  const clockPage = boundedPage("clockPage");
  const leavePage = boundedPage("leavePage");
  const today = await enterpriseBusinessToday(prisma, organizationId);
  const pageSize = Math.max(5, Math.min(25, Math.floor(Number(url.searchParams.get("pageSize")) || 10)));
  const payslipWhere = {
    organizationId, status: "GENERATED",
    payrollItem: { is: { organizationId, employeeId: employee.id, payrollRun: { is: { organizationId, status: "APPROVED", archivedAt: null } } } },
  };
  const timesheetWhere = { organizationId, employeeId: employee.id, archivedAt: null };
  const clockWhere = { organizationId, employeeId: employee.id };
  const leaveWhere = { organizationId, employeeId: employee.id, archivedAt: null };
  const clockSelect = { id: true, startedAt: true, stoppedAt: true, workSummary: true, revision: true } as const;
  const [payslips, totalPayslips, timesheets, totalReports, clockSessions, totalClockSessions, activeClockSession, leaves, totalLeaves, namedLeave, namedReport] = await Promise.all([
    payAccess ? prisma.enterprisePayslip.findMany({
      where: payslipWhere, orderBy: [{ generatedAt: "desc" }, { createdAt: "desc" }],
      skip: (page - 1) * pageSize, take: pageSize,
      select: {
        id: true, payslipNumber: true, generatedAt: true, status: true, currency: true,
        grossAmount: true, deductionAmount: true, netAmount: true,
        payrollItem: { select: { payrollRun: { select: {
          reference: true, approvedAt: true, payrollPeriod: { select: { name: true, periodStart: true, periodEnd: true, payDate: true } },
        } } } },
      },
    }) : Promise.resolve([]),
    payAccess ? prisma.enterprisePayslip.count({ where: payslipWhere }) : Promise.resolve(0),
    (timeAccess) ? prisma.enterpriseTimesheet.findMany({
      where: timesheetWhere,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }], skip: (reportPage - 1) * pageSize, take: pageSize,
      select: sheetSelect,
    }) : Promise.resolve([]),
    timeAccess ? prisma.enterpriseTimesheet.count({ where: timesheetWhere }) : Promise.resolve(0),
    timeAccess ? prisma.enterpriseWorkClockSession.findMany({
      where: clockWhere,
      orderBy: [{ startedAt: "desc" }, { id: "desc" }], skip: (clockPage - 1) * pageSize, take: pageSize,
      select: clockSelect,
    }) : Promise.resolve([]),
    timeAccess ? prisma.enterpriseWorkClockSession.count({ where: clockWhere }) : Promise.resolve(0),
    timeAccess ? prisma.enterpriseWorkClockSession.findFirst({ where: { ...clockWhere, stoppedAt: null }, orderBy: { startedAt: "desc" }, select: clockSelect }) : Promise.resolve(null),
    timeAccess ? prisma.enterpriseLeaveRequest.findMany({
      where: leaveWhere, orderBy: [{ startDate: "desc" }, { id: "desc" }], skip: (leavePage - 1) * pageSize, take: pageSize,
      select: leaveSelect,
    }) : Promise.resolve([]),
    timeAccess ? prisma.enterpriseLeaveRequest.count({ where: leaveWhere }) : Promise.resolve(0),
    // A notice names one record: it opens wherever it stands in the list, and only when it is theirs.
    timeAccess && named("leave") ? prisma.enterpriseLeaveRequest.findFirst({ where: { AND: [leaveWhere, { id: named("leave") }] }, select: leaveSelect }) : Promise.resolve(null),
    timeAccess && named("report") ? prisma.enterpriseTimesheet.findFirst({ where: { AND: [timesheetWhere, { id: named("report") }] }, select: sheetSelect }) : Promise.resolve(null),
  ]);
  // What the company has given them, and until when. Nothing else of the assets is read here.
  const equipment = await prisma.enterpriseAssetAssignment.findMany({
    where: { organizationId, employeeId: employee.id, status: "ACTIVE" }, orderBy: [{ expectedReturnAt: { sort: "asc", nulls: "last" } }, { assignedAt: "desc" }], take: 50,
    select: { id: true, assignedAt: true, expectedReturnAt: true, asset: { select: { code: true, name: true, serialNumber: true } } },
  });
  const withRights = (leave: (typeof leaves)[number]) => ({ ...leave, canCancel: leaveCanBeCancelled(leave, { userId: session.userId, employeeId: employee.id, canManage: false }, today) });
  await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, domain: "my-hr", page, reportPage, clockPage } });
  return NextResponse.json({
    linked: true, employee, payrollEnabled: Boolean(payAccess), timeEnabled: Boolean(timeAccess),
    canClock: Boolean(timeAccess), canSubmitReport: Boolean(timeAccess), canRequestLeave: Boolean(timeAccess),
    payslips, payslipsPagination: { page, pageSize, total: totalPayslips, pages: Math.max(1, Math.ceil(totalPayslips / pageSize)) },
    timesheets, reportsPagination: { page: reportPage, pageSize, total: totalReports, pages: Math.max(1, Math.ceil(totalReports / pageSize)) },
    clockSessions, clockSessionsPagination: { page: clockPage, pageSize, total: totalClockSessions, pages: Math.max(1, Math.ceil(totalClockSessions / pageSize)) },
    activeClockSession,
    leaves: leaves.map(withRights), namedLeave: namedLeave && withRights(namedLeave), namedReport,
    equipment: equipment.map((item) => ({ ...item, late: Boolean(item.expectedReturnAt && item.expectedReturnAt < new Date(`${today}T00:00:00.000Z`)) })),
    leavesPagination: { page: leavePage, pageSize, total: totalLeaves, pages: Math.max(1, Math.ceil(totalLeaves / pageSize)) },
  }, { headers: privateHeaders });
}
