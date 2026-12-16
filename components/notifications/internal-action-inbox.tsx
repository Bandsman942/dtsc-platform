import Link from "next/link";
import { Button } from "@/components/ui/button";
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
  return <section aria-label={copy.internalWork} className="min-w-0">
    <h2 className="text-lg font-semibold text-dtsc-ink">{copy.internalWork}</h2>
    <p className="mt-1 text-sm text-dtsc-muted">{copy.internalScope}</p>
    {work===undefined?<p role="alert">{copy.actionsUnavailable}</p>:work===null?<p className="mt-3 text-sm text-dtsc-muted">{copy.actionsEmpty}</p>:<>
      <nav aria-label={copy.internalWork} data-responsive-actions className="my-3 flex flex-wrap gap-2">
        {(["task","request"] as const).map(kind=><Button key={kind} asChild variant={work.kind===kind?"default":"outline"}><Link href={href(kind)} prefetch={false} aria-current={work.kind===kind?"page":undefined}>{copy[kind]} · {number.format(kind==="task"?work.taskCount:work.requestCount)}</Link></Button>)}
      </nav>
      <div className="divide-y divide-dtsc-border">{work.items.map(item=><article key={item.id} data-internal-action-kind={work.kind} className="flex min-w-0 flex-wrap items-center gap-2 py-3">
        <div className="min-w-0 flex-1 basis-40">
          <p className="break-words [overflow-wrap:anywhere] font-semibold text-dtsc-ink">{item.title}</p>
          <p className="mt-1 text-sm text-dtsc-muted">{formatEnumLabelForLocale(item.status,locale)}{item.civilDate?" · "+(work.kind==="task"?copy.plannedDate:copy.due)+" : "+date.format(new Date(item.civilDate+"T00:00:00Z")):""}</p>
          {item.overdue?<StatusBadge tone="danger">{copy.overdue}</StatusBadge>:null}
          {item.priority==="CRITICAL"?<StatusBadge tone="danger">{copy.priorityCritical}</StatusBadge>:item.priority==="HIGH"?<StatusBadge tone="warning">{copy.priorityHigh}</StatusBadge>:null}
        </div>
        <Button asChild variant="outline"><Link href={item.href} prefetch={false}>{copy.openAction}</Link></Button>
      </article>)}</div>
      {!work.items.length?<p className="py-4 text-sm text-dtsc-muted">{copy.actionsEmpty}</p>:null}
      <p className="text-xs text-dtsc-muted">{fillExperienceTemplate(copy.actionCount,{shown:number.format(work.items.length),total:number.format(work.total)})}</p>
      <nav aria-label={copy.pagination} className="mt-2 flex flex-wrap gap-2">
        {work.page>1?<Button asChild variant="outline"><Link href={href(work.kind,work.page-1)} prefetch={false}>{copy.previous}</Link></Button>:null}
        {work.page<work.pageCount?<Button asChild variant="outline"><Link href={href(work.kind,work.page+1)} prefetch={false}>{copy.next}</Link></Button>:null}
      </nav>
    </>}
  </section>;
}
