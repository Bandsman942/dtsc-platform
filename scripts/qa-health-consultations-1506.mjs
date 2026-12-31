import assert from "node:assert/strict";
import fs from "node:fs";
import { consultationNextStatus, CONVERTIBLE_APPOINTMENT_STATUSES, CONSULTATION_PAGE_SIZE } from "../lib/health-consultation-contract.ts";
import { workflowTestLoader } from "./lib/workflow-test-loader.mjs";
const graph={DRAFT:{start:"IN_PROGRESS",cancel:"CANCELLED"},IN_PROGRESS:{wait_exams:"PENDING_EXAMS",close:"CLOSED",cancel:"CANCELLED"},PENDING_EXAMS:{resume:"IN_PROGRESS",review:"REVIEW",cancel:"CANCELLED"},REVIEW:{resume:"IN_PROGRESS",close:"CLOSED",cancel:"CANCELLED"},CLOSED:{reopen:"IN_PROGRESS"},CANCELLED:{}};
for(const [status,actions] of Object.entries(graph)) for(const action of ["start","wait_exams","resume","review","close","reopen","cancel","constructor","__proto__"]) assert.equal(consultationNextStatus(status,action),Object.hasOwn(actions,action)?actions[action]:null);
assert.equal(consultationNextStatus("__proto__","start"),null);
assert.ok(!CONVERTIBLE_APPOINTMENT_STATUSES.includes("CANCELLED"));
assert.equal(CONSULTATION_PAGE_SIZE,12);
const load=workflowTestLoader({"@/lib/prisma":{prisma:{}},"@/lib/health-staff":{validateAssignableHealthProfessional:async()=>true}});
const {maskHealthConsultationSensitive}=load("@/lib/health-consultations");
const {healthConsultationUpdateSchema,healthConsultationActionSchema,healthConsultationPostSchema}=load("@/lib/health-consultation-validators");
const clinical={chiefComplaint:"qa",reason:"qa",patient:{knownAllergies:"qa",chronicTreatments:"qa"},reopenReason:"qa",cancellationReason:"qa",events:[{summary:"qa"}],labRequests:[{resultText:"qa"}],pharmacyDispensations:[{quantity:1}],followUpRecommended:true};
assert.equal(maskHealthConsultationSensitive(clinical,true),clinical);
assert.ok(!JSON.stringify(maskHealthConsultationSensitive(clinical,false)).includes('"qa"'));
assert.equal(healthConsultationActionSchema.safeParse({action:"start"}).success,false);
assert.equal(healthConsultationUpdateSchema.safeParse({reason:"QA note"}).success,false);
assert.equal(healthConsultationPostSchema.safeParse({patientId:"p",professionalId:"u",consultationType:"GENERAL",chiefComplaint:"QA synthetic",reason:"QA synthetic"}).success,false);
const revision=new Date().toISOString();
assert.deepEqual(healthConsultationUpdateSchema.parse({expectedUpdatedAt:revision,weight:"",followUpDate:""}),{weight:null,followUpDate:null,expectedUpdatedAt:new Date(revision)});
const read=p=>fs.readFileSync(p,"utf8"),service=read("lib/health-consultations.ts"),base="app/api/enterprise/[organizationId]/healthcare/consultations/";
assert.match(service,/FOR UPDATE/);assert.match(service,/STALE_CONSULTATION/);assert.doesNotMatch(service,/enterpriseSectorRecord\.create/);
assert.match(service,/IMMUTABLE_REFERENCE/);assert.match(service,/convertedConsultationId: null/);
assert.match(read(base+"route.ts"),/CONSULTATION_PICKER_SIZE/);
assert.match(read(base+"[consultationId]/route.ts"),/item.validatedAt && \["VALIDATED", "TRANSMITTED"\]\.includes\(item.status\)/);
assert.match(read(base+"[consultationId]/route.ts"),/confidentialityLevel: \{ in: labLevels \}/);
assert.doesNotMatch(read(base+"[consultationId]/actions/route.ts"),/metadata: \{[^}]*reason/);
console.log("SIH L3 #1506 lifecycle, revision, confidentiality, idempotency contract PASS");

const { CONSULTATION_PERMISSIONS } = await import("../lib/health-consultation-contract.ts");
for(const permission of CONSULTATION_PERMISSIONS) {
  for(const locale of ["fr","en"]) assert.ok(JSON.parse(read(`locales/health-staff.${locale}.json`))[`staff.permission.${permission}`],permission);
}
assert.match(read("lib/health-staff.ts"),/\.\.\.CONSULTATION_PERMISSIONS/);
assert.match(read("components/enterprise/enterprise-admin-panels.tsx"),/\.\.\.CONSULTATION_PERMISSIONS/);
