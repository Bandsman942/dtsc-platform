import type { Prisma } from "@prisma/client";
import { enterpriseTaskVisibilityWhere,enterpriseRequestVisibilityWhere,enterpriseApprovalVisibilityWhere } from "@/lib/enterprise/core-v2/access";

type Scope = { organizationId: string; userId: string; meetingIds: string[]; access: { canRead: boolean; canSeeAll: boolean } };
// Caller supplies meeting IDs already authorized within its own read context.
// A meeting association must never grant access to the underlying task.
export async function loadVisibleMeetingFollowUps(db: Prisma.TransactionClient, { organizationId, userId, meetingIds, access }: Scope) {
  if (!access.canRead || !meetingIds.length) return { actions: [], truncated: false };
  const ids = [...new Set(meetingIds)].slice(0, 35);
  const links = await db.enterpriseMeetingAction.findMany({
    where: { organizationId, meetingId: { in: ids } },
    select: { id: true, meetingId: true, taskId: true, agendaItemId: true, createdAt: true },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 301,
  });
  if (!links.length) return { actions: [], truncated: false };
  const bounded = links.slice(0, 300);
  const tasks = await db.enterpriseTask.findMany({
    where: { ...enterpriseTaskVisibilityWhere({ organizationId, userId, canSeeAll: access.canSeeAll }), id: { in: [...new Set(bounded.map(link => link.taskId))] } },
    select: { id: true, title: true, status: true, priority: true, dueAt: true, completedAt: true },
  });
  const byId = new Map(tasks.map(task => [task.id, task]));
  const actions = bounded.flatMap(link => {
    const task = byId.get(link.taskId);
    return task ? [{ ...link, task: { title: task.title, status: task.status, priority: task.priority, dueAt: task.dueAt, completedAt: task.completedAt } }] : [];
  });
  // The cap includes inaccessible links; never claim the absence of all follow-ups.
  return { actions, truncated: links.length > 300 || meetingIds.length > 35 };
}

// Follow the canonical request source, not a second status or link table.
// Both the request and each approval require their independent module/row ACL.
export async function loadVisibleMeetingRequestFollowUps(db:Prisma.TransactionClient,scope:{organizationId:string;userId:string;meetingId:string;requestAccess:{canRead:boolean;canSeeAll:boolean};approvalAccess:{canRead:boolean;canSeeAll:boolean}}){
  const {organizationId,userId,meetingId,requestAccess,approvalAccess}=scope;
  if(!requestAccess.canRead)return null;
  const decisions=await db.enterpriseMeetingDecision.findMany({where:{organizationId,meetingId},select:{id:true},orderBy:[{decidedAt:"desc"},{id:"desc"}],take:101});
  const requests=decisions.length?await db.enterpriseRequest.findMany({where:{...enterpriseRequestVisibilityWhere({organizationId,userId,canSeeAll:requestAccess.canSeeAll}),sourceEntityType:"EnterpriseMeetingDecision",sourceEntityId:{in:decisions.slice(0,100).map(d=>d.id)}},select:{id:true,title:true,status:true,priority:true,dueAt:true},orderBy:[{updatedAt:"desc"},{id:"desc"}],take:101}):[];
  const rows=requests.slice(0,100);
  const approvals=approvalAccess.canRead&&rows.length?await db.enterpriseApproval.findMany({where:{...enterpriseApprovalVisibilityWhere({organizationId,userId,canSeeAll:approvalAccess.canSeeAll}),targetEntityType:"EnterpriseRequest",targetEntityId:{in:rows.map(row=>row.id)}},select:{id:true,targetEntityId:true,status:true,requestedAt:true,decidedAt:true},orderBy:[{requestedAt:"desc"},{id:"desc"}],take:201}):[];
  const byRequest=new Map<string,Array<{id:string;status:string;requestedAt:Date;decidedAt:Date|null}>>();
  for(const {targetEntityId,...approval} of approvals.slice(0,200)){const items=byRequest.get(targetEntityId)||[];items.push(approval);byRequest.set(targetEntityId,items);}
  return {rows:rows.map(row=>({...row,approvals:approvalAccess.canRead?byRequest.get(row.id)||[]:null})),truncated:decisions.length>100||requests.length>100,approvalsTruncated:approvals.length>200};
}
