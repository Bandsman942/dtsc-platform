import assert from "node:assert/strict";
import { workflowTestLoader } from "./lib/workflow-test-loader.mjs";

function harness(initialItems=[
  {id:"exam-a",testLabel:"Glycémie",resultText:null,unit:"mg/dL",referenceRange:"70–100",status:"ANALYZING"},
  {id:"exam-b",testLabel:"Créatinine",resultText:null,unit:"mg/L",referenceRange:"5–12",status:"ANALYZING"},
]){
  const organizationId="test-org";
  let request={id:"request-1",organizationId,status:"ANALYZING",legacyRecordId:"legacy-1",
    resultText:null,resultUnit:null,referenceRange:null,resultInterpretation:null,abnormalityLevel:null,updatedAt:new Date("2026-01-01T00:00:00Z")};
  let items=initialItems.map(x=>({...x,labRequestId:request.id,organizationId}));
  let events=[];
  let staleUpdate=false;
  let isolation=null;
  const database={
    healthLabRequest:{
      findFirst:async ({where})=>where.organizationId===organizationId&&where.id===request.id?{...request}:null,
    },
    $transaction:async (callback,options)=>{
      isolation=options?.isolationLevel;
      const previous=structuredClone({request,items,events});
      const tx={
        healthLabRequestItem:{
          findMany:async ({where})=>where.organizationId===organizationId&&where.labRequestId===request.id?items.map(x=>({...x})):[],
          update:async ({where,data})=>{const x=items.find(row=>row.id===where.id);if(!x)throw Error("NOT_FOUND");Object.assign(x,data);return {...x}},
          updateMany:async ({where,data})=>{let n=0;for(const x of items){if(x.organizationId===where.organizationId&&x.labRequestId===where.labRequestId){Object.assign(x,data);n++}}return {count:n}},
        },
        healthLabRequest:{
          updateMany:async ({where,data})=>{if(staleUpdate||where.organizationId!==organizationId||where.status!==request.status||where.updatedAt.getTime()!==request.updatedAt.getTime())return {count:0};Object.assign(request,data);return {count:1}},
          findFirstOrThrow:async ({where})=>{assert.equal(where.organizationId,organizationId);return {...request}},
        },
        enterpriseSectorRecord:{updateMany:async()=>({count:1})},
        healthLabEvent:{create:async ({data})=>{events.push({...data});return data}},
      };
      try{return await callback(tx)}catch(error){({request,items,events}=previous);throw error}
    },
  };
  const load=workflowTestLoader({
    "@/lib/prisma":{prisma:database},
    "@/lib/health-staff":{validateAssignableHealthProfessional:async()=>true},
  });
  const action=load("@/lib/health-laboratory").actionHealthLabRequest;
  return {
    action:(data,org=organizationId)=>action(org,request.id,"lab-user",data),
    state:()=>structuredClone({request,items,events,isolation}),
    stale:()=>{staleUpdate=true},
  };
}
function result(itemId,value,unit,referenceRange){
  return {itemId,resultText:value,unit,referenceRange,interpretation:"",
    abnormalityLevel:"NORMAL"};
}
const h=harness();
let state;
await h.action({action:"enter_result",itemResults:[
  result("exam-a","90","mg/dL","70–100"),
  result("exam-b","1.1","mg/L","5–12"),
]});
state=h.state();
assert.equal(state.isolation,"Serializable","Laboratory result updates must be serializable");
assert.equal(state.request.status,"PENDING_VALIDATION");
assert.equal(state.request.resultText,null,"No ambiguous parent result when request has multiple tests");
assert.equal(state.items[0].resultText,"90");
assert.equal(state.items[1].resultText,"1.1");
assert.notEqual(state.items[0].unit,state.items[1].unit);
await h.action({action:"validate_result"});
state=h.state();
assert.equal(state.request.status,"VALIDATED");
assert.ok(state.request.validatedById);
assert.ok(state.items.every(x=>x.resultText));
await h.action({action:"correct_result",reason:"Correction analytique motivée"});
state=h.state();
assert.equal(state.request.status,"PENDING_VALIDATION");
assert.equal(state.request.validatedById,null);
assert.equal(state.items[0].resultText,"90","Correction must preserve previous results until safely replaced");
assert.equal(state.items[1].resultText,"1.1");
const before=h.state();
await assert.rejects(h.action({action:"enter_result",itemResults:[result("exam-a","91","mg/dL","70–100")]}),/RESULT_ITEMS_INCOMPLETE/);
assert.deepEqual(h.state(),before,"Incomplete result set must not mutate data");
await assert.rejects(h.action({action:"enter_result",itemResults:[
  result("exam-a","91","mg/dL","70–100"),
  result("another-tenant","1.3","mg/L","5–12"),
]}),/RESULT_ITEM_INVALID/);
assert.deepEqual(h.state(),before,"Foreign item must not mutate data");
await assert.rejects(h.action({action:"enter_result",itemResults:[
  result("exam-a","91","mg/dL","70–100"),
  result("exam-a","91","mg/dL","70–100"),
]}),/RESULT_ITEMS_INCOMPLETE/);
assert.deepEqual(h.state(),before,"Duplicate result item IDs must not mutate data");
await assert.rejects(h.action({action:"enter_result",itemResults:[
  result("exam-a","91","mg/dL","70–100"),
  result("exam-b","1.3","mg/L","5–12"),
]},"other-tenant"),/NOT_FOUND/);
assert.deepEqual(h.state(),before,"Cross-tenant request must not mutate data");
h.stale();
await assert.rejects(h.action({action:"enter_result",itemResults:[
  result("exam-a","91","mg/dL","70–100"),
  result("exam-b","1.3","mg/L","5–12"),
]}),/STATE_CHANGED/);
assert.deepEqual(h.state(),before,"Concurrent status change must rollback");
const single=harness([{id:"single",testLabel:"Glycémie",resultText:null,status:"ANALYZING"}]);
await single.action({action:"enter_result",resultText:"95",resultUnit:"mg/dL"});
assert.equal(single.state().items[0].resultText,"95","Legacy one-test contract must remain functional");
assert.equal(single.state().request.resultText,"95");
await single.action({action:"validate_result"});
assert.equal(single.state().request.status,"VALIDATED");
console.log("✅ HEALTH-01 comportement labo : deux tests indépendants, sécurité tenant, erreurs atomiques, correction, concurrence, legacy unitaire");


