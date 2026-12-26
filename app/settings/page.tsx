import Link from "next/link";
import { AppShell } from "@/components/layout/app-shell";
import { LegalTextsSettings } from "@/components/settings/legal-texts-settings";
import { accountConsentStatement } from "@/lib/account-consent";
import { accountLegalState } from "@/lib/account-legal-update";
import { getPublicUrl } from "@/lib/domains";
import { SettingsPanel } from "@/components/settings/settings-panel";
import { SettingsNavigation, SettingsBack } from "@/components/settings/settings-navigation";
import { NotificationQuietHoursSettings } from "@/components/settings/notification-quiet-hours";
import { SessionAndPushSettings } from "@/components/settings/session-and-push-settings";
import { quietHoursDisabled } from "@/lib/notification-quiet-hours";
import { prisma } from "@/lib/prisma";
import { SecuritySettingsWorkspace } from "@/components/settings/security-settings-workspace";
import { Button } from "@/components/ui/button";
import { BusinessList, BusinessListItem } from "@/components/workspace/business-list";
import { ModuleContent, ModuleHeader, ModuleSection, ModuleWorkspace } from "@/components/workspace/module-workspace";
import { StatusBadge } from "@/components/workspace/status-badge";
import { listCatalogAiModelsForUi } from "@/lib/ai/catalog";
import { filterPlatformAllowedAiModels, getAiPlatformPolicy } from "@/lib/ai/platform-runtime-policy";
import { getCanonicalAiUsageLimits } from "@/lib/billing/ai-usage-limits";
import { getActiveOrganizationId, requireActiveOrganizationMembership } from "@/lib/organizations";
import { getSession, requireUser } from "@/lib/auth";
import { getExperienceCopy, getIntlLocale } from "@/lib/experience-i18n";
import { formatEnumLabelForLocale } from "@/lib/labels-i18n";
import { getUserPushNotificationContentMode } from "@/lib/session-preference";
import { parseSettingsSection } from "@/lib/settings-navigation";

