import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { AppShell } from "@/components/layout/app-shell";
import { NotificationList } from "@/components/notifications/notification-list";
import { ActionInbox } from "@/components/notifications/action-inbox";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ModuleMetric, ModuleMetrics } from "@/components/workspace/module-metrics";
import { ModuleContent, ModuleHeader, ModuleSection, ModuleWorkspace } from "@/components/workspace/module-workspace";
import { getSession, requireUser } from "@/lib/auth";
import { fillExperienceTemplate, getExperienceCopy, getIntlLocale } from "@/lib/experience-i18n";
import { getVisibleNotificationWhereForSession } from "@/lib/notification-access";
import { notificationFilterIds, notificationFilterWhere, parseNotificationFilter } from "@/lib/notification-filters";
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
  const viewNav=<nav aria-label={copy.eyebrow} className="mb-3 flex min-w-0 flex-wrap gap-2">
    <Button asChild variant={actionView?"outline":"default"}><Link href="/notifications" aria-current={!actionView?"page":undefined} prefetch={false}>{copy.events}</Link></Button>
    {session?<Button asChild variant={actionView?"default":"outline"}><Link href="/notifications?view=actions" aria-current={actionView?"page":undefined} prefetch={false}>{copy.actions}</Link></Button>:null}
  </nav>;
  if(actionView&&session)return <AppShell user={user}><ModuleWorkspace>
    <ModuleHeader eyebrow={copy.eyebrow} title={copy.title} description={copy.description}/>
    <ModuleContent>{viewNav}<ActionInbox session={session} locale={user.locale} timezone={user.timezone} search={params??{}}/></ModuleContent>
  </ModuleWorkspace></AppShell>;
  const requestedPage = Number(params?.page);
  const query = typeof params?.q === "string" ? params.q.trim().slice(0,120) : "";
  const filter = parseNotificationFilter(params?.filter);
  const range=notificationDateRange(params?.from,params?.to,user.timezone);
  const notificationWhere = session ? await getVisibleNotificationWhereForSession(session) : {userId:user.id,organizationId:null};
  const settings = await getAppSettings();
  const retentionStart = new Date();
  retentionStart.setDate(retentionStart.getDate() - settings.notificationRetentionDays);
  const searchWhere: Prisma.NotificationWhereInput = query ? { OR: [
    { title: { contains: query, mode: "insensitive" } },
    { body: { contains: query, mode: "insensitive" } },
    { type: { contains: query, mode: "insensitive" } },
  ] } : {};
  const historyWhere: Prisma.NotificationWhereInput = { AND: [
    notificationWhere, {createdAt:{gte:retentionStart}}, searchWhere,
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
  const href = (nextFilter=filter,nextPage=1) => {
    const search=new URLSearchParams();
    if(nextFilter!=="all")search.set("filter",nextFilter);
    if(query)search.set("q",query);
    if(range.from)search.set("from",range.from);
    if(range.to)search.set("to",range.to);
    if(nextPage>1)search.set("page",String(nextPage));
    return "/notifications"+(search.size?"?"+search.toString():"");
  };
  return <AppShell user={user}>
    <ModuleWorkspace density="compact">
      <ModuleHeader compact title={copy.title} description={copy.description}
        secondaryActions={<div data-responsive-actions className="flex flex-wrap gap-2">
          <Button asChild variant="outline"><Link href="/settings?section=notifications">{copy.preferences}</Link></Button>
          <Button asChild variant="outline"><Link href="/help/standard?guide=notifications">{copy.guide}</Link></Button>
        </div>}/>
      <ModuleMetrics label={copy.summary}>
        <ModuleMetric label={copy.total} value={number.format(totalCount)} hint={copy.results}/>
        <ModuleMetric label={copy.unread} value={number.format(unreadCount)} hint={copy.results}/>
        <ModuleMetric label={copy.read} value={number.format(totalCount-unreadCount)} hint={copy.results}/>
        <ModuleMetric label={copy.retention} value={fillExperienceTemplate(copy.days,{days:settings.notificationRetentionDays})}/>
      </ModuleMetrics>
      <ModuleContent density="compact">
        {viewNav}
        <ModuleSection title={copy.feed} presentation="inline" hideHeading className="border-0 bg-transparent p-0 sm:p-0">
          <form action="/notifications" method="get" className="flex min-w-0 flex-wrap items-center gap-2">
            {filter!=="all"?<input type="hidden" name="filter" value={filter}/>:null}
            <Input name="q" aria-label={copy.searchLabel} defaultValue={query} maxLength={120} placeholder={copy.search} className="min-w-0 flex-1 basis-40"/>
            <Button type="submit">{copy.searchAction}</Button>
            {query||filter!=="all"||range.from||range.to||!range.valid?<Button asChild variant="outline"><Link href="/notifications">{copy.reset}</Link></Button>:null}
            <div className="flex w-full min-w-0 flex-wrap items-end gap-2">
              <label className="min-w-0 flex-1 basis-32 text-sm text-dtsc-muted"><span>{copy.dateFrom}</span><Input type="date" name="from" defaultValue={range.from} className="w-full min-w-0"/></label>
              <label className="min-w-0 flex-1 basis-32 text-sm text-dtsc-muted"><span>{copy.dateTo}</span><Input type="date" name="to" defaultValue={range.to} className="w-full min-w-0"/></label>
            </div>
          </form>
          {!range.valid?<p role="alert" className="mt-2 text-sm text-dtsc-muted">{copy.invalidDateRange}</p>:null}
          <nav aria-label={copy.filters} data-horizontal-rail className="mt-3 flex min-w-0 max-w-full touch-pan-x gap-2 overflow-x-auto overscroll-x-contain pb-2">
            {notificationFilterIds.map(id=><Link key={id} href={href(id)} prefetch={false} aria-current={filter===id?"page":undefined}
              className={"inline-flex min-h-11 shrink-0 items-center rounded-full border px-3 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus "+(filter===id?"border-dtsc-blue bg-dtsc-soft text-dtsc-blue":"border-dtsc-border text-dtsc-muted hover:bg-dtsc-soft")}>
              {copy.categories[id]}{id==="all"?" · "+number.format(totalCount):id==="unread"?" · "+number.format(unreadCount):id==="read"?" · "+number.format(totalCount-unreadCount):""}
            </Link>)}
          </nav>
          <p role="status" data-notification-result-count className="my-3 text-sm text-dtsc-muted">{copy.results} : {number.format(filteredCount)}</p>
          <NotificationList key={href(filter,page)} notifications={notifications.map(n=>({...n,createdAt:n.createdAt.toISOString(),localDay:notificationLocalDate(n.createdAt,user.timezone),readAt:n.readAt?.toISOString()??null,archivedAt:n.archivedAt?.toISOString()??null,favoriteAt:n.favoriteAt?.toISOString()??null}))}
            locale={user.locale} timezone={user.timezone} hasFilter={Boolean(query||filter!=="all"||range.from||range.to||!range.valid)} canClear={totalCount>0||filter==="archives"&&filteredCount>0} archiveView={filter==="archives"}/>
          <nav aria-label={copy.pagination} className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-dtsc-border pt-4">
            <Button asChild={page>1} disabled={page<=1} variant="outline">{page>1?<Link href={href(filter,page-1)}>{copy.previous}</Link>:<span>{copy.previous}</span>}</Button>
            <p className="text-sm text-dtsc-muted">{filteredCount?fillExperienceTemplate(copy.range,{first:number.format((page-1)*pageSize+1),last:number.format(Math.min(page*pageSize,filteredCount)),total:number.format(filteredCount)}):copy.noResults}</p>
            <Button asChild={page<pageCount} disabled={page>=pageCount} variant="outline">{page<pageCount?<Link href={href(filter,page+1)}>{copy.next}</Link>:<span>{copy.next}</span>}</Button>
          </nav>
        </ModuleSection>
      </ModuleContent>
    </ModuleWorkspace>
  </AppShell>;
}
