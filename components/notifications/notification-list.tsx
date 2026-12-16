"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Bell, CheckCircle2, ExternalLink, Info, Trash2, CalendarDays, Megaphone, Users, ShieldAlert, Headset } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { toastError, toastSuccess } from "@/lib/client-toast";
import { getExperienceCopy, getIntlLocale } from "@/lib/experience-i18n";
import { formatEnumLabelForLocale } from "@/lib/labels-i18n";
import { normalizeNotificationTarget } from "@/lib/notification-targets";

type NotificationItem = {id:string;title:string;body:string;type:string;targetUrl:string|null;readAt:string|null;createdAt:string};

function fallbackTarget(type:string) {
  if(type==="SUPPORT")return "/support";
  if(type==="ANNOUNCEMENT")return "/announcements";
  if(type==="ENTERPRISE_INVITATION"||type==="ORGANIZATION_INVITATION")return "/enterprise-invitations";
  if(type==="CALENDAR"||type.startsWith("CALENDAR_"))return "/calendar";
  if(type==="COLLAB_REQUEST"||type.startsWith("ACTIVITY_")||type.startsWith("LEGAL_")||type==="COO_MEETING")return "/activities";
  return "/notifications";
}
function targetFor(notification:NotificationItem) {
  return normalizeNotificationTarget(notification.targetUrl,fallbackTarget(notification.type));
}
function iconFor(type:string) {
  if(type.includes("SECURITY")||type.includes("CRITICAL")||type.includes("ERROR"))return ShieldAlert;
  if(type.includes("CALENDAR")||type.includes("MEETING"))return CalendarDays;
  if(type==="ANNOUNCEMENT"||type==="PUBLICATION"||type==="BROADCAST")return Megaphone;
  if(type.includes("INVITATION")||type==="COLLABORATION")return Users;
  if(type==="SUPPORT")return Headset;
  return Bell;
}
export function NotificationList({notifications,locale,timezone,hasFilter,canClear}:{notifications:NotificationItem[];locale:string;timezone:string;hasFilter:boolean;canClear:boolean}) {
  const router=useRouter();
  const copy=getExperienceCopy(locale).notificationCenter;
  const [selected,setSelected]=useState<NotificationItem|null>(null);
  const [clearOpen,setClearOpen]=useState(false);
  const [busy,setBusy]=useState(false);
  const lock=useRef(false);
  let formatter:Intl.DateTimeFormat;
  try{formatter=new Intl.DateTimeFormat(getIntlLocale(locale),{dateStyle:"medium",timeStyle:"short",timeZone:timezone});}
  catch{formatter=new Intl.DateTimeFormat(getIntlLocale(locale),{dateStyle:"medium",timeStyle:"short",timeZone:"UTC"});}
  const formatDate=(value:string)=>formatter.format(new Date(value));
  const formatType=(value:string)=>formatEnumLabelForLocale(value,locale);
  const formatText=(value:string)=>value.replace(/\b[A-Z][A-Z0-9]+(?:_[A-Z0-9]+)+\b/g,formatType);
  const preview=(value:string)=>{const text=formatText(value).replace(/\s+/g," ").trim();return text.length>190?text.slice(0,187)+"…":text;};
  async function mutate(path:string,method:"PATCH"|"DELETE",onSuccess:()=>void) {
    if(lock.current)return;
    lock.current=true;setBusy(true);
    try {
      const response=await fetch(path,{method,credentials:"same-origin"});
      if(!response.ok)throw Error("notification mutation refused");
      onSuccess();
    } catch {toastError(copy.error);}
    finally{lock.current=false;setBusy(false);}
  }
  async function markRead(id:string) {
    await mutate("/api/notifications/"+encodeURIComponent(id)+"/read","PATCH",()=>router.refresh());
  }
  async function activateNotification(notification:NotificationItem) {
    if(lock.current)return;
    if(notification.readAt){setSelected(null);router.push(targetFor(notification));return;}
    await mutate("/api/notifications/"+encodeURIComponent(notification.id)+"/read","PATCH",()=>{setSelected(null);router.push(targetFor(notification));router.refresh();});
  }
  async function deleteNotification() {
    if(!selected)return;
    await mutate("/api/notifications/"+encodeURIComponent(selected.id),"DELETE",()=>{setSelected(null);toastSuccess(copy.removeOk);router.refresh();});
  }
  async function clearNotifications() {
    await mutate("/api/notifications","DELETE",()=>{setClearOpen(false);setSelected(null);toastSuccess(copy.clearOk);router.refresh();});
  }
  return <div className="w-full min-w-0 max-w-full space-y-2" aria-busy={busy}>
    {canClear?<div data-responsive-actions className="flex flex-wrap justify-end"><Button type="button" variant="ghost" disabled={busy} onClick={()=>setClearOpen(true)}><Trash2 className="h-4 w-4" aria-hidden="true"/>{copy.clear}</Button></div>:null}
    {busy?<p role="status" className="text-sm text-dtsc-muted">{copy.busy}</p>:null}
    <div className="divide-y divide-dtsc-border" data-notification-feed>
      {notifications.map(notification=>{
        const unread=!notification.readAt;const Icon=iconFor(notification.type);
        return <article key={notification.id} data-notification-id={notification.id} data-unread={unread} className="flex min-w-0 items-start gap-2 py-3">
          <button type="button" disabled={busy} onClick={()=>void activateNotification(notification)} className="group flex min-w-0 flex-1 items-start gap-3 rounded-lg p-2 text-start hover:bg-dtsc-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 disabled:opacity-60">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-dtsc-soft text-dtsc-blue"><Icon className="h-5 w-5" aria-hidden="true"/></span>
            <span className="min-w-0 flex-1">
              <span className="flex min-w-0 flex-wrap items-baseline gap-2"><strong className={(unread?"font-bold":"font-medium")+" min-w-0 break-words [overflow-wrap:anywhere] text-dtsc-ink"}>{notification.title}</strong>{unread?<span className="text-xs font-semibold text-dtsc-blue">{copy.new}</span>:null}</span>
              <span className="mt-1 block break-words [overflow-wrap:anywhere] text-sm text-dtsc-muted">{preview(notification.body)}</span>
              <span className="mt-1 flex flex-wrap gap-x-2 text-xs text-dtsc-muted"><span>{formatType(notification.type)}</span><time dateTime={notification.createdAt}>{formatDate(notification.createdAt)}</time></span>
              <span className="mt-1 flex items-center gap-1 text-xs font-semibold text-dtsc-blue">{copy.open}<ExternalLink className="h-3.5 w-3.5" aria-hidden="true"/></span>
            </span>
          </button>
          <div data-responsive-actions className="flex shrink-0 flex-col gap-1 sm:flex-row">
            {unread?<Button type="button" disabled={busy} variant="ghost" size="icon" className="h-11 w-11" aria-label={copy.markRead} title={copy.markRead} onClick={()=>void markRead(notification.id)}><CheckCircle2 className="h-5 w-5" aria-hidden="true"/></Button>:null}
            <Button type="button" disabled={busy} variant="ghost" size="icon" className="h-11 w-11" aria-label={copy.details} title={copy.details} onClick={()=>setSelected(notification)}><Info className="h-5 w-5" aria-hidden="true"/></Button>
          </div>
        </article>;
      })}
    </div>
    {!notifications.length?<p className="py-10 text-center text-sm text-dtsc-muted">{hasFilter?copy.noResults:copy.empty}</p>:null}
    <Dialog mobileFullscreen open={Boolean(selected)} title={selected?.title||copy.notification} description={selected?formatType(selected.type)+" · "+formatDate(selected.createdAt):undefined} onClose={()=>{if(!lock.current)setSelected(null);}}
      footer={selected?<><Button type="button" variant="destructive" disabled={busy} onClick={()=>void deleteNotification()}>{copy.remove}</Button><Button type="button" disabled={busy} onClick={()=>void activateNotification(selected)}>{copy.open}</Button></>:null}>
      {selected?<p className="whitespace-pre-wrap break-words [overflow-wrap:anywhere] text-sm leading-7 text-dtsc-muted">{formatText(selected.body)}</p>:null}
    </Dialog>
    <Dialog open={clearOpen} title={copy.clear} description={copy.clearConfirm} onClose={()=>{if(!lock.current)setClearOpen(false);}}
      footer={<><Button type="button" variant="outline" disabled={busy} onClick={()=>setClearOpen(false)}>{copy.cancel}</Button><Button type="button" variant="destructive" disabled={busy} onClick={()=>void clearNotifications()}>{copy.clear}</Button></>}><p className="sr-only">{copy.clearConfirm}</p></Dialog>
  </div>;
}
