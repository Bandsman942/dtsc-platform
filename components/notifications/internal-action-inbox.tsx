import Link from "next/link";
import { ChevronLeft, ChevronRight, ListChecks } from "lucide-react";
import { ActionRow } from "@/components/notifications/action-row";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/workspace/empty-state";
import { FilterChip, FilterRail } from "@/components/workspace/view-switch";
import { StatusBadge } from "@/components/workspace/status-badge";
import { getInternalNotificationActions } from "@/lib/notifications/internal-actions";
import { fillExperienceTemplate,getExperienceCopy,getIntlLocale } from "@/lib/experience-i18n";
import { formatEnumLabelForLocale } from "@/lib/labels-i18n";
import type { SessionPayload } from "@/lib/session";

export async function InternalActionInbox({session,locale,timezone,search}:{session:SessionPayload;locale:string;timezone:string;search:{internalKind?:string;internalPage?:string}}){
  const copy=getExperienceCopy(locale).notificationCenter;
  const work=await getInternalNotificationActions(session,timezone,search).catch(()=>undefined);
  const href=(kind:string,page=1)=>"/notifications?"+new URLSearchParams({view:"actions",internalKind:kind,internalPage:String(page)});
  const date=new Intl.DateTimeFormat(getIntlLocale(locale),{dateStyle:"medium",timeZone:"UTC"});
  const number=new Intl.NumberFormat(getIntlLocale(locale));
  const empty=<EmptyState compact icon={<ListChecks className="mx-auto size-6 text-dtsc-muted" aria-hidden="true"/>} title={copy.actionsEmpty}/>;
  return <section aria-labelledby="notification-internal-work" className="min-w-0">
    <h2 id="notification-internal-work" className="text-heading text-dtsc-ink">{copy.internalWork}</h2>
    <p className="mt-0.5 text-meta text-dtsc-muted">{copy.internalScope}</p>
    {work===undefined?<p role="alert" className="mt-3 text-body text-dtsc-danger">{copy.actionsUnavailable}</p>:work===null?<div className="mt-3">{empty}</div>:<>
      <FilterRail label={copy.actionKinds} className="my-2">
        {(["task","request"] as const).map(kind=><FilterChip key={kind} href={href(kind)} active={work.kind===kind}>{copy[kind]} · {number.format(kind==="task"?work.taskCount:work.requestCount)}</FilterChip>)}
      </FilterRail>
      {work.items.length?<div className="divide-y divide-dtsc-border border-y border-dtsc-border">{work.items.map(item=><ActionRow key={item.id} data-internal-action-kind={work.kind} href={item.href} title={item.title}
        meta={<>{formatEnumLabelForLocale(item.status,locale)}{item.civilDate?" · "+(work.kind==="task"?copy.plannedDate:copy.due)+" : "+date.format(new Date(item.civilDate+"T00:00:00Z")):""}</>}
        badges={<>{item.overdue?<StatusBadge tone="danger">{copy.overdue}</StatusBadge>:null}
          {item.priority==="CRITICAL"?<StatusBadge tone="danger">{copy.priorityCritical}</StatusBadge>:item.priority==="HIGH"?<StatusBadge tone="warning">{copy.priorityHigh}</StatusBadge>:null}</>}/>)}</div>:empty}
      {work.pageCount>1?<div className="mt-3 flex min-w-0 items-center justify-between gap-2">
        <p className="text-meta tabular-nums text-dtsc-muted">{fillExperienceTemplate(copy.actionCount,{shown:number.format(work.items.length),total:number.format(work.total)})}</p>
        <nav aria-label={copy.pagination} className="flex gap-2">
          {work.page>1?<Button asChild variant="outline" size="icon"><Link href={href(work.kind,work.page-1)} prefetch={false} aria-label={copy.previous}><ChevronLeft aria-hidden="true"/></Link></Button>:null}
          {work.page<work.pageCount?<Button asChild variant="outline" size="icon"><Link href={href(work.kind,work.page+1)} prefetch={false} aria-label={copy.next}><ChevronRight aria-hidden="true"/></Link></Button>:null}
        </nav>
      </div>:null}
    </>}
  </section>;
}
