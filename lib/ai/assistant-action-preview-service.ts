import "server-only";
import {NextResponse} from "next/server";
import {getSession} from "@/lib/auth";
import {prisma} from "@/lib/prisma";
import {getAppSettings} from "@/lib/settings";
import {getEnterpriseAiAccess} from "@/lib/enterprise-ai/access";
import {isSameOriginRequest} from "@/lib/request-security";
import {rateLimit,getRateLimitKey} from "@/lib/rate-limit";
import {readArtifactBody} from "@/lib/ai/assistant-artifact-body";
import {findAuthorizedArtifactSource} from "@/lib/ai/assistant-artifact-service";
import {actionPreviewInput} from "@/lib/ai/assistant-action-preview-contract";
import {prepareEnterpriseAction} from "@/lib/ai/tools/executors/enterprise-actions";
const reply=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{"Cache-Control":"private, no-store"}});
/** Preview only. No confirmation, business write, external dispatch or agent execution. */
export async function handleEnterpriseActionPreview(req:Request){
 if(req.method!=="POST"||!isSameOriginRequest(req))return reply({error:"FORBIDDEN"},403);
 const session=await getSession();
 if(!session)return reply({error:"UNAUTHORIZED"},401);
 const organizationId=session.activeOrganizationId;
 if(session.activeContext!=="ORGANIZATION"||!organizationId)return reply({error:"FORBIDDEN"},403);
 if(!(await rateLimit(getRateLimitKey(req,"enterprise-action-preview:"+session.userId),30,3600000,{failureMode:"closed"})).ok)return reply({error:"RATE_LIMITED"},429);
 const body=await readArtifactBody(req,32768);
 if(!body.ok)return reply({error:"INVALID_INPUT"},body.status);
 const parsed=actionPreviewInput.safeParse(body.value);
 if(!parsed.success)return reply({error:"INVALID_INPUT"},400);
 const settings=await getAppSettings();
 if(!settings.chatbotEnabled||settings.maintenanceMode)return reply({error:"UNAVAILABLE"},403);
 const resolve=async()=>{
  const access=await getEnterpriseAiAccess(session,organizationId,"chat");
  if(!access?.canChat||!access.canUseActionDrafts)return null;
  const source=await findAuthorizedArtifactSource(prisma,session,"enterprise",parsed.data.messageId,organizationId);
  if(!source?.canEdit)return null;
  // Read-only specialist conversations cannot acquire a mutation preview.
  const conversation=await prisma.enterpriseAiConversation.findFirst({where:{id:source.conversationId,userId:session.userId,organizationId,status:"ACTIVE",deletedAt:null,intelligenceProfileCode:null},select:{id:true}});
  return conversation?.id??null;
 };
 const conversationId=await resolve();
 if(!conversationId)return reply({error:"FORBIDDEN"},403);
 try{
   const preview=await prepareEnterpriseAction(parsed.data.toolCode,parsed.data.arguments,{session,userId:session.userId,organizationId,conversationId,request:req,dataClassifications:["CONFIDENTIAL"]});
   if(await resolve()!==conversationId)return reply({error:"FORBIDDEN"},403);
   return reply({preview,executionAvailable:false});
 }catch{return reply({error:"FORBIDDEN"},403);}
}
