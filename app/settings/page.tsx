import Link from "next/link";
import { AppShell } from "@/components/layout/app-shell";
import legacySettingsStyles from "@/components/settings/legacy-settings-panel.module.css";
import { SettingsPanel } from "@/components/settings/settings-panel";
import { NotificationQuietHoursSettings } from "@/components/settings/notification-quiet-hours";
import { quietHoursDisabled } from "@/lib/notification-quiet-hours";
import { prisma } from "@/lib/prisma";
import { SecuritySettingsWorkspace } from "@/components/settings/security-settings-workspace";
import { Button } from "@/components/ui/button";
import { BusinessList, BusinessListItem } from "@/components/workspace/business-list";
import { ModuleMetric, ModuleMetrics } from "@/components/workspace/module-metrics";
import { ModuleContent, ModuleHeader, ModuleSection, ModuleWorkspace } from "@/components/workspace/module-workspace";
import { StatusBadge } from "@/components/workspace/status-badge";
import { listCatalogAiModelsForUi } from "@/lib/ai/catalog";
import { filterPlatformAllowedAiModels, getAiPlatformPolicy } from "@/lib/ai/platform-runtime-policy";
import { getCanonicalAiUsageLimits } from "@/lib/billing/ai-usage-limits";
import { getActiveOrganizationId } from "@/lib/organizations";
import { getSession, requireUser } from "@/lib/auth";
import { getExperienceCopy, getIntlLocale } from "@/lib/experience-i18n";
import { formatEnumLabelForLocale } from "@/lib/labels-i18n";
import { getUserPushNotificationContentMode } from "@/lib/session-preference";

// Les sessions multi-appareils proviennent exclusivement du registre serveur AuthSession.
function sessionDate(value: number | undefined, intlLocale: string, unavailable: string) {
  return value ? new Date(value * 1000).toLocaleString(intlLocale) : unavailable;
}

export default async function SettingsPage() {
  const user = await requireUser();
  const [session, pushNotificationContentMode, quietHours] = await Promise.all([
    getSession(),
    getUserPushNotificationContentMode(user.id),
    prisma.userSessionPreference.findUnique({where:{userId:user.id},select:{notificationQuietStartMinute:true,notificationQuietEndMinute:true}}),
  ]);
  const isInternalContext = session?.activeContext === "DTSC_INTERNAL";
  const organizationId = !isInternalContext && session?.activeContext === "ORGANIZATION" ? getActiveOrganizationId(session) : null;
  const [usageLimits, platformPolicy] = await Promise.all([
    isInternalContext ? Promise.resolve(null) : getCanonicalAiUsageLimits({ userId: user.id, organizationId }),
    getAiPlatformPolicy(),
  ]);
  const models = filterPlatformAllowedAiModels(listCatalogAiModelsForUi({
    context: isInternalContext ? "DTSC_INTERNAL" : organizationId ? "ORGANIZATION" : "PERSONAL",
    locale: user.locale,
    planCode: isInternalContext ? "ENTERPRISE" : usageLimits?.planCode,
  }), platformPolicy);
  const copy = getExperienceCopy(user.locale).settings.page;
  const notificationCopy = getExperienceCopy(user.locale).notificationCenter;
  const intlLocale = getIntlLocale(user.locale);
  const activeContext = session?.activeContext || "GLOBAL_CLIENT";

  return (
    <AppShell user={user}>
      <ModuleWorkspace>
        <ModuleHeader
          eyebrow={copy.eyebrow}
          title={copy.title}
          count={user.locale.toUpperCase()}
          description={copy.description}
          secondaryActions={(
            <Button asChild variant="outline" className="rounded-xl border-dtsc-border bg-dtsc-surface text-dtsc-blue hover:bg-dtsc-soft">
              <Link href="/help/standard?guide=settings">{copy.guide}</Link>
            </Button>
          )}
        />
        <ModuleMetrics label={copy.summary}>
          <ModuleMetric label={copy.language} value={user.locale.toUpperCase()} hint={copy.activeInterface} />
          <ModuleMetric label={copy.timezone} value={user.timezone} hint={copy.datesAndTimes} />
          <ModuleMetric label={copy.inactiveSession} value={`${user.sessionIdleTimeoutMinutes} min`} hint={copy.automaticSignOut} />
          <ModuleMetric label={copy.activeSpace} value={formatEnumLabelForLocale(activeContext, user.locale)} hint={session?.activeOrganizationName || copy.personalAccount} />
          <ModuleMetric label={copy.aiModels} value={models.length} hint={copy.availableModels} />
        </ModuleMetrics>
        <ModuleContent>
          <ModuleSection
            id="account-security"
            density="compact"
            title={user.locale === "en" ? "Account security and notifications" : "Sécurité du compte et notifications"}
            description={user.locale === "en"
              ? "Two-factor authentication, active sessions, recognized browsers, sign-out policies and notifications in one place."
              : "Authentification à deux facteurs, connexions actives, navigateurs reconnus, déconnexion et notifications au même endroit."}
          >
            <SecuritySettingsWorkspace
              locale={user.locale}
              initialIdleTimeoutMinutes={user.sessionIdleTimeoutMinutes}
              initialPushNotificationContentMode={pushNotificationContentMode}
              currentSession={(
                <BusinessList ariaLabel={copy.currentSession}>
                  <BusinessListItem title={copy.accountPreferences} description={user.email} status={<StatusBadge tone="success">{copy.activeSession}</StatusBadge>} />
                  <BusinessListItem title={copy.activeSpace} description={`${formatEnumLabelForLocale(activeContext, user.locale)}${session?.activeOrganizationName ? ` · ${session.activeOrganizationName}` : ""}`} status={session?.activeOrganizationRole ? <StatusBadge>{formatEnumLabelForLocale(session.activeOrganizationRole, user.locale)}</StatusBadge> : undefined} />
                  <BusinessListItem title={copy.authentication} description={sessionDate(session?.authTime, intlLocale, copy.unavailable)} />
                  <BusinessListItem title={copy.lastRenewal} description={sessionDate(session?.issuedAt, intlLocale, copy.unavailable)} />
                  <BusinessListItem title={copy.idleExpiration} description={sessionDate(session?.exp, intlLocale, copy.unavailable)} />
                  <BusinessListItem title={copy.absoluteExpiration} description={sessionDate(session?.absoluteExp, intlLocale, copy.unavailable)} status={<StatusBadge tone="warning">{copy.newSignInAfter}</StatusBadge>} />
                </BusinessList>
              )}
            />
          </ModuleSection>
          <ModuleSection id="notification-preferences" title={notificationCopy.quietTitle} density="compact">
            <NotificationQuietHoursSettings initial={quietHours??quietHoursDisabled} locale={user.locale} timezone={user.timezone}/>
          </ModuleSection>
          <ModuleSection title={copy.accountPreferences} description={copy.accountPreferencesDescription}>
            <div className={legacySettingsStyles.scope}>
              <SettingsPanel user={user} models={models} />
            </div>
          </ModuleSection>
        </ModuleContent>
      </ModuleWorkspace>
    </AppShell>
  );
}
