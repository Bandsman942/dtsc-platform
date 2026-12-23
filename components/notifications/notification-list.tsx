"use client";

import { useRouter } from "next/navigation";
import { Fragment, useRef, useState } from "react";
import { Bell, CheckCircle2, ExternalLink, Info, Trash2, CalendarDays, Megaphone, Users, ShieldAlert, Headset, Star, Archive, ArchiveRestore, MoreHorizontal } from "lucide-react";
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
  const clock = new Intl.DateTimeFormat(getIntlLocale(locale),{hour:"2-digit",minute:"2-digit",timeZone:formatter.resolvedOptions().timeZone});
  const formatClock=(value:string)=>clock.format(new Date(value));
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
  return <div className="w-full min-w-0 max-w-full space-y-1" aria-busy={busy}>
    {notifications.length||canClear?<div className="min-w-0 border-b border-dtsc-border">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-2">
      {notifications.length?<label className="inline-flex min-h-11 min-w-0 items-center gap-2 text-xs sm:text-sm text-dtsc-ink"><input type="checkbox" className="h-5 w-5 shrink-0 accent-cyan-600" checked={allChecked} disabled={busy} onChange={()=>setChecked(allChecked?[]:visibleIds)}/>{copy.selectPage}</label>:null}
      {canClear?<Button type="button" variant="ghost" disabled={busy} className="ml-auto min-h-11 !px-2 text-xs sm:text-sm" onClick={()=>setClearOpen(true)}><Trash2 className="h-4 w-4" aria-hidden="true"/>{copy.clear}</Button>:null}
      </div>
      {selectedIds.length?<div data-responsive-actions className="flex min-w-0 flex-wrap items-center gap-2 pb-2"><span role="status" className="text-sm text-dtsc-muted">{selectedIds.length} {copy.selected}</span>
        <Button variant="outline" disabled={busy} onClick={()=>void batch("read",selectedIds)}>{copy.markRead}</Button>
        <Button variant="outline" disabled={busy} onClick={()=>void batch("unread",selectedIds)}>{copy.markUnread}</Button>
        <Button variant="outline" disabled={busy} onClick={()=>void batch(archiveView?"restore":"archive",selectedIds)}>{archiveView?copy.restore:copy.archive}</Button>
        <Button variant="outline" disabled={busy} onClick={()=>void batch("favorite",selectedIds)}>{copy.favorite}</Button>
        <Button variant="outline" disabled={busy} onClick={()=>void batch("unfavorite",selectedIds)}>{copy.unfavorite}</Button>
      </div>:null}
    </div>:null}
    {busy?<p role="status" className="text-sm text-dtsc-muted">{copy.busy}</p>:null}
    <div className="divide-y divide-dtsc-border" data-notification-feed>
      {notifications.map((notification,index)=>{
        const unread=!notification.readAt;const Icon=iconFor(notification.type);
        return <Fragment key={notification.id}>
          {index===0||notification.localDay!==notifications[index-1]?.localDay?<h3 className="bg-dtsc-page px-2 py-1.5 text-xs font-semibold text-dtsc-muted sm:py-2 sm:text-sm"><time dateTime={notification.localDay}>{new Intl.DateTimeFormat(getIntlLocale(locale),{dateStyle:"long",timeZone:"UTC"}).format(new Date(notification.localDay+"T00:00:00Z"))}</time></h3>:null}
          <article data-notification-id={notification.id} data-unread={unread} className={"grid min-w-0 grid-cols-[2.75rem_minmax(0,1fr)_2.75rem] items-start gap-1 py-2 xl:grid-cols-[2.75rem_minmax(0,1fr)_auto] xl:gap-2 "+(unread?"bg-dtsc-soft/30":"")}>
          <label className="flex h-11 w-11 shrink-0 items-center justify-center"><input type="checkbox" aria-label={copy.selectItem+" : "+notification.title} className="h-5 w-5 accent-cyan-600" disabled={busy} checked={selectedIds.includes(notification.id)} onChange={()=>toggle(notification.id)}/></label>
          <button data-notification-primary type="button" disabled={busy} onClick={()=>void activateNotification(notification)} className="group flex min-h-11 min-w-0 items-start gap-2 rounded-md py-1 text-start hover:bg-dtsc-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus disabled:opacity-60 xl:gap-3 xl:px-2">
            <span className="relative flex size-7 shrink-0 items-center justify-center rounded-lg bg-dtsc-soft text-dtsc-blue sm:size-9"><Icon className="size-4 sm:size-5" aria-hidden="true"/>{unread?<span aria-hidden="true" className="absolute -right-0.5 -top-0.5 size-2 rounded-full bg-dtsc-blue ring-2 ring-dtsc-page"/>:null}</span>
            <span className="min-w-0 flex-1">
              <span className="flex min-w-0 items-start gap-1"><strong data-notification-title className={(unread?"font-bold":"font-medium")+" min-w-0 flex-1 line-clamp-2 break-words [overflow-wrap:anywhere] text-sm leading-snug text-dtsc-ink xl:line-clamp-none"}>{notification.title}</strong>{unread?<span className="sr-only xl:not-sr-only xl:shrink-0 xl:text-xs xl:font-semibold xl:text-dtsc-blue">{copy.new}</span>:null}{notification.favoriteAt?<Star className="mt-0.5 size-3 shrink-0 fill-current text-dtsc-blue xl:hidden" aria-hidden="true"/>:null}</span>
              <span data-notification-preview className="mt-0.5 block line-clamp-2 break-words [overflow-wrap:anywhere] text-xs leading-4 text-dtsc-muted xl:mt-1 xl:text-sm xl:leading-5">{preview(notification.body)}</span>
              <span className="mt-1 flex min-w-0 items-baseline gap-x-1.5 text-xs leading-4 text-dtsc-muted xl:gap-x-2"><span className="min-w-0 truncate">{formatType(notification.type)}</span><span aria-hidden="true">·</span><time className="shrink-0" dateTime={notification.createdAt}><span className="xl:hidden">{formatClock(notification.createdAt)}</span><span className="hidden xl:inline">{formatDate(notification.createdAt)}</span></time></span>
              <span className="sr-only xl:not-sr-only xl:mt-1 xl:flex xl:items-center xl:gap-1 xl:text-xs xl:font-semibold xl:text-dtsc-blue">{copy.open}<ExternalLink className="size-3.5" aria-hidden="true"/></span>
            </span>
          </button>
          <div data-notification-row-actions className="flex max-w-full shrink-0 flex-nowrap items-start gap-0.5">
            <Button type="button" disabled={busy} variant="ghost" size="icon" className="!hidden h-11 w-11 xl:!inline-flex" aria-pressed={Boolean(notification.favoriteAt)} aria-label={notification.favoriteAt?copy.unfavorite:copy.favorite} title={notification.favoriteAt?copy.unfavorite:copy.favorite} onClick={()=>void batch(notification.favoriteAt?"unfavorite":"favorite",[notification.id])}><Star className={"h-5 w-5 "+(notification.favoriteAt?"fill-current text-dtsc-blue":"")} aria-hidden="true"/></Button>
            <Button type="button" disabled={busy} variant="ghost" size="icon" className="!hidden h-11 w-11 xl:!inline-flex" aria-label={notification.archivedAt?copy.restore:copy.archive} title={notification.archivedAt?copy.restore:copy.archive} onClick={()=>void batch(notification.archivedAt?"restore":"archive",[notification.id])}>{notification.archivedAt?<ArchiveRestore className="h-5 w-5" aria-hidden="true"/>:<Archive className="h-5 w-5" aria-hidden="true"/>}</Button>
            {unread?<Button type="button" disabled={busy} variant="ghost" size="icon" className="!hidden h-11 w-11 xl:!inline-flex" aria-label={copy.markRead} title={copy.markRead} onClick={()=>void markRead(notification.id)}><CheckCircle2 className="h-5 w-5" aria-hidden="true"/></Button>:null}
            <Button type="button" disabled={busy} variant="ghost" size="icon" className="dtsc-overflow-trigger h-11 w-11" aria-label={copy.details} title={copy.details} onClick={()=>setSelectedId(notification.id)}><MoreHorizontal className="size-5 xl:hidden" aria-hidden="true"/><Info className="hidden size-5 xl:block" aria-hidden="true"/></Button>
          </div>
        </article></Fragment>;
      })}
    </div>
    {!notifications.length?<p className="py-10 text-center text-sm text-dtsc-muted">{hasFilter?copy.noResults:copy.empty}</p>:null}
    <Dialog mobileFullscreen open={Boolean(selected)} title={selected?.title||copy.notification} description={selected?formatType(selected.type)+" · "+formatDate(selected.createdAt):undefined} onClose={()=>{if(!lock.current)setSelectedId(null);}}
      footer={selected?<><Button type="button" variant="destructive" disabled={busy} onClick={()=>void deleteNotification()}>{copy.remove}</Button><Button type="button" disabled={busy} onClick={()=>void activateNotification(selected)}>{copy.open}</Button></>:null}>
      {selected?<div className="min-w-0 space-y-4"><p className="whitespace-pre-wrap break-words [overflow-wrap:anywhere] text-sm leading-6 text-dtsc-muted">{formatText(selected.body)}</p>
        <div data-notification-detail-actions className="grid min-w-0 gap-2 border-t border-dtsc-border pt-3 sm:grid-cols-2">
          <Button type="button" variant="outline" disabled={busy} aria-pressed={Boolean(selected.favoriteAt)} onClick={()=>void batch(selected.favoriteAt?"unfavorite":"favorite",[selected.id])}><Star className={"size-4 "+(selected.favoriteAt?"fill-current text-dtsc-blue":"")} aria-hidden="true"/>{selected.favoriteAt?copy.unfavorite:copy.favorite}</Button>
          <Button type="button" variant="outline" disabled={busy} onClick={()=>void batch(selected.archivedAt?"restore":"archive",[selected.id])}>{selected.archivedAt?<ArchiveRestore className="size-4" aria-hidden="true"/>:<Archive className="size-4" aria-hidden="true"/>}{selected.archivedAt?copy.restore:copy.archive}</Button>
          <Button type="button" variant="outline" disabled={busy} onClick={()=>void batch(selected.readAt?"unread":"read",[selected.id])}><CheckCircle2 className="size-4" aria-hidden="true"/>{selected.readAt?copy.markUnread:copy.markRead}</Button>
        </div></div>:null}
    </Dialog>
    <Dialog open={clearOpen} title={copy.clear} description={copy.clearConfirm} onClose={()=>{if(!lock.current)setClearOpen(false);}}
      footer={<><Button type="button" variant="outline" disabled={busy} onClick={()=>setClearOpen(false)}>{copy.cancel}</Button><Button type="button" variant="destructive" disabled={busy} onClick={()=>void clearNotifications()}>{copy.clear}</Button></>}><p className="sr-only">{copy.clearConfirm}</p></Dialog>
  </div>;
}
