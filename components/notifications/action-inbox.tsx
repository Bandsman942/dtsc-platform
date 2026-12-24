import Link from "next/link";
import { ChevronDown, ChevronLeft, ChevronRight, ListChecks } from "lucide-react";
import { ActionMenu } from "@/components/ui/action-menu";
import { Button } from "@/components/ui/button";
import { ActionRow } from "@/components/notifications/action-row";
import { InternalActionInbox } from "@/components/notifications/internal-action-inbox";
import { isDtscInternalSession } from "@/lib/organizations";
import { enterpriseApprovalTargetLabel } from "@/lib/enterprise/approval-targets";
import { ModuleSection } from "@/components/workspace/module-workspace";
import { EmptyState } from "@/components/workspace/empty-state";
import { StatusBadge } from "@/components/workspace/status-badge";
import { FilterChip, FilterRail } from "@/components/workspace/view-switch";
import { getDashboardActions, readDashboardActionPage, type DashboardActionKind } from "@/lib/dashboard/actions";
import { resolveDashboardContext } from "@/lib/dashboard/context";
import { getPendingEnterpriseInvitationCount, getPendingEnterpriseInvitationsForUser } from "@/lib/enterprise-invitations";
import { fillExperienceTemplate, getExperienceCopy, getIntlLocale } from "@/lib/experience-i18n";
import type { SessionPayload } from "@/lib/session";

