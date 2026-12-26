import Link from "next/link";
import { ChevronLeft, ChevronRight, Search } from "lucide-react";
import type { Prisma } from "@prisma/client";
import { AppShell } from "@/components/layout/app-shell";
import { NotificationFilterPanel } from "@/components/notifications/notification-filter-panel";
import { NotificationList } from "@/components/notifications/notification-list";
import { ActionInbox } from "@/components/notifications/action-inbox";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ModuleContent, ModuleHeader, ModuleSection, ModuleWorkspace } from "@/components/workspace/module-workspace";
import { FilterChip, FilterRail, ViewSwitch } from "@/components/workspace/view-switch";
import { getSession, requireUser } from "@/lib/auth";
import { fillExperienceTemplate, getExperienceCopy, getIntlLocale } from "@/lib/experience-i18n";
import { getVisibleNotificationWhereForSession } from "@/lib/notification-access";
import { keptNotificationWhere, notificationRetentionActive } from "@/lib/notification-retention";
import { notificationFilterWhere, notificationHref, notificationQuickFilterIds, parseNotificationFilter } from "@/lib/notification-filters";
import { prisma } from "@/lib/prisma";
import { getAppSettings } from "@/lib/settings";
import { notificationDateRange, notificationLocalDate } from "@/lib/notification-date-range";

const pageSize = 30;

