import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {Prisma,PrismaClient} from "@prisma/client";
import {workflowTestLoader} from "./lib/workflow-test-loader.mjs";
const db=new URL(process.env.DATABASE_URL||"postgresql://invalid/invalid");
if(process.env.CI!=="true"||!["localhost","127.0.0.1"].includes(db.hostname)||db.pathname!=="/dtsc_quality_test")throw Error("Disposable Quality PostgreSQL only");
const prisma=new PrismaClient();
let allowed=true,failReceipt=false;
const load=workflowTestLoader({
 "@/lib/prisma":{prisma:new Proxy({
  $transaction:async(fn,options)=>prisma.$transaction(async tx=>{
   assert.equal(options.isolationLevel,Prisma.TransactionIsolationLevel.Serializable);
   // Inject failure at the receipt boundary, using the real business transaction.
   if(!failReceipt)return fn(tx);
   return fn(new Proxy(tx,{get(target,key){if(key==="aiToolExecution")return new Proxy(target.aiToolExecution,{get(delegate,name){if(name==="create")return async()=>{throw Error("QA_RECEIPT_FAILURE")};return Reflect.get(delegate,name);}});return Reflect.get(target,key);}}));
  },options),
  organizationMember:prisma.organizationMember,
  enterpriseRetailSiteAssignment:prisma.enterpriseRetailSiteAssignment,
  enterpriseRetailConfiguration:prisma.enterpriseRetailConfiguration,
 },{get(target,key){return key in target?Reflect.get(target,key):Reflect.get(prisma,key);}})},
 "@/lib/enterprise-ai/access":{getEnterpriseAiAccess:async()=>({canUseActionDrafts:allowed,role:"OWNER"})},
 "@/lib/enterprise/core-v2/access":{getEnterpriseCoreV2Access:async()=>({canCreate:allowed})},
 "@/lib/enterprise/common/access":{getEnterpriseCommonDomainAccess:async()=>({canWrite:allowed})},
 "@/lib/enterprise-sector-templates":{requireEnterpriseMembership:async(session,organizationId)=>prisma.organizationMember.findFirst({where:{organizationId,userId:session.userId,status:"ACTIVE",removedAt:null}})},
});
const {executeConfirmedEnterpriseActionAtomically:execute,executePreparedEnterpriseActionAtomically:executePrepared,prepareEnterpriseAction:preview,executeEnterpriseActionCandidate:unconfirmed}=load("@/lib/ai/tools/executors/enterprise-actions");
const {hashAiToolArguments}=load("@/lib/ai/tools/security");
const {enterpriseActionInputs}=load("@/lib/ai/tools/enterprise-action-contract");
let user,org,plan,assistant,conversation;
try{
 const tag=randomUUID();
 user=await prisma.user.create({data:{name:"QA Atomic",email:"qa-atomic-"+tag+"@example.test",passwordHash:"disabled-test-fixture"}});
 org=await prisma.organization.create({data:{name:"QA Atomic",slug:"qa-atomic-"+tag,status:"ACTIVE",timezone:"Africa/Kinshasa"}});
 const member=await prisma.organizationMember.create({data:{organizationId:org.id,userId:user.id,role:"OWNER",status:"ACTIVE"}});
 await prisma.enterpriseAiSetting.create({data:{organizationId:org.id,enabled:true,allowActionDrafts:true}});
 plan=await prisma.billingPlan.findUniqueOrThrow({where:{slug:"org-premium"}});
 await prisma.organizationSubscription.create({data:{organizationId:org.id,planId:plan.id,status:"ACTIVE",startedAt:new Date(Date.now()-60000),expiresAt:new Date(Date.now()+86400000)}});
 for(const moduleCode of ["AI_ASSISTANT","TASKS_OPERATIONS","INTERNAL_REQUESTS","MEETINGS","CRM_PIPELINE","CRM_CUSTOMERS","FINANCE_BUDGETS","REPORTS","SUPPLIERS_PURCHASES"])await prisma.enterpriseModule.create({data:{organizationId:org.id,moduleCode,labelFr:moduleCode,labelEn:moduleCode,moduleCategory:"QA",isEnabled:true,requiresPlanLevel:"BUSINESS"}});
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
 const meetingCtx={...ctx,turnId:randomUUID()},meetingArgs={title:"QA physical meeting",description:"Synthetic physical meeting without invitees",startAt:"2027-01-05T09:00:00+01:00",endAt:"2027-01-05T10:00:00+01:00",physicalLocation:"QA room",newGroupName:"QA meeting group"};
 assert.equal(enterpriseActionInputs.ERP_MEETING_CREATE.safeParse({...meetingArgs,endAt:meetingArgs.startAt}).success,false);
 assert.equal(enterpriseActionInputs.ERP_MEETING_CREATE.safeParse({...meetingArgs,participants:[{userId:"other"}]}).success,false);
 const m=await confirm("ERP_MEETING_CREATE",meetingArgs,meetingCtx);
 const meetingCount=()=>prisma.enterpriseMeeting.count({where:{organizationId:org.id}});
 failReceipt=true;await assert.rejects(execute("ERP_MEETING_CREATE",meetingArgs,meetingCtx,m.id),/QA_RECEIPT_FAILURE/);failReceipt=false;
 assert.equal(await meetingCount(),0);
 assert.equal(await prisma.collaborationGroup.count({where:{organizationId:org.id}}),0);
 assert.equal((await prisma.aiToolConfirmation.findUniqueOrThrow({where:{id:m.id}})).status,"CONFIRMED");
 const meeting=await execute("ERP_MEETING_CREATE",meetingArgs,meetingCtx,m.id);
 assert.equal(meeting.result.status,"SCHEDULED");
 const row=await prisma.enterpriseMeeting.findUniqueOrThrow({where:{id:meeting.result.entityId},include:{participants:true}});
 assert.equal(row.organizerUserId,user.id);assert.equal(row.locationMode,"PHYSICAL");assert.equal(row.physicalLocation,meetingArgs.physicalLocation);assert.deepEqual(row.participants,[]);assert.ok(row.collaborationGroupId);const group=await prisma.collaborationGroup.findUniqueOrThrow({where:{id:row.collaborationGroupId},include:{members:true}});assert.equal(group.name,meetingArgs.newGroupName);assert.equal(group.visibility,"PRIVATE");assert.equal(group.organizationId,org.id);assert.equal(group.members.length,1);assert.equal(group.members[0].userId,user.id);
 assert.equal((await execute("ERP_MEETING_CREATE",meetingArgs,meetingCtx,m.id)).replayed,true);assert.equal(await meetingCount(),1);assert.equal(await prisma.collaborationGroup.count({where:{organizationId:org.id}}),1);
 await prisma.enterpriseModule.update({where:{organizationId_moduleCode:{organizationId:org.id,moduleCode:"MEETINGS"}},data:{isEnabled:false}});
 await assert.rejects(execute("ERP_MEETING_CREATE",meetingArgs,meetingCtx,m.id),/ENTERPRISE_ACTION_ACCESS_REVOKED/);
 console.log("QA #1252 meeting: canonical validation, no invitees, rollback, single effect, replay and revoked module PASS");


 const source=await prisma.enterpriseAiMessage.create({data:{organizationId:org.id,conversationId:conversation.id,role:"assistant",content:"QA confirmed business action"}});
 const studioCtx={...ctx,turnId:"artifact-action:"+source.id};
 const crmCode="ERP_CRM_PROSPECT_CREATE",budgetCode="ERP_BUDGET_DRAFT_CREATE";
 const crmArgs={legalName:"QA   Prospect "+tag,partyType:"ORGANIZATION",notes:"QA self-owned prospect"};
 const budgetArgs={title:"QA Budget "+tag,description:"Draft only",periodStart:"2026-12-01",periodEnd:"2026-12-31",currency:"CDF",lineName:"QA line",plannedAmount:"123.45"};
 const crmCount=()=>prisma.enterpriseLead.count({where:{organizationId:org.id}}),partyCount=()=>prisma.enterpriseBusinessParty.count({where:{organizationId:org.id}});
 const budgetCount=()=>prisma.enterpriseBudget.count({where:{organizationId:org.id}}),lineCount=()=>prisma.enterpriseBudgetLine.count({where:{organizationId:org.id}});
 const executeStudio=(code,values,confirmation)=>executePrepared(code,values,studioCtx,confirmation.id,source.id);
 const eventCount=()=>prisma.enterpriseOperationalEvent.count({where:{organizationId:org.id}});
 const outboxCount=()=>prisma.enterpriseDomainEvent.count({where:{organizationId:org.id}});
 const beforeEvents=await eventCount(),beforeOutbox=await outboxCount();
 assert.equal(enterpriseActionInputs[crmCode].safeParse({...crmArgs,ownerUserId:"other"}).success,false);
 assert.equal(enterpriseActionInputs[budgetCode].safeParse({...budgetArgs,plannedAmount:"1.001"}).success,false);
 assert.equal(enterpriseActionInputs[budgetCode].safeParse({...budgetArgs,periodEnd:"2026-11-30"}).success,false);
 const crmPreview=await preview(crmCode,crmArgs,studioCtx);
 assert.equal(crmPreview.createsProspectParty,true);assert.equal(crmPreview.mayTriggerConfiguredWorkflows,true);
 assert.equal(crmPreview.arguments.legalName,"QA Prospect "+tag);
 const crmConfirmation=await confirm(crmCode,crmArgs,studioCtx,"PENDING");
 assert.equal(await crmCount(),0);assert.equal(await partyCount(),0);
 await assert.rejects(unconfirmed(crmCode,crmArgs,studioCtx),/ACTION_CONFIRMATION_CONTEXT_REQUIRED/);
 await assert.rejects(execute(crmCode,crmArgs,studioCtx,crmConfirmation.id),/ACTION_CONFIRMATION_CONTEXT_REQUIRED/);
 await assert.rejects(executeStudio(crmCode,{...crmArgs,notes:"tampered"},crmConfirmation),/CONFIRMATION_INVALID_OR_EXPIRED/);
 failReceipt=true;await assert.rejects(executeStudio(crmCode,crmArgs,crmConfirmation),/QA_RECEIPT_FAILURE/);failReceipt=false;
 assert.equal(await crmCount(),0);assert.equal(await partyCount(),0);assert.equal(await eventCount(),beforeEvents);assert.equal(await outboxCount(),beforeOutbox);
 assert.equal((await prisma.aiToolConfirmation.findUniqueOrThrow({where:{id:crmConfirmation.id}})).status,"PENDING");
 const crm=await executeStudio(crmCode,crmArgs,crmConfirmation);
 const lead=await prisma.enterpriseLead.findUniqueOrThrow({where:{id:crm.result.entityId}});
 assert.equal(lead.status,"NEW");assert.equal(lead.ownerUserId,user.id);assert.equal(lead.businessPartyId,crm.result.relatedPartyId);
 const party=await prisma.enterpriseBusinessParty.findUniqueOrThrow({where:{id:lead.businessPartyId},include:{roles:true}});
 assert.equal(party.legalName,crmPreview.arguments.legalName);assert.deepEqual(party.roles.map(v=>v.roleCode),["PROSPECT"]);
 assert.equal(await crmCount(),1);assert.equal(await partyCount(),1);assert.equal(await eventCount(),beforeEvents+2);
 assert.equal((await executeStudio(crmCode,crmArgs,crmConfirmation)).replayed,true);
 const duplicateArgs={...crmArgs,notes:"Second attempt"};
 const duplicate=await confirm(crmCode,duplicateArgs,studioCtx,"PENDING");
 await assert.rejects(executeStudio(crmCode,duplicateArgs,duplicate),/LEAD_CANONICAL_PARTY_REQUIRES_SELECTION/);
 assert.equal(await crmCount(),1);assert.equal(await partyCount(),1);
 const budgetPreview=await preview(budgetCode,budgetArgs,studioCtx);
 assert.equal(budgetPreview.intendedStatus,"DRAFT");assert.equal(budgetPreview.budgetScenario,"BASE");
 const budgetConfirmation=await confirm(budgetCode,budgetArgs,studioCtx,"PENDING");
 const eventsBeforeBudget=await eventCount(),outboxBeforeBudget=await outboxCount();
 failReceipt=true;await assert.rejects(executeStudio(budgetCode,budgetArgs,budgetConfirmation),/QA_RECEIPT_FAILURE/);failReceipt=false;
 assert.equal(await budgetCount(),0);assert.equal(await lineCount(),0);assert.equal(await eventCount(),eventsBeforeBudget);assert.equal(await outboxCount(),outboxBeforeBudget);
 await prisma.enterpriseModule.update({where:{organizationId_moduleCode:{organizationId:org.id,moduleCode:"FINANCE_BUDGETS"}},data:{isEnabled:false}});
 await assert.rejects(executeStudio(budgetCode,budgetArgs,budgetConfirmation),/ENTERPRISE_ACTION_ACCESS_REVOKED/);
 await prisma.enterpriseModule.update({where:{organizationId_moduleCode:{organizationId:org.id,moduleCode:"FINANCE_BUDGETS"}},data:{isEnabled:true}});
 const budgetResult=await executeStudio(budgetCode,budgetArgs,budgetConfirmation);
 const budget=await prisma.enterpriseBudget.findUniqueOrThrow({where:{id:budgetResult.result.entityId},include:{lines:true}});
 assert.equal(budget.status,"DRAFT");assert.equal(budget.ownerUserId,user.id);assert.equal(budget.currency,"CDF");assert.equal(budget.lines.length,1);
 assert.equal(budget.lines[0].plannedAmount.toFixed(2),"123.45");
 assert.equal(await prisma.enterpriseBudgetCommitment.count({where:{organizationId:org.id}}),0);
 assert.equal(await prisma.enterpriseExpense.count({where:{organizationId:org.id}}),0);
 assert.equal(await prisma.enterprisePayment.count({where:{organizationId:org.id}}),0);
 assert.equal(await eventCount(),eventsBeforeBudget+1);assert.equal(await outboxCount(),outboxBeforeBudget+1);
 const budgetEvent=await prisma.enterpriseOperationalEvent.findFirstOrThrow({where:{organizationId:org.id,entityId:budget.id,eventType:"ENTERPRISE_BUDGET_CREATED"}});
 const queuedBudgetEvents=await prisma.enterpriseDomainEvent.findMany({where:{organizationId:org.id,entityId:budget.id,eventType:"ENTERPRISE_BUDGET_CREATED"}});
 assert.equal(queuedBudgetEvents.length,1);assert.equal(queuedBudgetEvents[0].idempotencyKey,"operational-event:"+budgetEvent.id);assert.equal(queuedBudgetEvents[0].payloadJson.toStatus,"DRAFT");
 assert.equal((await executeStudio(budgetCode,budgetArgs,budgetConfirmation)).replayed,true);assert.equal(await budgetCount(),1);
 await prisma.organizationMember.update({where:{id:member.id},data:{role:"MANAGER"}});
 await assert.rejects(executeStudio(budgetCode,budgetArgs,budgetConfirmation),/ENTERPRISE_ACTION_ACCESS_REVOKED|ENTERPRISE_ACTION_CREATE_DENIED/);
 await prisma.organizationMember.update({where:{id:member.id},data:{role:"OWNER"}});
 console.log("QA #1258 CRM and budget Studio: strict preview, source-confirmation binding, atomic effect/event/outbox/receipt rollback, duplicate protection, role/module revocation and replay PASS");
 const reportCode="ERP_PROCUREMENT_REPORT_GENERATE";
 const reportArgs={title:"QA purchases "+tag,description:"Authorized purchase summary",periodStart:"2026-12-01",periodEnd:"2026-12-31",currency:"CDF"};
 const reportCount=()=>prisma.enterpriseReport.count({where:{organizationId:org.id}});
 assert.equal(enterpriseActionInputs[reportCode].safeParse({...reportArgs,organizationId:"foreign"}).success,false);
 assert.equal(enterpriseActionInputs[reportCode].safeParse({...reportArgs,periodEnd:"2028-01-01"}).success,false);
 const reportPreview=await preview(reportCode,reportArgs,studioCtx);assert.equal(reportPreview.intendedStatus,"GENERATED");assert.equal(reportPreview.reportPublished,false);assert.equal(reportPreview.reportDateBasis,"COMPANY_DAY");
 const rc=await confirm(reportCode,reportArgs,studioCtx,"PENDING");assert.equal(await reportCount(),0);
 await assert.rejects(executeStudio(reportCode,reportArgs,rc),/Aucune donnée exploitable/);assert.equal(await reportCount(),0);
 // #1532: the first and the last instant of December in Kinshasa (UTC+1), then the first one of January.
 for(const [reference,currency,total,createdAt,status] of [["A","CDF","12.34","2026-12-31T22:59:59.999Z","DRAFT"],["B","CDF","20.01","2026-11-30T23:00:00.000Z","DRAFT"],["C","USD","99.00","2026-12-15T00:00:00.000Z","DRAFT"],["D","CDF","88.00","2026-12-31T23:00:00.000Z","DRAFT"]])await prisma.enterprisePurchase.create({data:{organizationId:org.id,reference:"QA-"+reference,title:"QA "+reference,currency,totalAmount:total,subtotalAmount:total,status,requestedByUserId:user.id,createdByUserId:user.id,createdAt:new Date(createdAt)}});
 const beforeReportEvents=await eventCount(),beforeReportOutbox=await outboxCount();
 failReceipt=true;await assert.rejects(executeStudio(reportCode,reportArgs,rc),/QA_RECEIPT_FAILURE/);failReceipt=false;
 assert.equal(await reportCount(),0);assert.equal(await eventCount(),beforeReportEvents);assert.equal(await outboxCount(),beforeReportOutbox);
 await prisma.enterpriseModule.update({where:{organizationId_moduleCode:{organizationId:org.id,moduleCode:"SUPPLIERS_PURCHASES"}},data:{isEnabled:false}});
 await assert.rejects(executeStudio(reportCode,reportArgs,rc),/ENTERPRISE_ACTION_CREATE_DENIED|ENTERPRISE_ACTION_ACCESS_REVOKED/);
 await prisma.enterpriseModule.update({where:{organizationId_moduleCode:{organizationId:org.id,moduleCode:"SUPPLIERS_PURCHASES"}},data:{isEnabled:true}});
 const reportReceipt=await executeStudio(reportCode,reportArgs,rc);const report=await prisma.enterpriseReport.findUniqueOrThrow({where:{id:reportReceipt.result.entityId}});
 assert.equal(report.status,"GENERATED");assert.equal(report.reportType,"PROCUREMENT_SUMMARY");assert.equal(report.generatedByUserId,user.id);assert.deepEqual(report.snapshotJson.data.byStatus,[{currency:"CDF",status:"DRAFT",amount:"32.35",count:2}]);
 assert.equal(await eventCount(),beforeReportEvents+1);assert.equal(await outboxCount(),beforeReportOutbox+1);
 assert.equal(report.periodEnd.toISOString(),"2026-12-31T23:59:59.999Z");assert.equal((await executeStudio(reportCode,reportArgs,rc)).replayed,true);assert.equal(await reportCount(),1);assert.equal(await prisma.enterprisePurchase.count({where:{organizationId:org.id}}),4);
 console.log("QA #1258 procurement report: canonical data, inclusive boundaries at the hour of the company, single currency, no data refusal, source revocation, atomic rollback, replay PASS");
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
 if(org){await prisma.enterpriseDomainEvent.deleteMany({where:{organizationId:org.id}});await prisma.enterpriseOperationalEvent.deleteMany({where:{organizationId:org.id}});await prisma.enterpriseReport.deleteMany({where:{organizationId:org.id}});await prisma.enterprisePurchase.deleteMany({where:{organizationId:org.id}});await prisma.enterpriseLead.deleteMany({where:{organizationId:org.id}});await prisma.enterpriseBusinessPartyRole.deleteMany({where:{organizationId:org.id}});await prisma.enterpriseBusinessParty.deleteMany({where:{organizationId:org.id}});await prisma.enterpriseBudgetLine.deleteMany({where:{organizationId:org.id}});await prisma.enterpriseBudget.deleteMany({where:{organizationId:org.id}});await prisma.aiToolExecution.deleteMany({where:{organizationId:org.id}});await prisma.aiToolConfirmation.deleteMany({where:{organizationId:org.id}});await prisma.enterpriseCoreEvent.deleteMany({where:{organizationId:org.id}}).catch(()=>{});await prisma.enterpriseTask.deleteMany({where:{organizationId:org.id}});await prisma.enterpriseRequest.deleteMany({where:{organizationId:org.id}});await prisma.enterpriseMeeting.deleteMany({where:{organizationId:org.id}});await prisma.collaborationGroup.deleteMany({where:{organizationId:org.id}});await prisma.organization.delete({where:{id:org.id}});}
 if(user)await prisma.user.delete({where:{id:user.id}});
 await prisma.$disconnect();
}
