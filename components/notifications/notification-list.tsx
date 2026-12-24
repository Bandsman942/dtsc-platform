"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AtSign, Bell, CalendarDays, CheckCheck, CheckCircle2, CircleDot, ClipboardCheck, Headset, ListChecks, Megaphone, MoreHorizontal, Package, ShieldAlert, Star, StarOff, Archive, ArchiveRestore, Trash2, Users } from "lucide-react";
import { ActionMenu } from "@/components/ui/action-menu";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { EmptyState } from "@/components/workspace/empty-state";
import { toastError, toastSuccess } from "@/lib/client-toast";
import { fillExperienceTemplate, getExperienceCopy, getIntlLocale } from "@/lib/experience-i18n";
import { formatEnumLabelForLocale } from "@/lib/labels-i18n";
import { knownNotificationTypeLabel, notificationTypeLabel } from "@/lib/notification-labels";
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
  if(type.includes("SECURITY")||type.includes("CRITICAL")||type.includes("ERROR")||type.includes("BLOCKER"))return ShieldAlert;
  if(type.includes("CALENDAR")||type.includes("MEETING"))return CalendarDays;
  if(type.includes("MENTION"))return AtSign;
  if(type.includes("APPROVAL"))return ClipboardCheck;
  if(type.includes("TASK")||type.includes("REQUEST"))return ListChecks;
  if(type.includes("INVENTORY")||type.includes("PURCHASE"))return Package;
  if(type==="ANNOUNCEMENT"||type==="PUBLICATION"||type==="BROADCAST")return Megaphone;
  if(type.includes("INVITATION")||type.includes("RELATIONSHIP")||type.includes("IDENTITY")||type==="COLLABORATION")return Users;
  if(type==="SUPPORT")return Headset;
  return Bell;
}
export function NotificationList({notifications,locale,timezone,resultCount,today,yesterday,hasFilter,canClear,archiveView}:{notifications:NotificationItem[];locale:string;timezone:string;resultCount:number;today:string;yesterday:string;hasFilter:boolean;canClear:boolean;archiveView:boolean}) {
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
  const unreadIds=notifications.filter(n=>!n.readAt).map(n=>n.id);
  // Checkboxes appear on request. The focus follows: into the bar, then back to its button.
  const [selecting,setSelecting]=useState(false);
  const selectButton=useRef<HTMLButtonElement>(null);
  const selectAll=useRef<HTMLInputElement>(null);
  const wasSelecting=useRef(false);
  useEffect(()=>{
    if(wasSelecting.current===selecting)return;
    wasSelecting.current=selecting;
    (selecting?selectAll.current:selectButton.current)?.focus({preventScroll:true});
  },[selecting]);
  const partlyChecked=selectedIds.length>0&&!allChecked;
  useEffect(()=>{if(selectAll.current)selectAll.current.indeterminate=partlyChecked;},[partlyChecked,selecting]);
  const finishSelection=()=>{setSelecting(false);setChecked([]);};
  const toggle=(id:string)=>setChecked(current=>current.includes(id)?current.filter(value=>value!==id):[...current,id]);
  const lock=useRef(false);
  let formatter:Intl.DateTimeFormat;
  try{formatter=new Intl.DateTimeFormat(getIntlLocale(locale),{dateStyle:"medium",timeStyle:"short",timeZone:timezone});}
  catch{formatter=new Intl.DateTimeFormat(getIntlLocale(locale),{dateStyle:"medium",timeStyle:"short",timeZone:"UTC"});}
  const formatDate=(value:string)=>formatter.format(new Date(value));
  const clock = new Intl.DateTimeFormat(getIntlLocale(locale),{hour:"2-digit",minute:"2-digit",timeZone:formatter.resolvedOptions().timeZone});
  const formatClock=(value:string)=>clock.format(new Date(value));
  const formatType=(value:string)=>notificationTypeLabel(value,locale);
  const formatText=(value:string)=>value.replace(/\b[A-Z][A-Z0-9]+(?:_[A-Z0-9]+)+\b/g,code=>knownNotificationTypeLabel(code,locale)??formatEnumLabelForLocale(code,locale));
  const formatDay=(value:string)=>value===today?copy.today:value===yesterday?copy.yesterday:new Intl.DateTimeFormat(getIntlLocale(locale),{dateStyle:"long",timeZone:"UTC"}).format(new Date(value+"T00:00:00Z"));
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
    await mutate("/api/notifications","PATCH",()=>{finishSelection();setSelectedId(null);toastSuccess(copy.updated);router.refresh();},{ids,action});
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
  const days=notifications.reduce<Array<{day:string;items:NotificationItem[]}>>((groups,notification)=>{
    const last=groups.at(-1);
    if(last?.day===notification.localDay)last.items.push(notification);
    else groups.push({day:notification.localDay,items:[notification]});
    return groups;
  },[]);
  const rowClass="flex min-h-11 w-full min-w-0 items-start gap-3 rounded-control p-2 text-start";
  const content=(notification:NotificationItem)=>{
    const unread=!notification.readAt;const Icon=iconFor(notification.type);
    return <>
      <span className="relative mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full bg-dtsc-soft text-dtsc-muted"><Icon className="size-[1.125rem]" aria-hidden="true"/>{unread?<span data-notification-unread-dot aria-hidden="true" className="absolute right-0 top-0 size-2.5 rounded-full bg-dtsc-accent ring-2 ring-dtsc-page"/>:null}</span>
      <span className="min-w-0 flex-1">
        <span className="flex min-w-0 items-start gap-1.5"><span data-notification-title className={(unread?"font-semibold ":"font-medium ")+"min-w-0 line-clamp-2 break-words [overflow-wrap:anywhere] text-body text-dtsc-ink"}>{notification.title}</span>{unread?<span className="sr-only">{copy.new}</span>:null}{notification.favoriteAt?<Star className="mt-1 size-3.5 shrink-0 fill-current text-dtsc-accent xl:[@media(hover:hover)]:group-hover/row:invisible" role="img" aria-label={copy.categories.favorites}/>:null}</span>
        <span data-notification-preview className="mt-0.5 line-clamp-2 break-words [overflow-wrap:anywhere] text-meta text-dtsc-muted">{preview(notification.body)}</span>
        <span className="mt-0.5 flex min-w-0 items-baseline gap-x-1.5 text-caption text-dtsc-muted"><span data-notification-type className="min-w-0 truncate">{formatType(notification.type)}</span><span aria-hidden="true">·</span><time className="shrink-0 tabular-nums" dateTime={notification.createdAt}>{formatClock(notification.createdAt)}</time></span>
      </span>
    </>;
  };
  // Shown on hover or focus where a mouse is available. The dialog holds the same actions everywhere.
  const quickAction="hidden opacity-0 transition-opacity focus-visible:opacity-100 group-hover/row:opacity-100 group-focus-within/row:opacity-100 xl:[@media(hover:hover)]:inline-flex";
  return <div className="w-full min-w-0 max-w-full" aria-busy={busy} onKeyDown={event=>{if(event.key==="Escape"&&selecting&&!event.defaultPrevented&&!lock.current)finishSelection();}}>
    {selecting?<div data-notification-selection role="group" aria-label={copy.selectItem} className="sticky top-[var(--dtsc-app-header-height,0px)] z-20 mb-1 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 border-b border-dtsc-border bg-dtsc-page py-1">
      <label className="inline-flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-3 ps-2 text-meta text-dtsc-ink"><input ref={selectAll} type="checkbox" className="size-5 shrink-0 accent-dtsc-accent" aria-label={copy.selectPage} checked={allChecked} disabled={busy} onChange={()=>setChecked(allChecked?[]:visibleIds)}/><span role="status" className="tabular-nums">{fillExperienceTemplate(selectedIds.length>1?copy.selectedMany:copy.selectedOne,{count:selectedIds.length})}</span></label>
      <Button type="button" variant="ghost" disabled={busy} onClick={finishSelection}>{copy.finishSelection}</Button>
      <div className="flex w-full min-w-0 items-center gap-2 sm:w-auto">
        <Button type="button" variant="outline" className="flex-1 max-[359px]:[&_svg]:hidden sm:flex-none" disabled={busy||!selectedIds.length} onClick={()=>void batch("read",selectedIds)}><CheckCheck aria-hidden="true"/>{copy.markRead}</Button>
        <Button type="button" variant="outline" className="flex-1 max-[359px]:[&_svg]:hidden sm:flex-none" disabled={busy||!selectedIds.length} onClick={()=>void batch(archiveView?"restore":"archive",selectedIds)}>{archiveView?<ArchiveRestore aria-hidden="true"/>:<Archive aria-hidden="true"/>}{archiveView?copy.restore:copy.archive}</Button>
        <ActionMenu label={copy.moreActions} orientation="horizontal" disabled={busy||!selectedIds.length} items={[
          {key:"unread",label:copy.markUnread,icon:CircleDot,onSelect:()=>void batch("unread",selectedIds)},
          {key:"favorite",label:copy.favorite,icon:Star,onSelect:()=>void batch("favorite",selectedIds)},
          {key:"unfavorite",label:copy.unfavorite,icon:StarOff,onSelect:()=>void batch("unfavorite",selectedIds)},
        ]}/>
      </div>
    </div>:<div className="flex min-h-11 min-w-0 items-center gap-1">
      <p role="status" data-notification-result-count className="min-w-0 flex-1 text-meta tabular-nums text-dtsc-muted">{copy.results} : {new Intl.NumberFormat(getIntlLocale(locale)).format(resultCount)}</p>
      {notifications.length?<Button ref={selectButton} type="button" variant="ghost" disabled={busy} className="text-dtsc-blue" onClick={()=>setSelecting(true)}>{copy.selectItem}</Button>:null}
      <ActionMenu label={copy.moreActions} orientation="horizontal" disabled={busy} items={[
        {key:"page-read",label:copy.markPageRead,icon:CheckCheck,disabled:!unreadIds.length,onSelect:()=>void batch("read",unreadIds)},
        {key:"clear",label:copy.clear,icon:Trash2,destructive:true,separatorBefore:unreadIds.length>0,disabled:!canClear,onSelect:()=>setClearOpen(true)},
      ]}/>
    </div>}
    {busy?<p role="status" className="sr-only">{copy.busy}</p>:null}
    <div data-notification-feed className="space-y-3">
      {days.map(({day,items})=><section key={day} aria-label={formatDay(day)} className="min-w-0">
        <h3 className="px-2 pb-1 text-meta font-semibold text-dtsc-muted"><time dateTime={day}>{formatDay(day)}</time></h3>
        <div className="min-w-0 divide-y divide-dtsc-border border-y border-dtsc-border">
          {items.map(notification=>{
            const unread=!notification.readAt;
            return <article key={notification.id} data-notification-id={notification.id} data-unread={unread} className={"group/row relative min-w-0 py-1 "+(selecting?"":"grid grid-cols-[minmax(0,1fr)_auto] items-start gap-1")}>
              {selecting?<label className={rowClass+" cursor-pointer hover:bg-dtsc-soft has-[:checked]:bg-dtsc-selected has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-dtsc-focus"}>
                <input type="checkbox" aria-label={copy.selectItem+" : "+notification.title} className="mt-2.5 size-5 shrink-0 accent-dtsc-accent outline-none" disabled={busy} checked={selectedIds.includes(notification.id)} onChange={()=>toggle(notification.id)}/>{content(notification)}
              </label>:<>
                <button data-notification-primary type="button" disabled={busy} onClick={()=>void activateNotification(notification)} className={rowClass+" transition-colors hover:bg-dtsc-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus disabled:opacity-60"}>{content(notification)}<span className="sr-only">{copy.open}</span></button>
                <div data-notification-row-actions className="flex max-w-full shrink-0 flex-nowrap items-start gap-0.5">
                  <Button type="button" disabled={busy} variant="ghost" size="icon" className={quickAction} aria-pressed={Boolean(notification.favoriteAt)} aria-label={notification.favoriteAt?copy.unfavorite:copy.favorite} title={notification.favoriteAt?copy.unfavorite:copy.favorite} onClick={()=>void batch(notification.favoriteAt?"unfavorite":"favorite",[notification.id])}><Star className={"size-5 "+(notification.favoriteAt?"fill-current text-dtsc-accent":"")} aria-hidden="true"/></Button>
                  <Button type="button" disabled={busy} variant="ghost" size="icon" className={quickAction} aria-label={notification.archivedAt?copy.restore:copy.archive} title={notification.archivedAt?copy.restore:copy.archive} onClick={()=>void batch(notification.archivedAt?"restore":"archive",[notification.id])}>{notification.archivedAt?<ArchiveRestore className="size-5" aria-hidden="true"/>:<Archive className="size-5" aria-hidden="true"/>}</Button>
                  {unread?<Button type="button" disabled={busy} variant="ghost" size="icon" className={quickAction} aria-label={copy.markRead} title={copy.markRead} onClick={()=>void markRead(notification.id)}><CheckCircle2 className="size-5" aria-hidden="true"/></Button>:null}
                  <Button type="button" disabled={busy} variant="ghost" size="icon" className="dtsc-overflow-trigger h-11 w-11" aria-label={copy.details} title={copy.details} onClick={()=>setSelectedId(notification.id)}><MoreHorizontal className="size-5" aria-hidden="true"/></Button>
                </div>
              </>}
            </article>;
          })}
        </div>
      </section>)}
    </div>
    {!notifications.length?<EmptyState icon={Bell} title={hasFilter?copy.noResults:copy.empty} action={hasFilter?<Button type="button" variant="outline" onClick={()=>router.push("/notifications")}>{copy.reset}</Button>:undefined}/>:null}
    <Dialog mobileFullscreen open={Boolean(selected)} title={selected?.title||copy.notification} description={selected?formatType(selected.type)+" · "+formatDate(selected.createdAt):undefined} onClose={()=>{if(!lock.current)setSelectedId(null);}}
      footer={selected?<><Button type="button" variant="destructive" disabled={busy} onClick={()=>void deleteNotification()}>{copy.remove}</Button><Button type="button" disabled={busy} onClick={()=>void activateNotification(selected)}>{copy.open}</Button></>:null}>
      {selected?<div className="min-w-0 space-y-4"><p className="whitespace-pre-wrap break-words [overflow-wrap:anywhere] text-body text-dtsc-ink">{formatText(selected.body)}</p>
        <div data-notification-detail-actions className="grid min-w-0 gap-2 border-t border-dtsc-border pt-3 sm:grid-cols-2">
          <Button type="button" variant="outline" disabled={busy} aria-pressed={Boolean(selected.favoriteAt)} onClick={()=>void batch(selected.favoriteAt?"unfavorite":"favorite",[selected.id])}><Star className={"size-4 "+(selected.favoriteAt?"fill-current text-dtsc-accent":"")} aria-hidden="true"/>{selected.favoriteAt?copy.unfavorite:copy.favorite}</Button>
          <Button type="button" variant="outline" disabled={busy} onClick={()=>void batch(selected.archivedAt?"restore":"archive",[selected.id])}>{selected.archivedAt?<ArchiveRestore className="size-4" aria-hidden="true"/>:<Archive className="size-4" aria-hidden="true"/>}{selected.archivedAt?copy.restore:copy.archive}</Button>
          <Button type="button" variant="outline" disabled={busy} onClick={()=>void batch(selected.readAt?"unread":"read",[selected.id])}><CheckCircle2 className="size-4" aria-hidden="true"/>{selected.readAt?copy.markUnread:copy.markRead}</Button>
        </div></div>:null}
    </Dialog>
    <Dialog open={clearOpen} title={copy.clear} description={copy.clearConfirm} onClose={()=>{if(!lock.current)setClearOpen(false);}}
      footer={<><Button type="button" variant="outline" disabled={busy} onClick={()=>setClearOpen(false)}>{copy.cancel}</Button><Button type="button" variant="destructive" disabled={busy} onClick={()=>void clearNotifications()}>{copy.clear}</Button></>}><p className="sr-only">{copy.clearConfirm}</p></Dialog>
  </div>;
}