export default async function NotificationsPage({searchParams}: {
  searchParams?: Promise<{ page?: string; q?: string; filter?: string; view?: string; action?: string; actionPage?: string; from?: string; to?: string; deadline?: string; internalKind?: string; internalPage?: string }>;
}) {
  const user = await requireUser();
  const session = await getSession();
  const params = await searchParams;
  const copy = getExperienceCopy(user.locale).notificationCenter;
  const number = new Intl.NumberFormat(getIntlLocale(user.locale));
  const actionView=params?.view==="actions" && Boolean(session);
  const header=<ModuleHeader compact title={copy.title}
    secondaryActions={<div data-responsive-actions className="flex flex-wrap gap-2">
      <Button asChild variant="outline"><Link href="/settings?section=notifications">{copy.preferences}</Link></Button>
      <Button asChild variant="outline"><Link href="/help/standard?guide=notifications">{copy.guide}</Link></Button>
    </div>}/>;
  const viewSwitch=session?<ViewSwitch label={copy.eyebrow} items={[
    {href:"/notifications",label:copy.events,active:!actionView},
    {href:"/notifications?view=actions",label:copy.actions,active:actionView},
  ]}/>:null;
  if(actionView&&session)return <AppShell user={user}><ModuleWorkspace density="compact">
    {header}
    <ModuleContent density="compact">{viewSwitch}<ActionInbox session={session} locale={user.locale} timezone={user.timezone} search={params??{}}/></ModuleContent>
  </ModuleWorkspace></AppShell>;
  const requestedPage = Number(params?.page);
  const query = typeof params?.q === "string" ? params.q.trim().slice(0,120) : "";
  const filter = parseNotificationFilter(params?.filter);
  const range=notificationDateRange(params?.from,params?.to,user.timezone);
  const notificationWhere = session ? await getVisibleNotificationWhereForSession(session) : {userId:user.id,organizationId:null};
  const settings = await getAppSettings();
  const searchWhere: Prisma.NotificationWhereInput = query ? { OR: [
    { title: { contains: query, mode: "insensitive" } },
    { body: { contains: query, mode: "insensitive" } },
    { type: { contains: query, mode: "insensitive" } },
  ] } : {};
  const historyWhere: Prisma.NotificationWhereInput = { AND: [
    notificationWhere, keptNotificationWhere(settings.notificationRetentionDays), searchWhere,
    range.valid?{createdAt:range.where}:{id:{in:[]}},
  ] };
  const baseWhere: Prisma.NotificationWhereInput = { AND: [historyWhere, {archivedAt:null}] };
  const where: Prisma.NotificationWhereInput = { AND: [filter==="archives"?historyWhere:baseWhere, notificationFilterWhere(filter)] };
  const [totalCount, unreadCount, filteredCount] = await Promise.all([
    prisma.notification.count({where:baseWhere}),
    prisma.notification.count({where:{AND:[baseWhere,{readAt:null}]}}),
    prisma.notification.count({where}),
  ]);
  const pageCount = Math.max(1,Math.ceil(filteredCount/pageSize));
  const page = Number.isSafeInteger(requestedPage) && requestedPage>0 ? Math.min(requestedPage,pageCount) : 1;
  const notifications = await prisma.notification.findMany({
    where, orderBy:[{createdAt:"desc"},{id:"desc"}], skip: (page-1)*pageSize, take: pageSize,
    select:{id:true,title:true,body:true,type:true,targetUrl:true,readAt:true,archivedAt:true,favoriteAt:true,createdAt:true},
  });
  const current={query,from:range.from,to:range.to};
  const href=(nextFilter=filter,nextPage=1)=>notificationHref({...current,filter:nextFilter,page:nextPage});
  const quickFilter=notificationQuickFilterIds.some(id=>id===filter);
  const hasPeriod=Boolean(range.from||range.to||!range.valid);
  const hasFilter=Boolean(query||filter!=="all"||hasPeriod);
  const day=new Intl.DateTimeFormat(getIntlLocale(user.locale),{dateStyle:"medium",timeZone:"UTC"});
  const formatDay=(value:string)=>day.format(new Date(value+"T00:00:00Z"));
  const period=!hasPeriod?null:!range.valid?copy.filterPeriod
    :range.from&&range.from===range.to?formatDay(range.from)
    :range.from&&range.to?fillExperienceTemplate(copy.periodRange,{from:formatDay(range.from),to:formatDay(range.to)})
    :range.from?fillExperienceTemplate(copy.periodFrom,{from:formatDay(range.from)}):fillExperienceTemplate(copy.periodTo,{to:formatDay(range.to)});
  const removeLabel=(label:string)=>fillExperienceTemplate(copy.removeFilter,{label});
  const count:Partial<Record<typeof filter,number>>={all:totalCount,unread:unreadCount};
  const now=new Date();
  return <AppShell user={user}>
    <ModuleWorkspace density="compact">
      {header}
      <ModuleContent density="compact">
        <ModuleSection title={copy.feed} presentation="inline" hideHeading className="border-0 bg-transparent p-0 sm:p-0">
          <div className="flex min-w-0 flex-col gap-2 lg:flex-row lg:items-center">
            {viewSwitch}
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <form action="/notifications" method="get" role="search" className="relative min-w-0 flex-1">
                {filter!=="all"?<input type="hidden" name="filter" value={filter}/>:null}
                {range.from?<input type="hidden" name="from" value={range.from}/>:null}
                {range.to?<input type="hidden" name="to" value={range.to}/>:null}
                <Button type="submit" variant="ghost" size="icon" aria-label={copy.searchAction} className="absolute start-0 top-0 text-dtsc-muted hover:bg-transparent"><Search className="size-5" aria-hidden="true"/></Button>
                <Input name="q" enterKeyHint="search" aria-label={copy.searchLabel} defaultValue={query} maxLength={120} placeholder={copy.search} className="ps-11"/>
              </form>
              <NotificationFilterPanel key={href()} locale={user.locale} query={query} filter={filter} from={range.from} to={range.to} activeCount={(quickFilter?0:1)+(hasPeriod?1:0)}/>
            </div>
          </div>
          {!range.valid?<p role="alert" className="mt-2 text-meta text-dtsc-danger">{copy.invalidDateRange}</p>:null}
          <FilterRail label={copy.filters} className="mt-1">
            {!quickFilter?<FilterChip href={href("all")} removeLabel={removeLabel(copy.categories[filter])}>{copy.categories[filter]}</FilterChip>:null}
            {period?<FilterChip href={notificationHref({query,filter})} removeLabel={removeLabel(period)}>{period}</FilterChip>:null}
            {notificationQuickFilterIds.map(id=><FilterChip key={id} href={href(id)} active={filter===id}>{copy.categories[id]}{count[id]===undefined?"":" · "+number.format(count[id])}</FilterChip>)}
          </FilterRail>
          <NotificationList key={href(filter,page)} notifications={notifications.map(n=>({...n,createdAt:n.createdAt.toISOString(),localDay:notificationLocalDate(n.createdAt,user.timezone),readAt:n.readAt?.toISOString()??null,archivedAt:n.archivedAt?.toISOString()??null,favoriteAt:n.favoriteAt?.toISOString()??null}))}
            locale={user.locale} timezone={user.timezone} resultCount={filteredCount} today={notificationLocalDate(now,user.timezone)} yesterday={notificationLocalDate(new Date(now.getTime()-86400000),user.timezone)}
            hasFilter={hasFilter} canClear={totalCount>0||filter==="archives"&&filteredCount>0} archiveView={filter==="archives"}/>
          {pageCount>1?<nav aria-label={copy.pagination} className="mt-4 flex min-w-0 items-center justify-between gap-2">
            {page>1?<Button asChild variant="outline" size="icon"><Link href={href(filter,page-1)} aria-label={copy.previous}><ChevronLeft aria-hidden="true"/></Link></Button>:<span className="size-11" aria-hidden="true"/>}
            <p className="text-meta tabular-nums text-dtsc-muted">{fillExperienceTemplate(copy.range,{first:number.format((page-1)*pageSize+1),last:number.format(Math.min(page*pageSize,filteredCount)),total:number.format(filteredCount)})}</p>
            {page<pageCount?<Button asChild variant="outline" size="icon"><Link href={href(filter,page+1)} aria-label={copy.next}><ChevronRight aria-hidden="true"/></Link></Button>:<span className="size-11" aria-hidden="true"/>}
          </nav>:null}
          <p className="mt-4 text-center text-caption text-dtsc-muted">{fillExperienceTemplate(notificationRetentionActive()?copy.retentionNote:copy.retentionHidden,{days:number.format(settings.notificationRetentionDays)})}</p>
        </ModuleSection>
      </ModuleContent>
    </ModuleWorkspace>
  </AppShell>;
}
