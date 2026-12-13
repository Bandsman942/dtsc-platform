import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { dashboardDefaultsForScope, dashboardPeriods, dashboardWidgetIds, dashboardZones } from "./registry";

export const dashboardPreferencesSchema = z.object({
  version: z.literal(1),
  order: z.array(z.enum(dashboardWidgetIds)).max(dashboardWidgetIds.length),
  hidden: z.array(z.enum(dashboardWidgetIds)).max(dashboardWidgetIds.length),
  wide: z.array(z.enum(dashboardWidgetIds)).max(dashboardWidgetIds.length),
  zones: z.array(z.enum(dashboardZones)).max(dashboardZones.length),
  favorites: z.array(z.string().max(80)).max(12),
  density: z.enum(["comfortable", "compact"]),
  period: z.enum(dashboardPeriods),
  site: z.string().trim().min(1).max(100).optional(),
  warehouse: z.string().trim().min(1).max(100).optional(),
  department: z.string().trim().min(1).max(100).optional(),
});

export async function getDashboardPreferences(userId: string, scope: string) {
  const value = await prisma.dashboardPreference.findUnique({
    where: { userId_scope: { userId, scope } },
    select: { layout: true, revision: true },
  });
  const parsed = dashboardPreferencesSchema.safeParse(value?.layout);
  return {
    layout: parsed.success ? parsed.data : dashboardDefaultsForScope(scope),
    revision: value?.revision ?? 0,
  };
}
