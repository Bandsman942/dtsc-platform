import { Prisma } from "@prisma/client";
import { requireConsoleCapability } from "@/lib/admin-api";
import { CONSOLE_CAPABILITIES } from "@/lib/console/console-capabilities";
import { buildConsolePagination, parseConsolePagination } from "@/lib/console/console-pagination";
import { getPublishedBillingCatalog } from "@/lib/billing/commercial-catalog";
import { offerText } from "@/lib/billing/offer-text";
import { getSaasPlanLabel, resolveSaasPlanCode } from "@/lib/billing/plans";
import { prisma } from "@/lib/prisma";

export async function GET(req: Request) {
  const access = await requireConsoleCapability(CONSOLE_CAPABILITIES.SUBSCRIPTIONS_READ);
  if (access.response) return access.response;
  const params = new URL(req.url).searchParams;
  const locale = params.get("locale") === "en" ? "en" : "fr";
  const organizationId = params.get("organizationId");
  if (!organizationId) return Response.json({ error: "Organisation requise" }, { status: 400 });
  const { page, take } = parseConsolePagination({ page: params.get("page"), pageSize: 20 });
  const where: Prisma.OrganizationSubscriptionWhereInput = {
    organizationId, organization: { organizationType: "CLIENT", deletedAt: null },
  };
  const total = await prisma.organizationSubscription.count({ where });
  const pagination = buildConsolePagination(total, page, take);
  const [rows, publishedCatalog] = await Promise.all([
    prisma.organizationSubscription.findMany({
      where, include: { plan: { select: { id: true, name: true, nameEn: true, slug: true, priceUsd: true } } },
      orderBy: [{ updatedAt: "desc" }, { createdAt: "desc" }, { id: "desc" }],
      skip: (pagination.page - 1) * take, take,
    }),
    getPublishedBillingCatalog({ includeInactive: true }),
  ]);
  const ids = rows.map(row => row.id);
  const history = ids.length ? await prisma.$queryRaw<{ id: string; price: Prisma.Decimal; name: string; nameEn: string | null }[]>(Prisma.sql`
    SELECT s.id, v."priceUsd" price, v.name, v."nameEn" FROM "OrganizationSubscription" s
    JOIN LATERAL (SELECT "priceUsd", name, "nameEn" FROM "BillingPlanVersion"
      WHERE "planId"=s."planId" AND "effectiveAt" <= coalesce(s."startedAt",s."createdAt")
        AND ("retiredAt" IS NULL OR "retiredAt" > coalesce(s."startedAt",s."createdAt"))
      ORDER BY "effectiveAt" DESC, version DESC LIMIT 1) v ON true
    WHERE s.id IN (${Prisma.join(ids)})`) : [];
  const versionAtStart = new Map(history.map(row => [row.id, row]));
  const publishedById = new Map(publishedCatalog.offers.map((offer) => [offer.id, offer]));
  const items = rows.map((item) => {
    const historyPublishedOffer = publishedById.get(item.planId as typeof publishedCatalog.offers[number]["id"]);
    const historyPlanCode = historyPublishedOffer?.capabilityCode || resolveSaasPlanCode(item.plan);
    return {
      id: item.id,
      planName: offerText(versionAtStart.get(item.id) ?? item.plan, locale).name,
      planCode: historyPlanCode,
      capabilityLabel: getSaasPlanLabel(historyPlanCode, locale),
      priceUsd: versionAtStart.has(item.id) ? Number(versionAtStart.get(item.id)?.price) : null,
      status: item.status,
      startedAt: item.startedAt?.toISOString() || null,
      trialEndsAt: item.trialEndsAt?.toISOString() || null,
      expiresAt: item.expiresAt?.toISOString() || null,
      createdAt: item.createdAt.toISOString(),
      updatedAt: item.updatedAt.toISOString(),
    };
  });
  return Response.json({ items, pagination }, { headers: { "Cache-Control": "private, no-store" } });
}
