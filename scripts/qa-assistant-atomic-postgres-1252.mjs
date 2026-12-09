import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {Prisma,PrismaClient} from "@prisma/client";
import {workflowTestLoader} from "./lib/workflow-test-loader.mjs";
const db=new URL(process.env.DATABASE_URL||"postgresql://invalid/invalid");
if(process.env.CI!=="true"||!["localhost","127.0.0.1"].includes(db.hostname)||db.pathname!=="/dtsc_quality_test")throw Error("Disposable Quality PostgreSQL only");
const prisma=new PrismaClient();
let allowed=true,failReceipt=false;
const load=workflowTestLoader({
 "@/lib/prisma":{prisma:{
  $transaction:async(fn,options)=>prisma.$transaction(async tx=>{
   assert.equal(options.isolationLevel,Prisma.TransactionIsolationLevel.Serializable);
   // Inject failure at the receipt boundary, using the real business transaction.
   if(!failReceipt)return fn(tx);
   return fn(new Proxy(tx,{get(target,key){if(key==="aiToolExecution")return new Proxy(target.aiToolExecution,{get(delegate,name){if(name==="create")return async()=>{throw Error("QA_RECEIPT_FAILURE")};return Reflect.get(delegate,name);}});return Reflect.get(target,key);}}));
  },options)
 }},
 "@/lib/enterprise-ai/access":{getEnterpriseAiAccess:async()=>({canUseActionDrafts:allowed})},
 "@/lib/enterprise/core-v2/access":{getEnterpriseCoreV2Access:async()=>({canCreate:allowed})},
 "@/lib/enterprise/workflows/domain-events":{},
 "@/lib/enterprise-sector-templates":{},
});
const {executeConfirmedEnterpriseActionAtomically:execute}=load("@/lib/ai/tools/executors/enterprise-actions");
const {hashAiToolArguments}=load("@/lib/ai/tools/security");
const {enterpriseActionInputs}=load("@/lib/ai/tools/enterprise-action-contract");
let user,org,plan,assistant,conversation;
try{
 const tag=randomUUID();
 user=await prisma.user.create({data:{name:"QA Atomic",email:"qa-atomic-"+tag+"@example.test",passwordHash:"disabled-test-fixture"}});
 org=await prisma.organization.create({data:{name:"QA Atomic",slug:"qa-atomic-"+tag,status:"ACTIVE"}});
 const member=await prisma.organizationMember.create({data:{organizationId:org.id,userId:user.id,role:"OWNER",status:"ACTIVE"}});
 await prisma.enterpriseAiSetting.create({data:{organizationId:org.id,enabled:true,allowActionDrafts:true}});
 plan=await prisma.billingPlan.findUniqueOrThrow({where:{slug:"org-premium"}});
 await prisma.organizationSubscription.create({data:{organizationId:org.id,planId:plan.id,status:"ACTIVE",startedAt:new Date(Date.now()-60000),expiresAt:new Date(Date.now()+86400000)}});
 for(const moduleCode of ["AI_ASSISTANT","TASKS_OPERATIONS","INTERNAL_REQUESTS","MEETINGS"])await prisma.enterpriseModule.create({data:{organizationId:org.id,moduleCode,labelFr:moduleCode,labelEn:moduleCode,moduleCategory:"QA",isEnabled:true,requiresPlanLevel:"BUSINESS"}});
 assistant=await prisma.enterpriseAiAssistant.create({data:{organizationId:org.id}});
 conversation=await prisma.enterpriseAiConversation.create({data:{organizationId:org.id,assistantId:assistant.id,userId:user.id}});
 const ctx={userId:user.id,organizationId:org.id,conversationId:conversation.id,turnId:randomUUID(),session:{activeContext:"ORGANIZATION",activeOrganizationId:org.id,userId:user.id}};
 const args={title:"QA task",description:"QA atomic test",priority:"NORMAL"};
 const confirm=async(code,args,context,status="CONFIRMED",expiresAt=new Date(Date.now()+600000))=>prisma.aiToolConfirmation.create({data:{id:randomUUID(),userId:user.id,organizationId:org.id,conversationId:context.conversationId,turnId:context.turnId,toolCode:code,argumentsHash:hashAiToolArguments(enterpriseActionInputs[code].parse(args)),argumentsJson:args,status,expiresAt}});
 const c=await confirm("ERP_TASK_CREATE",args,ctx);
 const count=()=>prisma.enterpriseTask.count({where:{organizationId:org.id}});
 const receipts=()=>prisma.aiToolExecution.count({where:{organizationId:org.id}});
 await assert.rejects(execute("ERP_TASK_CREATE",{...args,title:"Wrong"},ctx,c.id),/CONFIRMATION_INVALID_OR_EXPIRED/);
 failReceipt=true;await assert.rejects(execute("ERP_TASK_CREATE",args,ctx,c.id),/QA_RECEIPT_FAILURE/);failReceipt=false;
 assert.equal(await count(),0);assert.equal(await receipts(),0);
 assert.equal((await prisma.aiToolConfirmation.findUniqueOrThrow({where:{id:c.id}})).status,"CONFIRMED");
 const success=await execute("ERP_TASK_CREATE",args,ctx,c.id);
 assert.equal(await count(),1);assert.equal(await receipts(),1);
 assert.equal((await prisma.aiToolConfirmation.findUniqueOrThrow({where:{id:c.id}})).status,"CONSUMED");
 assert.deepEqual((await execute("ERP_TASK_CREATE",args,ctx,c.id)).result,success.result);
 assert.equal(await count(),1);
 const rctx={...ctx,turnId:randomUUID()},rargs={...args,requestType:"FOLLOW_UP"};
 const request=await confirm("ERP_INTERNAL_REQUEST_DRAFT_CREATE",rargs,rctx);
 const rr=await execute("ERP_INTERNAL_REQUEST_DRAFT_CREATE",rargs,rctx,request.id);
 assert.equal(rr.result.status,"DRAFT");
 assert.equal(await prisma.enterpriseRequest.count({where:{organizationId:org.id}}),1);
 const pendingCtx={...ctx,turnId:randomUUID()};
 const expired=await confirm("ERP_TASK_CREATE",args,pendingCtx,"CONFIRMED",new Date(Date.now()-60000));
 await assert.rejects(execute("ERP_TASK_CREATE",args,pendingCtx,expired.id),/CONFIRMATION_INVALID_OR_EXPIRED/);
 const cancelled=await confirm("ERP_TASK_CREATE",args,pendingCtx,"CANCELLED");
 await assert.rejects(execute("ERP_TASK_CREATE",args,pendingCtx,cancelled.id),/CONFIRMATION_INVALID_OR_EXPIRED/);
 const raceCtx={...ctx,turnId:randomUUID()};
 const race=await confirm("ERP_TASK_CREATE",args,raceCtx);
 const concurrent=await Promise.allSettled([execute("ERP_TASK_CREATE",args,raceCtx,race.id),execute("ERP_TASK_CREATE",args,raceCtx,race.id)]);
 assert.ok(concurrent.some(item=>item.status==="fulfilled"));
 const replay=await execute("ERP_TASK_CREATE",args,raceCtx,race.id);
 assert.equal(replay.replayed,true);
 assert.equal(await count(),2);
 assert.equal(await receipts(),3);
 const meetingCtx={...ctx,turnId:randomUUID()},meetingArgs={title:"QA physical meeting",description:"Synthetic physical meeting without invitees",startAt:"2027-01-05T09:00:00+01:00",endAt:"2027-01-05T10:00:00+01:00",physicalLocation:"QA room"};
 assert.equal(enterpriseActionInputs.ERP_MEETING_CREATE.safeParse({...meetingArgs,endAt:meetingArgs.startAt}).success,false);
 assert.equal(enterpriseActionInputs.ERP_MEETING_CREATE.safeParse({...meetingArgs,participants:[{userId:"other"}]}).success,false);
 const m=await confirm("ERP_MEETING_CREATE",meetingArgs,meetingCtx);
 const meetingCount=()=>prisma.enterpriseMeeting.count({where:{organizationId:org.id}});
 failReceipt=true;await assert.rejects(execute("ERP_MEETING_CREATE",meetingArgs,meetingCtx,m.id),/QA_RECEIPT_FAILURE/);failReceipt=false;
 assert.equal(await meetingCount(),0);
 assert.equal((await prisma.aiToolConfirmation.findUniqueOrThrow({where:{id:m.id}})).status,"CONFIRMED");
 const meeting=await execute("ERP_MEETING_CREATE",meetingArgs,meetingCtx,m.id);
 assert.equal(meeting.result.status,"SCHEDULED");
 const row=await prisma.enterpriseMeeting.findUniqueOrThrow({where:{id:meeting.result.entityId},include:{participants:true}});
 assert.equal(row.organizerUserId,user.id);assert.equal(row.locationMode,"PHYSICAL");assert.equal(row.physicalLocation,meetingArgs.physicalLocation);assert.deepEqual(row.participants,[]);
 assert.equal((await execute("ERP_MEETING_CREATE",meetingArgs,meetingCtx,m.id)).replayed,true);assert.equal(await meetingCount(),1);
 await prisma.enterpriseModule.update({where:{organizationId_moduleCode:{organizationId:org.id,moduleCode:"MEETINGS"}},data:{isEnabled:false}});
 await assert.rejects(execute("ERP_MEETING_CREATE",meetingArgs,meetingCtx,m.id),/ENTERPRISE_ACTION_ACCESS_REVOKED/);
 console.log("QA #1252 meeting: canonical validation, no invitees, rollback, single effect, replay and revoked module PASS");

 allowed=false;await assert.rejects(execute("ERP_TASK_CREATE",args,ctx,c.id),/ENTERPRISE_ACTION_AI_ACCESS_DENIED/);allowed=true;
 await prisma.enterpriseModule.update({where:{organizationId_moduleCode:{organizationId:org.id,moduleCode:"TASKS_OPERATIONS"}},data:{isEnabled:false}});
 await assert.rejects(execute("ERP_TASK_CREATE",args,ctx,c.id),/ENTERPRISE_ACTION_ACCESS_REVOKED/);
 await prisma.enterpriseModule.update({where:{organizationId_moduleCode:{organizationId:org.id,moduleCode:"TASKS_OPERATIONS"}},data:{isEnabled:true}});
 await prisma.enterpriseAiConversation.update({where:{id:conversation.id},data:{intelligenceProfileCode:"FINANCE"}});
 await assert.rejects(execute("ERP_TASK_CREATE",args,ctx,c.id),/ENTERPRISE_ACTION_ACCESS_REVOKED/);
 await prisma.enterpriseAiConversation.update({where:{id:conversation.id},data:{intelligenceProfileCode:null}});
 await prisma.organizationSubscription.updateMany({where:{organizationId:org.id},data:{status:"CANCELLED"}});
 await assert.rejects(execute("ERP_TASK_CREATE",args,ctx,c.id),/ENTERPRISE_ACTION_ACCESS_REVOKED/);
 await prisma.organizationSubscription.updateMany({where:{organizationId:org.id},data:{status:"ACTIVE"}});
 await prisma.organizationMember.update({where:{id:member.id},data:{role:"MEMBER"}});
 await assert.rejects(execute("ERP_TASK_CREATE",args,ctx,c.id),/ENTERPRISE_ACTION_ACCESS_REVOKED/);
 await prisma.organizationMember.update({where:{id:member.id},data:{role:"OWNER"}});
 await prisma.organization.update({where:{id:org.id},data:{settingsJson:{enterpriseAdmin:{moduleAccessRestrictions:[{userId:user.id,moduleCode:"TASKS_OPERATIONS",blockedUntil:new Date(Date.now()+60000).toISOString(),reason:"Synthetic QA restriction",createdAt:new Date().toISOString(),createdByUserId:user.id}]}}}});
 await assert.rejects(execute("ERP_TASK_CREATE",args,ctx,c.id),/ENTERPRISE_ACTION_ACCESS_REVOKED/);
 await prisma.organization.update({where:{id:org.id},data:{settingsJson:{}}});
 await prisma.organizationMember.update({where:{id:member.id},data:{removedAt:new Date()}});
 await assert.rejects(execute("ERP_TASK_CREATE",args,ctx,c.id),/ENTERPRISE_ACTION_ACCESS_REVOKED/);
 assert.equal(await count(),2);
 console.log("QA #1252 actual PostgreSQL serializable action: task/request, rollback of effect + receipt + confirmation, replay, cancellation, expiry, revocation PASS (outer authorization stub; actual transactional module, plan, role, restriction and conversation checks)");
}finally{
 if(org){await prisma.aiToolExecution.deleteMany({where:{organizationId:org.id}});await prisma.aiToolConfirmation.deleteMany({where:{organizationId:org.id}});await prisma.enterpriseCoreEvent.deleteMany({where:{organizationId:org.id}}).catch(()=>{});await prisma.enterpriseTask.deleteMany({where:{organizationId:org.id}});await prisma.enterpriseRequest.deleteMany({where:{organizationId:org.id}});await prisma.organization.delete({where:{id:org.id}});}
 if(user)await prisma.user.delete({where:{id:user.id}});
 await prisma.$disconnect();
}