const workKinds = ["task","request","approval"] as const;
type WorkKind = typeof workKinds[number];
const isWorkKind = (kind:DashboardActionKind):kind is WorkKind => workKinds.some(value=>value===kind);
export async function ActionInbox({session,locale,timezone,search}:{session:SessionPayload;locale:string;timezone:string;search:{action?:string;actionPage?:string;deadline?:string;internalKind?:string;internalPage?:string}}) {
  const copy=getExperienceCopy(locale).notificationCenter;
  const context=await resolveDashboardContext(session);
  const org=context?.client?context.membership?.organization:null;
  const internal=Boolean(context?.membership&&isDtscInternalSession(session));
  // Keep sector-specific review surfaces separate until their object-level
  // permissions have been qualified. Only the three audited common domains.
  const specialized=Boolean(org&&org.sectorCode!=="COMMERCE_RETAIL"&&org.sectorCode!=="HEALTH_CARE");
  const deadline=search.deadline==="overdue"||search.deadline==="soon"?search.deadline:undefined;
  const selection=readDashboardActionPage(deadline&&search.action==="approval"?{}:search);
  const now=new Date();
  const [invitationCount,invitations,work]=await Promise.all([
    getPendingEnterpriseInvitationCount(session.userId),
    getPendingEnterpriseInvitationsForUser(session.userId,{skip:0,take:12}),
    org?getDashboardActions(session,org.id,["TASKS_OPERATIONS","INTERNAL_REQUESTS","VALIDATIONS"],selection,now,timezone,{assignedWorkOnly:true,deadline,specializedApprovals:specialized}).catch(()=>undefined):null,
  ]);
  let date:Intl.DateTimeFormat;
  try {date=new Intl.DateTimeFormat(getIntlLocale(locale),{dateStyle:"medium",timeZone:timezone});}
  catch {date=new Intl.DateTimeFormat(getIntlLocale(locale),{dateStyle:"medium",timeZone:"UTC"});}
  // A deadline and a kind of work combine. Approvals have no deadline of their own.
  const selectedKind=selection.kind&&isWorkKind(selection.kind)?selection.kind:undefined;
  const address=(kind?:WorkKind,due?:string,page=1)=>"/notifications?"+new URLSearchParams({view:"actions",...(kind?{action:kind,...(page>1?{actionPage:String(page)}:{})}:{}),...(due&&kind!=="approval"?{deadline:due}:{})});
  const href=(kind?:WorkKind,page=1)=>address(kind,deadline,page);
  const deadlineHref=(value?:string)=>address(value&&selectedKind==="approval"?undefined:selectedKind,value);
  const deadlines=[[undefined,copy.deadlineAll],["overdue",copy.overdue],["soon",copy.dueSoon]] as const;
  const deadlineLabel=deadline==="overdue"?copy.overdue:deadline==="soon"?copy.dueSoon:copy.deadlineAll;
  const number=new Intl.NumberFormat(getIntlLocale(locale));
  const items=work?.items.filter(item=>isWorkKind(item.kind))??[];
  return <ModuleSection title={copy.actions} presentation="inline" hideHeading className="border-0 bg-transparent p-0 sm:p-0">
    <div data-notification-action-inbox className="min-w-0 space-y-6">
      {internal?<InternalActionInbox session={session} locale={locale} timezone={timezone} search={search}/>:<section aria-labelledby="notification-work" className="min-w-0">
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-2">
          <h2 id="notification-work" className="flex min-w-0 max-w-full items-center gap-2 text-heading text-dtsc-ink">{copy.work}{work?<StatusBadge>{number.format(work.total)}</StatusBadge>:null}</h2>
          {work?<ActionMenu label={copy.due+" : "+deadlineLabel} className="shrink-0" triggerClassName="border-transparent bg-transparent text-sm font-medium text-dtsc-blue"
            trigger={<>{deadline?deadlineLabel:copy.due}<ChevronDown className="size-4" aria-hidden="true"/></>}
            items={deadlines.map(([value,label])=>({key:value??"all",label,href:deadlineHref(value)}))}/>:null}
        </div>
        <p className="mt-0.5 break-words text-meta text-dtsc-muted">{org?copy.actionsIntro:copy.accountOnly}</p>
        {work===undefined?<p role="alert" className="mt-3 text-body text-dtsc-danger">{copy.actionsUnavailable}</p>:null}
        {work?<><FilterRail label={copy.actionKinds} className="my-2">
          <FilterChip href={href()} active={!work.selectedKind}>{copy.overview}</FilterChip>
          {work.kinds.filter(isWorkKind).filter(kind=>!deadline||kind!=="approval").map(kind=><FilterChip key={kind} href={href(kind)} active={work.selectedKind===kind}>{copy[kind]}</FilterChip>)}
        </FilterRail>
        {items.length?<div className="divide-y divide-dtsc-border border-y border-dtsc-border">
          {items.map(item=>{
            if(!isWorkKind(item.kind))return null;
            const due=item.dueAt?new Date(item.dueAt):null;
            return <ActionRow key={item.href} data-action-kind={item.kind} href={item.href}
              title={item.title||(item.targetEntityType?enterpriseApprovalTargetLabel(item.targetEntityType,locale):copy[item.kind])}
              meta={<>{copy[item.kind]} · {due?copy.due+" : "+date.format(due):copy.noDeadline}</>}
              badges={<>{due&&due<now?<StatusBadge tone="danger">{copy.overdue}</StatusBadge>:due&&due.getTime()<=now.getTime()+86400000?<StatusBadge tone="warning">{copy.dueSoon}</StatusBadge>:null}
                {item.priority==="CRITICAL"?<StatusBadge tone="danger">{copy.priorityCritical}</StatusBadge>:item.priority==="HIGH"?<StatusBadge tone="warning">{copy.priorityHigh}</StatusBadge>:null}</>}/>;
          })}
        </div>:<EmptyState compact icon={<ListChecks className="mx-auto size-6 text-dtsc-muted" aria-hidden="true"/>} title={deadline||work.selectedKind?copy.actionsEmptyFilter:copy.actionsEmpty}/>}
        {work.total>items.length||work.pageCount>1?<div className="mt-3 flex min-w-0 items-center justify-between gap-2">
          <p className="text-meta tabular-nums text-dtsc-muted">{fillExperienceTemplate(copy.actionCount,{shown:number.format(items.length),total:number.format(work.total)})}</p>
          {work.selectedKind&&isWorkKind(work.selectedKind)?<nav aria-label={copy.pagination} className="flex gap-2">
            {work.page>1?<Button asChild variant="outline" size="icon"><Link href={href(work.selectedKind,Math.min(work.page-1,work.pageCount))} prefetch={false} aria-label={copy.previous}><ChevronLeft aria-hidden="true"/></Link></Button>:null}
            {work.page<work.pageCount?<Button asChild variant="outline" size="icon"><Link href={href(work.selectedKind,work.page+1)} prefetch={false} aria-label={copy.next}><ChevronRight aria-hidden="true"/></Link></Button>:null}
          </nav>:null}
        </div>:null}</>:null}
      </section>}
      {invitationCount>0?<section aria-labelledby="notification-invitations" className="min-w-0">
        <h2 id="notification-invitations" className="mb-2 flex min-w-0 flex-wrap items-center gap-2 text-heading text-dtsc-ink">{copy.invitations}<StatusBadge>{number.format(invitationCount)}</StatusBadge></h2>
        <div className="divide-y divide-dtsc-border border-y border-dtsc-border">{invitations.map(invitation=><ActionRow key={invitation.id} data-action-kind="invitation"
          href={"/enterprise-invitations?"+new URLSearchParams({organizationId:invitation.organizationId})} title={invitation.organization.name} meta={<>{copy.invitation} · {date.format(invitation.createdAt)}</>}/>)}</div>
        {invitationCount>invitations.length?<Link className="mt-2 inline-flex min-h-11 items-center rounded-control text-sm font-medium text-dtsc-blue focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus" href="/enterprise-invitations">{copy.more}</Link>:null}
      </section>:null}
    </div>
  </ModuleSection>;
}
