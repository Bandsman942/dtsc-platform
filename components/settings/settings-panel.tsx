"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Monitor, Moon, Sun, Play, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PasswordInput } from "@/components/ui/password-input";
import { MeetingDevicePreview } from "@/components/enterprise/core-v2/meeting-device-preview";
import { fillExperienceTemplate, getExperienceCopy } from "@/lib/experience-i18n";
import { playCallSound, stopCallRingtone, type CallRingtone } from "@/components/calls/call-sounds";
import type { SettingsSection } from "@/lib/settings-navigation";

type SettingsUser = {
  name: string;
  email: string;
  role: string;
  companyName: string | null;
  phone: string | null;
  preferredModel?: string | null;
  notifySupportEnabled?: boolean;
  notifyUsageEnabled?: boolean;
  notifyBroadcastEnabled?: boolean;
  pushNotificationsEnabled?: boolean;
  interfaceDensity?: string | null;
  startPage?: string | null;
  locale?: string | null;
  timezone?: string | null;
  dateFormat?: string | null;
  callSoundsEnabled?: boolean;
  callNotificationsEnabled?: boolean;
  floatingCallAlertsEnabled?: boolean;
  participantEventAlertsEnabled?: boolean;
  callAlertSoundEnabled?: boolean;
  incomingCallBannerEnabled?: boolean;
  connectionIssueSoundsEnabled?: boolean;
  startMutedByDefault?: boolean;
  startCameraOffByDefault?: boolean;
  callSoundVolume?: number | null;
  incomingCallRingtone?: string | null;
  callAlertDisplayDuration?: number | null;
  preferredAudioInputId?: string | null;
  preferredVideoInputId?: string | null;
  preferredAudioOutputId?: string | null;
  emailDigestFrequency?: string | null;
  chatResponseStyle?: string | null;
  chatResponseLength?: string | null;
};


