import { AdminSettingsPanel } from "@/components/admin/admin-settings-panel";
import { ConsoleListTools } from "@/components/admin/console-list-tools";
import { ConsoleServerPagination } from "@/components/admin/console-server-pagination";
import { ConsoleSubsection, ConsoleViews } from "@/components/admin/console-subsection";
import { DtscIdentityPanel } from "@/components/admin/dtsc-identity-panel";
import { FeatureFlagManager } from "@/components/admin/feature-flag-manager";
import { toJsonSafe } from "@/lib/console/console-utils";
import { getPublicUrl } from "@/lib/domains";
import { env } from "@/lib/env";
import { resolveDtscIdentity } from "@/lib/identity/dtsc-identity";
import { getDtscIdentityRecord } from "@/lib/identity/get-dtsc-identity";
import { listRecentBroadcasts } from "@/lib/mail/broadcast-summary";
import { getNotificationRetentionState } from "@/lib/notification-retention";
import { prisma } from "@/lib/prisma";
import { publicHref } from "@/lib/public-urls";
import { formatUserDateTime } from "@/lib/user-format";
import type { ConsoleSectionContext } from "./context";
import { listPage } from "./section-utils";

export default async function PlatformSettingsSection(context: ConsoleSectionContext) {
  const { section, settings, t, view, canManage } = context;
  return (
    <div className="min-w-0 space-y-4">
      <ConsoleViews section={section} active={view} label={t("console.detailSections.jumpNav")} items={[
        { id: "platform-identity", label: t("console.detailSections.platformIdentity") },
        { id: "platform-preferences", label: t("console.detailSections.platformPreferences") },
        { id: "platform-flags", label: t("console.detailSections.platformFlags") },
      ]} />
      {view === "platform-identity" && <ConsoleSubsection id="platform-identity" title={t("console.detailSections.platformIdentity")} description={t("console.detailSections.platformIdentityText")}><Identity {...context} /></ConsoleSubsection>}
      {view === "platform-preferences" && <ConsoleSubsection id="platform-preferences" quiet title={t("console.detailSections.platformPreferences")}>
        <AdminSettingsPanel canEdit={canManage} notificationRetention={await getNotificationRetentionState(settings.notificationRetentionDays)} broadcasts={await listRecentBroadcasts()} settings={{
          defaultDailyMessageLimit: settings.defaultDailyMessageLimit, defaultDailyTokenLimit: settings.defaultDailyTokenLimit,
          chatbotEnabled: settings.chatbotEnabled, publicAgentEnabled: settings.publicAgentEnabled,
          allowNonClientPublicationDrafts: settings.allowNonClientPublicationDrafts, maintenanceMode: settings.maintenanceMode,
          supportAutoCloseDays: settings.supportAutoCloseDays, allowClientAnnouncements: settings.allowClientAnnouncements,
          commentEditWindowMinutes: settings.commentEditWindowMinutes, notificationRetentionDays: settings.notificationRetentionDays,
          signUpOtpEnabled: settings.signUpOtpEnabled, signUpOtpExpirationMinutes: settings.signUpOtpExpirationMinutes,
        }} />
      </ConsoleSubsection>}
      {view === "platform-flags" && <ConsoleSubsection id="platform-flags" quiet title={t("console.detailSections.platformFlags")}><Flags {...context} /></ConsoleSubsection>}
    </div>
  );
}

async function Identity({ user, locale, canManage }: ConsoleSectionContext) {
  const record = await getDtscIdentityRecord();
  const author = record ? await prisma.user.findUnique({ where: { id: record.updatedById }, select: { name: true } }) : null;
  const publicPage = (path: string) => getPublicUrl(publicHref(path, locale));
  return (
    <DtscIdentityPanel
      key={record?.revision ?? 0}
      canEdit={canManage}
      identity={resolveDtscIdentity(record?.valuesJson)}
      revision={record?.revision ?? 0}
      lastChange={record ? { date: formatUserDateTime(record.updatedAt, user), author: author?.name ?? "—" } : null}
      mailbox={env.DTSC_CONTACT_EMAIL}
      links={{ contact: publicPage("/contact"), legal: `${publicPage("/conditions-utilisation")}#contact-legal`, about: publicPage("/a-propos") }}
    />
  );
}

async function Flags({ user, locale, t, params, pathname, pageSize, canManage }: ConsoleSectionContext) {
  const term = { contains: params.search || "", mode: "insensitive" as const };
  const where = { OR: [{ code: term }, { descriptionFr: term }, { descriptionEn: term }] };
  const { pagination, skip, take } = listPage(await prisma.featureFlag.count({ where }), params.page, pageSize);
  const flags = await prisma.featureFlag.findMany({ where, orderBy: [{ environment: "asc" }, { code: "asc" }, { id: "asc" }], skip, take });
  return (
    <div className="min-w-0 space-y-3">
      <ConsoleListTools search={params.search} searchLabel={t("console.filters.searchFlags")} total={pagination.total} pageSize={pageSize} userId={user.id} />
      <FeatureFlagManager flags={toJsonSafe(flags)} canManage={canManage} locale={locale} />
      <ConsoleServerPagination locale={locale} focus="platform-flags" pagination={pagination} pathname={pathname} searchParams={{ search: params.search }} />
    </div>
  );
}
