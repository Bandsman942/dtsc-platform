import { consoleOrganizationFilter } from "@/lib/console/console-organizations";
import { requireConsoleCapability } from "@/lib/admin-api";
import { writeAuditLog } from "@/lib/audit";
import { CONSOLE_CAPABILITIES } from "@/lib/console/console-capabilities";
import { CONSOLE_EXPORT_MAX_ROWS, createCsvResponse, parseExportPeriod } from "@/lib/console/console-export";
import { prisma } from "@/lib/prisma";

export async function GET(req: Request) {
  const access = await requireConsoleCapability(CONSOLE_CAPABILITIES.AUDIT_EXPORT);
  if (access.response) return access.response;
  const readAccess = await requireConsoleCapability(CONSOLE_CAPABILITIES.ORGANIZATIONS_READ);
  if (readAccess.response) return readAccess.response;
  const url = new URL(req.url);
  const filters = Object.fromEntries(url.searchParams);
  const period = url.searchParams.has("start") || url.searchParams.has("end") ? parseExportPeriod(url) : undefined;
  if (period === null) return Response.json({ error: "Invalid period", reasonCode: "VALIDATION_ERROR" }, { status: 400 });
  const status = url.searchParams.get("status") || undefined;
  const organizations = await prisma.organization.findMany({
    where: { ...await consoleOrganizationFilter({ ...filters, status }), ...(period ? { createdAt: { gte: period.start, lte: period.end } } : {}) },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    include: { businessSector: { select: { code: true, labelFr: true } }, subscriptions: { orderBy: [{ updatedAt: "desc" }, { createdAt: "desc" }, { id: "desc" }], take: 1, include: { plan: { select: { name: true } } } }, _count: { select: { members: { where: { status: "ACTIVE", removedAt: null } }, supportTickets: true } } },
    take: CONSOLE_EXPORT_MAX_ROWS + 1,
  });
  await writeAuditLog({ userId: access.session.userId, action: "CONSOLE_ORGANIZATIONS_EXPORTED", entity: "Organization", reasonCode: access.reasonCode, riskLevel: "HIGH", request: req, metadata: { start: period?.start.toISOString() || filters.from, end: period?.end.toISOString() || filters.until, status: status || null, rows: organizations.length, truncated: organizations.length > CONSOLE_EXPORT_MAX_ROWS } });
  return createCsvResponse({ filename: `dtsc-organizations-${new Date().toISOString().slice(0, 10)}.csv`, headers: ["Identifiant", "Nom", "Slug", "Statut", "Secteur", "Plan", "Abonnement", "Membres", "Tickets", "Créée le"], rows: organizations.map((organization) => [organization.id, organization.name, organization.slug, organization.status, organization.businessSector?.labelFr || organization.sector || "", organization.subscriptions[0]?.plan.name || "", organization.subscriptions[0]?.status || "", organization._count.members, organization._count.supportTickets, organization.createdAt]) });
}
