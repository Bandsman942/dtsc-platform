import type { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import { writeAuditLog } from "@/lib/audit";
import { getSession } from "@/lib/auth";
import { requireEnterpriseGovernanceAccess } from "@/lib/enterprise/governance/access";
import { resolveEnterpriseModuleReadiness } from "@/lib/enterprise/module-access";
import { REMINDER_KIND_CODES, REMINDER_KINDS, readReminderSettings, type ReminderKind } from "@/lib/enterprise/reminders/catalog";
import { workRemindersAvailable } from "@/lib/enterprise/reminders/worker";
import { prisma } from "@/lib/prisma";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";

type Params = { params: Promise<{ organizationId: string }> };
const choice = z.object({
  kind: z.enum(REMINDER_KIND_CODES as [ReminderKind, ...ReminderKind[]]), on: z.boolean(), days: z.number().int().min(1),
}).strict().refine((value) => value.days <= REMINDER_KINDS[value.kind].max, { path: ["days"] });

async function authorize(req: Request, organizationId: string, mutation: boolean) {
  const refuse = (error: string, status: number) => ({ ok: false as const, response: NextResponse.json({ error }, { status }) });
  if (mutation && !isSameOriginRequest(req)) return refuse("FORBIDDEN", 403);
  const session = await getSession();
  if (!session) return refuse("UNAUTHENTICATED", 401);
  if (!(await rateLimit(getRateLimitKey(req, `enterprise-reminders:${session.userId}`), 120, 60 * 60 * 1000)).ok) return refuse("RATE_LIMITED", 429);
  return await requireEnterpriseGovernanceAccess(session.userId, organizationId) ? { ok: true as const, session } : refuse("FORBIDDEN", 403);
}
const KIND_OF: Record<string, ReminderKind> = {
  EnterpriseTask: "TASK", EnterpriseRequest: "REQUEST", EnterpriseApproval: "APPROVAL", EnterpriseContract: "CONTRACT", EnterpriseEmploymentContract: "EMPLOYMENT", EnterpriseQuote: "QUOTE", EnterpriseSalesInvoice: "RECEIVABLE", EnterpriseSupplierInvoice: "PAYABLE",
  EnterpriseAssetMaintenance: "MAINTENANCE", EnterpriseAssetAssignment: "ASSET_RETURN", EnterpriseProjectMilestone: "PROJECT", EnterpriseProjectDeliverable: "PROJECT", EnterpriseStockLot: "LOT", EnterpriseFiscalYear: "FISCAL_YEAR",
};

/** The reminders of the modules this company uses, and what they told lately. */
export async function GET(req: Request, { params }: Params) {
  const { organizationId } = await params;
  const auth = await authorize(req, organizationId, false);
  if (!auth.ok) return auth.response;
  const [organization, readiness, sent] = await Promise.all([
    prisma.organization.findFirst({ where: { id: organizationId, deletedAt: null }, select: { settingsJson: true } }),
    resolveEnterpriseModuleReadiness({ userId: auth.session.userId, organizationId, moduleCodes: REMINDER_KIND_CODES.map((kind) => REMINDER_KINDS[kind].module) }),
    prisma.enterpriseWorkReminder.groupBy({ by: ["entityType"], where: { organizationId, reminderType: "WORK_DATE_1513", status: "SENT", sentAt: { gte: new Date(Date.now() - 30 * 86_400_000) } }, _count: { _all: true }, orderBy: { entityType: "asc" } }),
  ]);
  if (!organization) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  const settings = readReminderSettings(organization.settingsJson);
  // A module that the company does not use has no date to recall.
  const used = new Set(readiness.filter((entry) => !["TENANT_MODULE_MISSING", "TENANT_MODULE_DISABLED", "ENTITLEMENT_DENIED", "MODULE_NOT_IMPLEMENTED", "SECTOR_INCOMPATIBLE", "BUSINESS_SUBTYPE_INCOMPATIBLE", "UNKNOWN_MODULE"].includes(entry.code)).map((entry) => entry.moduleCode));
  const told = new Map<ReminderKind, number>();
  for (const group of sent) { const kind = KIND_OF[group.entityType]; if (kind) told.set(kind, (told.get(kind) || 0) + group._count._all); }
  return NextResponse.json({
    active: workRemindersAvailable(),
    items: REMINDER_KIND_CODES.filter((kind) => used.has(REMINDER_KINDS[kind].module)).map((kind) => ({ kind, ...settings[kind], max: REMINDER_KINDS[kind].max, mode: REMINDER_KINDS[kind].mode, proposed: REMINDER_KINDS[kind].days, sent: told.get(kind) || 0 })),
  }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function PATCH(req: Request, { params }: Params) {
  const { organizationId } = await params;
  const auth = await authorize(req, organizationId, true);
  if (!auth.ok) return auth.response;
  const parsed = choice.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "VALIDATION_ERROR" }, { status: 400 });
  const { kind, on, days } = parsed.data;
  // Other settings live beside these ones: the row is held while this one changes, so that none is lost.
  const before = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "Organization" WHERE "id" = ${organizationId} FOR UPDATE`;
    const organization = await tx.organization.findFirst({ where: { id: organizationId, deletedAt: null }, select: { settingsJson: true } });
    if (!organization) return null;
    const root = organization.settingsJson && typeof organization.settingsJson === "object" && !Array.isArray(organization.settingsJson) ? organization.settingsJson as Record<string, unknown> : {};
    const reminders = root.reminders && typeof root.reminders === "object" && !Array.isArray(root.reminders) ? root.reminders as Record<string, unknown> : {};
    await tx.organization.update({ where: { id: organizationId }, data: { settingsJson: { ...root, reminders: { ...reminders, [kind]: { on, days } } } as Prisma.InputJsonValue } });
    return readReminderSettings(organization.settingsJson)[kind];
  });
  if (!before) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  await writeAuditLog({ userId: auth.session.userId, organizationId, action: "ENTERPRISE_REMINDER_CHANGED", entity: "Organization", entityId: organizationId, request: req, before: { kind, ...before }, after: { kind, on, days }, metadata: { organizationId, kind } });
  return NextResponse.json({ ok: true });
}
