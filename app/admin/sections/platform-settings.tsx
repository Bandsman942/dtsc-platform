import { AuditChanges } from "@/components/admin/audit-log";
import { ConsoleServerPagination } from "@/components/admin/console-server-pagination";
import { ConsoleSubsection, ConsoleViews } from "@/components/admin/console-subsection";
import { DtscIdentityPanel } from "@/components/admin/dtsc-identity-panel";
import { PlatformSettingsForm } from "@/components/admin/platform-settings-form";
import { EmptyState } from "@/components/workspace/empty-state";
import { auditChanges } from "@/lib/console/audit-words";
import { PLATFORM_SETTINGS } from "@/lib/console/platform-settings-catalog";
import { getPublicUrl } from "@/lib/domains";
import { env } from "@/lib/env";
import { resolveDtscIdentity } from "@/lib/identity/dtsc-identity";
import { getDtscIdentityRecord } from "@/lib/identity/get-dtsc-identity";
import { readMaintenanceBlock } from "@/lib/maintenance";
import { getNotificationRetentionState } from "@/lib/notification-retention";
import { prisma } from "@/lib/prisma";
import { publicHref } from "@/lib/public-urls";
import { formatUserDateTime } from "@/lib/user-format";
import type { ConsoleSectionContext } from "./context";
import { listPage } from "./section-utils";

export default async function PlatformSettingsSection(context: ConsoleSectionContext) {
  const { section, t, view } = context;
  return (
    <div className="min-w-0 space-y-4">
      <ConsoleViews section={section} active={view} label={t("console.detailSections.jumpNav")} items={[
        { id: "platform-preferences", label: t("console.detailSections.platformPreferences") },
        { id: "platform-identity", label: t("console.detailSections.platformIdentity") },
        { id: "platform-history", label: t("console.detailSections.platformHistory") },
      ]} />
      {view === "platform-preferences" && <ConsoleSubsection id="platform-preferences" quiet title={t("console.detailSections.platformPreferences")}><Preferences {...context} /></ConsoleSubsection>}
      {view === "platform-identity" && <ConsoleSubsection id="platform-identity" title={t("console.detailSections.platformIdentity")} description={t("console.detailSections.platformIdentityText")}><Identity {...context} /></ConsoleSubsection>}
      {view === "platform-history" && <ConsoleSubsection id="platform-history" quiet title={t("console.detailSections.platformHistory")}><History {...context} /></ConsoleSubsection>}
    </div>
  );
}

async function Preferences({ settings, canManage }: ConsoleSectionContext) {
  const [notificationRetention, staffAccounts, block] = await Promise.all([
    getNotificationRetentionState(settings.notificationRetentionDays),
    prisma.user.count({ where: { role: { not: "CLIENT" } } }),
    readMaintenanceBlock(),
  ]);
  const values = Object.fromEntries(PLATFORM_SETTINGS.map(({ key }) => [key, settings[key as keyof typeof settings] as boolean | number]));
  return <PlatformSettingsForm values={values} canEdit={canManage} notificationRetention={notificationRetention} staffAccounts={staffAccounts} maintenanceApplied={block === null ? null : block === settings.maintenanceMode} />;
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

/** Who changed a setting, when, why, and what it was before. */
async function History({ user, locale, t, params, pathname, pageSize }: ConsoleSectionContext) {
  const where = { settingCode: { in: ["APP_SETTINGS_GLOBAL", "DTSC_PUBLIC_IDENTITY"] } };
  const { pagination, skip, take } = listPage(await prisma.platformSettingHistory.count({ where }), params.page, pageSize);
  const rows = await prisma.platformSettingHistory.findMany({ where, orderBy: [{ createdAt: "desc" }, { id: "desc" }], skip, take, select: { id: true, settingCode: true, previousValue: true, nextValue: true, reason: true, actorUserId: true, createdAt: true } });
  const people = new Map((await prisma.user.findMany({ where: { id: { in: [...new Set(rows.map(({ actorUserId }) => actorUserId))] } }, select: { id: true, name: true } })).map(({ id, name }) => [id, name]));
  if (!rows.length) return <EmptyState compact title={t("console.detailSections.platformHistoryEmpty")} />;
  return (
    <div className="min-w-0 space-y-3">
      <ol data-settings-history className="min-w-0 divide-y divide-dtsc-border border-y border-dtsc-border">
        {rows.map((row) => {
          const changes = auditChanges(row.previousValue, row.nextValue, locale);
          return (
            <li key={row.id} className="min-w-0 py-3">
              <p className="break-words text-body font-semibold text-dtsc-ink">{t(row.settingCode === "DTSC_PUBLIC_IDENTITY" ? "console.detailSections.platformIdentity" : "console.detailSections.platformPreferences")}</p>
              <p className="break-words text-meta text-dtsc-muted">{[people.get(row.actorUserId), formatUserDateTime(row.createdAt, user), row.reason].filter(Boolean).join(" · ")}</p>
              {changes.length ? <AuditChanges changes={changes} /> : <p className="mt-1 text-sm text-dtsc-muted">{t("console.detailSections.platformHistorySame")}</p>}
            </li>
          );
        })}
      </ol>
      <ConsoleServerPagination locale={locale} focus="platform-history" pagination={pagination} pathname={pathname} searchParams={{}} />
    </div>
  );
}
