import { ConsoleListTools } from "@/components/admin/console-list-tools";
import { ConsoleServerPagination } from "@/components/admin/console-server-pagination";
import { PublicPublicationsManager } from "@/components/admin/public-publications-manager";
import { FilterChip, FilterRail } from "@/components/workspace/view-switch";
import { getConsolePublicationsDataset } from "@/lib/console/console-publications";
import { getConsoleSectionHref } from "@/lib/console/console-routes";
import { toJsonSafe } from "@/lib/console/console-utils";
import { getPublicUrl } from "@/lib/domains";
import type { ConsoleSectionContext } from "./context";
import { enumOptions } from "./section-utils";

const VIEWS = [["", "publicationsAll"], ["true", "publicationsOnline"], ["false", "publicationsDrafts"], ["archived", "publicationsArchived"]] as const;

export default async function ContentSection({ section, user, settings, locale, t, params, pathname, pageSize, canManage }: ConsoleSectionContext) {
  const view = VIEWS.find(([value]) => value === params.published)?.[0] ?? "";
  const published = view === "true" ? true : view === "false" ? false : null;
  const dataset = await getConsolePublicationsDataset({ archived: view === "archived", page: params.page, pageSize, search: params.search, published, category: params.category });
  const { summary } = dataset;
  const counts = { "": summary.published + summary.drafts, true: summary.published, false: summary.drafts, archived: summary.archived };
  return (
    <div className="min-w-0 space-y-3">
      <ConsoleListTools
        search={params.search} searchLabel={t("console.filters.searchContent")} total={dataset.pagination.total} pageSize={pageSize} userId={user.id}
        filters={[{ name: "category", label: t("console.filters.category"), value: params.category, options: enumOptions(dataset.categories, locale) }]}
      />
      <FilterRail label={t("console.filters.status")}>
        {VIEWS.map(([value, label]) => <FilterChip key={value} href={getConsoleSectionHref(section, { published: value, search: params.search, category: params.category })} active={value === view}>{t(`console.detailSections.${label}`)} <span className="tabular-nums">{counts[value]}</span></FilterChip>)}
      </FilterRail>
      <PublicPublicationsManager
        publications={toJsonSafe(dataset.publicPublications)} currentUserId={user.id} siteUrl={getPublicUrl("/ressources/")}
        canCreateDrafts={canManage || settings.allowNonClientPublicationDrafts} canPublish={canManage} canDelete={canManage}
      />
      <ConsoleServerPagination locale={locale} pagination={dataset.pagination} pathname={pathname} searchParams={{ search: params.search, published: params.published, category: params.category }} />
    </div>
  );
}
