import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { writeApiLog,writeAuditLog } from "@/lib/audit";
import { normalizeEnterpriseCoreV2Error } from "@/lib/enterprise/core-v2/errors";
import { meetingStudioReferenceSchema,meetingStudioPreviewSchema,operateMeetingStudioReferences } from "@/lib/enterprise/core-v2/meeting-studio-references";
import { getRateLimitKey,rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";

type Params={params:Promise<{organizationId:string;id:string}>};
const headers={"Cache-Control":"private, no-store"};
export async function handleMeetingStudio(req:Request,{params}:Params,write:boolean){
  const startedAt=Date.now();
  if(write&&!isSameOriginRequest(req))return NextResponse.json({error:"FORBIDDEN"},{status:403,headers});
  const session=await getSession();
  if(!session)return NextResponse.json({error:"UNAUTHENTICATED"},{status:401,headers});
  const limited=await rateLimit(getRateLimitKey(req,"meeting-studio:"+session.userId),120,60*60*1000);
  if(!limited.ok)return NextResponse.json({error:"RATE_LIMITED"},{status:429,headers});
  const query=new URL(req.url).searchParams;
  if(query.getAll("studio").length!==1||query.get("studio")!=="1"||query.has("export")||query.has("privateNote")||query.getAll("artifactVersionId").length>1||(write&&query.has("artifactVersionId")))return NextResponse.json({error:"INVALID_INPUT"},{status:400,headers});
  const {organizationId,id}=await params;
  const groupId=query.get("groupId");
  const parsed=write?meetingStudioReferenceSchema.safeParse(await req.json().catch(()=>null)):null;
  if(parsed&&!parsed.success)return NextResponse.json({error:"INVALID_INPUT"},{status:400,headers});
  const preview=query.has("artifactVersionId")?meetingStudioPreviewSchema.safeParse(query.get("artifactVersionId")):null;
  if(preview&&!preview.success)return NextResponse.json({error:"INVALID_INPUT"},{status:400,headers});
  try{
    const input=parsed?.data??(preview?.success?{action:"PREVIEW" as const,artifactVersionId:preview.data}:undefined);
    const result=await operateMeetingStudioReferences({organizationId,meetingId:id,session,groupId},input);
    if(write&&"changed" in result&&result.changed)await writeAuditLog({userId:session.userId,organizationId,action:"ENTERPRISE_MEETING_STUDIO_REFERENCE_"+parsed?.data?.action,entity:"EnterpriseMeeting",entityId:id,request:req,metadata:{organizationId}});
    await writeApiLog({request:req,startedAt,statusCode:200,userId:session.userId,metadata:{organizationId,domain:"meeting-studio-reference"}});
    return NextResponse.json(result,{headers});
  }catch(error){
    const normalized=normalizeEnterpriseCoreV2Error(error);
    return NextResponse.json({error:normalized.code},{status:normalized.status,headers});
  }
}
