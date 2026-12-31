import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { workflowTestLoader } from "./lib/workflow-test-loader.mjs";
const url=new URL(process.env.DATABASE_URL||"postgresql://invalid/invalid");
assert.ok(["localhost","127.0.0.1"].includes(url.hostname)&&url.pathname==="/dtsc_quality_test","isolated quality DB required");
process.env.HEALTH_DATA_ENCRYPTION_KEY=randomBytes(32).toString("base64");
process.env.HEALTH_DATA_ENCRYPTION_REQUIRED="true";
const raw=new PrismaClient();
const loader=workflowTestLoader({});
const prisma=raw.$extends(loader("@/lib/health-field-encryption").healthFieldEncryption);
const suffix=randomUUID(), org="qa-dpi-"+suffix, other="qa-dpi-other-"+suffix, actor="qa-dpi-actor-"+suffix;
let session={userId:actor,activeOrganizationId:org};
let sourceAllowed=true, audit=[];
const source=async()=>sourceAllowed?{canViewSensitive:true,canView:true,canViewRestricted:false}:null;
const load=workflowTestLoader({
  "@/lib/prisma":{prisma},
  "@/lib/auth":{getSession:async()=>session},
  "@/lib/enterprise-sector-templates":{requireEnterpriseMembership:async(s,o)=>s.activeOrganizationId===o?{organization:{sectorCode:"HEALTH_CARE"},role:"MEMBER"}:null,canAccessEnterpriseModule:async()=>true,ENTERPRISE_MANAGER_ROLES:new Set()},
  "@/lib/rate-limit":{getRateLimitKey:()=>"qa",rateLimit:async()=>({ok:true})},
  "@/lib/audit":{writeApiLog:async()=>{},writeAuditLog:async(data)=>audit.push({action:data.action,entityId:data.entityId})},
  "@/lib/health-patient-access":{getHealthPatientAccess:source},
  "@/lib/health-consultation-access":{getHealthConsultationAccess:source},
  "@/lib/health-laboratory-access":{getHealthLaboratoryAccess:source},
  "@/lib/health-pharmacy-access":{getHealthPharmacyAccess:source},
  "@/lib/health-document-access":{getHealthDocumentAccess:source},
});
const base="@/app/api/enterprise/[organizationId]/healthcare/medical-records";
const register=load(base+"/route"), detail=load(base+"/[recordId]/route"), items=load(base+"/[recordId]/items/route");
const req=(method,query="",body,origin="http://localhost")=>new Request("http://localhost/dpi?"+query,{method,headers:{origin,"content-type":"application/json"},...(body?{body:JSON.stringify(body)}:{})});
const call=(route,method,recordId,query="",body,organizationId=org,origin)=>route[method](req(method,query,body,origin),{params:Promise.resolve({organizationId,recordId})});
async function check(response,status){
  const body=await response.json();assert.equal(response.status,status,JSON.stringify(body));assert.equal(response.headers.get("cache-control"),"private, no-store");return body;
}
const levels=["health.medical_records.view_sensitive","health.medical_records.create","health.medical_records.update","health.medical_records.archive","health.medical_records.confidential_notes"];
let assignment, director, doctor, recordId;
const grants=async(list,position=doctor)=>raw.healthStaffAssignment.update({where:{id:assignment.id},data:{permissionsJson:list,enterprisePositionId:position.id}});
const current=async()=> (await check(await call(detail,"GET",recordId),200)).record;
const patient=async(o,n)=>raw.healthPatient.create({data:{organizationId:o,patientNumber:"QA-"+n,fullName:"QA synthetic "+n,sex:"F",phonePrimary:"QA",address:"QA",emergencyContactName:"QA",emergencyContactPhone:"QA",createdById:actor}});
try{
  await raw.user.create({data:{id:actor,name:"QA synthetic",email:actor+"@example.test",passwordHash:"qa-only",role:"CLIENT",status:"ACTIVE"}});
  for(const id of [org,other])await raw.organization.create({data:{id,name:"QA synthetic",slug:id,status:"ACTIVE",organizationType:"CLIENT",sectorCode:"HEALTH_CARE",createdByDtscUserId:actor}});
  const member=await raw.organizationMember.create({data:{organizationId:org,userId:actor,status:"ACTIVE"}});
  const unit=await raw.enterpriseDepartment.create({data:{organizationId:org,departmentCode:"QA",labelFr:"QA",labelEn:"QA"}});
  doctor=await raw.enterprisePosition.create({data:{organizationId:org,positionCode:"DOCTOR",labelFr:"QA",labelEn:"QA"}});
  director=await raw.enterprisePosition.create({data:{organizationId:org,positionCode:"MEDICAL_DIRECTOR",labelFr:"QA",labelEn:"QA"}});
  assignment=await raw.healthStaffAssignment.create({data:{organizationId:org,organizationMemberId:member.id,userId:actor,enterprisePositionId:doctor.id,enterpriseDepartmentId:unit.id,createdById:actor,permissionsJson:levels}});
  const [p,foreign]=await Promise.all([patient(org,"patient"),patient(other,"patient")]);
  await check(await call(register,"POST",null,"",{patientId:foreign.id,summary:"QA"}),400);
  await check(await call(register,"POST",null,"",{patientId:p.id,summary:"QA",confidentialityLevel:"HIGHLY_CONFIDENTIAL"}),403);
  recordId=(await check(await call(register,"POST",null,"",{patientId:p.id,summary:"QA clinical confidential"}),201)).record.id;
  await check(await call(register,"POST",null,"",{patientId:p.id}),409);
  const r=await current();
  const concurrent=await Promise.all(["QA first","QA second"].map(summary=>call(detail,"PATCH",recordId,"",{summary,expectedUpdatedAt:r.updatedAt})));
  assert.deepEqual(concurrent.map(x=>x.status).sort(),[200,409]);
  assert.notEqual((await current()).updatedAt,r.updatedAt);
  await check(await call(detail,"GET",recordId,"",undefined,other),403);
  await check(await call(detail,"PATCH",recordId,"",{summary:"QA",expectedUpdatedAt:(await current()).updatedAt},org,"https://foreign.test"),403);
  await check(await call(items,"POST",recordId,"",{entity:"confidential_note",title:"QA director",content:"QA secret",visibility:"MEDICAL_DIRECTOR_ONLY",expectedUpdatedAt:(await current()).updatedAt}),403);
  await grants(levels,director);
  await check(await call(items,"POST",recordId,"",{entity:"confidential_note",title:"QA director",content:"QA director only",visibility:"MEDICAL_DIRECTOR_ONLY",expectedUpdatedAt:(await current()).updatedAt}),201);
  await check(await call(items,"POST",recordId,"",{entity:"confidential_note",title:"QA team",content:"QA team only",visibility:"MEDICAL_TEAM",expectedUpdatedAt:(await current()).updatedAt}),201);
  const dirNotes=await check(await call(detail,"GET",recordId,"view=timeline&kind=note"),200);
  assert.equal(dirNotes.entries.length,2);
  await grants(levels);
  const teamNotes=await check(await call(detail,"GET",recordId,"view=timeline&kind=note"),200);
  assert.equal(teamNotes.entries.length,1);assert.equal(teamNotes.entries[0].title,"QA team");
  const history=await prisma.healthMedicalHistoryItem.create({data:{organizationId:org,medicalRecordId:recordId,patientId:p.id,category:"MEDICAL",label:"QA history",createdById:actor}});
  const date=new Date("2026-12-01T08:00:00Z");
  for(let i=0;i<18;i++)await raw.healthAdmission.create({data:{organizationId:org,patientId:p.id,requestKey:randomUUID(),admissionType:"INPATIENT",status:"DISCHARGED",admittedAt:date,closedAt:date,closedById:actor,createdById:actor}});
  await raw.healthAdmission.create({data:{organizationId:other,patientId:foreign.id,requestKey:randomUUID(),admissionType:"INPATIENT",status:"OPEN",admittedAt:date,createdById:actor}});
  await prisma.healthConsultation.create({data:{organizationId:org,patientId:p.id,consultationNumber:"QA-C",professionalId:actor,consultationDate:date,consultationType:"GENERAL",chiefComplaint:"QA complaint",reason:"QA",createdById:actor}});
  for(const validated of [true,false])await prisma.healthLabRequest.create({data:{organizationId:org,patientId:p.id,medicalRecordId:recordId,labRequestNumber:"QA-L"+validated,requestedById:actor,testLabel:"QA lab "+validated,requestedAt:date,resultText:"QA result "+validated,status:validated?"VALIDATED":"RESULT_ENTERED",validatedAt:validated?date:null,createdById:actor}});
  await prisma.healthLabRequest.create({data:{organizationId:org,patientId:p.id,medicalRecordId:recordId,labRequestNumber:"QA-Lcorrected",requestedById:actor,testLabel:"QA lab corrected",requestedAt:date,resultText:"QA corrected result",status:"PENDING_VALIDATION",validatedAt:date,createdById:actor}});
  const product=await raw.healthPharmacyProduct.create({data:{organizationId:org,productCode:"QA-P",name:"QA product",category:"QA",unit:"unit",createdById:actor}});
  const movement=await raw.healthPharmacyStockMovement.create({data:{organizationId:org,productId:product.id,movementType:"DISPENSATION",quantity:1,stockBefore:2,stockAfter:1,patientId:p.id,reason:"QA",createdById:actor}});
  await raw.healthPharmacyDispensation.create({data:{organizationId:org,patientId:p.id,productId:product.id,movementId:movement.id,quantity:1,dispensedById:actor,dispensedAt:date}});
  await raw.healthDocument.create({data:{organizationId:org,medicalRecordId:recordId,patientId:p.id,documentNumber:"QA-D",title:"QA document",documentType:"MEDICAL_REPORT",sourceModule:"MEDICAL_RECORD",confidentialityLevel:"MEDICAL_SENSITIVE",createdById:actor,storageKey:"QA-private-storage"}});
  await raw.healthDocument.create({data:{organizationId:org,medicalRecordId:recordId,patientId:p.id,documentNumber:"QA-R",title:"QA restricted",documentType:"MEDICAL_REPORT",sourceModule:"MEDICAL_RECORD",confidentialityLevel:"RESTRICTED",createdById:actor}});
  const labs=await check(await call(detail,"GET",recordId,"view=timeline&kind=laboratory"),200);
  assert.equal(labs.entries.find(x=>x.title==="QA lab true").description,"QA result true");assert.equal(labs.entries.find(x=>x.title==="QA lab false").description,null);assert.equal(labs.entries.find(x=>x.title==="QA lab corrected").description,null);
  const docs=await check(await call(detail,"GET",recordId,"view=timeline&kind=document"),200);
  assert.equal(docs.entries.length,1);assert.ok(!JSON.stringify(docs).includes("QA-private-storage"));
  assert.equal((await check(await call(detail,"GET",recordId,"view=timeline&kind=pharmacy"),200)).entries.length,1);
  let cursor=null, keys=new Set(), count=0;
  do{
    const params=new URLSearchParams({view:"timeline",kind:"all"});if(cursor)params.set("cursor",cursor);
    const result=await check(await call(detail,"GET",recordId,params.toString()),200);
    for(const entry of result.entries){const key=entry.kind+entry.id;assert.ok(!keys.has(key));keys.add(key);if(entry.kind==="stay")count++}
    cursor=result.nextCursor;
  }while(cursor);
  assert.equal(count,18);
  sourceAllowed=false;
  await check(await call(detail,"GET",recordId,"view=timeline&kind=laboratory"),403);
  assert.ok(!(await check(await call(detail,"GET",recordId,"view=timeline"),200)).sources.includes("laboratory"));
  sourceAllowed=true;
  await grants(["health.medical_records.view_sensitive","health.medical_records.update"]);
  await check(await call(detail,"PATCH",recordId,"",{action:"archive",reason:"QA",expectedUpdatedAt:(await current()).updatedAt}),403);
  await check(await call(detail,"GET",recordId,"view=timeline&kind=note"),403);
  await grants([]);
  const admin=await current();assert.equal(admin.clinicalVisible,false);assert.equal(admin.summary,undefined);
  await check(await call(detail,"GET",recordId,"view=timeline"),403);
  assert.ok(!JSON.stringify(await check(await call(register,"GET",null,"q=synthetic"),200)).includes("QA clinical confidential"));
  await grants(levels,director);
  await check(await call(detail,"PATCH",recordId,"",{confidentialityLevel:"HIGHLY_CONFIDENTIAL",expectedUpdatedAt:(await current()).updatedAt}),200);
  await grants(levels);assert.equal((await current()).clinicalVisible,false);
  await check(await call(detail,"GET",recordId,"view=timeline"),403);
  await grants(levels,director);
  await check(await call(items,"PATCH",recordId,"",{entity:"history",itemId:history.id,action:"archive",reason:"QA",expectedUpdatedAt:(await current()).updatedAt}),200);
  await check(await call(items,"PATCH",recordId,"",{entity:"history",itemId:"foreign",action:"archive",reason:"QA",expectedUpdatedAt:(await current()).updatedAt}),409);
  await check(await call(detail,"PATCH",recordId,"",{action:"archive",reason:"QA secret reason",expectedUpdatedAt:(await current()).updatedAt}),200);
  await check(await call(items,"POST",recordId,"",{entity:"history",category:"MEDICAL",label:"QA denied",expectedUpdatedAt:(await current()).updatedAt}),409);
  assert.notEqual((await raw.healthMedicalRecord.findUnique({where:{id:recordId}})).archiveReason,"QA secret reason");
  assert.ok(audit.some(x=>x.action==="HEALTH_DPI_TIMELINE_READ"));
  console.log("SIH #1494 DPI PostgreSQL: real routes/transactions, source projections, confidentiality, concurrency, lifecycle, keyset, encryption and tenant QA PASS");
}finally{
  const scope={organizationId:{in:[org,other]}};
  for(const model of ["healthDocument","healthPharmacyDispensation","healthPharmacyStockMovement","healthPharmacyProduct","healthLabRequest","healthConsultation","healthAdmission","healthConfidentialNote","healthMedicalHistoryItem","healthMedicalAlert","healthAllergy","healthCurrentTreatment","healthMedicalRecordEvent","healthMedicalRecord","healthPatient","healthStaffAssignment","enterprisePosition","enterpriseDepartment","organizationMember","enterpriseSectorRecord"]) await raw[model].deleteMany({where:scope});
  await raw.organization.deleteMany({where:{id:{in:[org,other]}}});await raw.user.deleteMany({where:{id:actor}});await raw.$disconnect();
}
