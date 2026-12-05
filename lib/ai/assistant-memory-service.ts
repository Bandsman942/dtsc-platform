import "server-only";
import {NextResponse} from "next/server";
import {Prisma} from "@prisma/client";
import {getSession} from "@/lib/auth";
import {getActiveOrganizationId,requireActiveOrganizationMembership} from "@/lib/organizations";
import {getEnterpriseAiAccess} from "@/lib/enterprise-ai/access";
import {prisma} from "@/lib/prisma";
import {isSameOriginRequest} from "@/lib/request-security";
import {getRateLimitKey,rateLimit} from "@/lib/rate-limit";
import {writeAuditLog} from "@/lib/audit";
import {memoryContext,memoryScope,memoryMutation,sharedMemoryMutation,type MemoryScope} from "@/lib/ai/assistant-memory-contract";
import type {SessionPayload} from "@/lib/session";

const reply=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{"Cache-Control":"private, no-store"}});
const select={id:true,revision:true,content:true,updatedAt:true} as const;
async function context(session:SessionPayload,scope:MemoryScope){
  const organizationId=getActiveOrganizationId(session),contextKey=memoryContext(scope,organizationId);
  if(!contextKey)return null;
  if(organizationId&&!await requireActiveOrganizationMembership(session,organizationId))return null;
  if(scope==="enterprise"&&(!organizationId||!await getEnterpriseAiAccess(session,organizationId,"read")))return null;
  if(!await prisma.user.findFirst({where:{id:session.userId,status:"ACTIVE"},select:{id:true}}))return null;
  return {userId:session.userId,organizationId,scope,contextKey};
}
export async function readAssistantMemory(req:Request){
  const session=await getSession();if(!session)return reply({error:"UNAUTHORIZED"},401);
  const limited=await rateLimit(getRateLimitKey(req,"assistant-memory-read:"+session.userId),120,60*60*1000);
  if(!limited.ok)return reply({error:"RATE_LIMITED"},429);
  const parsed=memoryScope.safeParse(new URL(req.url).searchParams.get("scope"));
  if(!parsed.success)return reply({error:"INVALID_INPUT"},400);
  const where=await context(session,parsed.data);if(!where)return reply({error:"FORBIDDEN"},403);
  return reply({note:await prisma.assistantMemoryNote.findFirst({where,select})});
}
export async function mutateAssistantMemory(req:Request){
  if(!isSameOriginRequest(req))return reply({error:"FORBIDDEN"},403);
  const session=await getSession();if(!session)return reply({error:"UNAUTHORIZED"},401);
  const limited=await rateLimit(getRateLimitKey(req,"assistant-memory-write:"+session.userId),30,60*60*1000);
  if(!limited.ok)return reply({error:"RATE_LIMITED"},429);
  if(Number(req.headers.get("content-length")||"0")>16000)return reply({error:"INVALID_INPUT"},400);
  const raw=await req.text();if(raw.length>16000)return reply({error:"INVALID_INPUT"},400);
  let body:unknown;try{body=JSON.parse(raw);}catch{return reply({error:"INVALID_INPUT"},400);}
  const parsed=memoryMutation.safeParse(body);if(!parsed.success)return reply({error:"INVALID_INPUT"},400);
  const input=parsed.data,where=await context(session,input.scope);if(!where)return reply({error:"FORBIDDEN"},403);
  try{
    const result=await prisma.$transaction(async tx=>{
      const current=await tx.assistantMemoryNote.findFirst({where,select});
      if(!input.expected){
        if(current||input.action!=="save")return null;
        const note=await tx.assistantMemoryNote.create({data:{...where,content:input.content},select});
        return {note,id:note.id,status:201};
      }
      if(!current||current.id!==input.expected.id||current.revision!==input.expected.revision)return null;
      const exact={...where,id:current.id,revision:current.revision};
      if(input.action==="delete"){
        const deleted=await tx.assistantMemoryNote.deleteMany({where:exact});
        return deleted.count===1?{note:null,id:current.id,status:200}:null;
      }
      const updated=await tx.assistantMemoryNote.updateMany({where:exact,data:{content:input.content,revision:{increment:1}}});
      if(updated.count!==1)return null;
      const note=await tx.assistantMemoryNote.findFirstOrThrow({where:{...where,id:current.id},select});
      return {note,id:note.id,status:200};
    },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
    if(!result)return reply({error:"REVISION_CONFLICT"},409);
    await writeAuditLog({request:req,userId:session.userId,organizationId:where.organizationId,action:input.action==="delete"?"ASSISTANT_MEMORY_DELETED":"ASSISTANT_MEMORY_SAVED",entity:"AssistantMemoryNote",entityId:result.id,metadata:{scope:input.scope,revision:result.note?.revision??input.expected?.revision??null}});
    return reply({note:result.note},result.status);
  }catch(error){
    if(error instanceof Prisma.PrismaClientKnownRequestError&&["P2002","P2034"].includes(error.code))return reply({error:"REVISION_CONFLICT"},409);
    throw error;
  }
}

async function sharedContext(session:SessionPayload,write:boolean){
  const organizationId=getActiveOrganizationId(session);
  if(!organizationId||!await requireActiveOrganizationMembership(session,organizationId))return null;
  const access=await getEnterpriseAiAccess(session,organizationId,write?"settings":"read");
  if(!access||write&&!access.canManageSettings)return null;
  return {organizationId,canEdit:access.canManageSettings};
}
export async function readAssistantSharedMemory(req:Request){
  const session=await getSession();if(!session)return reply({error:"UNAUTHORIZED"},401);
  if(!(await rateLimit(getRateLimitKey(req,"assistant-shared-memory-read:"+session.userId),120,3600000)).ok)return reply({error:"RATE_LIMITED"},429);
  const ctx=await sharedContext(session,false);if(!ctx)return reply({error:"FORBIDDEN"},403);
  // A read entitlement does not by itself grant the manage action.
  const canEdit=ctx.canEdit&&Boolean(await sharedContext(session,true));
  const note=await prisma.assistantSharedMemory.findUnique({where:{organizationId:ctx.organizationId},select});
  return reply({note,canEdit});
}
export async function mutateAssistantSharedMemory(req:Request){
  if(!isSameOriginRequest(req))return reply({error:"FORBIDDEN"},403);
  const session=await getSession();if(!session)return reply({error:"UNAUTHORIZED"},401);
  if(!(await rateLimit(getRateLimitKey(req,"assistant-shared-memory-write:"+session.userId),30,3600000)).ok)return reply({error:"RATE_LIMITED"},429);
  if(Number(req.headers.get("content-length")||0)>16000)return reply({error:"INVALID_INPUT"},400);
  const raw=await req.text();if(raw.length>16000)return reply({error:"INVALID_INPUT"},400);
  let body:unknown;try{body=JSON.parse(raw);}catch{return reply({error:"INVALID_INPUT"},400);}
  const parsed=sharedMemoryMutation.safeParse(body);if(!parsed.success)return reply({error:"INVALID_INPUT"},400);
  const ctx=await sharedContext(session,true);if(!ctx)return reply({error:"FORBIDDEN"},403);
  const input=parsed.data,where={organizationId:ctx.organizationId};
  try{
    const result=await prisma.$transaction(async tx=>{
      // Recheck active administrative membership inside the write transaction.
      const member=await tx.organizationMember.findFirst({where:{...where,userId:session.userId,status:"ACTIVE",removedAt:null,role:{in:["OWNER","ADMIN_ENTREPRISE","ADMIN_ENTERPRISE"]},user:{status:"ACTIVE"},organization:{status:"ACTIVE",deletedAt:null}},select:{id:true}});
      if(!member)return {forbidden:true} as const;
      const current=await tx.assistantSharedMemory.findUnique({where,select});
      if(!input.expected){
        if(current||input.action!=="save")return null;
        const note=await tx.assistantSharedMemory.create({data:{...where,content:input.content},select});
        return {note,id:note.id,status:201};
      }
      if(!current||current.id!==input.expected.id||current.revision!==input.expected.revision)return null;
      const exact={...where,id:current.id,revision:current.revision};
      if(input.action==="delete"){
        const deleted=await tx.assistantSharedMemory.deleteMany({where:exact});
        return deleted.count===1?{note:null,id:current.id,status:200}:null;
      }
      const updated=await tx.assistantSharedMemory.updateMany({where:exact,data:{content:input.content,revision:{increment:1}}});
      if(updated.count!==1)return null;
      const note=await tx.assistantSharedMemory.findUniqueOrThrow({where,select});
      return {note,id:note.id,status:200};
    },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
    if(!result)return reply({error:"REVISION_CONFLICT"},409);
    if("forbidden" in result)return reply({error:"FORBIDDEN"},403);
    await writeAuditLog({request:req,userId:session.userId,organizationId:ctx.organizationId,action:input.action==="delete"?"ASSISTANT_SHARED_MEMORY_DELETED":"ASSISTANT_SHARED_MEMORY_SAVED",entity:"AssistantSharedMemory",entityId:result.id,metadata:{revision:result.note?.revision??input.expected?.revision??null}});
    return reply({note:result.note,canEdit:true},result.status);
  }catch(error){
    if(error instanceof Prisma.PrismaClientKnownRequestError&&["P2002","P2034"].includes(error.code))return reply({error:"REVISION_CONFLICT"},409);
    throw error;
  }
}
