import { dispatchRoutes } from "@/lib/enterprise/common/route-dispatch";
import * as approvers from "../approvers/handler";
import * as clock from "../clock/handler";
import * as clockClose from "../clock/[sessionId]/close/handler";
import * as leaves from "../leaves/handler";
import * as leaveCancel from "../leaves/[requestId]/cancel/handler";
import * as payslipPdf from "../payslips/[payslipId]/pdf/handler";
import * as reports from "../reports/handler";
import * as reportWithdraw from "../reports/[timesheetId]/withdraw/handler";

const routes = dispatchRoutes({
  approvers: { GET: approvers.GET },
  clock: { POST: clock.POST },
  "clock/:sessionId/close": { POST: clockClose.POST },
  leaves: { POST: leaves.POST },
  "leaves/:requestId/cancel": { POST: leaveCancel.POST },
  "payslips/:payslipId/pdf": { GET: payslipPdf.GET },
  reports: { POST: reports.POST },
  "reports/:timesheetId/withdraw": { POST: reportWithdraw.POST },
}, "operation");

export const GET = routes.GET;
export const POST = routes.POST;
