import Link from "next/link";
import { Button } from "@/components/ui/button";
import { InternalActionInbox } from "@/components/notifications/internal-action-inbox";
import { isDtscInternalSession } from "@/lib/organizations";
import { enterpriseApprovalTargetLabel } from "@/lib/enterprise/approval-targets";
import { ModuleSection } from "@/components/workspace/module-workspace";
import { StatusBadge } from "@/components/workspace/status-badge";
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
  const href=(kind?:WorkKind,page=1)=>"/notifications?"+new URLSearchParams({view:"actions",...(kind?{action:kind,actionPage:String(page)}:{}),...(deadline?{deadline}:{})});
  const deadlineHref=(value?:string)=>"/notifications?"+new URLSearchParams({view:"actions",...(value?{deadline:value}:{})});
  const number=new Intl.NumberFormat(getIntlLocale(locale));
  const items=work?.items.filter(item=>isWorkKind(item.kind))??[];
  return <ModuleSection title={copy.actions} presentation="inline" hideHeading className="border-0 bg-transparent p-0 sm:p-0">
    <p className="mb-4 text-sm text-dtsc-muted">{copy.actionsIntro}</p>
    <div data-notification-action-inbox className="min-w-0 space-y-6">
      {internal?<InternalActionInbox session={session} locale={locale} timezone={timezone} search={search}/>:<section aria-label={copy.work} className="min-w-0">
        <h2 className="flex flex-wrap items-center gap-2 text-lg font-semibold text-dtsc-ink">{copy.work}{work?<StatusBadge>{number.format(work.total)}</StatusBadge>:null}</h2>
        {org?<p className="mt-1 break-words text-sm text-dtsc-muted">{org.name} · {copy.actionScope}</p>:<p className="mt-2 text-sm text-dtsc-muted">{copy.accountOnly}</p>}
        {work===undefined?<p role="alert" className="mt-3 text-sm text-dtsc-muted">{copy.actionsUnavailable}</p>:null}
        {work?<><nav data-responsive-actions aria-label={copy.work} className="my-3 flex min-w-0 flex-wrap gap-2">
          <Button asChild variant={!work.selectedKind?"default":"outline"}><Link href={href()} prefetch={false} aria-current={!work.selectedKind?"page":undefined}>{copy.overview}</Link></Button>
          {work.kinds.filter(isWorkKind).filter(kind=>!deadline||kind!=="approval").map(kind=><Button key={kind} asChild variant={work.selectedKind===kind?"default":"outline"}><Link href={href(kind)} prefetch={false} aria-current={work.selectedKind===kind?"page":undefined}>{copy[kind]}</Link></Button>)}
        </nav>
        <nav aria-label={copy.due} data-responsive-actions className="mb-3 flex min-w-0 flex-wrap gap-2">
          {([["",copy.deadlineAll],["overdue",copy.overdue],["soon",copy.dueSoon]] as const).map(([value,label])=><Button key={value} asChild variant={(deadline??"")===value?"default":"outline"}><Link href={deadlineHref(value)} prefetch={false} aria-current={(deadline??"")===value?"page":undefined}>{label}</Link></Button>)}
        </nav>
        <div className="divide-y divide-dtsc-border">
          {items.map(item=>{if(!isWorkKind(item.kind))return null;return <article key={item.href} data-action-kind={item.kind} className="flex min-w-0 flex-wrap items-center gap-2 py-3">
            <div className="min-w-0 flex-1 basis-40">
              <p className="break-words [overflow-wrap:anywhere] font-semibold text-dtsc-ink">{item.title||(item.targetEntityType?enterpriseApprovalTargetLabel(item.targetEntityType,locale):copy[item.kind])}</p>
              <p className="mt-1 flex flex-wrap gap-2 text-sm text-dtsc-muted">{copy[item.kind]} · {item.dueAt?copy.due+" : "+date.format(new Date(item.dueAt)):copy.noDeadline}</p>
              {item.dueAt&&new Date(item.dueAt)<now?<StatusBadge tone="danger">{copy.overdue}</StatusBadge>:item.dueAt&&new Date(item.dueAt).getTime()<=now.getTime()+86400000?<StatusBadge tone="warning">{copy.dueSoon}</StatusBadge>:null}
              {item.priority==="CRITICAL"?<StatusBadge tone="danger">{copy.priorityCritical}</StatusBadge>:item.priority==="HIGH"?<StatusBadge tone="warning">{copy.priorityHigh}</StatusBadge>:null}
            </div>
            <Button asChild variant="outline" className="min-h-11"><Link href={item.href} prefetch={false}>{copy.openAction}</Link></Button>
          </article>;})}
        </div>
        {!items.length?<p className="py-4 text-sm text-dtsc-muted">{copy.actionsEmpty}</p>:null}
        <p className="mt-2 text-xs text-dtsc-muted">{fillExperienceTemplate(copy.actionCount,{shown:number.format(items.length),total:number.format(work.total)})}</p>
        {work.selectedKind&&isWorkKind(work.selectedKind)?<nav aria-label={copy.pagination} className="mt-2 flex flex-wrap gap-2">
          {work.page>1?<Button asChild variant="outline"><Link href={href(work.selectedKind,Math.min(work.page-1,work.pageCount))} prefetch={false}>{copy.previous}</Link></Button>:null}
          {work.page<work.pageCount?<Button asChild variant="outline"><Link href={href(work.selectedKind,work.page+1)} prefetch={false}>{copy.next}</Link></Button>:null}
        </nav>:null}</>:null}
      </section>}
      <section aria-label={copy.invitations} className="min-w-0 border-t border-dtsc-border pt-4">
        <h2 className="flex flex-wrap items-center gap-2 text-lg font-semibold text-dtsc-ink">{copy.personalActions}<StatusBadge>{number.format(invitationCount)}</StatusBadge></h2>
        <div className="divide-y divide-dtsc-border">{invitations.map(invitation=><article key={invitation.id} data-action-kind="invitation" className="flex min-w-0 flex-wrap items-center gap-2 py-3">
          <div className="min-w-0 flex-1 basis-40"><p className="break-words [overflow-wrap:anywhere] font-semibold text-dtsc-ink">{invitation.organization.name}</p><p className="text-sm text-dtsc-muted">{copy.invitation} · {date.format(invitation.createdAt)}</p></div>
          <Button asChild variant="outline"><Link href={"/enterprise-invitations?"+new URLSearchParams({organizationId:invitation.organizationId})} prefetch={false}>{copy.openAction}</Link></Button>
        </article>)}</div>
        {invitationCount>0?<Link className="mt-2 inline-flex min-h-11 items-center text-sm font-semibold text-dtsc-blue focus-visible:ring-2" href="/enterprise-invitations">{copy.more}</Link>:<p className="mt-3 text-sm text-dtsc-muted">{copy.empty}</p>}
      </section>
    </div>
  </ModuleSection>;
}
