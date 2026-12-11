import assert from "node:assert/strict";
import {workflowTestLoader} from "./lib/workflow-test-loader.mjs";
let session={userId:"qa-user",activeContext:"ORGANIZATION",activeOrganizationId:"qa-org"}, allowed=true, sourceOwner=true, specialized=false, limit=true, revokeDuringPreview=false;
const contracts=workflowTestLoader({})("@/lib/ai/tools/enterprise-action-contract");
const load=workflowTestLoader({
 "server-only":{},
 "next/server":{NextResponse:{json:(body,init)=>Response.json(body,init)}},
 "@/lib/auth":{getSession:async()=>session},
 "@/lib/prisma":{prisma:{enterpriseAiConversation:{findFirst:async({where})=>where.intelligenceProfileCode===null&&!specialized?{id:"qa-conv"}:null}}},
 "@/lib/settings":{getAppSettings:async()=>({chatbotEnabled:true,maintenanceMode:false})},
 "@/lib/enterprise-ai/access":{getEnterpriseAiAccess:async()=>({canChat:true,canUseActionDrafts:allowed})},
 "@/lib/request-security":{isSameOriginRequest:req=>req.headers.get("origin")==="https://qa.example.test"},
 "@/lib/rate-limit":{rateLimit:async()=>({ok:limit}),getRateLimitKey:()=> "qa"},
 "@/lib/ai/assistant-artifact-service":{findAuthorizedArtifactSource:async()=>sourceOwner?{conversationId:"qa-conv",canEdit:true}:null},
 "@/lib/ai/tools/executors/enterprise-actions":{prepareEnterpriseAction:async(code,args,ctx)=>{assert.equal(ctx.organizationId,"qa-org");assert.equal(ctx.userId,"qa-user");if(revokeDuringPreview)allowed=false;return contracts.enterpriseActionPreview(code,args);}}
});
const {handleEnterpriseActionPreview:handle}=load("@/lib/ai/assistant-action-preview-service");
const args={title:" QA task ",description:"Review exact evidence",priority:"NORMAL",dueAt:"2026-12-31T12:00:00+01:00"};
const payload={messageId:"qa-message",toolCode:"ERP_TASK_CREATE",arguments:args};
const call=(body=payload,origin="https://qa.example.test")=>handle(new Request("https://qa.example.test/api/chat/v2?operation=enterprise-action-preview",{method:"POST",headers:{origin},body:JSON.stringify(body)}));
const response=await call();assert.equal(response.status,200);
const result=await response.json();assert.equal(result.executionAvailable,false);assert.equal(result.preview.businessRecordsChanged,false);assert.equal(result.preview.assignment,"SELF");assert.equal(result.preview.arguments.title,"QA task");assert.equal(result.preview.arguments.dueAt,args.dueAt);
assert.equal((await call({...payload,arguments:{...args,assignedToUserId:"other"}})).status,400);
assert.equal((await call({...payload,toolCode:"FINANCE_PAYMENTS_READ"})).status,400);
assert.equal((await call(payload,"https://foreign.example.test")).status,403);
sourceOwner=false;assert.equal((await call()).status,403);sourceOwner=true;
specialized=true;assert.equal((await call()).status,403);specialized=false;
allowed=false;assert.equal((await call()).status,403);allowed=true;
limit=false;assert.equal((await call()).status,429);limit=true;
revokeDuringPreview=true;assert.equal((await call()).status,403);revokeDuringPreview=false;allowed=true;
const req=await (await call({...payload,toolCode:"ERP_INTERNAL_REQUEST_DRAFT_CREATE",arguments:{...args,requestType:"FOLLOW_UP"}})).json();
assert.equal(req.preview.intendedStatus,"DRAFT");assert.equal(req.preview.submitsForApproval,false);
console.log("QA #1252 action preview handler: 16 assertions PASS (fixture authorization boundaries; no execution)");

const meeting={title:"QA meeting",description:"Agenda",startAt:"2027-01-05T09:00:00+01:00",endAt:"2027-01-05T10:00:00+01:00",physicalLocation:"QA room",newGroupName:"QA meeting group"};
const meetingPreview=await call({...payload,toolCode:"ERP_MEETING_CREATE",arguments:meeting});
assert.equal(meetingPreview.status,200);assert.equal((await meetingPreview.json()).preview.intendedStatus,"SCHEDULED");
assert.equal((await call({...payload,toolCode:"ERP_MEETING_CREATE",arguments:{...meeting,endAt:meeting.startAt}})).status,400);
assert.equal((await call({...payload,toolCode:"ERP_MEETING_CREATE",arguments:{...meeting,participants:["other"]}})).status,400);
console.log("QA #1252 meeting preview strict input PASS");
