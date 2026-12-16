"use client";

import { useRouter } from "next/navigation";
import { Fragment, useRef, useState } from "react";
import { Bell, CheckCircle2, ExternalLink, Info, Trash2, CalendarDays, Megaphone, Users, ShieldAlert, Headset, Star, Archive, ArchiveRestore } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { toastError, toastSuccess } from "@/lib/client-toast";
import { getExperienceCopy, getIntlLocale } from "@/lib/experience-i18n";
import { formatEnumLabelForLocale } from "@/lib/labels-i18n";
import { normalizeNotificationTarget } from "@/lib/notification-targets";
import { signalNotificationMutation } from "@/lib/client/notification-invalidation";

type NotificationItem = {id:string;title:string;body:string;type:string;targetUrl:string|null;readAt:string|null;archivedAt:string|null;favoriteAt:string|null;createdAt:string;localDay:string};
type BatchAction="read"|"unread"|"archive"|"restore"|"favorite"|"unfavorite";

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
export function NotificationList({notifications,locale,timezone,hasFilter,canClear,archiveView}:{notifications:NotificationItem[];locale:string;timezone:string;hasFilter:boolean;canClear:boolean;archiveView:boolean}) {
  const router=useRouter();
  const copy=getExperienceCopy(locale).notificationCenter;
  const [selectedId,setSelectedId]=useState<string|null>(null);
  // Never retain a notification body after the authorized server projection
  // has removed that item (archive, deletion, context revocation, or refresh).
  const selected=notifications.find(item=>item.id===selectedId)??null;
  const [clearOpen,setClearOpen]=useState(false);
  const [busy,setBusy]=useState(false);
  const [checked,setChecked]=useState<string[]>([]);
  const visibleIds=notifications.map(n=>n.id);
  const selectedIds=checked.filter(id=>visibleIds.includes(id));
  const allChecked=visibleIds.length>0&&selectedIds.length===visibleIds.length;
  const toggle=(id:string)=>setChecked(current=>current.includes(id)?current.filter(value=>value!==id):[...current,id]);
  const lock=useRef(false);
  let formatter:Intl.DateTimeFormat;
  try{formatter=new Intl.DateTimeFormat(getIntlLocale(locale),{dateStyle:"medium",timeStyle:"short",timeZone:timezone});}
  catch{formatter=new Intl.DateTimeFormat(getIntlLocale(locale),{dateStyle:"medium",timeStyle:"short",timeZone:"UTC"});}
  const formatDate=(value:string)=>formatter.format(new Date(value));
  const formatType=(value:string)=>value==="COLLABORATION_MENTION"?copy.categories.mentions:formatEnumLabelForLocale(value,locale);
  const formatText=(value:string)=>value.replace(/\b[A-Z][A-Z0-9]+(?:_[A-Z0-9]+)+\b/g,formatType);
  const preview=(value:string)=>{const text=formatText(value).replace(/\s+/g," ").trim();return text.length>190?text.slice(0,187)+"…":text;};
  async function mutate(path:string,method:"PATCH"|"DELETE",onSuccess:()=>void,data?:{ids:string[];action:BatchAction}) {
    if(lock.current)return;
    lock.current=true;setBusy(true);
    try {
      const response=await fetch(path,{method,credentials:"same-origin",...(data?{headers:{"Content-Type":"application/json"},body:JSON.stringify(data)}:{})});
      if(!response.ok)throw Error("notification mutation refused");
      signalNotificationMutation();
      onSuccess();
    } catch {toastError(copy.error);}
    finally{lock.current=false;setBusy(false);}
  }
  async function batch(action:BatchAction,ids:string[]) {
    if(!ids.length)return;
    await mutate("/api/notifications","PATCH",()=>{setChecked([]);setSelectedId(null);toastSuccess(copy.updated);router.refresh();},{ids,action});
  }
  async function markRead(id:string) {
    await mutate("/api/notifications/"+encodeURIComponent(id)+"/read","PATCH",()=>router.refresh());
  }
  async function activateNotification(notification:NotificationItem) {
    if(lock.current)return;
    if(notification.readAt){setSelectedId(null);router.push(targetFor(notification));return;}
    await mutate("/api/notifications/"+encodeURIComponent(notification.id)+"/read","PATCH",()=>{setSelectedId(null);router.push(targetFor(notification));router.refresh();});
  }
  async function deleteNotification() {
    if(!selected)return;
    await mutate("/api/notifications/"+encodeURIComponent(selected.id),"DELETE",()=>{setSelectedId(null);toastSuccess(copy.removeOk);router.refresh();});
  }
  async function clearNotifications() {
    await mutate("/api/notifications","DELETE",()=>{setClearOpen(false);setSelectedId(null);toastSuccess(copy.clearOk);router.refresh();});
  }
  return <div className="w-full min-w-0 max-w-full space-y-2" aria-busy={busy}>
    {canClear?<div data-responsive-actions className="flex flex-wrap justify-end"><Button type="button" variant="ghost" disabled={busy} onClick={()=>setClearOpen(true)}><Trash2 className="h-4 w-4" aria-hidden="true"/>{copy.clear}</Button></div>:null}
    {notifications.length?<div data-responsive-actions className="flex min-w-0 flex-wrap items-center gap-2 border-b border-dtsc-border py-2">
      <label className="inline-flex min-h-11 items-center gap-2 text-sm text-dtsc-ink"><input type="checkbox" className="h-5 w-5 accent-cyan-600" checked={allChecked} disabled={busy} onChange={()=>setChecked(allChecked?[]:visibleIds)}/>{copy.selectPage}</label>
      {selectedIds.length?<><span role="status" className="text-sm text-dtsc-muted">{selectedIds.length} {copy.selected}</span>
        <Button variant="outline" disabled={busy} onClick={()=>void batch("read",selectedIds)}>{copy.markRead}</Button>
        <Button variant="outline" disabled={busy} onClick={()=>void batch("unread",selectedIds)}>{copy.markUnread}</Button>
        <Button variant="outline" disabled={busy} onClick={()=>void batch(archiveView?"restore":"archive",selectedIds)}>{archiveView?copy.restore:copy.archive}</Button>
        <Button variant="outline" disabled={busy} onClick={()=>void batch("favorite",selectedIds)}>{copy.favorite}</Button>
        <Button variant="outline" disabled={busy} onClick={()=>void batch("unfavorite",selectedIds)}>{copy.unfavorite}</Button>
      </>:null}
    </div>:null}
    {busy?<p role="status" className="text-sm text-dtsc-muted">{copy.busy}</p>:null}
    <div className="divide-y divide-dtsc-border" data-notification-feed>
      {notifications.map((notification,index)=>{
        const unread=!notification.readAt;const Icon=iconFor(notification.type);
        return <Fragment key={notification.id}>
          {index===0||notification.localDay!==notifications[index-1]?.localDay?<h3 className="bg-dtsc-page px-2 py-3 text-sm font-semibold text-dtsc-muted"><time dateTime={notification.localDay}>{new Intl.DateTimeFormat(getIntlLocale(locale),{dateStyle:"long",timeZone:"UTC"}).format(new Date(notification.localDay+"T00:00:00Z"))}</time></h3>:null}
          <article data-notification-id={notification.id} data-unread={unread} className="flex min-w-0 flex-wrap items-start gap-2 py-3 sm:flex-nowrap">
          <label className="flex h-11 w-11 shrink-0 items-center justify-center"><input type="checkbox" aria-label={copy.selectItem+" : "+notification.title} className="h-5 w-5 accent-cyan-600" disabled={busy} checked={selectedIds.includes(notification.id)} onChange={()=>toggle(notification.id)}/></label>
          <button type="button" disabled={busy} onClick={()=>void activateNotification(notification)} className="group flex min-w-0 flex-1 basis-40 items-start gap-3 rounded-lg p-2 text-start hover:bg-dtsc-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 disabled:opacity-60">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-dtsc-soft text-dtsc-blue"><Icon className="h-5 w-5" aria-hidden="true"/></span>
            <span className="min-w-0 flex-1">
              <span className="flex min-w-0 flex-wrap items-baseline gap-2"><strong className={(unread?"font-bold":"font-medium")+" min-w-0 break-words [overflow-wrap:anywhere] text-dtsc-ink"}>{notification.title}</strong>{unread?<span className="text-xs font-semibold text-dtsc-blue">{copy.new}</span>:null}</span>
              <span className="mt-1 block break-words [overflow-wrap:anywhere] text-sm text-dtsc-muted">{preview(notification.body)}</span>
              <span className="mt-1 flex flex-wrap gap-x-2 text-xs text-dtsc-muted"><span>{formatType(notification.type)}</span><time dateTime={notification.createdAt}>{formatDate(notification.createdAt)}</time></span>
              <span className="mt-1 flex items-center gap-1 text-xs font-semibold text-dtsc-blue">{copy.open}<ExternalLink className="h-3.5 w-3.5" aria-hidden="true"/></span>
            </span>
          </button>
          <div data-responsive-actions className="ml-auto flex max-w-full shrink-0 flex-wrap gap-1">
            <Button type="button" disabled={busy} variant="ghost" size="icon" className="h-11 w-11" aria-pressed={Boolean(notification.favoriteAt)} aria-label={notification.favoriteAt?copy.unfavorite:copy.favorite} title={notification.favoriteAt?copy.unfavorite:copy.favorite} onClick={()=>void batch(notification.favoriteAt?"unfavorite":"favorite",[notification.id])}><Star className={"h-5 w-5 "+(notification.favoriteAt?"fill-current text-dtsc-blue":"")} aria-hidden="true"/></Button>
            <Button type="button" disabled={busy} variant="ghost" size="icon" className="h-11 w-11" aria-label={notification.archivedAt?copy.restore:copy.archive} title={notification.archivedAt?copy.restore:copy.archive} onClick={()=>void batch(notification.archivedAt?"restore":"archive",[notification.id])}>{notification.archivedAt?<ArchiveRestore className="h-5 w-5" aria-hidden="true"/>:<Archive className="h-5 w-5" aria-hidden="true"/>}</Button>
            {unread?<Button type="button" disabled={busy} variant="ghost" size="icon" className="h-11 w-11" aria-label={copy.markRead} title={copy.markRead} onClick={()=>void markRead(notification.id)}><CheckCircle2 className="h-5 w-5" aria-hidden="true"/></Button>:null}
            <Button type="button" disabled={busy} variant="ghost" size="icon" className="h-11 w-11" aria-label={copy.details} title={copy.details} onClick={()=>setSelectedId(notification.id)}><Info className="h-5 w-5" aria-hidden="true"/></Button>
          </div>
        </article></Fragment>;
      })}
    </div>
    {!notifications.length?<p className="py-10 text-center text-sm text-dtsc-muted">{hasFilter?copy.noResults:copy.empty}</p>:null}
    <Dialog mobileFullscreen open={Boolean(selected)} title={selected?.title||copy.notification} description={selected?formatType(selected.type)+" · "+formatDate(selected.createdAt):undefined} onClose={()=>{if(!lock.current)setSelectedId(null);}}
      footer={selected?<><Button type="button" variant="destructive" disabled={busy} onClick={()=>void deleteNotification()}>{copy.remove}</Button><Button type="button" disabled={busy} onClick={()=>void activateNotification(selected)}>{copy.open}</Button></>:null}>
      {selected?<p className="whitespace-pre-wrap break-words [overflow-wrap:anywhere] text-sm leading-7 text-dtsc-muted">{formatText(selected.body)}</p>:null}
    </Dialog>
    <Dialog open={clearOpen} title={copy.clear} description={copy.clearConfirm} onClose={()=>{if(!lock.current)setClearOpen(false);}}
      footer={<><Button type="button" variant="outline" disabled={busy} onClick={()=>setClearOpen(false)}>{copy.cancel}</Button><Button type="button" variant="destructive" disabled={busy} onClick={()=>void clearNotifications()}>{copy.clear}</Button></>}><p className="sr-only">{copy.clearConfirm}</p></Dialog>
  </div>;
}