// #1234: the real projection must strip nested clinical fields, including
// fields added to the patient/consultation models in the future.
const lab=workflowTestLoader({"@/lib/prisma":{prisma:{}},"@/lib/health-staff":{}})("@/lib/health-laboratory");
const privateText="FICTIONAL_CLINICAL_ONLY";
const fixture={id:"lab-test",organizationId:"org-a",status:"VALIDATED",
  clinicalIndication:privateText,medicalNotes:privateText,resultText:privateText,
  sampleNotes:privateText,sampleQuality:"CONTAMINATED",cancellationReason:privateText,correctionReason:privateText,
  internalNotes:privateText,laboratoryNotes:privateText,resultFileUrl:privateText,
  patient:{id:"patient-a",fullName:"Fictional patient",patientNumber:"PAT-A",
    knownAllergies:privateText,chronicTreatments:privateText,medicalNotes:privateText,futureClinicalColumn:privateText},
  consultation:{id:"consult-a",patientId:"patient-a",consultationNumber:"CNS-A",
    chiefComplaint:privateText,provisionalDiagnosis:privateText,finalDiagnosis:privateText,
    prescriptionText:privateText,historyOfPresentIllness:privateText,futureClinicalColumn:privateText,
    professional:{name:"Fictional clinician",email:privateText}},
  items:[{resultText:privateText}],events:[{summary:privateText}]};
const masked=lab.maskHealthLabSensitive(fixture,false);
assert.ok(!JSON.stringify(masked).includes(privateText));
assert.equal(masked.patient.fullName,"Fictional patient");
assert.equal(masked.consultation.consultationNumber,"CNS-A");
assert.equal(masked.consultation.professional.name,"Fictional clinician");
assert.equal(masked.sampleQuality,null);
assert.equal(masked.items.length,0);assert.equal(masked.events.length,0);
assert.equal(lab.maskHealthLabSensitive(fixture,true),fixture);
assert.equal(fixture.patient.knownAllergies,privateText,"Projection must not mutate source");
const mutation=lab.maskHealthLabSensitive({id:"lab-test",resultText:privateText,correctionReason:privateText},false);
assert.ok(!JSON.stringify(mutation).includes(privateText));assert.equal(mutation.id,"lab-test");
assert.equal(lab.maskHealthLabSensitive({patient:null,consultation:null},false).consultation,null);

// Exercise the actual permission resolver, not a string-only assertion.
let assignment={organizationId:"org-a",userId:"actor",status:"ACTIVE",availabilityStatus:"AVAILABLE",permissionsJson:["health.laboratory.view_sensitive"]};
const staff=workflowTestLoader({
  "@/lib/enterprise-sector-templates":{},
  "@/lib/prisma":{prisma:{healthStaffAssignment:{findFirst:async({where})=>{
    assert.equal(where.availabilityStatus.not,"SUSPENDED");
    return assignment.organizationId===where.organizationId&&assignment.userId===where.userId&&
      assignment.status===where.status&&assignment.availabilityStatus!==where.availabilityStatus.not?assignment:null;
  }}}},
})("@/lib/health-staff-access");
const permission=()=>staff.getHealthStaffMedicalPermissions("actor","org-a");
assert.equal((await permission()).includes("health.laboratory.view_sensitive"),true);
assignment.availabilityStatus="SUSPENDED";assert.equal((await permission()).length,0);
assignment.availabilityStatus="AVAILABLE";assignment.status="ARCHIVED";assert.equal((await permission()).length,0);
assignment.status="ACTIVE";assignment.organizationId="org-b";assert.equal((await permission()).length,0);
assignment.organizationId="org-a";assignment.permissionsJson=["health.laboratory.view_sensitive",null,3];assert.equal((await permission()).length,1);
console.log("HEALTH-01 #1234: nested PHI redaction and clinical suspension behavior");


