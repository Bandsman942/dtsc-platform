import "server-only";
import {Prisma} from "@prisma/client";
import {NextResponse} from "next/server";
import {getSession} from "@/lib/auth";
import {prisma} from "@/lib/prisma";
import {getAppSettings} from "@/lib/settings";
import {getEnterpriseAiAccess} from "@/lib/enterprise-ai/access";
import {isSameOriginRequest} from "@/lib/request-security";
import {rateLimit,getRateLimitKey} from "@/lib/rate-limit";
import {readArtifactBody} from "@/lib/ai/assistant-artifact-body";
import {findAuthorizedArtifactSource} from "@/lib/ai/assistant-artifact-service";
import {actionApprovalInput} from "@/lib/ai/assistant-action-preview-contract";
import {enterpriseActionOutput,enterpriseActionInputs} from "@/lib/ai/tools/enterprise-action-contract";
import {prepareEnterpriseAction,executePreparedEnterpriseActionAtomically} from "@/lib/ai/tools/executors/enterprise-actions";
import {createAiToolConfirmation} from "@/lib/ai/tools/confirmation";
import {hashAiToolArguments} from "@/lib/ai/tools/security";
const reply=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{"Cache-Control":"private, no-store"}});
export async function handleEnterpriseActionApproval(req:Request){
 if(req.method!=="POST"||!isSameOriginRequest(req))return reply({error:"FORBIDDEN"},403);
 const session=await getSession();if(!session)return reply({error:"UNAUTHORIZED"},401);
 const organizationId=session.activeOrganizationId;
 if(session.activeContext!=="ORGANIZATION"||!organizationId)return reply({error:"FORBIDDEN"},403);
 if(!(await rateLimit(getRateLimitKey(req,"enterprise-action-approval:"+session.userId),30,3600000,{failureMode:"closed"})).ok)return reply({error:"RATE_LIMITED"},429);
 const body=await readArtifactBody(req,32768);if(!body.ok)return reply({error:"INVALID_INPUT"},body.status);
 const parsed=actionApprovalInput.safeParse(body.value);if(!parsed.success)return reply({error:"INVALID_INPUT"},400);
 const {messageId,toolCode,command,confirmationId}=parsed.data;
 const args=enterpriseActionInputs[toolCode].parse(parsed.data.arguments);
 const source=await findAuthorizedArtifactSource(prisma,session,"enterprise",messageId,organizationId);
 if(!source?.canEdit)return reply({error:"FORBIDDEN"},403);
 const conversationId=source.conversationId,turnId="artifact-action:"+messageId;
 const context={session,userId:session.userId,organizationId,conversationId,turnId,request:req,dataClassifications:["CONFIDENTIAL" as const]};
 const binding={userId:session.userId,organizationId,conversationId,turnId,toolCode,argumentsHash:hashAiToolArguments(args)};
 try{
  if(command==="cancel"){
    const cancelled=await prisma.aiToolConfirmation.updateMany({where:{id:confirmationId!,...binding,status:"PENDING"},data:{status:"CANCELLED",argumentsJson:Prisma.DbNull}});
    return cancelled.count===1?reply({cancelled:true}):reply({error:"CONFIRMATION_INVALID_OR_EXPIRED"},409);
  }
  const [access,settings,conversation]=await Promise.all([getEnterpriseAiAccess(session,organizationId,"chat"),getAppSettings(),prisma.enterpriseAiConversation.findFirst({where:{id:conversationId,userId:session.userId,organizationId,status:"ACTIVE",deletedAt:null,intelligenceProfileCode:null},select:{id:true}})]);
  if(!access?.canChat||!access.canUseActionDrafts||!settings.chatbotEnabled||settings.maintenanceMode||!conversation)return reply({error:"FORBIDDEN"},403);
  if(command==="prepare"){
    const preview=await prepareEnterpriseAction(toolCode,args,context);
    // A lost network response or reopened Studio must not create a second effect.
    const previous=await prisma.aiToolExecution.findFirst({where:{...binding,status:"SUCCESS",toolMode:"MUTATE"},select:{id:true,resultJson:true}});
    if(previous)return reply({ok:true,auditId:previous.id,result:enterpriseActionOutput.parse(previous.resultJson),replayed:true});
    const reusable=await prisma.aiToolConfirmation.findFirst({where:{...binding,status:"PENDING",expiresAt:{gt:new Date()}},orderBy:{createdAt:"desc"},select:{id:true,expiresAt:true}});
    if(reusable)return reply({preview,confirmationId:reusable.id,expiresAt:reusable.expiresAt.toISOString()});
    const pending=await createAiToolConfirmation({toolCode,args:preview.arguments,context});
    return reply({preview,confirmationId:pending.id,expiresAt:pending.expiresAt.toISOString()},201);
  }
  const receipt=await executePreparedEnterpriseActionAtomically(toolCode,args,context,confirmationId!,messageId);
  return reply({ok:true,...receipt});
 }catch(error){
  const reason=error instanceof Error?error.message:"";
  if(reason==="CONFIRMATION_INVALID_OR_EXPIRED"||reason==="ACTION_EXECUTION_ALREADY_RECORDED"||(error instanceof Prisma.PrismaClientKnownRequestError&&["P2002","P2034"].includes(error.code)))return reply({error:"ACTION_CONFLICT"},409);
  return reply({error:"ACTION_NOT_EXECUTED"},403);
 }
}