type Value = string | number | boolean;
type FieldSpec = { name:string; label:string; hint?:string; initial:Value; options?:Array<[Value,string]>; range?:boolean };
type PreferenceArea = Exclude<SettingsSection,"security"|"account">;
function Row({label,hint,children}:{label:string;hint?:string;children:ReactNode}){
  return <label className="grid min-w-0 gap-2 border-b border-dtsc-border py-3 sm:grid-cols-[minmax(0,1fr)_minmax(9rem,14rem)] sm:items-center sm:gap-4">
    <span className="min-w-0"><span className="block break-words text-sm font-semibold text-dtsc-ink">{label}</span>{hint?<span className="mt-1 block break-words text-xs text-dtsc-muted">{hint}</span>:null}</span>{children}
  </label>
}
function Fields({section,fields,locale}:{section:PreferenceArea;fields:FieldSpec[];locale:string}){
  const router=useRouter();
  const copy=getExperienceCopy(locale).settings.navigation;
  const [initial,setInitial]=useState<Record<string,Value>>(()=>Object.fromEntries(fields.map(f=>[f.name,f.initial])));
  const [values,setValues]=useState(initial);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const lock=useRef(false);
  const changes=Object.fromEntries(Object.entries(values).filter(([key,value])=>value!==initial[key]));
  const dirty=Object.keys(changes).length>0;
  useEffect(()=>()=>stopCallRingtone(),[]);
  async function save(e:React.FormEvent){
    e.preventDefault();if(lock.current||!dirty)return;lock.current=true;setBusy(true);setMessage("");
    try{
      const response=await fetch("/api/account/preferences?section="+section,{method:"PATCH",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify(changes)});
      const result=await response.json().catch(()=>null);
      if(!response.ok){setMessage(result?.message||(response.status===401||response.status===403||response.status===429?copy.blocked:copy.error));return;}
      setInitial(values);setMessage(copy.saved);router.refresh();
    }catch{setMessage(copy.error);}
    finally{lock.current=false;setBusy(false);}
  }
  return <form data-settings-form={section} onSubmit={save} aria-busy={busy}>
    <fieldset disabled={busy} className="min-w-0">
      {fields.map(field=><Row key={field.name} label={field.label} hint={field.hint}>
        {typeof field.initial==="boolean"?<input type="checkbox" role="switch" name={field.name} checked={Boolean(values[field.name])} className="size-6 justify-self-start accent-cyan-600 focus-visible:ring-2 focus-visible:ring-dtsc-focus sm:justify-self-end" onChange={e=>{setMessage("");setValues(v=>({...v,[field.name]:e.target.checked}));}}/>:field.range?<span className="flex min-w-0 items-center gap-3"><input type="range" name={field.name} min={0} max={100} value={Number(values[field.name])} className="min-w-0 flex-1 accent-cyan-600" onChange={e=>setValues(v=>({...v,[field.name]:Number(e.target.value)}))}/><output className="shrink-0 text-sm tabular-nums">{values[field.name]}%</output></span>:
          <select name={field.name} value={String(values[field.name])} className="min-h-11 w-full min-w-0 rounded-lg border border-dtsc-border bg-dtsc-surface px-3 text-sm text-dtsc-ink focus-visible:ring-2 focus-visible:ring-dtsc-focus" onChange={e=>{if(field.name==="incomingCallRingtone")stopCallRingtone();setMessage("");setValues(v=>({...v,[field.name]:typeof field.initial==="number"?Number(e.target.value):e.target.value}));}}>
            {field.options?.map(([value,label])=><option key={String(value)} value={String(value)}>{label}</option>)}
          </select>}
      </Row>)}
      {section==="calls"?<div data-responsive-actions className="flex flex-wrap gap-2 py-3">
        <Button type="button" variant="outline" onClick={()=>void playCallSound("incoming",Number(values.callSoundVolume),values.incomingCallRingtone as CallRingtone)}><Play className="size-4" aria-hidden="true"/>{copy.preview}</Button>
        <Button type="button" variant="ghost" onClick={stopCallRingtone}><Square className="size-4" aria-hidden="true"/>{copy.stop}</Button>
      </div>:null}
      <div data-responsive-actions className="sticky bottom-0 z-[1] flex min-w-0 flex-wrap items-center justify-end gap-2 border-t border-dtsc-border bg-dtsc-surface py-3">
        <span role="status" className="min-w-0 flex-1 break-words text-xs text-dtsc-muted">{message|| (dirty?copy.unsaved:"")}</span>
        <Button type="button" variant="ghost" disabled={!dirty} onClick={()=>{stopCallRingtone();setValues(initial);setMessage("");}}>{copy.discard}</Button>
        <Button type="submit" disabled={!dirty||busy}>{busy?copy.saving:copy.save}</Button>
      </div>
    </fieldset>
  </form>
}
function ThemeSettings({locale}:{locale:string}){
  const {theme,setTheme}=useTheme();
  const [mounted,setMounted]=useState(false);
  useEffect(()=>setMounted(true),[]);
  const t=getExperienceCopy(locale).settings;
  return <div className="border-b border-dtsc-border pb-4">
    <p className="mb-3 text-sm text-dtsc-muted">{t.navigation.themeScope}</p>
    <div className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-3">
      {([{key:"light",icon:Sun},{key:"dark",icon:Moon},{key:"system",icon:Monitor}] as const).map(({key,icon:Icon})=><button key={key} type="button" disabled={!mounted} aria-pressed={mounted&&theme===key} onClick={()=>setTheme(key)} className={"flex min-h-14 min-w-0 items-center gap-3 rounded-lg border p-3 text-sm focus-visible:ring-2 focus-visible:ring-dtsc-focus "+(mounted&&theme===key?"border-dtsc-blue bg-dtsc-soft text-dtsc-blue":"border-dtsc-border text-dtsc-ink")}><Icon className="size-5 shrink-0" aria-hidden="true"/>{t.panel[key]}</button>)}
    </div>
  </div>
}
function PasswordSettings({locale}:{locale:string}){
  const copy=getExperienceCopy(locale).settings.panel;
  const [busy,setBusy]=useState(false),[message,setMessage]=useState("");
  const lock=useRef(false);
  async function update(e:React.FormEvent<HTMLFormElement>){
    e.preventDefault();if(lock.current)return;lock.current=true;setBusy(true);setMessage("");
    const form=e.currentTarget;
    try{const response=await fetch("/api/account/password",{method:"PATCH",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify(Object.fromEntries(new FormData(form)))});setMessage(response.ok?copy.passwordUpdated:copy.passwordUpdateFailed);if(response.ok)form.reset();}
    catch{setMessage(copy.unstableConnection);}finally{lock.current=false;setBusy(false);}
  }
  return <form onSubmit={update} className="min-w-0 space-y-3 border-b border-dtsc-border py-3"><fieldset disabled={busy} className="min-w-0 space-y-3"><h3 className="text-sm font-semibold text-dtsc-ink">{copy.updatePassword}</h3><label className="block min-w-0 space-y-1 text-sm"><span>{copy.currentPassword}</span><PasswordInput name="currentPassword" autoComplete="current-password" required/></label><label className="block min-w-0 space-y-1 text-sm"><span>{copy.newPassword}</span><PasswordInput name="newPassword" autoComplete="new-password" required/></label><div data-responsive-actions className="flex flex-wrap items-center gap-3"><Button type="submit" disabled={busy}>{copy.updatePassword}</Button><span role="status" className="text-sm text-dtsc-muted">{message}</span></div></fieldset></form>
}
export function SettingsPanel({user,models,section}:{user:SettingsUser;models:{id:string;label:string}[];section:SettingsSection}){
  const locale=user.locale||"fr", t=getExperienceCopy(locale).settings, copy=t.panel;
  const field=(name:string,label:string,initial:Value,options?:Array<[Value,string]>,hint?:string):FieldSpec=>({name,label,initial,options,hint});
  const toggle=(name:string,label:string,initial:boolean,hint?:string)=>field(name,label,initial,undefined,hint);
  const startPages:Array<[Value,string]>=[["/dashboard",copy.dashboard],["/chat",copy.chatbot],["/billing",copy.subscription],["/company",copy.company],...(user.role!=="CLIENT"?[["/calendar",copy.internalCalendar] as [Value,string]]:[]),["/collaborators",copy.collaborators],["/activities",copy.dtscActivities],["/support",copy.support],["/notifications",copy.notifications],["/announcements",copy.announcements],["/profile",copy.profile],["/settings",copy.settings]];
  const timezone=user.timezone||"Africa/Kinshasa";
  const tzOptions:Array<[Value,string]>=["Africa/Kinshasa","Africa/Lubumbashi","Africa/Lagos","Africa/Johannesburg","Europe/Paris","UTC"].map(id=>[id,id.replaceAll("_"," ")]);
  if(!tzOptions.some(([id])=>id===timezone))tzOptions.unshift([timezone,timezone]);
  const defaultModel=user.preferredModel||"";
  const modelOptions:Array<[Value,string]>=[["",copy.defaultModel],...models.map(m=>[m.id,m.label] as [Value,string])];
  if(defaultModel&&!modelOptions.some(([id])=>id===defaultModel))modelOptions.push([defaultModel,t.navigation.unavailableModel]);
  const initialPage=startPages.some(([id])=>id===user.startPage)?user.startPage||"/dashboard":"/dashboard";
  const fields:Record<PreferenceArea,FieldSpec[]>={
    general:[field("locale",copy.language,locale,[["fr","Français"],["en","English"]]),field("timezone",copy.timezone,timezone,tzOptions),field("dateFormat",copy.dateFormat,user.dateFormat||"FR",[["FR","JJ/MM/AAAA"],["US","MM/DD/YYYY · 12h AM/PM"],["ISO","YYYY-MM-DD"],["LONG",copy.longDate]]),field("startPage",copy.pageAfterSignIn,initialPage,startPages)],
    appearance:[field("interfaceDensity",copy.interfaceDensity,user.interfaceDensity||"COMFORTABLE",[["COMFORTABLE",copy.comfortable],["COMPACT",copy.compact]])],
    notifications:[toggle("notifySupportEnabled",copy.supportTickets,user.notifySupportEnabled??true),toggle("notifyUsageEnabled",copy.aiUsageSummaries,user.notifyUsageEnabled??true),toggle("notifyBroadcastEnabled",copy.dtscBroadcasts,user.notifyBroadcastEnabled??true),field("emailDigestFrequency",copy.emailDigest,user.emailDigestFrequency||"WEEKLY",[["NEVER",copy.never],["DAILY",copy.daily],["WEEKLY",copy.weekly],["MONTHLY",copy.monthly]],t.navigation.digestHint)],
    ai:[field("preferredModel",copy.preferredModel,defaultModel,modelOptions),field("chatResponseStyle",copy.aiResponseStyle,user.chatResponseStyle||"PROFESSIONAL",[["PROFESSIONAL",copy.professional],["DIRECT",copy.direct],["DETAILED",copy.educational],["EXECUTIVE",copy.executive]]),field("chatResponseLength",copy.aiResponseLength,user.chatResponseLength||"BALANCED",[["SHORT",copy.short],["BALANCED",copy.balanced],["DETAILED",copy.detailed]])],
    calls:[
      toggle("callSoundsEnabled",copy.callSounds,user.callSoundsEnabled??true,copy.callSoundsDescription),
      toggle("callNotificationsEnabled",copy.callNotifications,user.callNotificationsEnabled??true,copy.callNotificationsDescription),
      toggle("floatingCallAlertsEnabled",copy.floatingCallAlerts,user.floatingCallAlertsEnabled??true,copy.floatingCallAlertsDescription),
      toggle("participantEventAlertsEnabled",copy.participantEvents,user.participantEventAlertsEnabled??true,copy.participantEventsDescription),
      toggle("callAlertSoundEnabled",copy.floatingAlertSound,user.callAlertSoundEnabled??true,copy.floatingAlertSoundDescription),
      toggle("incomingCallBannerEnabled",copy.incomingCallBanner,user.incomingCallBannerEnabled??true,copy.incomingCallBannerDescription),
      toggle("connectionIssueSoundsEnabled",copy.connectionIssueSound,user.connectionIssueSoundsEnabled??true,copy.connectionIssueSoundDescription),
      toggle("startMutedByDefault",copy.startMuted,user.startMutedByDefault??false,copy.startMutedDescription),
      toggle("startCameraOffByDefault",copy.startCameraOff,user.startCameraOffByDefault??true,copy.startCameraOffDescription),
      field("incomingCallRingtone",t.navigation.ringtone,user.incomingCallRingtone||"CLASSIC",[["CLASSIC",t.navigation.classic],["SOFT",t.navigation.soft],["DIGITAL",t.navigation.digital],["MELODIC",t.navigation.melodic]]),
      {...field("callSoundVolume",copy.soundVolume,user.callSoundVolume??45),range:true},
      field("callAlertDisplayDuration",copy.floatingAlertDuration,user.callAlertDisplayDuration||6000,[3500,6000,9000,12000].map(value=>[value,fillExperienceTemplate(copy.seconds,{value:value/1000})])),
    ]
  };
  return <div data-account-preferences-workspace data-responsive-scope data-workspace-density="compact" className="min-w-0">
    {section==="account"?<div className="space-y-3 py-2"><h3 className="text-sm font-semibold">{copy.professionalIdentity}</h3><p className="break-words text-sm font-semibold">{user.name}</p><p className="break-all text-sm text-dtsc-muted">{user.email}</p><p className="text-sm text-dtsc-muted">{copy.professionalIdentityDescription}</p><Button asChild variant="outline"><Link href="/profile?tab=about">{t.navigation.profileLink}</Link></Button></div>:section==="security"?<PasswordSettings locale={locale}/>:<>{section==="appearance"?<ThemeSettings locale={locale}/>:null}{section==="calls"?<h3 className="pb-2 text-sm font-semibold text-dtsc-ink">{copy.callSettings}</h3>:null}<Fields key={section} section={section} fields={fields[section]} locale={locale}/>{section==="calls"?<div className="min-w-0 border-t border-dtsc-border pt-4"><p className="mb-2 text-sm text-dtsc-muted">{t.navigation.devicePreviewHint}</p><MeetingDevicePreview videoMode locale={locale}/></div>:null}</>}
  </div>
}
