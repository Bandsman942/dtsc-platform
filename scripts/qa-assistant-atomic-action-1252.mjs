import assert from "node:assert/strict";
import { workflowTestLoader } from "./lib/workflow-test-loader.mjs";
let state={confirmation:"CONFIRMED",tasks:0,receipt:null};
let failReceipt=false,allowed=true,active=true;
const binding={userId:"user",organizationId:"org",conversationId:"conv",turnId:"turn"};
const ctx={...binding,session:{activeOrganizationId:"org",activeContext:"ORGANIZATION",userId:"user"}};
const args={title:"Test task",description:"Test description",priority:"NORMAL"};
const load=workflowTestLoader({
 "@/lib/billing/entitlements":{getOrganizationEntitlements:async()=>({limits:{enterpriseAiActionDraftsEnabled:true}})},
 "@/lib/enterprise/module-access":{resolveEnterpriseActionTransactionAccess:async()=>allowed},
 "@/lib/enterprise-ai/access":{getEnterpriseAiAccess:async()=>({canUseActionDrafts:allowed})},
 "@/lib/enterprise/core-v2/access":{getEnterpriseCoreV2Access:async()=>({canCreate:allowed})},
 "@/lib/enterprise/core-v2/service":{createEnterpriseTaskInTransaction:async tx=>{tx.effect();return{id:"task",status:"TODO",revision:1}},createEnterpriseRequestInTransaction:async()=>{throw Error("not tested")}},
 "@/lib/prisma":{prisma:{$transaction:async(fn,opts)=>{assert.equal(opts.isolationLevel,"Serializable");const draft=structuredClone(state);const tx={
  organizationMember:{findFirst:async()=>active?{id:"member",role:"OWNER"}:null},
  enterpriseAiSetting:{findUnique:async()=>({enabled:true,allowActionDrafts:true})},
  enterpriseAiConversation:{findFirst:async()=>({id:"conv"})},appSetting:{findUnique:async()=>null},
  aiToolConfirmation:{updateMany:async({where})=>{if(draft.confirmation!=="CONFIRMED"||where.id!=="confirmation"||where.userId!=="user"||where.organizationId!=="org"||where.conversationId!=="conv"||where.turnId!=="turn"||where.toolCode!=="ERP_TASK_CREATE")return{count:0};draft.confirmation="CONSUMED";return{count:1}}},
  aiToolExecution:{findUnique:async()=>draft.receipt,create:async({data})=>{if(failReceipt)throw Error("RECEIPT_FAILURE");draft.receipt={id:"receipt",...data};return{id:"receipt"}}},
  effect:()=>draft.tasks++,
 };const result=await fn(tx);state=draft;return result;}}},
});
const {executeConfirmedEnterpriseActionAtomically:execute}=load("@/lib/ai/tools/executors/enterprise-actions");
const call=(id="confirmation",context=ctx)=>execute("ERP_TASK_CREATE",args,context,id);
await assert.rejects(call("wrong"),/CONFIRMATION_INVALID_OR_EXPIRED/);
assert.equal(state.tasks,0);
failReceipt=true;await assert.rejects(call(),/RECEIPT_FAILURE/);assert.deepEqual(state,{confirmation:"CONFIRMED",tasks:0,receipt:null});
failReceipt=false;const result=await call();assert.equal(result.auditId,"receipt");assert.equal(state.tasks,1);assert.equal(state.confirmation,"CONSUMED");
assert.equal((await call()).replayed,true);assert.equal(state.tasks,1);
await assert.rejects(call("different"),/ACTION_EXECUTION_ALREADY_RECORDED/);
allowed=false;await assert.rejects(call(),/ENTERPRISE_ACTION_AI_ACCESS_DENIED/);
allowed=true;active=false;await assert.rejects(call(),/ENTERPRISE_ACTION_ACCESS_REVOKED/);
console.log("QA #1252 atomic candidate: simulated transaction receipt failure, replay and revocation PASS (mock, not PostgreSQL proof)");
