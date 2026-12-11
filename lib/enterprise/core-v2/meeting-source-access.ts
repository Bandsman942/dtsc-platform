import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { enterpriseMeetingVisibilityWhere } from "@/lib/enterprise/core-v2/access";
import { resolveEnterpriseModuleCapabilities } from "@/lib/enterprise/module-access";
import { EnterpriseCoreV2Error } from "@/lib/enterprise/core-v2/errors";

type Scope={organizationId:string;userId:string;meetingId:string};
async function visibleWhere(db:Prisma.TransactionClient,{organizationId,userId}:Omit<Scope,"meetingId">){
  const rights=await resolveEnterpriseModuleCapabilities({organizationId,userId,moduleCode:"MEETINGS",db});
  return rights.canRead?enterpriseMeetingVisibilityWhere({organizationId,userId,canSeeAll:rights.canApprove||rights.canManage}):null;
}
export async function canReadMeetingSource(scope:Scope,db:Prisma.TransactionClient=prisma){
  const where=await visibleWhere(db,scope);
  return Boolean(where&&await db.enterpriseMeeting.findFirst({where:{...where,id:scope.meetingId},select:{id:true}}));
}
// Existing unlinked approvals preserve their original mutation semantics.
export async function assertLinkedMeetingSourceAccess(db:Prisma.TransactionClient,scope:Scope){
  const meeting=await db.enterpriseMeeting.findFirst({where:{organizationId:scope.organizationId,id:scope.meetingId,archivedAt:null},select:{collaborationGroupId:true}});
  if(!meeting||(meeting.collaborationGroupId&&!await canReadMeetingSource(scope,db)))throw new EnterpriseCoreV2Error("La réunion source n’est pas accessible.",403,"MEETING_SOURCE_FORBIDDEN");
}
// Restrict polymorphic source references before pagination, count or aggregation.
export async function visibleMeetingSourceIds(organizationId:string,userId:string){
  const where=await visibleWhere(prisma,{organizationId,userId});
  if(!where)return [];
  const rows=await prisma.enterpriseMeeting.findMany({where,select:{id:true},orderBy:{id:"asc"},take:10001});
  if(rows.length>10000)throw new EnterpriseCoreV2Error("Le périmètre des réunions dépasse la limite de cette projection.",409,"MEETING_SOURCE_SCOPE_LIMIT");
  return rows.map(row=>row.id);
}
