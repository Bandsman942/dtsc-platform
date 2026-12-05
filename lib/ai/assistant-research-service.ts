import "server-only";
import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import type { SessionPayload } from "@/lib/session";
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
import { researchInputSchema, researchRunReadSchema, researchRunMutationSchema, researchRunStateSchema, parseResearchHits, researchReport, type ResearchStep, type ResearchRun } from "@/lib/ai/assistant-research-contract";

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
  const steps=await Promise.all(intents.map((intent,index)=>executeResearchStep(req,session,scope,organizationId,source.conversationId,turnId,parsed.data.queries[index],intent)));
  return reply(researchReport(steps));
}
async function executeResearchStep(req:Request,session:SessionPayload,scope:"personal"|"enterprise",organizationId:string|null,conversationId:string,turnId:string,query:string,intent:ReturnType<typeof detectPublicAgentSearchIntent>):Promise<ResearchStep>{
    const failed=(auditId:string|null=null):ResearchStep=>({query,status:"unavailable",checkedAt:new Date().toISOString(),auditId,hits:[]});
    if(!intent)return failed();
    try{
      const result=await executeAiTool({toolCode:"MCP_BRAVE_SEARCH_WEB",args:{...intent.args,count:5},context:{
        session:scope==="enterprise"?session:{...session,activeContext:"GLOBAL_CLIENT",activeOrganizationId:null,activeOrganizationName:null,activeOrganizationRole:null},
        userId:session.userId,organizationId:scope==="enterprise"?organizationId:null,conversationId,turnId,assistantCode:scope==="personal"?"DTSC_GENERAL":null,dataClassifications:["PUBLIC"],request:req,
      }});
      if(!result.ok)return failed(result.auditId??null);
      const hits=parseResearchHits(result.result);
      if(!hits)return failed(result.auditId??null);
      return {query,status:"success",checkedAt:new Date().toISOString(),auditId:result.auditId??null,hits};
    }catch{return failed();}
}

