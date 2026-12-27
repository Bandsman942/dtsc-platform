import { ConsoleListTools } from "@/components/admin/console-list-tools";
import { ConsoleServerPagination } from "@/components/admin/console-server-pagination";
import { PublicPublicationsManager } from "@/components/admin/public-publications-manager";
import { getConsolePublicationsDataset } from "@/lib/console/console-publications";
import { toJsonSafe } from "@/lib/console/console-utils";
import type { ConsoleSectionContext } from "./context";

export default async function ContentSection({ user, settings, locale, t, params, pathname, pageSize, canManage }: ConsoleSectionContext) {
  const published = params.published === "true" ? true : params.published === "false" ? false : null;
  const dataset = await getConsolePublicationsDataset({ archived: params.published === "archived", page: params.page, pageSize, search: params.search, published, category: params.category });
  return (
    <div className="min-w-0 space-y-3">
      <ConsoleListTools
        search={params.search} searchLabel={t("console.filters.searchContent")} total={dataset.pagination.total} pageSize={pageSize} userId={user.id}
        filters={[{ name: "published", label: t("console.filters.status"), value: params.published, options: [
          { value: "true", label: locale === "en" ? "Published" : "Publié" },
          { value: "false", label: locale === "en" ? "Draft" : "Brouillon" },
          { value: "archived", label: locale === "en" ? "Archived" : "Archivé" },
        ] }]}
      />
      <PublicPublicationsManager key={dataset.publicPublications.map((item) => item.id + item.updatedAt.toISOString()).join(",")} publications={toJsonSafe(dataset.publicPublications)} currentUserId={user.id} canCreateDrafts={canManage || settings.allowNonClientPublicationDrafts} canPublish={canManage} canDelete={canManage} />
      <ConsoleServerPagination locale={locale} pagination={dataset.pagination} pathname={pathname} searchParams={{ search: params.search, published: params.published, category: params.category }} />
    </div>
  );
}