function sessionDate(value:number|undefined,intlLocale:string,timezone:string,unavailable:string){
  if(!value)return unavailable;
  try{return new Date(value*1000).toLocaleString(intlLocale,{timeZone:timezone});}
  catch{return new Date(value*1000).toLocaleString(intlLocale,{timeZone:"UTC"});}
}
export default async function SettingsPage({searchParams}:{searchParams?:Promise<{section?:string|string[]}>}){
  const user=await requireUser();
  const params=await searchParams;
  const selected=parseSettingsSection(params?.section);
  const section=selected||"general";
  const session=await getSession();
  const copy=getExperienceCopy(user.locale).settings.page;
  const nav=getExperienceCopy(user.locale).settings.navigation;
  const notificationCopy=getExperienceCopy(user.locale).notificationCenter;
  const intlLocale=getIntlLocale(user.locale);
  const activeContext=session?.activeContext||"GLOBAL_CLIENT";
  const activeId=getActiveOrganizationId(session);
  const membership=section==="ai"&&activeId&&session?await requireActiveOrganizationMembership(session,activeId):null;
  const isInternalContext=Boolean(membership&&activeContext==="DTSC_INTERNAL");
  const organizationId=membership&&activeContext==="ORGANIZATION"?activeId:null;
  const models=section==="ai"&&(!activeId||membership)?await (async()=>{
    const [usageLimits,platformPolicy]=await Promise.all([isInternalContext?Promise.resolve(null):getCanonicalAiUsageLimits({userId:user.id,organizationId}),getAiPlatformPolicy()]);
    return filterPlatformAllowedAiModels(listCatalogAiModelsForUi({context:isInternalContext?"DTSC_INTERNAL":organizationId?"ORGANIZATION":"PERSONAL",locale:user.locale,planCode:isInternalContext?"ENTERPRISE":usageLimits?.planCode}),platformPolicy);
  })():[];
  const [pushNotificationContentMode,quietHours]=section==="notifications"||section==="security"?await Promise.all([
    getUserPushNotificationContentMode(user.id),
    section==="notifications"?prisma.userSessionPreference.findUnique({where:{userId:user.id},select:{notificationQuietStartMinute:true,notificationQuietEndMinute:true}}):Promise.resolve(null)
  ]):["PRIVATE" as const,null] as const;
  const legalLocale=user.locale==="en"?"en" as const:"fr" as const;
  const legalState=section==="account"?await accountLegalState(user.id,legalLocale):null;
  const legalText=accountConsentStatement(legalLocale);
  const settingsUser={
    name:user.name,email:user.email,role:user.role,companyName:user.companyName,phone:user.phone,
    locale:user.locale,timezone:user.timezone,dateFormat:user.dateFormat,startPage:user.startPage,interfaceDensity:user.interfaceDensity,
    preferredModel:user.preferredModel,chatResponseStyle:user.chatResponseStyle,chatResponseLength:user.chatResponseLength,
    notifySupportEnabled:user.notifySupportEnabled,notifyUsageEnabled:user.notifyUsageEnabled,notifyBroadcastEnabled:user.notifyBroadcastEnabled,emailDigestFrequency:user.emailDigestFrequency,
    callSoundsEnabled:user.callSoundsEnabled,callNotificationsEnabled:user.callNotificationsEnabled,floatingCallAlertsEnabled:user.floatingCallAlertsEnabled,participantEventAlertsEnabled:user.participantEventAlertsEnabled,callAlertSoundEnabled:user.callAlertSoundEnabled,incomingCallBannerEnabled:user.incomingCallBannerEnabled,connectionIssueSoundsEnabled:user.connectionIssueSoundsEnabled,startMutedByDefault:user.startMutedByDefault,startCameraOffByDefault:user.startCameraOffByDefault,callSoundVolume:user.callSoundVolume,incomingCallRingtone:user.incomingCallRingtone,callAlertDisplayDuration:user.callAlertDisplayDuration
  };
  return <AppShell user={user}><ModuleWorkspace density="compact">
    <ModuleHeader compact title={copy.title} secondaryActions={<Button asChild variant="ghost"><Link href="/help/standard?guide=settings">{copy.guide}</Link></Button>}/>
    <ModuleContent density="compact">
      <div data-settings-2 className="grid min-w-0 gap-4 lg:grid-cols-[minmax(12rem,15rem)_minmax(0,1fr)]">
        <SettingsNavigation locale={user.locale} section={section} explicit={Boolean(selected)}/>
        <div data-settings-detail={section} className={(selected?"block":"hidden lg:block")+" min-w-0"}>
          <SettingsBack locale={user.locale}/>
          <ModuleSection presentation="inline" id={section==="security"?"account-security":section==="notifications"?"notification-preferences":undefined} density="compact" title={nav[section]} description={nav[`${section}Hint`]} className="!rounded-none !border-x-0 !bg-transparent">
            <SettingsPanel key={section} user={settingsUser} models={models} section={section}/>
            {legalState?<LegalTextsSettings state={legalState} locale={legalLocale} timezone={user.timezone} links={{terms:getPublicUrl(legalText.termsPath),privacy:getPublicUrl(legalText.privacyPath)}}/>:null}
            {section==="security"?<SecuritySettingsWorkspace locale={user.locale} timezone={user.timezone} initialIdleTimeoutMinutes={user.sessionIdleTimeoutMinutes} initialPushNotificationContentMode={pushNotificationContentMode}
              currentSession={(
                <BusinessList ariaLabel={copy.currentSession}>
                  <BusinessListItem title={copy.accountPreferences} description={user.email} status={<StatusBadge tone="success">{copy.activeSession}</StatusBadge>}/>
                  <BusinessListItem title={copy.activeSpace} description={`${formatEnumLabelForLocale(activeContext,user.locale)}${session?.activeOrganizationName?" · "+session.activeOrganizationName:""}`}/>
                  <BusinessListItem title={copy.authentication} description={sessionDate(session?.authTime,intlLocale,user.timezone,copy.unavailable)}/>
                  <BusinessListItem title={copy.lastRenewal} description={sessionDate(session?.issuedAt,intlLocale,user.timezone,copy.unavailable)}/>
                  <BusinessListItem title={copy.idleExpiration} description={sessionDate(session?.exp,intlLocale,user.timezone,copy.unavailable)}/>
                  <BusinessListItem title={copy.absoluteExpiration} description={sessionDate(session?.absoluteExp,intlLocale,user.timezone,copy.unavailable)} status={<StatusBadge tone="warning">{copy.newSignInAfter}</StatusBadge>}/>
                </BusinessList>
              )}/>:null}
            {section==="notifications"?<div className="min-w-0 space-y-4 border-t border-dtsc-border pt-4">
              <SessionAndPushSettings embedded view="notifications" initialIdleTimeoutMinutes={user.sessionIdleTimeoutMinutes} initialPushNotificationContentMode={pushNotificationContentMode}/>
              <section className="min-w-0 border-t border-dtsc-border pt-3"><h3 className="mb-2 text-sm font-semibold text-dtsc-ink">{notificationCopy.quietTitle}</h3><NotificationQuietHoursSettings initial={quietHours??quietHoursDisabled} locale={user.locale} timezone={user.timezone}/></section>
            </div>:null}
          </ModuleSection>
        </div>
      </div>
    </ModuleContent>
  </ModuleWorkspace></AppShell>
}
