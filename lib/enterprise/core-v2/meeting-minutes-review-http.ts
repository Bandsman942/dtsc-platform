import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { writeApiLog,writeAuditLog } from "@/lib/audit";
import { getEnterpriseCoreV2Access } from "@/lib/enterprise/core-v2/access";
import { normalizeEnterpriseCoreV2Error } from "@/lib/enterprise/core-v2/errors";
import { minutesReviewActionSchema,operateMinutesReview } from "@/lib/enterprise/core-v2/meeting-minutes-review-workflow";
import { assertGroupMemberForSession } from "@/lib/collaboration";
import { getRateLimitKey,rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";
import { prisma } from "@/lib/prisma";

type Params={params:Promise<{organizationId:string;id:string}>};
const headers={"Cache-Control":"private, no-store"};
const response=(error:string,status:number)=>NextResponse.json({error},{status,headers});
export async function handleMeetingMinutesReview(req:Request,{params}:Params,write:boolean){
  const startedAt=Date.now();
  const query=new URL(req.url).searchParams;
  if(query.getAll("minutesReview").length!==1||query.get("minutesReview")!=="1"||query.has("studio")||query.has("privateNote")||query.has("export")||query.getAll("groupId").length>1)return response("INVALID_INPUT",400);
  if(write&&!isSameOriginRequest(req))return response("FORBIDDEN",403);
  const session=await getSession();
  if(!session)return response("UNAUTHENTICATED",401);
  const {organizationId,id}=await params;
  if(!await getEnterpriseCoreV2Access({session,organizationId,moduleCode:"MEETINGS",action:"read"}))return response("NOT_FOUND",404);
  const limit=await rateLimit(getRateLimitKey(req,"meeting-minutes-review:"+session.userId),120,60*60*1000);
  if(!limit.ok)return response("RATE_LIMITED",429);
  const groupId=query.get("groupId");
  if(groupId){
    const [member,meeting]=await Promise.all([assertGroupMemberForSession(groupId,session),prisma.enterpriseMeeting.findFirst({where:{organizationId,id,collaborationGroupId:groupId,archivedAt:null},select:{id:true}})]);
    if(!member||member.leftAt||member.group.organizationId!==organizationId||member.group.contextType!=="ORGANIZATION"||member.group.archived||member.group.archivedAt||member.group.closedAt||!meeting)return response("NOT_FOUND",404);
  }
  const parsed=write?minutesReviewActionSchema.safeParse(await req.json().catch(()=>null)):null;
  if(parsed&&!parsed.success)return response("INVALID_INPUT",400);
  try{
    const result=await operateMinutesReview({organizationId,meetingId:id,userId:session.userId},parsed?.data);
    if(parsed?.data)await writeAuditLog({userId:session.userId,action:"ENTERPRISE_MEETING_MINUTES_REVIEW_"+parsed.data.action,entity:"EnterpriseMeeting",entityId:id,request:req,metadata:{organizationId,versionId:parsed.data.versionId}});
    await writeApiLog({request:req,statusCode:200,userId:session.userId,startedAt,metadata:{organizationId,domain:"meeting-minutes-review"}});
    return NextResponse.json(result,{headers});
  }catch(error){const known=normalizeEnterpriseCoreV2Error(error);return response(known.code,known.status);}
}
