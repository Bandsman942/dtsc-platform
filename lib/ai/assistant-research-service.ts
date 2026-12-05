import "server-only";
import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { getActiveOrganizationId, requireActiveOrganizationMembership } from "@/lib/organizations";
import { getEnterpriseAiAccess } from "@/lib/enterprise-ai/access";
import { getAppSettings } from "@/lib/settings";
import { prisma } from "@/lib/prisma";
import { rateLimit, getRateLimitKey } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";
import { executeAiTool } from "@/lib/ai/tools/execute";
import { detectPublicAgentSearchIntent } from "@/lib/ai/mcp/public-knowledge-chat-intent";
import { findAuthorizedArtifactSource } from "@/lib/ai/assistant-artifact-service";
import { researchInputSchema, parseResearchHits, researchReport, type ResearchStep } from "@/lib/ai/assistant-research-contract";

const reply=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{"Cache-Control":"private, no-store"}});
export async function runAssistantPublicResearch(req:Request){
  if(!isSameOriginRequest(req))return reply({error:"FORBIDDEN"},403);
  const session=await getSession();if(!session)return reply({error:"UNAUTHORIZED"},401);
  const limited=await rateLimit(getRateLimitKey(req,"assistant-public-research:"+session.userId),6,60*60*1000);
  if(!limited.ok)return reply({error:"RATE_LIMITED"},429);
  if(Number(req.headers.get("content-length")||0)>4096)return reply({error:"INVALID_INPUT"},400);
  const raw=await req.text();if(raw.length>4096)return reply({error:"INVALID_INPUT"},400);
  let body:unknown;try{body=JSON.parse(raw);}catch{return reply({error:"INVALID_INPUT"},400);}
  const parsed=researchInputSchema.safeParse(body);if(!parsed.success)return reply({error:"INVALID_INPUT"},400);
  const intents=parsed.data.queries.map(query=>detectPublicAgentSearchIntent("search web "+query));
  if(intents.some(intent=>!intent||intent.toolCode!=="MCP_BRAVE_SEARCH_WEB"))return reply({error:"PUBLIC_QUERY_REQUIRED"},400);
  const organizationId=getActiveOrganizationId(session);
  if(organizationId&&!await requireActiveOrganizationMembership(session,organizationId))return reply({error:"FORBIDDEN"},403);
  const scope=parsed.data.scope;
  const access=scope==="enterprise"&&organizationId?await getEnterpriseAiAccess(session,organizationId,"chat"):null;
  if(scope==="enterprise"&&(!access?.canChat||!access.canUseReadTools))return reply({error:"FORBIDDEN"},403);
  const [user,settings,source]=await Promise.all([
    prisma.user.findUnique({where:{id:session.userId},select:{status:true}}),
    getAppSettings(),
    findAuthorizedArtifactSource(prisma,session,scope,parsed.data.messageId,organizationId),
  ]);
  if(!user||user.status!=="ACTIVE"||!source)return reply({error:"NOT_FOUND"},404);
  if(!source.canEdit||!settings.chatbotEnabled||settings.maintenanceMode)return reply({error:"UNAVAILABLE"},403);
  // Reserve at most the original maximum of 12 external searches per user/hour.
  // The request-level limiter above also protects validation and authorization.
  for(let index=0;index<parsed.data.queries.length;index++){
    const budget=await rateLimit("assistant-public-research-query:"+session.userId,12,60*60*1000,{failureMode:"closed"});
    if(!budget.ok)return reply({error:"RATE_LIMITED"},429);
  }
  // Only manually entered public queries cross the tool boundary.
  // Enterprise research retains the signed organization context and its READ
  // entitlement. Personal research uses the existing public personal context.
  // Never send the document, history, model-generated query or tenant payload.
  const turnId=randomUUID();
  const steps=await Promise.all(intents.map(async(intent,index):Promise<ResearchStep>=>{
    const query=parsed.data.queries[index];
    const failed=(auditId:string|null=null):ResearchStep=>({query,status:"unavailable",checkedAt:new Date().toISOString(),auditId,hits:[]});
    if(!intent)return failed();
    try{
      const result=await executeAiTool({toolCode:"MCP_BRAVE_SEARCH_WEB",args:{...intent.args,count:5},context:{
        session:scope==="enterprise"?session:{...session,activeContext:"GLOBAL_CLIENT",activeOrganizationId:null,activeOrganizationName:null,activeOrganizationRole:null},
        userId:session.userId,organizationId:scope==="enterprise"?organizationId:null,conversationId:source.conversationId,turnId,assistantCode:scope==="personal"?"DTSC_GENERAL":null,dataClassifications:["PUBLIC"],request:req,
      }});
      if(!result.ok)return failed(result.auditId??null);
      const hits=parseResearchHits(result.result);
      if(!hits)return failed(result.auditId??null);
      return {query,status:"success",checkedAt:new Date().toISOString(),auditId:result.auditId??null,hits};
    }catch{return failed();}
  }));
  return reply(researchReport(steps));
}
