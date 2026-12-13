import { NextResponse } from "next/server";
import { z } from "zod";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { getSession } from "@/lib/auth";
import { getDashboardComposition, resolveDashboardContext } from "@/lib/dashboard/context";
import { dashboardPreferencesSchema } from "@/lib/dashboard/preferences";
import { reconcileDashboardPreferences } from "@/lib/dashboard/registry";
import { prisma } from "@/lib/prisma";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";

const bodySchema = z.object({
  scope: z.string().min(1).max(140),
  revision: z.number().int().min(0).max(2_147_483_646),
  layout: dashboardPreferencesSchema,
});
const headers = { "Cache-Control": "private, no-store" };

export async function saveDashboardLayout(request: Request) {
  const startedAt = Date.now();
  if (!isSameOriginRequest(request)) return NextResponse.json({ code: "FORBIDDEN" }, { status: 403, headers });
  const session = await getSession();
  if (!session) return NextResponse.json({ code: "FORBIDDEN" }, { status: 401, headers });
  const input = bodySchema.safeParse(await request.json().catch(() => null));
  if (!input.success) return NextResponse.json({ code: "INVALID_LAYOUT" }, { status: 400, headers });
  const limit = await rateLimit(getRateLimitKey(request, `dashboard-preferences:${session.userId}`), 45, 60_000);
  if (!limit.ok) return NextResponse.json({ code: "RATE_LIMITED" }, { status: 429, headers });

  const context = await resolveDashboardContext(session);
  if (!context || input.data.scope !== context.scope) return NextResponse.json({ code: "FORBIDDEN" }, { status: 403, headers });
  const { applications, widgets, sites, departments, warehouses } = await getDashboardComposition(session, context, null);
  const { revision } = input.data;
  const layout = reconcileDashboardPreferences(
    input.data.layout,
    widgets.map((widget) => widget.id),
    applications.map((entry) => entry.code),
    sites.map((site) => site.id),
    departments.map((department) => department.id),
    warehouses.map((warehouse) => warehouse.id),
  );
  const { site, department, warehouse, ...preferences } = layout;
  const savedLayout = { ...preferences, ...(site ? { site } : {}), ...(department ? { department } : {}), ...(warehouse ? { warehouse } : {}) };
  const nextRevision = revision + 1;
  const written = revision === 0
    ? await prisma.dashboardPreference.createMany({
      data: { userId: session.userId, scope: context.scope, revision: nextRevision, layout: savedLayout },
      skipDuplicates: true,
    })
    : await prisma.dashboardPreference.updateMany({
      where: { userId: session.userId, scope: context.scope, revision },
      data: { revision: nextRevision, layout: savedLayout },
    });
  if (written.count !== 1) return NextResponse.json({ code: "REVISION_CONFLICT" }, { status: 409, headers });

  await writeAuditLog({
    userId: session.userId,
    organizationId: context.membership?.organizationId,
    action: "dashboard.preferences.update",
    entity: "DashboardPreference",
    entityId: session.userId,
    request,
    metadata: { revision: nextRevision },
  });
  await writeApiLog({ request, userId: session.userId, startedAt, statusCode: 200 });
  return NextResponse.json({ layout: savedLayout, revision: nextRevision }, { headers });
}
