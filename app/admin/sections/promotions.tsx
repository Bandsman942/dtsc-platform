import { ConsoleServerPagination } from "@/components/admin/console-server-pagination";
import { PromotionalBannerManager } from "@/components/admin/promotional-banner-manager";
import { toJsonSafe } from "@/lib/console/console-utils";
import { prisma } from "@/lib/prisma";
import type { ConsoleSectionContext } from "./context";
import { listPage } from "./section-utils";

export default async function PromotionsSection({ locale, params, pathname, pageSize, canManage }: ConsoleSectionContext) {
  const { pagination, skip, take } = listPage(await prisma.promotionalBanner.count(), params.page, pageSize);
  const banners = await prisma.promotionalBanner.findMany({ orderBy: [{ archivedAt: "asc" }, { priority: "desc" }, { createdAt: "desc" }], include: { _count: { select: { dismissals: true } } }, skip, take });
  return <><PromotionalBannerManager banners={toJsonSafe(banners)} canManage={canManage} /><ConsoleServerPagination locale={locale} pagination={pagination} pathname={pathname} searchParams={{}} /></>;
}
