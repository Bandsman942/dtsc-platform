import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { dashboardDepartmentScope, resolveDashboardContext } from "@/lib/dashboard/context";
import { dashboardMetricState, getDashboardMetrics } from "@/lib/dashboard/metrics";
import { dashboardFiltersSchema } from "@/lib/dashboard/period";
import { dashboardWidgetIds, dashboardWidgets, type DashboardWidgetId } from "@/lib/dashboard/registry";
import { prisma } from "@/lib/prisma";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";

const headers = { "Cache-Control": "private, no-store" };

export async function readDashboardWidget(request: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json(dashboardMetricState("forbidden"), { status: 401, headers });
  const limit = await rateLimit(getRateLimitKey(request, `dashboard-widgets:${session.userId}`), 150, 60_000);
  if (!limit.ok) return NextResponse.json(dashboardMetricState("unavailable"), { status: 429, headers });
  const search = new URL(request.url).searchParams;
  const widget = search.get("widget");
  const id = dashboardWidgetIds.find((key): key is DashboardWidgetId => key === widget);
  if (!id) return NextResponse.json(dashboardMetricState("forbidden"), { status: 404, headers });
  const filters = dashboardFiltersSchema.safeParse(Object.fromEntries(search));
  if (!filters.success) return NextResponse.json(dashboardMetricState("unavailable"), { status: 400, headers });
  try {
    const context = await resolveDashboardContext(session);
    const organization = context?.membership?.organization;
    if (!context?.client || !organization || search.get("scope") !== context.scope) {
      return NextResponse.json(dashboardMetricState("forbidden"), { status: 403, headers });
    }
    if (filters.data.department && (id === "tasks" || id === "requests" || id === "meetings")) {
      const scope = await dashboardDepartmentScope(organization.id, context.membership);
      if (!scope || !await prisma.enterpriseDepartment.findFirst({
        where: { AND: [scope, { id: filters.data.department }] }, select: { id: true },
      })) return NextResponse.json(dashboardMetricState("forbidden"), { status: 403, headers });
    }
    const result = await getDashboardMetrics(id, {
      session,
      organizationId: organization.id,
      sector: organization.sectorCode,
      timezone: organization.timezone,
      filters: dashboardWidgets[id].period ? filters.data : { period: "today", warehouse: filters.data.warehouse },
      now: new Date(),
    });
    return NextResponse.json(result, { status: result.state === "forbidden" ? 403 : 200, headers });
  } catch (error) {
    return NextResponse.json(dashboardMetricState("unavailable"), { status: error instanceof RangeError ? 400 : 503, headers });
  }
}
