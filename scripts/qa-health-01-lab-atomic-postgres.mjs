import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { workflowTestLoader } from "./lib/workflow-test-loader.mjs";

const url=new URL(process.env.DATABASE_URL??"");
if(!["postgresql:","postgres:"].includes(url.protocol)||!["localhost","127.0.0.1","[::1]"].includes(url.hostname))throw Error("LOCAL_POSTGRES_ONLY");
const prisma=new PrismaClient();
const key=randomUUID(),org="qa-lab-"+key,other="qa-lab-other-"+key;
const actor="qa-lab-a-"+key,second="qa-lab-b-"+key;
const patients=[],consultations=[],records=[];
const requestIds=[],legacyIds=[];
let catalog=[];
const createPatient=async(organizationId,tag)=>{
  const patient=await prisma.healthPatient.create({data:{organizationId,patientNumber:tag,fullName:"FICTITIOUS_QA",sex:"F",phonePrimary:"TEST",address:"TEST",emergencyContactName:"TEST",emergencyContactRelationship:"TEST",emergencyContactPhone:"TEST",createdById:actor}});
  patients.push(patient.id);
  const consultation=await prisma.healthConsultation.create({data:{organizationId,patientId:patient.id,consultationNumber:tag,professionalId:actor,consultationType:"GENERAL",chiefComplaint:"QA_ONLY",reason:"QA_ONLY",createdById:actor}});
  consultations.push(consultation.id);
  const record=await prisma.healthMedicalRecord.create({data:{organizationId,patientId:patient.id,recordNumber:tag,createdById:actor}});
  records.push(record.id);
  return {patient,consultation,record};
};
const makeRequest=async(status,person)=>{
  const r=await plain.createHealthLabRequest(org,actor,{
    patientId:person.patient.id,consultationId:person.consultation.id,requestedById:actor,
    mainTestId:catalog[0].id,testIds:catalog.map(x=>x.id),sampleType:"BLOOD",
    priority:"ROUTINE",confidentialityLevel:"MEDICAL_STANDARD",
  });
  requestIds.push(r.id);legacyIds.push(r.legacyRecordId);
  const created=await snapshot(r.id);
  assert.equal(created.items.length,2);
  assert.deepEqual(created.items.map(x=>x.testCatalogId).sort(),catalog.map(x=>x.id).sort());
  assert.equal(created.events.length,1);
  assert.equal(created.medicalRecordId,person.record.id);
  if(status!=="REQUESTED"){
    // Fixture setup only: advance to a valid pending state using the real
    // service. Never bypass the service in the scenarios being certified.
    await plain.actionHealthLabRequest(org,r.id,actor,{action:"collect_sample",sampleType:"BLOOD"});
    await plain.actionHealthLabRequest(org,r.id,actor,{action:"start_analysis"});
    await plain.actionHealthLabRequest(org,r.id,actor,{action:"enter_result",itemResults:created.items.map((item,index)=>({itemId:item.id,resultText:"BASE"+index}))});
  }
  assert.equal((await snapshot(r.id)).status,status);
  return r;
};
const snapshot=id=>prisma.healthLabRequest.findUniqueOrThrow({where:{id},include:{items:{orderBy:{id:"asc"}},events:{orderBy:{createdAt:"asc"}}}});
const plain=workflowTestLoader({"@/lib/prisma":{prisma}})("@/lib/health-laboratory");
// Synchronize the two actual service calls just after their initial database
// snapshot. Only the timing is instrumented; all SQL and transactions are real.
function paired(){
  let reads=0,release;
  const gate=new Promise(resolve=>{release=resolve});
  const db={
    healthLabRequest:{findFirst:async args=>{
      const row=await prisma.healthLabRequest.findFirst(args);
      if(++reads===2)release();
      await gate;return row;
    }},
    $transaction:(...args)=>prisma.$transaction(...args),
  };
  return workflowTestLoader({"@/lib/prisma":{prisma:db}})("@/lib/health-laboratory");
}
async function assertRace(id,first,secondCall){
  const before=await snapshot(id);
  const svc=paired();
  const results=await Promise.allSettled([first(svc),secondCall(svc)]);
  assert.equal(results.filter(r=>r.status==="fulfilled").length,1,"Exactly one concurrent change may commit");
  const failure=results.find(r=>r.status==="rejected");
  assert.equal(failure.reason.message,"STATE_CHANGED");
  const after=await snapshot(id);
  assert.ok(after.updatedAt>before.updatedAt);
  assert.equal(after.events.length,before.events.length+1);
  assert.deepEqual(after.items.map(x=>x.id),before.items.map(x=>x.id));
  return after;
}
try{
  await prisma.user.createMany({data:[actor,second].map(id=>({id,name:"FICTITIOUS_QA_ACTOR",email:id+"@example.invalid",passwordHash:"TEST_ONLY"}))});
  await prisma.organization.createMany({data:[org,other].map(id=>({id,name:"FICTITIOUS_QA_TENANT",status:"ACTIVE"}))});
  const dept=await prisma.enterpriseDepartment.create({data:{organizationId:org,departmentCode:"QA_LAB",labelFr:"QA",labelEn:"QA"}});
  const position=await prisma.enterprisePosition.create({data:{organizationId:org,positionCode:"LAB_TECHNICIAN",labelFr:"QA",labelEn:"QA",departmentId:dept.id}});
  for(const userId of [actor,second]){
    const member=await prisma.organizationMember.create({data:{organizationId:org,userId,status:"ACTIVE"}});
    await prisma.healthStaffAssignment.create({data:{organizationId:org,organizationMemberId:member.id,userId,enterprisePositionId:position.id,enterpriseDepartmentId:dept.id,createdById:actor}});
  }
  for(const code of ["QA_A","QA_B"])catalog.push(await prisma.healthLabTestCatalog.create({data:{organizationId:org,code,labelFr:code,category:"BIOCHEMISTRY",sampleType:"BLOOD",createdById:actor}}));
  const a=await createPatient(org,"A"),b=await createPatient(org,"B"),c=await createPatient(other,"C");
  const sample=await makeRequest("REQUESTED",a);
  const sampled=await assertRace(sample.id,
    svc=>svc.updateHealthLabRequest(org,sample.id,actor,{priority:"URGENT"}),
    svc=>svc.actionHealthLabRequest(org,sample.id,second,{action:"collect_sample",sampleType:"BLOOD"}));
  assert.ok(sampled.status==="SAMPLED"||sampled.priority==="URGENT");
  assert.equal(sampled.status==="SAMPLED"&&sampled.priority==="URGENT",false);
  const pending=await makeRequest("PENDING_VALIDATION",a);
  const validated=await assertRace(pending.id,
    svc=>svc.updateHealthLabRequest(org,pending.id,actor,{priority:"URGENT"}),
    svc=>svc.actionHealthLabRequest(org,pending.id,second,{action:"validate_result"}));
  assert.ok(validated.status==="VALIDATED"||validated.priority==="URGENT");
  const same=await makeRequest("PENDING_VALIDATION",a);
  const items=(await snapshot(same.id)).items;
  const result=(value)=>({action:"enter_result",itemResults:items.map((item,index)=>({itemId:item.id,resultText:value+index}))});
  const after=await assertRace(same.id,
    svc=>svc.actionHealthLabRequest(org,same.id,actor,result("LEFT")),
    svc=>svc.actionHealthLabRequest(org,same.id,second,result("RIGHT")));
  assert.equal(after.status,"PENDING_VALIDATION");
  assert.ok(["LEFT0,LEFT1","RIGHT0,RIGHT1"].includes(after.items.map(x=>x.resultText).join(",")));
  const rel=await makeRequest("REQUESTED",a),before=await snapshot(rel.id);
  await assert.rejects(plain.updateHealthLabRequest(org,rel.id,actor,{patientId:b.patient.id}),/INVALID_REFERENCE/);
  assert.deepEqual(await snapshot(rel.id),before);
  await assert.rejects(plain.updateHealthLabRequest(org,rel.id,actor,{patientId:c.patient.id,consultationId:c.consultation.id}),/INVALID_REFERENCE/);
  assert.deepEqual(await snapshot(rel.id),before);
  await assert.rejects(plain.updateHealthLabRequest(org,rel.id,actor,{consultationId:b.consultation.id}),/INVALID_REFERENCE/);
  assert.deepEqual(await snapshot(rel.id),before);
  await plain.updateHealthLabRequest(org,rel.id,actor,{patientId:b.patient.id,consultationId:b.consultation.id});
  const changed=await snapshot(rel.id);
  assert.equal(changed.patientId,b.patient.id);assert.equal(changed.consultationId,b.consultation.id);assert.equal(changed.medicalRecordId,b.record.id);
  assert.equal(await plain.updateHealthLabRequest(other,rel.id,second,{priority:"URGENT"}),null);
  await assert.rejects(plain.actionHealthLabRequest(other,rel.id,second,{action:"collect_sample"}),/NOT_FOUND/);
  await assert.rejects(plain.actionHealthLabRequest(org,rel.id,actor,{action:"collect_sample",sampleType:"URINE"}),/INVALID_SAMPLE_TYPE/);
  assert.deepEqual(await snapshot(rel.id),changed);
  await plain.actionHealthLabRequest(org,rel.id,actor,{action:"collect_sample",sampleType:"BLOOD"});
  const locked=await snapshot(rel.id);
  await assert.rejects(plain.updateHealthLabRequest(org,rel.id,actor,{patientId:a.patient.id,consultationId:a.consultation.id}),/RELATION_LOCKED/);
  await assert.rejects(plain.updateHealthLabRequest(org,rel.id,actor,{testIds:["foreign"]}),/TEST_CATALOG_LOCKED_AFTER_SAMPLING/);
  assert.deepEqual(await snapshot(rel.id),locked);
  console.log("PASS HEALTH-01 #1237 PostgreSQL: 3 forced concurrent races, revision, atomicity, patient/consultation/record, tenant and sample guards");
}finally{
  await prisma.healthLabEvent.deleteMany({where:{organizationId:{in:[org,other]},labRequestId:{in:requestIds}}});
  await prisma.healthLabRequestItem.deleteMany({where:{organizationId:{in:[org,other]},labRequestId:{in:requestIds}}});
  await prisma.healthLabRequest.deleteMany({where:{organizationId:{in:[org,other]},id:{in:requestIds}}});
  await prisma.enterpriseSectorRecord.deleteMany({where:{organizationId:org,id:{in:legacyIds}}});
  await prisma.healthLabTestCatalog.deleteMany({where:{organizationId:org,id:{in:catalog.map(x=>x.id)}}});
  await prisma.healthStaffAssignment.deleteMany({where:{organizationId:org,userId:{in:[actor,second]}}});
  await prisma.organizationMember.deleteMany({where:{organizationId:org,userId:{in:[actor,second]}}});
  await prisma.enterprisePosition.deleteMany({where:{organizationId:org,positionCode:"LAB_TECHNICIAN"}});
  await prisma.enterpriseDepartment.deleteMany({where:{organizationId:org,departmentCode:"QA_LAB"}});
  await prisma.healthMedicalRecord.deleteMany({where:{id:{in:records},organizationId:{in:[org,other]}}});
  await prisma.healthConsultation.deleteMany({where:{id:{in:consultations},organizationId:{in:[org,other]}}});
  await prisma.healthPatient.deleteMany({where:{id:{in:patients},organizationId:{in:[org,other]}}});
  await prisma.organization.deleteMany({where:{id:{in:[org,other]}}});
  await prisma.user.deleteMany({where:{id:{in:[actor,second]}}});
  await prisma.$disconnect();
}
