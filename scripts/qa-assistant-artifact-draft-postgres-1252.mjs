import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {PrismaClient} from "@prisma/client";
import {workflowTestLoader} from "./lib/workflow-test-loader.mjs";
const db=new URL(process.env.DATABASE_URL||"postgresql://invalid/invalid");
if(process.env.CI!=="true"||!["localhost","127.0.0.1"].includes(db.hostname)||db.pathname!=="/dtsc_quality_test")throw Error("Disposable Quality PostgreSQL only");
const prisma=new PrismaClient();
let session,allowed=true,owner,peer,org,foreign,assistant,conversation,message;
const load=workflowTestLoader({
 "server-only":{},
 "next/server":{NextResponse:{json:(body,init)=>Response.json(body,init)}},
 "@/lib/prisma":{prisma},
 "@/lib/auth":{getSession:async()=>session},
 "@/lib/organizations":{getActiveOrganizationId:s=>s.activeOrganizationId},
 "@/lib/rate-limit":{rateLimit:async()=>({ok:true}),getRateLimitKey:()=> "qa"},
 "@/lib/request-security":{isSameOriginRequest:req=>req.headers.get("origin")==="https://qa.example.test"},
 "@/lib/ai/assistant-artifact-service":{
   allowedScope:async()=>allowed,
   sourceWhere:(scope,id,organizationId)=>({organizationId,personalMessageId:scope==="personal"?id:null,enterpriseMessageId:scope==="enterprise"?id:null}),
   findAuthorizedArtifactSource:async(tx,s,scope,id,organizationId)=>{
      const m=await tx.enterpriseAiMessage.findFirst({where:{id,organizationId,deletedAt:null,role:"assistant",conversation:{userId:s.userId,organizationId,deletedAt:null}},select:{content:true,conversationId:true,conversation:{select:{status:true}}}});
      return m?{content:m.content,canEdit:m.conversation.status==="ACTIVE",conversationId:m.conversationId}:null;
   }
 },
 "./assistant-artifact-contract.ts":await import("../lib/ai/assistant-artifact-contract.ts")
});
const {handleArtifactDraft:handle}=load("@/lib/ai/assistant-artifact-draft-service");
try{
 const tag=randomUUID();
 owner=await prisma.user.create({data:{name:"QA Draft",email:"qa-draft-"+tag+"@example.test",passwordHash:"fixture"}});
 peer=await prisma.user.create({data:{name:"QA Peer",email:"qa-peer-"+tag+"@example.test",passwordHash:"fixture"}});
 org=await prisma.organization.create({data:{name:"QA Draft",slug:"qa-draft-"+tag,status:"ACTIVE"}});
 foreign=await prisma.organization.create({data:{name:"QA Foreign",slug:"qa-foreign-"+tag,status:"ACTIVE"}});
 assistant=await prisma.enterpriseAiAssistant.create({data:{organizationId:org.id}});
 conversation=await prisma.enterpriseAiConversation.create({data:{organizationId:org.id,assistantId:assistant.id,userId:owner.id}});
 message=await prisma.enterpriseAiMessage.create({data:{organizationId:org.id,conversationId:conversation.id,role:"assistant",content:"Original"}});
 const ctx={userId:owner.id,activeOrganizationId:org.id,activeContext:"ORGANIZATION"};session=ctx;
 const key={scope:"enterprise",messageId:message.id};
 const url="https://qa.example.test/api/chat/v2?operation=artifact-draft&"+new URLSearchParams(key);
 const call=(method,body,origin="https://qa.example.test")=>handle(new Request(url,{method,headers:{origin,"Content-Type":"application/json"},...(body?{body:JSON.stringify(body)}:{})}));
 const fingerprint=load("@/lib/ai/assistant-artifact-fingerprint").artifactFingerprint;
 let baseFingerprint=fingerprint(null,"Original");
 const save=(revision,content="Draft",baseRevision=0)=>call("POST",{...key,baseRevision,baseFingerprint,expectedDraftRevision:revision,title:"Title",content});
 assert.deepEqual(await (await call("GET")).json(),{draft:null});
 assert.equal((await call("POST",{...key,baseRevision:0,expectedDraftRevision:0,title:"Title",content:"X"},"https://other.example.test")).status,403);
 assert.equal((await save(0)).status,200);
 assert.equal((await save(0,"Other tab")).status,409);
 assert.equal((await save(1,"Updated")).status,200);
 assert.equal((await (await call("GET")).json()).draft.content,"Updated");
 assert.equal(await prisma.assistantArtifactVersion.count({where:{enterpriseMessageId:message.id}}),0);
 session={...ctx,userId:peer.id};assert.equal((await call("GET")).status,403);
 session={...ctx,activeOrganizationId:foreign.id};assert.equal((await call("GET")).status,403);
 session=ctx;allowed=false;assert.equal((await call("GET")).status,403);allowed=true;
 await prisma.enterpriseAiMessage.update({where:{id:message.id},data:{content:"Changed original"}});
 assert.equal((await (await call("GET")).json()).draft.stale,true);
 assert.equal((await save(2,"Unreviewed")).status,409);
 assert.equal((await call("DELETE",{...key,expectedDraftRevision:1})).status,409);
 assert.equal((await call("DELETE",{...key,expectedDraftRevision:2})).status,200);
 assert.equal((await save(0,"Stale first write")).status,409);
 baseFingerprint=fingerprint(null,"Changed original");
 const competing=await Promise.all([save(0,"A"),save(0,"B")]);
 assert.deepEqual(competing.map(r=>r.status).sort(),[200,409]);
 await prisma.assistantArtifactVersion.create({data:{enterpriseMessageId:message.id,organizationId:org.id,revision:1,title:"Published",content:"Published"}});
 assert.equal((await (await call("GET")).json()).draft.stale,true);
 assert.equal((await save(1,"Conflict",1)).status,409);
 await prisma.enterpriseAiConversation.update({where:{id:conversation.id},data:{status:"ARCHIVED"}});
 assert.equal((await call("GET")).status,403);
 await prisma.enterpriseAiMessage.delete({where:{id:message.id}});
 assert.equal(await prisma.assistantArtifactDraft.count({where:{enterpriseMessageId:message.id}}),0);
 console.log("QA #1252 draft PostgreSQL: private save/reopen, CAS, concurrent writers, stale source/version, no published version, cross-tenant/user, archive and cascade PASS (fixture authorization boundaries)");
}finally{
 if(message)await prisma.enterpriseAiMessage.deleteMany({where:{id:message.id}});
 if(conversation)await prisma.enterpriseAiConversation.deleteMany({where:{id:conversation.id}});
 if(assistant)await prisma.enterpriseAiAssistant.deleteMany({where:{id:assistant.id}});
 if(org)await prisma.organization.deleteMany({where:{id:org.id}});
 if(foreign)await prisma.organization.deleteMany({where:{id:foreign.id}});
 for(const u of [owner,peer])if(u)await prisma.user.deleteMany({where:{id:u.id}});
 await prisma.$disconnect();
}