// Exercise actual HTTP handlers with fake clinical data and mocked persistence.
// The real Zod schemas, RBAC resolver and projection are used.
let canView=false, suspended=false, failure=false, calls=0, patientReads=0, consultationReads=0;
let auditRows=[];
const mockUser={userId:"actor"};
const routeDb={
  healthStaffAssignment:{findFirst:async({where})=>where.organizationId==="org-a"&&where.userId==="actor"&&where.status==="ACTIVE"&&!suspended?{
    permissionsJson:["health.laboratory.update_request","health.laboratory.correct_validated_result",...(canView?["health.laboratory.view_sensitive"]:[])]
  }:null},
  healthLabRequest:{
    findFirst:async({where,include})=>{
      assert.equal(where.organizationId,"org-a");
      assert.notEqual(include.patient,true);assert.notEqual(include.consultation,true);
      assert.equal(include.patient.select.knownAllergies,undefined);
      assert.equal(include.consultation.select.chiefComplaint,canView);
      return fixture;
    },
    findMany:async({where,include})=>{assert.equal(where.organizationId,"org-a");assert.equal(include.consultation.select.chiefComplaint,undefined);return [fixture]},
  },
  healthPatient:{findMany:async()=>{patientReads++;return []}},
  healthConsultation:{findMany:async()=>{consultationReads++;return []}},
  healthLabTestCatalog:{findMany:async()=>[]},
};
const routeLoad=workflowTestLoader({
  "next/server":{NextResponse:{json:(data,init={})=>Response.json(data,init)}},
  "@/lib/auth":{getSession:async()=>mockUser},
  "@/lib/audit":{writeAuditLog:async(row)=>auditRows.push(row.metadata),writeApiLog:async()=>{}},
  "@/lib/prisma":{prisma:routeDb},
  "@/lib/enterprise-sector-templates":{ENTERPRISE_MANAGER_ROLES:new Set(["OWNER"]),requireEnterpriseMembership:async(_session,org)=>org==="org-a"?{role:"OWNER",organization:{sectorCode:"HEALTH_CARE"}}:null,canAccessEnterpriseModule:async()=>true},
  "@/lib/rate-limit":{getRateLimitKey:()=> "test",rateLimit:async()=>({ok:true})},
  "@/lib/request-security":{isSameOriginRequest:()=>true},
  "@/lib/health-staff":{listAssignableHealthStaff:async()=>[]},
  "@/lib/health-laboratory":{...lab,
    updateHealthLabRequest:async()=>{calls++;if(failure)throw Error(privateText);return fixture},
    actionHealthLabRequest:async()=>{calls++;if(failure)throw Error(privateText);return fixture},
  },
});
const prefix="@/app/api/enterprise/[organizationId]/healthcare/laboratory";
const detailRoute=routeLoad(prefix+"/[requestId]/route");
const actionRoute=routeLoad(prefix+"/[requestId]/actions/route");
const listRoute=routeLoad(prefix+"/route");
const params=(org="org-a")=>({params:Promise.resolve({organizationId:org,requestId:"lab-test"})});
const request=(method="GET",body)=>new Request("https://test.invalid/lab",{method,...(body?{body:JSON.stringify(body),headers:{"Content-Type":"application/json"}}:{})});
const noLeak=async(response,status)=>{
  assert.equal(response.status,status);
  assert.equal(response.headers.get("Cache-Control"),"private, no-store");
  assert.ok(!(await response.text()).includes(privateText));
};
await noLeak(await detailRoute.GET(request(),params()),200);
await noLeak(await listRoute.GET(request(),params()),200);
assert.equal(patientReads,0);assert.equal(consultationReads,0);
await noLeak(await detailRoute.PATCH(request("PATCH",{reason:privateText}),params()),200);
await noLeak(await actionRoute.POST(request("POST",{action:"correct_result",reason:privateText}),params()),200);
assert.equal(calls,2);assert.ok(!JSON.stringify(auditRows).includes(privateText));
failure=true;
await noLeak(await detailRoute.PATCH(request("PATCH",{reason:privateText}),params()),409);
await noLeak(await actionRoute.POST(request("POST",{action:"correct_result",reason:privateText}),params()),409);
failure=false;canView=true;
const allowedDetail=await detailRoute.GET(request(),params());
assert.equal(allowedDetail.status,200);assert.equal((await allowedDetail.json()).request.resultText,privateText);
assert.equal((await listRoute.GET(request(),params())).status,200);
assert.equal(consultationReads,1);
suspended=true;canView=false;
await noLeak(await detailRoute.GET(request(),params()),200);
const countBefore=calls;
assert.equal((await detailRoute.PATCH(request("PATCH",{reason:privateText}),params())).status,403);
assert.equal((await actionRoute.POST(request("POST",{action:"correct_result",reason:privateText}),params())).status,403);
assert.equal(calls,countBefore);
assert.equal((await detailRoute.GET(request(),params("org-b"))).status,403);
console.log("HEALTH-01 #1234: real GET/PATCH/action handlers, masking, denied writes and sanitized errors");