const runSelect={id:true,revision:true,plan:true,results:true,leaseUntil:true} as const;
type RunRow=Prisma.AssistantResearchRunGetPayload<{select:typeof runSelect}>;
function runView(row:RunRow):ResearchRun{
  const state=researchRunStateSchema.parse({queries:row.plan,results:row.results});
  return {id:row.id,revision:row.revision,...state,leaseUntil:row.leaseUntil?.toISOString()??null};
}
async function runContext(session:SessionPayload,scope:"personal"|"enterprise",messageId:string){
  const organizationId=getActiveOrganizationId(session);
  if(organizationId&&!await requireActiveOrganizationMembership(session,organizationId))return null;
  const access=scope==="enterprise"&&organizationId?await getEnterpriseAiAccess(session,organizationId,"chat"):null;
  if(scope==="enterprise"&&(!access?.canChat||!access.canUseReadTools))return null;
  const [user,settings,source]=await Promise.all([prisma.user.findUnique({where:{id:session.userId},select:{status:true}}),getAppSettings(),findAuthorizedArtifactSource(prisma,session,scope,messageId,organizationId)]);
  if(user?.status!=="ACTIVE"||!source?.canEdit||!settings.chatbotEnabled||settings.maintenanceMode)return null;
  return {organizationId,source,where:{organizationId,personalMessageId:scope==="personal"?messageId:null,enterpriseMessageId:scope==="enterprise"?messageId:null}};
}
export async function readAssistantResearchRun(req:Request){
  const session=await getSession();if(!session)return reply({error:"UNAUTHORIZED"},401);
  if(!(await rateLimit(getRateLimitKey(req,"assistant-research-run-read:"+session.userId),120,3600000)).ok)return reply({error:"RATE_LIMITED"},429);
  const q=new URL(req.url).searchParams,parsed=researchRunReadSchema.safeParse({scope:q.get("scope"),messageId:q.get("messageId")});
  if(!parsed.success)return reply({error:"INVALID_INPUT"},400);
  const ctx=await runContext(session,parsed.data.scope,parsed.data.messageId);if(!ctx)return reply({error:"FORBIDDEN"},403);
  const row=await prisma.assistantResearchRun.findFirst({where:ctx.where,select:runSelect});
  return reply({run:row?runView(row):null});
}
export async function mutateAssistantResearchRun(req:Request){
  if(!isSameOriginRequest(req))return reply({error:"FORBIDDEN"},403);
  const session=await getSession();if(!session)return reply({error:"UNAUTHORIZED"},401);
  if(!(await rateLimit(getRateLimitKey(req,"assistant-research-run-write:"+session.userId),40,3600000)).ok)return reply({error:"RATE_LIMITED"},429);
  if(Number(req.headers.get("content-length")||0)>4096)return reply({error:"INVALID_INPUT"},400);
  const raw=await req.text();if(raw.length>4096)return reply({error:"INVALID_INPUT"},400);
  let body:unknown;try{body=JSON.parse(raw);}catch{return reply({error:"INVALID_INPUT"},400);}
  const parsed=researchRunMutationSchema.safeParse(body);if(!parsed.success)return reply({error:"INVALID_INPUT"},400);
  const input=parsed.data,ctx=await runContext(session,input.scope,input.messageId);if(!ctx)return reply({error:"FORBIDDEN"},403);
  const {scope,messageId}=input;
  const sourceAllowed=async(tx:Prisma.TransactionClient)=>Boolean((await findAuthorizedArtifactSource(tx,session,scope,messageId,ctx.organizationId))?.canEdit);
  try{
    if(input.action==="create"){
      if(input.queries.some(query=>detectPublicAgentSearchIntent("search web "+query)?.toolCode!=="MCP_BRAVE_SEARCH_WEB"))return reply({error:"PUBLIC_QUERY_REQUIRED"},400);
      const row=await prisma.$transaction(async tx=>{
        if(!await sourceAllowed(tx)||await tx.assistantResearchRun.findFirst({where:ctx.where,select:{id:true}}))return null;
        return tx.assistantResearchRun.create({data:{...ctx.where,plan:input.queries,results:input.queries.map(()=>null)},select:runSelect});
      },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
      return row?reply({run:runView(row)},201):reply({error:"REVISION_CONFLICT"},409);
    }
    const exact={...ctx.where,id:input.expected.id,revision:input.expected.revision,OR:[{leaseUntil:null},{leaseUntil:{lte:new Date()}}]};
    if(input.action==="delete"){
      const deleted=await prisma.$transaction(async tx=>await sourceAllowed(tx)?(await tx.assistantResearchRun.deleteMany({where:exact})).count:0,{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
      return deleted===1?reply({run:null}):reply({error:"REVISION_CONFLICT"},409);
    }
    const row=await prisma.assistantResearchRun.findFirst({where:exact,select:runSelect});
    if(!row)return reply({error:"REVISION_CONFLICT"},409);
    const run=runView(row),query=run.queries[input.index];
    if(!query||run.results[input.index]?.status==="success")return reply({error:"INVALID_INPUT"},400);
    const intent=detectPublicAgentSearchIntent("search web "+query);
    if(intent?.toolCode!=="MCP_BRAVE_SEARCH_WEB")return reply({error:"PUBLIC_QUERY_REQUIRED"},400);
    const leaseUntil=new Date(Date.now()+120000);
    const claimed=await prisma.$transaction(async tx=>await sourceAllowed(tx)?(await tx.assistantResearchRun.updateMany({where:exact,data:{leaseUntil,revision:{increment:1}}})).count:0,{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
    if(claimed!==1)return reply({error:"REVISION_CONFLICT"},409);
    const claim={...ctx.where,id:row.id,revision:row.revision+1,leaseUntil};
    const budget=await rateLimit("assistant-public-research-query:"+session.userId,12,3600000,{failureMode:"closed"});
    if(!budget.ok){await prisma.assistantResearchRun.updateMany({where:claim,data:{leaseUntil:null,revision:{increment:1}}});return reply({error:"RATE_LIMITED"},429);}
    const result=await executeResearchStep(req,session,scope,ctx.organizationId,ctx.source.conversationId,randomUUID(),query,intent);
    const latest=await runContext(session,scope,messageId);
    if(!latest||latest.organizationId!==ctx.organizationId)return reply({error:"FORBIDDEN"},403);
    const results=run.results.map((value,index)=>index===input.index?result:value);
    const updated=await prisma.$transaction(async tx=>{
      if(!await sourceAllowed(tx))return null;
      const changed=await tx.assistantResearchRun.updateMany({where:claim,data:{results:results as Prisma.InputJsonValue,leaseUntil:null,revision:{increment:1}}});
      if(changed.count!==1)return null;
      return tx.assistantResearchRun.findUniqueOrThrow({where:{id:row.id},select:runSelect});
    },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
    return updated?reply({run:runView(updated)}):reply({error:"REVISION_CONFLICT"},409);
  }catch(error){
    if(error instanceof Prisma.PrismaClientKnownRequestError&&["P2002","P2034","P2003"].includes(error.code))return reply({error:"REVISION_CONFLICT"},409);
    throw error;
  }
}

