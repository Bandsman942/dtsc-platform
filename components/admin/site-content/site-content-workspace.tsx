import { ConsoleSubsection } from "@/components/admin/console-subsection";
import { SiteContentEditor, type SiteVersion } from "@/components/admin/site-content/site-content-editor";
import { SiteContentIndex } from "@/components/admin/site-content/site-content-index";
import { getConsoleSectionHref } from "@/lib/console/console-routes";
import { getPublicUrl } from "@/lib/domains";
import { translate } from "@/lib/i18n";
import { prisma } from "@/lib/prisma";
import { getSiteRecords, originalSiteItems, siteSettingCode } from "@/lib/public-content/get-site-content";
import { publicSiteContent, readSiteItems, shownItems, siteSections, type SiteItem, type SiteItems, type SiteSection } from "@/lib/public-content/site-content";
import { publicHref } from "@/lib/public-urls";
import { formatUserDateTime } from "@/lib/user-format";

const focusOf = (section: SiteSection) => `site-${section}`;
const labelOf = (section: SiteSection) => `site${section[0].toUpperCase()}${section.slice(1)}`;
const VERSIONS = 10;
/** Where a visitor sees the section. The others are on the home page. */
const pageOf: Partial<Record<SiteSection, string>> = { services: "/services", projects: "/projets", ideas: "/projets", team: "/a-propos", photos: "/a-propos" };

/** « Site public »: the list of editable sections, or the editor of the one asked for in the address. */
export async function SiteContentWorkspace({ focus, user, canManage }: { focus: string | null; user: Parameters<typeof formatUserDateTime>[1] & { locale?: string | null }; canManage: boolean }) {
  const t = (key: string) => translate(user.locale, `console.detailSections.${key}`);
  const locale = user.locale === "en" ? "en" as const : "fr" as const;
  const records = await getSiteRecords();
  const section = siteSections.find((id) => focusOf(id) === focus);

  if (!section) {
    const shown = publicSiteContent(Object.fromEntries(siteSections.map((id) => [id, records[id].items])) as SiteItems, locale);
    const counts = Object.fromEntries(siteSections.map((id) => [id, shownItems(shown, id)])) as Record<SiteSection, number>;
    return <SiteContentIndex sections={siteSections.map((id) => ({
      id, href: getConsoleSectionHref("public-site", { focus: focusOf(id) }), title: t(labelOf(id)), meta: t(`${labelOf(id)}Text`),
      shown: counts[id] > 0, badge: counts[id] ? t(counts[id] === 1 ? "siteShownOne" : "siteShown").replace("{0}", String(counts[id])) : t("siteHidden"),
    }))} />;
  }

  const record = records[section];
  const history = await prisma.platformSettingHistory.findMany({
    where: { settingCode: siteSettingCode(section) }, orderBy: { createdAt: "desc" }, take: VERSIONS,
    select: { id: true, createdAt: true, actorUserId: true, reason: true, nextValue: true },
  });
  const people = await prisma.user.findMany({ where: { id: { in: [...history.map(({ actorUserId }) => actorUserId), record.updatedById ?? ""] } }, select: { id: true, name: true } });
  const nameOf = (id: string | null) => people.find((person) => person.id === id)?.name ?? "—";
  const versions: SiteVersion[] = history.map((entry) => ({
    id: entry.id, date: formatUserDateTime(entry.createdAt, user), author: nameOf(entry.actorUserId), reason: entry.reason, items: readSiteItems(section, entry.nextValue) as SiteItem[],
  }));
  return (
    <ConsoleSubsection id={focusOf(section)} title={t(labelOf(section))} description={t(`${labelOf(section)}Text`)}>
      <SiteContentEditor
        key={`${section}-${record.revision}`}
        section={section}
        items={record.items as SiteItem[]}
        revision={record.revision}
        lastChange={record.updatedAt ? { date: formatUserDateTime(record.updatedAt, user), author: nameOf(record.updatedById) } : null}
        versions={versions}
        original={record.revision && originalSiteItems(section).length ? originalSiteItems(section) as SiteItem[] : null}
        siteHref={getPublicUrl(publicHref(pageOf[section] ?? "/", locale))}
        canEdit={canManage}
      />
    </ConsoleSubsection>
  );
}
