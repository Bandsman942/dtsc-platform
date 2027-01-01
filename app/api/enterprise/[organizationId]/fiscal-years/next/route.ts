import { NextResponse } from "next/server";
import { z } from "zod";
import { calendarCivilKey } from "@/lib/calendar-period";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { getFiscalContinuity, openNextFiscalYear } from "@/lib/enterprise/accounting/fiscal-continuity-service";
import { authorizeFinanceRequest, financeErrorResponse } from "@/lib/enterprise/accounting/http";

type Params = { params: Promise<{ organizationId: string }> };
const civilDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).transform((value) => new Date(`${value}T00:00:00.000Z`)).refine((value) => Number.isFinite(value.getTime()));
const openSchema = z.object({ startDate: civilDay, periods: z.enum(["MONTHLY", "SINGLE"]) }).strict();
/** A fiscal day is stored at midnight UTC and has no other time zone. */
const day = (date: Date) => calendarCivilKey(date, "UTC");

/** Where the calendar of the company stops, and the year that follows. */
export async function GET(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const { organizationId } = await params;
  const auth = await authorizeFinanceRequest(req, organizationId, "FINANCE_ACCOUNTING", "view");
  if (!auth.ok) return auth.response;
  try {
    const { plan, automatic } = await getFiscalContinuity(organizationId);
    await writeApiLog({ request: req, statusCode: 200, userId: auth.session.userId, startedAt, metadata: { organizationId, domain: "fiscal-years", action: "NEXT", state: plan.state } });
    const headers = { "Cache-Control": "private, no-store" };
    if (plan.state === "NEVER") return NextResponse.json({ state: plan.state, automatic }, { headers });
    const { next } = plan;
    return NextResponse.json({
      state: plan.state, automatic, canOpen: auth.access.canManage, lastDay: day(plan.lastDay), daysLeft: plan.daysLeft,
      next: { code: next.code, startDate: day(next.startDate), endDate: day(next.endDate), draft: Boolean(next.draft), existingPeriods: next.existingPeriods, monthlyPeriods: next.monthly.length, singleAllowed: next.single.length > 0 },
    }, { headers });
  } catch (error) { return financeErrorResponse(error, "FISCAL_YEAR_NEXT_FAILED"); }
}

export async function POST(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const { organizationId } = await params;
  const auth = await authorizeFinanceRequest(req, organizationId, "FINANCE_ACCOUNTING", "manage", { mutation: true, limit: 20 });
  if (!auth.ok) return auth.response;
  const parsed = openSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "FISCAL_YEAR_NEXT_INPUT_INVALID", message: "Rechargez la page, puis confirmez de nouveau." }, { status: 400 });
  try {
    const year = await openNextFiscalYear(organizationId, auth.session.userId, parsed.data);
    await writeAuditLog({ userId: auth.session.userId, action: "ENTERPRISE_FISCAL_YEAR_OPENED", entity: "EnterpriseFiscalYear", entityId: year.id, request: req, metadata: { organizationId, code: year.code, periodsCreated: year.periodsCreated, guided: true } });
    await writeApiLog({ request: req, statusCode: 201, userId: auth.session.userId, startedAt, metadata: { organizationId, domain: "fiscal-years", action: "OPEN_NEXT" } });
    return NextResponse.json({ ok: true, year }, { status: 201 });
  } catch (error) { return financeErrorResponse(error, "FISCAL_YEAR_OPEN_FAILED"); }
}
