import "server-only";
import {randomUUID} from "node:crypto";
import {artifactFingerprint} from "@/lib/ai/assistant-artifact-fingerprint";
import {Prisma} from "@prisma/client";
import {NextResponse} from "next/server";
import {getSession} from "@/lib/auth";
import {getActiveOrganizationId} from "@/lib/organizations";
import {prisma} from "@/lib/prisma";
import {rateLimit,getRateLimitKey} from "@/lib/rate-limit";
import {isSameOriginRequest} from "@/lib/request-security";
import {allowedScope,findAuthorizedArtifactSource,sourceWhere} from "@/lib/ai/assistant-artifact-service";
import {readArtifactBody} from "@/lib/ai/assistant-artifact-body";
import {draftKeySchema,draftWriteSchema,draftDeleteSchema} from "@/lib/ai/assistant-artifact-draft-contract";
const reply=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{"Cache-Control":"private, no-store"}});
export async function handleArtifactDraft(req:Request){
 if(!isSameOriginRequest(req))return reply({error:"FORBIDDEN"},403);
 const session=await getSession();if(!session)return reply({error:"UNAUTHORIZED"},401);
 const org=getActiveOrganizationId(session);
 if(!(await rateLimit(getRateLimitKey(req,"assistant-artifact-draft:"+session.userId),240,3600000,{failureMode:"closed"})).ok)return reply({error:"RATE_LIMITED"},429);
 const url=new URL(req.url);
 const raw=req.method==="GET"?{scope:url.searchParams.get("scope"),messageId:url.searchParams.get("messageId")}:await readArtifactBody(req);
 if(req.method!=="GET"&&!("ok" in raw&&raw.ok))return reply({error:"INVALID_INPUT"},("status" in raw?raw.status:400));
 const value="ok" in raw?(raw.ok?raw.value:null):raw;
 const key=draftKeySchema.safeParse(req.method==="GET"?value:{scope:(value as Record<string,unknown>|null)?.scope,messageId:(value as Record<string,unknown>|null)?.messageId});
 if(!key.success)return reply({error:"INVALID_INPUT"},400);
 const {scope,messageId}=key.data;
 const write=req.method==="POST"?draftWriteSchema.safeParse(value):null;
 const deletion=req.method==="DELETE"?draftDeleteSchema.safeParse(value):null;
 if((write&&!write.success)||(deletion&&!deletion.success))return reply({error:"INVALID_INPUT"},400);
 if(!await allowedScope(session,scope,org,true))return reply({error:"FORBIDDEN"},403);
 try{
 return await prisma.$transaction(async tx=>{
   const original=await findAuthorizedArtifactSource(tx,session,scope,messageId,org);
   if(!original?.canEdit)return reply({error:"FORBIDDEN"},403);
   const where={userId:session.userId,organizationId:org,personalMessageId:scope==="personal"?messageId:null,enterpriseMessageId:scope==="enterprise"?messageId:null};
   const latest=await tx.assistantArtifactVersion.findFirst({where:sourceWhere(scope,messageId,org),orderBy:{revision:"desc"},select:{revision:true,content:true,title:true}});
   const base=latest?.revision??0,baseHash=artifactFingerprint(latest?.title??null,latest?.content??original.content);
   const existing=await tx.assistantArtifactDraft.findFirst({where});
   if(req.method==="GET")return reply({draft:existing?{baseRevision:existing.baseRevision,revision:existing.revision,title:existing.title,content:existing.content,updatedAt:existing.updatedAt,stale:existing.baseRevision!==base||existing.baseHash!==baseHash}:null});
   if(deletion?.success){
     const deleted=await tx.assistantArtifactDraft.deleteMany({where:{...where,revision:deletion.data.expectedDraftRevision}});
     return deleted.count===1?reply({deleted:true}):reply({error:"DRAFT_CONFLICT"},409);
   }
   if(!write?.success)return reply({error:"INVALID_INPUT"},400);
   const d=write.data;
   if(d.baseFingerprint!==baseHash||d.baseRevision!==base||(existing&&(existing.baseRevision!==base||existing.baseHash!==baseHash))||(existing?.revision??0)!==d.expectedDraftRevision)return reply({error:"DRAFT_CONFLICT"},409);
   const data={baseRevision:base,baseHash,title:d.title,content:d.content,revision:d.expectedDraftRevision+1};
   if(existing){
     const update=await tx.assistantArtifactDraft.updateMany({where:{...where,revision:d.expectedDraftRevision},data});
     if(update.count!==1)return reply({error:"DRAFT_CONFLICT"},409);
   }else await tx.assistantArtifactDraft.create({data:{...where,...data,id:randomUUID()}});
   return reply({revision:data.revision});
 },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
 }catch(error){if(error instanceof Prisma.PrismaClientKnownRequestError&&["P2002","P2034"].includes(error.code))return reply({error:"DRAFT_CONFLICT"},409);return reply({error:"UNAVAILABLE"},503);}
}
