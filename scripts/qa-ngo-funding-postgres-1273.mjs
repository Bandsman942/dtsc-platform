import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { PrismaClient, Prisma } from "@prisma/client";
import { workflowTestLoader } from "./lib/workflow-test-loader.mjs";

const url = new URL(process.env.DATABASE_URL || "postgresql://invalid/invalid");
assert.ok(process.env.CI === "true" && ["localhost","127.0.0.1"].includes(url.hostname) && ["/dtsc_quality_test","/dtsc_migration_test"].includes(url.pathname), "NGO #1273 needs a disposable CI PostgreSQL database");
const prisma = new PrismaClient();
const seed = randomUUID();
const tenants = ["a","b","c"].map(x => "ngo-1273-" + seed + "-" + x);
let user;
let manage = true;
let read = true;
// Only permission boundary and reference generation are injected. Actual service, schemas,
// SQL transactions, audit records and foreign keys execute against PostgreSQL.
const load = workflowTestLoader({
  "@/lib/enterprise/module-access": { resolveEnterpriseModuleCapabilities: async ({ moduleCode }) => {
    assert.ok(["CONTRACTS","PROJECTS_SERVICES","FINANCE_BUDGETS","CRM_CUSTOMERS"].includes(moduleCode));
    return { canRead: read, canManage: manage, canWrite: manage };
  }},
  "@/lib/enterprise/projects-assets/helpers": { operationsReference: prefix => prefix + "-" + randomUUID() },
});
const { ngoTrancheCreateSchema, createFundingTranche, cancelFundingTranche, scheduledTotal, assertFundingScheduleAccess, ngoRestrictionSchema, setFundingRestriction } = load("@/lib/enterprise/ngo/funding-tranches");
const { ngoProjectAllocationSchema, setProjectAllocation, allocatedTotal, listProjectAllocationView } = load("@/lib/enterprise/ngo/project-funding-allocations");
const { ngoBudgetAllocationSchema, setBudgetAllocation, budgetAllocationTotal, listBudgetAllocationView } = load("@/lib/enterprise/ngo/budget-funding-allocations");
const { ngoBeneficiaryCreateSchema,createBeneficiary,listBeneficiaries,setBeneficiaryStatus }=load("@/lib/enterprise/ngo/beneficiaries");
const code = expected => error => error?.code === expected;
const tx = fn => prisma.$transaction(fn, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
const make = (amount = "60.00", dueDate = "2027-02-01") => ({ amount, dueDate, idempotencyKey: randomUUID(), conditionNote: "Test" });
const contracts = [];
try {
  user = await prisma.user.create({ data: { name: "NGO 1273 fixture", email: "ngo-1273-" + seed + "@example.test", passwordHash: "disabled-test-fixture" } });
  for (const [i, organizationId] of tenants.entries()) {
    await prisma.organization.create({ data: { id: organizationId, name: "NGO fixture", sectorCode: i === 2 ? "COMMERCE_RETAIL" : "NGO_ASBL", organizationType: "CLIENT", status: "ACTIVE" } });
    const party = await prisma.enterpriseBusinessParty.create({ data: { organizationId, partyType: "ORGANIZATION", legalName: "Fixture donor", normalizedName: "fixture donor", code: "DON-" + seed, createdByUserId: user.id } });
    contracts.push(await prisma.enterpriseContract.create({ data: { organizationId, businessPartyId: party.id, reference: "CTR-" + seed, title: "Fixture funding", contractType: "NGO_GRANT_AGREEMENT", status: "ACTIVE", indicativeAmount: "100.00", currency: "USD", startDate: new Date("2027-01-01"), endDate: new Date("2027-12-31"), createdByUserId: user.id } }));
  }
  const [a,b,c] = tenants;
  const [ca,cb,cc] = contracts;
  const create = (input, org = a, contract = ca.id) => tx(t => createFundingTranche(t, org, user.id, contract, ngoTrancheCreateSchema.parse(input)));
  for (const invalid of ["0","-1","1.001","NaN","1e3",""]) assert.equal(ngoTrancheCreateSchema.safeParse(make(invalid)).success, false, invalid);
  assert.equal(ngoTrancheCreateSchema.safeParse(make("10","2027-02-30")).success, false);
  assert.equal(ngoTrancheCreateSchema.safeParse(make("10","2028-02-29")).success, true);
  await assert.rejects(create(make("10","2028-01-01")), code("NGO_TRANCHE_DATE_OUTSIDE_AGREEMENT"));
  await assert.rejects(create(make(), a, cb.id), code("NGO_TRANCHE_CONTRACT_INVALID"));
  await assert.rejects(create(make(), c, cc.id), code("NGO_TRANCHE_ACCESS_DENIED"));
  manage = false;
  await assert.rejects(create(make()), code("NGO_TRANCHE_ACCESS_DENIED"));
  await tx(t => assertFundingScheduleAccess(t,a,user.id,ca.id,false));
  read = false;
  await assert.rejects(tx(t => assertFundingScheduleAccess(t,a,user.id,ca.id,false)), code("NGO_TRANCHE_ACCESS_DENIED"));
  read = true; manage = true;
  assert.equal(ngoRestrictionSchema.safeParse({action:"SET_RESTRICTION",revision:1,restrictionType:"RESTRICTED",restrictionNote:null}).success,false);
  assert.equal(ngoRestrictionSchema.safeParse({action:"SET_RESTRICTION",revision:1,restrictionType:"UNRESTRICTED",restrictionNote:"not allowed"}).success,false);
  const classify = (input, org=a, contract=ca.id) => tx(t => setFundingRestriction(t,org,user.id,contract,ngoRestrictionSchema.parse(input)));
  const restriction = {action:"SET_RESTRICTION",revision:1,restrictionType:"RESTRICTED",restrictionNote:"Education only"};
  await assert.rejects(classify(restriction,a,cb.id),code("NGO_TRANCHE_CONTRACT_INVALID"));
  manage=false; await assert.rejects(classify(restriction),code("NGO_TRANCHE_ACCESS_DENIED")); manage=true;
  assert.equal((await classify(restriction)).revision,2);
  await assert.rejects(classify(restriction),code("REVISION_CONFLICT"));
  const classified = await prisma.enterpriseContract.findUniqueOrThrow({where:{id:ca.id}});
  assert.equal(classified.ngoRestrictionType,"RESTRICTED"); assert.equal(classified.ngoRestrictionNote,"Education only");
  await assert.rejects(prisma.enterpriseContract.update({where:{id:ca.id},data:{ngoRestrictionType:"UNRESTRICTED"}}));
  assert.equal(await prisma.auditLog.count({where:{organizationId:a,action:"ENTERPRISE_NGO_FUNDING_RESTRICTION_SET"}}),1);
  const payload = make();
  const first = await create(payload);
  assert.equal(first.idempotent, false);
  const replay = await create(payload);
  assert.equal(replay.idempotent, true);
  assert.equal(replay.tranche.id, first.tranche.id);
  await assert.rejects(create({...payload, amount:"61.00"}), code("NGO_TRANCHE_IDEMPOTENCY_CONFLICT"));
  await assert.rejects(create(make("40.01")), code("NGO_TRANCHE_LIMIT_EXCEEDED"));
  // DB guard tests independent of the application code.
  const direct = { organizationId:a, contractId:ca.id, reference:"TRN-" + randomUUID(), amount:"10.00", dueDate:new Date("2027-02-01"), idempotencyKey:randomUUID(), createdByUserId:user.id };
  await assert.rejects(prisma.enterpriseNgoFundingTranche.create({data:{...direct,contractId:cb.id}}), code("P2003"));
  await assert.rejects(prisma.enterpriseNgoFundingTranche.create({data:{...direct,amount:"0"}}));
  await assert.rejects(prisma.enterpriseNgoFundingTranche.create({data:{...direct,status:"RECEIVED"}}));
  await assert.rejects(prisma.enterpriseNgoFundingTranche.create({data:{...direct,status:"CANCELLED"}}));
  await assert.rejects(prisma.enterpriseNgoFundingTranche.create({data:{...direct,idempotencyKey:payload.idempotencyKey}}), code("P2002"));
  const cancel = input => tx(t => cancelFundingTranche(t,a,user.id,ca.id,input));
  await assert.rejects(cancel({trancheId:first.tranche.id,revision:2,reason:"Wrong revision"}), code("REVISION_CONFLICT"));
  await cancel({trancheId:first.tranche.id,revision:1,reason:"Rescheduled by fixture"});
  const cancelled = await prisma.enterpriseNgoFundingTranche.findUniqueOrThrow({where:{id:first.tranche.id}});
  assert.equal(cancelled.status,"CANCELLED");
  assert.equal(cancelled.revision,2);
  assert.equal(cancelled.cancelledByUserId,user.id);
  assert.equal((await tx(t => scheduledTotal(t,a,ca.id))).toFixed(2),"0.00");
  // Both requests compete for one contract cap; at most one can commit.
  const race = await Promise.allSettled([create(make("70")),create(make("70"))]);
  assert.equal(race.filter(x=>x.status==="fulfilled").length,1);
  const rejected = race.find(x=>x.status==="rejected");
  assert.ok(["P2034","NGO_TRANCHE_LIMIT_EXCEEDED"].includes(rejected.reason?.code), "Expected a serialization or cap conflict");
  assert.equal((await tx(t => scheduledTotal(t,a,ca.id))).toFixed(2),"70.00");
  assert.equal(await prisma.auditLog.count({where:{organizationId:a,action:"ENTERPRISE_NGO_TRANCHE_PLANNED"}}),2);
  assert.equal(await prisma.auditLog.count({where:{organizationId:a,action:"ENTERPRISE_NGO_TRANCHE_CANCELLED"}}),1);
  // Verify the program relation on migrated PostgreSQL, including wrong tenant.
  const program = await prisma.enterpriseNgoProgram.create({data:{organizationId:a,reference:"PGM-"+seed,name:"Fixture program",createdByUserId:user.id}});
  const projectData = {organizationId:b,reference:"PRJ-"+seed,name:"Fixture project",projectType:"NONPROFIT_SOCIAL",createdByUserId:user.id,programId:program.id};
  await assert.rejects(prisma.enterpriseProject.create({data:projectData}), code("P2003"));
  const pa = await prisma.enterpriseProject.create({data:{...projectData,organizationId:a,currency:"USD"}});
  const pb = await prisma.enterpriseProject.create({data:{...projectData,organizationId:a,reference:"PRJ2-"+seed,currency:"USD"}});
  const foreign = await prisma.enterpriseProject.create({data:{...projectData,organizationId:b,programId:null}});
  const allocate = (projectId,amount,revision=0) => tx(t=>setProjectAllocation(t,a,user.id,ca.id,ngoProjectAllocationSchema.parse({action:"SET_PROJECT_ALLOCATION",projectId,amount,revision,justification:"Education planning"})));
  await assert.rejects(allocate(foreign.id,"10"),code("NGO_ALLOCATION_PROJECT_INVALID"));
  await allocate(pa.id,"60");
  await assert.rejects(allocate(pb.id,"40.01"),code("NGO_ALLOCATION_LIMIT_EXCEEDED"));
  await assert.rejects(allocate(pa.id,"50"),code("REVISION_CONFLICT"));
  assert.equal((await tx(t=>allocatedTotal(t,a,ca.id))).toFixed(2),"60.00");
  const allocationView=await tx(t=>listProjectAllocationView(t,a,user.id,ca.id,1,"",false));
  assert.equal(allocationView.unallocatedAmount,"40.00");
  await assert.rejects(classify({...restriction,revision:2,restrictionType:"UNRESTRICTED",restrictionNote:null}),code("NGO_RESTRICTION_ALLOCATED"));
  await allocate(pa.id,"0",1);
  const allocationRace=await Promise.allSettled([allocate(pa.id,"70",2),allocate(pb.id,"70")]);
  assert.equal(allocationRace.filter(x=>x.status==="fulfilled").length,1);
  assert.ok(["P2034","NGO_ALLOCATION_LIMIT_EXCEEDED"].includes(allocationRace.find(x=>x.status==="rejected").reason?.code));
  assert.equal((await tx(t=>allocatedTotal(t,a,ca.id))).toFixed(2),"70.00");
  await assert.rejects(prisma.enterpriseNgoProjectAllocation.create({data:{organizationId:a,contractId:ca.id,projectId:foreign.id,amount:"1",justification:"Invalid tenant",createdByUserId:user.id}}),code("P2003"));
  const winner = await prisma.enterpriseNgoProjectAllocation.findFirstOrThrow({where:{organizationId:a,contractId:ca.id,amount:{gt:0}}});
  const budget = await prisma.enterpriseBudget.create({data:{organizationId:a,reference:"BUD-"+seed,title:"Fixture budget",status:"ACTIVE",currency:"USD",periodStart:new Date("2027-01-01"),periodEnd:new Date("2027-12-31"),createdByUserId:user.id}});
  const line = await prisma.enterpriseBudgetLine.create({data:{organizationId:a,budgetId:budget.id,name:"Education line",projectId:winner.projectId,plannedAmount:"50"}});
  const line2 = await prisma.enterpriseBudgetLine.create({data:{organizationId:a,budgetId:budget.id,name:"Second line",projectId:winner.projectId,plannedAmount:"50"}});
  const other = await prisma.enterpriseBudgetLine.create({data:{organizationId:a,budgetId:budget.id,name:"No project",plannedAmount:"50"}});
  const budgetAllocate=(lineId,amount,revision=0)=>tx(t=>setBudgetAllocation(t,a,user.id,ca.id,ngoBudgetAllocationSchema.parse({action:"SET_BUDGET_ALLOCATION",projectId:winner.projectId,budgetLineId:lineId,amount,revision,justification:"Education financing"})));
  await assert.rejects(budgetAllocate(other.id,"10"),code("NGO_BUDGET_LINE_INVALID"));
  await assert.rejects(budgetAllocate(line.id,"51"),code("NGO_BUDGET_LINE_LIMIT"));
  manage=false;await assert.rejects(budgetAllocate(line.id,"10"),code("NGO_TRANCHE_ACCESS_DENIED"));manage=true;
  await budgetAllocate(line.id,"40");
  await assert.rejects(budgetAllocate(line2.id,"31"),code("NGO_BUDGET_PARENT_LIMIT"));
  await assert.rejects(allocate(winner.projectId,"39",winner.revision),code("NGO_BUDGET_ALLOCATIONS_EXIST"));
  const budgetView=await tx(t=>listBudgetAllocationView(t,a,user.id,ca.id,winner.projectId,1,"",false));
  assert.equal(budgetView.allocatedAmount,"40.00");assert.equal(budgetView.unallocatedAmount,"30.00");
  await assert.rejects(budgetAllocate(line.id,"20"),code("REVISION_CONFLICT"));
  await budgetAllocate(line.id,"0",1);
  const budgetRace=await Promise.allSettled([budgetAllocate(line.id,"40",2),budgetAllocate(line2.id,"40")]);
  assert.equal(budgetRace.filter(x=>x.status==="fulfilled").length,1);
  assert.ok(["P2034","NGO_BUDGET_PARENT_LIMIT"].includes(budgetRace.find(x=>x.status==="rejected").reason?.code));
  assert.equal((await tx(t=>budgetAllocationTotal(t,a,ca.id,winner.projectId))).toFixed(2),"40.00");
  await assert.rejects(prisma.enterpriseNgoBudgetAllocation.create({data:{organizationId:b,contractId:ca.id,projectId:winner.projectId,budgetLineId:line.id,amount:"1",justification:"Invalid tenant",createdByUserId:user.id}}),code("P2003"));
  assert.equal(await prisma.enterpriseBudgetCommitment.count({where:{organizationId:a}}),0);
  const registration={registrationKey:randomUUID()};
  assert.equal(ngoBeneficiaryCreateSchema.safeParse({...registration,legalName:"not allowed"}).success,false);
  const register=(org=a)=>tx(t=>createBeneficiary(t,org,user.id,registration));
  await assert.rejects(register(c),code("NGO_BENEFICIARY_ACCESS_DENIED"));
  manage=false;await assert.rejects(register(),code("NGO_BENEFICIARY_ACCESS_DENIED"));manage=true;
  const created=await register(),replayed=await register();
  assert.equal(replayed.idempotent,true);assert.equal(replayed.beneficiary.id,created.beneficiary.id);
  const profile=await prisma.enterpriseNgoBeneficiaryProfile.findUniqueOrThrow({where:{id:created.beneficiary.id},include:{party:{include:{roles:true}}}});
  assert.match(profile.party.code,/^BEN-/);assert.equal(profile.party.legalName,profile.party.code);
  assert.equal(profile.party.primaryEmail,null);assert.equal(profile.party.primaryPhone,null);
  assert.deepEqual(profile.party.roles.map(x=>x.roleCode),["BENEFICIARY"]);
  assert.equal((await tx(t=>listBeneficiaries(t,b,user.id,1,"",""))).pagination.total,0);
  assert.equal((await tx(t=>listBeneficiaries(t,a,user.id,1,profile.party.code,"ACTIVE"))).pagination.total,1);
  await assert.rejects(tx(t=>setBeneficiaryStatus(t,b,user.id,{beneficiaryId:profile.id,revision:1,status:"INACTIVE"})),code("NGO_BENEFICIARY_NOT_FOUND"));
  await tx(t=>setBeneficiaryStatus(t,a,user.id,{beneficiaryId:profile.id,revision:1,status:"INACTIVE"}));
  await assert.rejects(tx(t=>setBeneficiaryStatus(t,a,user.id,{beneficiaryId:profile.id,revision:1,status:"ACTIVE"})),code("REVISION_CONFLICT"));
  assert.equal((await prisma.enterpriseBusinessParty.findUniqueOrThrow({where:{id:profile.businessPartyId}})).status,"INACTIVE");
  await assert.rejects(prisma.enterpriseNgoBeneficiaryProfile.create({data:{organizationId:b,businessPartyId:profile.businessPartyId,registrationKey:randomUUID(),createdByUserId:user.id}}),code("P2003"));
  assert.equal(await prisma.auditLog.count({where:{organizationId:a,action:"ENTERPRISE_NGO_BENEFICIARY_REGISTERED"}}),1);
  for(const organizationId of tenants) {
    assert.equal(await prisma.enterpriseFundingOperation.count({where:{organizationId}}),0);
    assert.equal(await prisma.enterpriseTreasuryTransaction.count({where:{organizationId}}),0);
    assert.equal(await prisma.enterpriseJournalEntry.count({where:{organizationId}}),0);
  }
  console.log("PASS NGO #1273: actual migrated PostgreSQL FK, checks, idempotence, exact cap, serializable competition, cancellation, audit, no financial effects; permission boundary substituted");
} finally {
  const where = {organizationId:{in:tenants}};
  try {
    await prisma.enterpriseNgoBudgetAllocation.deleteMany({where});
    await prisma.enterpriseBudgetLine.deleteMany({where});
    await prisma.enterpriseBudget.deleteMany({where});
    await prisma.enterpriseNgoProjectAllocation.deleteMany({where});
    await prisma.enterpriseNgoFundingTranche.deleteMany({where});
    await prisma.enterpriseProject.deleteMany({where});
    await prisma.enterpriseNgoProgram.deleteMany({where});
    await prisma.enterpriseContract.deleteMany({where});
    await prisma.enterpriseNgoBeneficiaryProfile.deleteMany({where});
    await prisma.enterpriseOperationalEvent.deleteMany({where});
    await prisma.enterpriseBusinessParty.deleteMany({where});
    await prisma.auditLog.deleteMany({where});
    await prisma.organization.deleteMany({where:{id:{in:tenants}}});
    if(user) await prisma.user.delete({where:{id:user.id}});
  } finally { await prisma.$disconnect(); }
}
