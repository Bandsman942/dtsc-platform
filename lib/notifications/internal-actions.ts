import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { DTSC_INTERNAL_ORGANIZATION_ID, isDtscInternalSession, requireActiveOrganizationMembership } from "@/lib/organizations";
import { notificationLocalDate } from "@/lib/notification-date-range";
import type { SessionPayload } from "@/lib/session";

const size=12;
// Only personally assigned/responsible records, not supervisor-wide reports.
// Planned date / request dueDate are civil dates, not precise timestamps.
export async function getInternalNotificationActions(session:SessionPayload, timezone:string, search:{internalKind?:string;internalPage?:string}){
  if(!isDtscInternalSession(session)||!await requireActiveOrganizationMembership(session,DTSC_INTERNAL_ORGANIZATION_ID))return null;
  const employee=await prisma.hrcfoEmployee.findFirst({where:{userId:session.userId,status:"ACTIVE"},select:{id:true}});
  if(!employee)return null;
  const kind=search.internalKind==="request"?"request":"task";
  const pageValue=Number(search.internalPage);
  const requested=Number.isSafeInteger(pageValue)&&pageValue>0?pageValue:1;
  const tasks:Prisma.CooTaskWhereInput={OR:[{assigneeEmployeeId:employee.id},{responsibleEmployeeId:employee.id}],status:{in:["TODO","IN_PROGRESS","BLOCKED","PENDING_VALIDATION"]},closedAt:null};
  const requests:Prisma.CollaboratorRequestWhereInput={targetEmployeeId:employee.id,status:{in:["SUBMITTED","IN_PROGRESS","WAITING_RESPONSE","ANSWERED"]}};
  const [taskCount,requestCount]=await Promise.all([prisma.cooTask.count({where:tasks}),prisma.collaboratorRequest.count({where:requests})]);
  const total=kind==="task"?taskCount:requestCount;
  const pageCount=Math.max(1,Math.ceil(total/size));
  const page=Math.min(requested,pageCount);
  const rows=kind==="task"?await prisma.cooTask.findMany({where:tasks,orderBy:[{plannedDate:{sort:"asc",nulls:"last"}},{id:"asc"}],skip:(page-1)*size,take:size,select:{id:true,title:true,priority:true,plannedDate:true,status:true}}):await prisma.collaboratorRequest.findMany({where:requests,orderBy:[{dueDate:{sort:"asc",nulls:"last"}},{id:"asc"}],skip:(page-1)*size,take:size,select:{id:true,title:true,priority:true,dueDate:true,status:true}});
  const today=notificationLocalDate(new Date(),timezone);
  const items=rows.map(row=>{
    const civilDate=("plannedDate" in row?row.plannedDate:row.dueDate)?.toISOString().slice(0,10)??null;
    return {id:row.id,title:row.title,priority:row.priority,civilDate,status:row.status,overdue:kind==="request"&&Boolean(civilDate&&civilDate<today),href:"/activities?"+new URLSearchParams({[kind]:row.id})};
  });
  return {kind,taskCount,requestCount,total,page,pageCount,items};
}
