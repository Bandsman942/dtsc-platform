import { projectScreens } from "./lib/project-screens.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";
const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const {outputText} = ts.transpileModule(read("lib/enterprise/sector-experience.ts"), {compilerOptions: {module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022}});
const policy = await import("data:text/javascript;base64," + Buffer.from(outputText).toString("base64"));
assert.equal(policy.sectorModuleLabel("NGO_ASBL","CRM_CUSTOMERS","fr","Generic"),"Tiers & partenaires");
assert.equal(policy.sectorModuleLabel("COMMERCE_RETAIL","CRM_CUSTOMERS","fr","Generic"),"Generic");
assert.equal(policy.sectorModuleLabel("NGO_ASBL","constructor","fr","Generic"),"Generic");
assert.equal(policy.sectorNavigationVisible("NGO_ASBL","SALES_QUOTES_ORDERS",{}),true);
const prefs={ngoExperience:{commercialActivities:false,memberBenefits:false}};
for(const code of ["SALES_QUOTES_ORDERS","CRM_PIPELINE","RELATIONSHIP_BENEFITS"]) {
 assert.equal(policy.sectorNavigationVisible("NGO_ASBL",code,prefs),false);
 assert.equal(policy.sectorNavigationVisible("COMMERCE_RETAIL",code,prefs),true);
}
assert.equal(policy.sectorNavigationVisible("NGO_ASBL","FINANCE_RECEIVABLES",prefs),true);
assert.equal(policy.sectorNavigationVisible("NGO_ASBL","SALES_QUOTES_ORDERS",{ngoExperience:{commercialActivities:true}}),true);
for(const code of policy.NONPROFIT_PROJECT_TYPES) {
 assert.equal(policy.isNonprofitProjectType(code),true);
 for(const lang of ["en","fr"]) assert.ok(JSON.parse(read("locales/professional-erp-operations."+lang+".json"))["projectType."+code]);
}
assert.equal(policy.isNonprofitProjectType("CLIENT"),false);
assert.ok(policy.projectPartyRoles(true).includes("DONOR"));
assert.ok(!policy.projectPartyRoles(false).includes("DONOR"));
assert.ok(!policy.projectPartyRoles(true).includes("BENEFICIARY"));
assert.match(read("lib/enterprise/projects-assets/projects.ts"),/sectorCode: "NGO_ASBL"/);
assert.match(read("lib/enterprise/enterprise-navigation.ts"),/sectorModuleLabel\(sectorCode/);
assert.equal(policy.readNgoNavigationPreferences({ngoExperience:{commercialActivities:false}}),null);
assert.deepEqual(policy.readNgoNavigationPreferences(prefs),prefs.ngoExperience);
assert.equal(policy.readNgoOrganizationProfile(prefs),null);
assert.equal(policy.NGO_ORGANIZATION_SUBTYPES.length,7);
for(const subtype of policy.NGO_ORGANIZATION_SUBTYPES){
 const profile={subtype,hasEmployees:true,managesStock:false,hasMultipleSites:true};
 const settings={ngoExperience:{...prefs.ngoExperience,profile}};
 assert.deepEqual(policy.readNgoOrganizationProfile(settings),profile);
 assert.deepEqual(policy.readNgoNavigationPreferences(settings),prefs.ngoExperience);
 assert.equal(policy.sectorNavigationVisible("NGO_ASBL","FINANCE_RECEIVABLES",settings),true);
 assert.equal(policy.sectorNavigationVisible("NGO_ASBL","SALES_QUOTES_ORDERS",settings),false);
 assert.equal(policy.sectorNavigationVisible("COMMERCE_RETAIL","SALES_QUOTES_ORDERS",settings),true);
}
assert.equal(policy.readNgoOrganizationProfile({ngoExperience:{profile:{subtype:"constructor",hasEmployees:true,managesStock:false,hasMultipleSites:true}}}),null);
assert.equal(policy.readNgoOrganizationProfile({ngoExperience:{profile:{subtype:"HEALTH",hasEmployees:true,managesStock:false}}}),null);
const route = read("lib/enterprise/ngo/http/navigation-preferences.ts");
for (const marker of ['session.activeOrganizationId !== organizationId', 'access.canManage', 'sectorCode: "NGO_ASBL"', 'isSameOriginRequest(req)', 'await rateLimit', 'updatedAt: organization.updatedAt', 'tx.auditLog.create', 'Serializable', 'private, no-store']) assert.ok(route.includes(marker),marker);
assert.ok(route.includes("...experience, ...parsed.data.preferences")&&route.includes("profile:nextProfile")&&route.includes("z.enum(NGO_ORGANIZATION_SUBTYPES)"));
const profileUi=read("components/enterprise/professional/ngo-navigation-preferences-panel.tsx");
for(const subtype of policy.NGO_ORGANIZATION_SUBTYPES)assert.ok(profileUi.includes(subtype+":"));
assert.ok(profileUi.includes("profileRequired")&&profileUi.includes("JSON.stringify({ version: data.version, preferences,profile })"));
assert.match(read("components/enterprise/enterprise-administration-module.tsx"),/organization\.sectorCode === "NGO_ASBL" \? <NgoNavigationPreferencesPanel/);
assert.match(read("app/api/enterprise/[organizationId]/administration/route.ts"),/updatedAt: previous\.updatedAt/);
const partyRoute = read("app/api/enterprise/[organizationId]/business-parties/route.ts");
for (const role of ["DONOR", "PARTNER"]) assert.ok(partyRoute.includes('roleCode: "' + role + '", status: "ACTIVE", archivedAt: null'));
const customerUi = read("components/enterprise/professional/enterprise-customers-workspace.tsx");
// #1370: donors and partners are two views, with the total of the list each one opens.
assert.match(customerUi, /nonprofit \? \[\{ id: "DONOR", label: t\("customers\.tabDonors"\) \}\]/);
assert.match(customerUi, /\{ id: "PARTNER", label: t\("customers\.tabPartners"\) \}\]\s*\.map\(\(view\) => \(\{ \.\.\.view, count: viewTotal\(view\.id\) \}\)\)/);
assert.match(partyRoute, /roleGroups\.map\(\(group\) => \[group\.roleCode, group\._count\._all\]\)/);
assert.ok(customerUi.includes('nonprofit ? "PARTNER" : "PROSPECT"'));
for (const lang of ["fr","en"]) {
 const dict=JSON.parse(read("locales/professional-erp."+lang+".json"));
 for (const key of ["role.DONOR","customers.ngoTitle","customers.tabDonors","customers.tabPartners"]) assert.ok(dict[key],key);
}
const projectRoute = read("app/api/enterprise/[organizationId]/projects/route.ts");
assert.ok(projectRoute.includes('...(projectType ? { projectType } : {})'));
const projectUi = projectScreens();
assert.ok(projectUi.includes('params: { projectType: projectTypeFilter, programId: programFilter?.id ?? "" }') && projectUi.includes("for (const [key, value] of new URLSearchParams(narrowing)) if (value) query.set(key, value);"));
assert.ok(read("lib/enterprise/projects-assets/helpers.ts").includes("input.nonprofit && contract?.businessPartyId && !input.businessPartyId"));
const programModel = read("prisma/enterprise-projects-assets.prisma");
assert.ok(programModel.includes("model EnterpriseNgoProgram") && programModel.includes("@relation(fields: [organizationId, programId], references: [organizationId, id], onDelete: Restrict)"));
const migration = read("prisma/migrations/20261212235900_ngo_program_portfolio/migration.sql");
assert.ok(migration.includes('FOREIGN KEY ("organizationId", "programId")') && !/DROP\s+(TABLE|COLUMN)/i.test(migration));
const programService = read("lib/enterprise/ngo/programs.ts");
for (const token of ['sectorCode: "NGO_ASBL"', 'moduleCode: "PROJECTS_SERVICES"', 'access.canManage', 'organizationId, id: programId', 'revision: input.revision', 'tx.auditLog.create', 'isNonprofitProjectType(project.projectType)']) assert.ok(programService.includes(token),token);
for (const routePath of ["lib/enterprise/ngo/http/programs.ts","lib/enterprise/ngo/http/program-assignment.ts"]) {
 const code=read(routePath);for (const token of ["session.activeOrganizationId !== organizationId","isSameOriginRequest(req)","Serializable","private, no-store"]) assert.ok(code.includes(token),token);
}
assert.ok(projectRoute.includes('...(programId ? { programId } : {})'));
assert.ok(projectUi.includes('NgoProgramPicker') && projectUi.includes('NgoProgramPanel') && projectUi.includes('programId: assignedProgram?.id'));
assert.equal(policy.NGO_AGREEMENT_TYPES.length,3);
for(const type of policy.NGO_AGREEMENT_TYPES) {
 assert.equal(policy.isNgoAgreementType(type.toLowerCase()),true);
 for(const lang of ["fr","en"]) assert.ok(JSON.parse(read("locales/professional-erp."+lang+".json"))["contractType."+type]);
}
assert.equal(policy.isNgoAgreementType("SALE"),false);
assert.equal(policy.ngoAgreementRequiresDonor("NGO_GRANT_AGREEMENT"),true);
assert.equal(policy.ngoAgreementRequiresDonor("NGO_PARTNERSHIP_AGREEMENT"),false);
const contracts = read("lib/enterprise/crm-sales/contracts.ts");
for(const token of ["assertNgoAgreement","NGO_AGREEMENT_SECTOR_INVALID","NGO_AGREEMENT_PARTY_INVALID","NGO_AGREEMENT_TYPE_CHANGE_INVALID","NGO_AGREEMENT_COMMERCIAL_SOURCE_INVALID","amount.decimalPlaces() > 2"]) assert.ok(contracts.includes(token),token);
assert.ok(read("lib/enterprise/accounting/invoice-source-validation.ts").includes("contractType: { notIn: [...NGO_AGREEMENT_TYPES] }"));
assert.ok(read("lib/enterprise/projects-assets/helpers.ts").includes("NGO_AGREEMENT_PROJECT_TYPE_INVALID"));
const trancheModel = read("prisma/enterprise-crm-sales.prisma");
assert.ok(trancheModel.includes("model EnterpriseNgoFundingTranche"));
const trancheMigration = read("prisma/migrations/20261213000100_ngo_funding_tranche_schedule/migration.sql");
assert.ok(trancheMigration.indexOf('CREATE UNIQUE INDEX IF NOT EXISTS "EnterpriseContract_organizationId_id_key"') >= 0 && trancheMigration.indexOf('CREATE UNIQUE INDEX IF NOT EXISTS "EnterpriseContract_organizationId_id_key"') < trancheMigration.indexOf('FOREIGN KEY ("organizationId", "contractId")'));
assert.ok(trancheMigration.includes('FOREIGN KEY ("organizationId", "contractId")') && trancheMigration.includes('CHECK ("amount" > 0)') && !/DROP\s+(TABLE|COLUMN)/i.test(trancheMigration));
const trancheService = read("lib/enterprise/ngo/funding-tranches.ts");
for(const token of ['sectorCode: "NGO_ASBL"', 'moduleCode: "CONTRACTS"', 'access.canManage', 'organizationId, contractId, status: "PLANNED"', 'planned.plus(amount).gt(contract.indicativeAmount)', 'idempotencyKey: input.idempotencyKey', 'revision: input.revision', 'tx.auditLog.create']) assert.ok(trancheService.includes(token),token);
assert.ok(!/tx\.(enterpriseFundingOperation|enterpriseTreasuryTransaction|enterpriseJournalEntry)\.(create|update)/.test(trancheService));
const trancheRoute = read("lib/enterprise/ngo/http/funding-tranches.ts");
for(const token of ["session.activeOrganizationId !== organizationId","isSameOriginRequest(req)","Serializable","RepeatableRead","private, no-store"]) assert.ok(trancheRoute.includes(token),token);
assert.ok(read("components/enterprise/professional/enterprise-contracts-workspace.tsx").includes("NgoFundingSchedulePanel"));
// The new ONG operations must not consume additional Next.js route files.
const routeContracts = [
 ["app/api/enterprise/[organizationId]/administration/route.ts", "navigation-preferences", "components/enterprise/professional/ngo-navigation-preferences-panel.tsx"],
 ["app/api/enterprise/[organizationId]/projects/route.ts", "programs", "components/enterprise/professional/ngo-program-panel.tsx"],
 ["app/api/enterprise/[organizationId]/projects/[projectId]/overview/handler.ts", "program-assignment", "components/enterprise/professional/enterprise-projects-services-workspace.tsx"],
 ["app/api/enterprise/[organizationId]/contracts/route.ts", "funding-tranches", "components/enterprise/professional/ngo-funding-schedule-panel.tsx"],
];
for(const [path, operation, uiPath] of routeContracts) {
 assert.ok(read(path).includes('searchParams.get("ngoOperation") === "'+operation+'"'));
 assert.ok(read(uiPath).includes(operation));
}
assert.ok(trancheService.includes('formatEnterpriseBusinessDate(date, "UTC")'));
assert.ok(!/toISOString\(\)\s*\.\s*slice\(0, 10\)/.test(trancheService));
assert.ok(trancheService.includes("setFundingRestriction") && trancheService.includes("revision: input.revision"));
assert.ok(read("prisma/migrations/20261213000200_ngo_funding_restriction/migration.sql").includes("EnterpriseContract_ngo_restriction_check"));
assert.ok(read("scripts/qa-ngo-funding-postgres-1273.mjs").includes("PrismaClient, Prisma"));
assert.ok(read("components/enterprise/professional/ngo-funding-schedule-panel.tsx").includes("Unclassified does not mean unrestricted"));
const allocation = read("lib/enterprise/ngo/project-funding-allocations.ts");
for(const token of ['moduleCode: "PROJECTS_SERVICES"','total.minus(existing?.amount ?? 0).plus(amount).gt(contract.indicativeAmount)','revision:input.revision','tx.auditLog.create','NGO_ALLOCATION_CURRENCY_INVALID']) assert.ok(allocation.includes(token),token);
assert.ok(read("prisma/migrations/20261213000300_ngo_project_funding_allocations/migration.sql").includes('FOREIGN KEY ("organizationId","projectId")'));
assert.ok(read("components/enterprise/professional/ngo-project-funding-allocations-panel.tsx").includes("SET_PROJECT_ALLOCATION"));
assert.ok(!/tx\.(enterpriseFundingOperation|enterpriseTreasuryTransaction|enterpriseJournalEntry)\.(create|update)/.test(allocation));
const budgetAllocation=read("lib/enterprise/ngo/budget-funding-allocations.ts");
for(const token of ['moduleCode:"FINANCE_BUDGETS"','parentTotal.minus(previous).plus(amount).gt(parent.amount)','gt(line.plannedAmount)','revision:input.revision','tx.auditLog.create'])assert.ok(budgetAllocation.includes(token),token);
assert.ok(read("prisma/migrations/20261213000400_ngo_budget_funding_allocations/migration.sql").includes("NgoBudgetAlloc_parent_fkey"));
assert.ok(read("lib/enterprise/ngo/project-funding-allocations.ts").includes("NGO_BUDGET_ALLOCATIONS_EXIST"));
assert.ok(read("components/enterprise/professional/ngo-budget-funding-allocations-panel.tsx").includes("SET_BUDGET_ALLOCATION"));
assert.ok(!/tx\.(enterpriseBudgetCommitment|enterpriseFundingOperation|enterpriseTreasuryTransaction|enterpriseJournalEntry)\.(create|update)/.test(budgetAllocation));
const beneficiaryService=read("lib/enterprise/ngo/beneficiaries.ts");
for(const token of ['moduleCode:"CRM_CUSTOMERS"','moduleCode:"PROJECTS_SERVICES"','roleCode:"BENEFICIARY"','legalName:code','registrationKey:input.registrationKey','tx.auditLog.create'])assert.ok(beneficiaryService.includes(token),token);
assert.ok(read("prisma/migrations/20261213000500_ngo_beneficiary_profiles/migration.sql").includes('FOREIGN KEY ("organizationId","businessPartyId")'));
assert.ok(read("app/api/enterprise/[organizationId]/business-parties/route.ts").includes('ngoBeneficiary: { is: null }'));
assert.ok(read("lib/enterprise/master-data/service.ts").includes("NGO_BENEFICIARY_MANAGED_SEPARATELY"));
assert.ok(read("lib/enterprise/ngo/http/beneficiaries.ts").includes("private, no-store"));
assert.ok(read("components/enterprise/professional/ngo-beneficiaries-panel.tsx").includes("not verified unique people"));
const enrollment=read("lib/enterprise/ngo/beneficiary-enrollments.ts");
for(const token of ["assertBeneficiaryAccess","isNonprofitProjectType","organizationId_beneficiaryId_projectId","revision:input.revision","tx.auditLog.create"])assert.ok(enrollment.includes(token),token);
assert.ok(read("prisma/migrations/20261213000600_ngo_beneficiary_enrollments/migration.sql").includes("NgoEnrollment_scope_key"));
assert.ok(read("lib/enterprise/ngo/beneficiaries.ts").includes("NGO_BENEFICIARY_ACTIVE_ENROLLMENTS"));
assert.ok(read("components/enterprise/professional/ngo-beneficiary-enrollments-panel.tsx").includes("not proof of service delivery"));
assert.ok(read("lib/enterprise/ngo/http/beneficiaries.ts").includes("SET_ENROLLMENT"));
const admissions=read("lib/enterprise/ngo/admissions.ts");
for(const token of ["contactConfirmed","paymentVerified","NGO_ADMISSION_CAPACITY","setEnrollment","receiptDigest","assertBeneficiaryAccess","SELF_APPROVAL_FORBIDDEN","consentVersion"])assert.ok(admissions.includes(token),token);
assert.ok(read("prisma/migrations/20261213000700_ngo_account_admissions/migration.sql").includes('octet_length("receiptBytes") BETWEEN 1 AND 1048576'));
assert.ok(read("components/enterprise/identity-links/ngo-admission-user-panel.tsx").includes("AVANT DE PAYER"));
assert.ok(read("lib/enterprise/ngo/http/account-admissions.ts").includes("private, no-store"));
assert.ok(read("lib/enterprise/ngo/http/beneficiaries.ts").includes("Content-Disposition"));
assert.ok(read("lib/enterprise/ngo/beneficiary-enrollments.ts").includes("NGO_ADMISSION_CAPACITY"));
assert.ok(read("prisma/migrations/20261213000800_ngo_direct_program_admissions/migration.sql").includes("NgoAdmissionOffer_target_check"));
assert.ok(read("lib/enterprise/ngo/program-enrollments.ts").includes("organizationId_beneficiaryId_programId"));
assert.ok(read("lib/enterprise/ngo/admissions.ts").includes("setProgramEnrollment"));
assert.ok(read("components/enterprise/professional/ngo-program-enrollments-panel.tsx").includes("SET_PROGRAM_ENROLLMENT"));
assert.ok(read("lib/enterprise/ngo/http/beneficiaries.ts").includes("program-enrollments"));
assert.ok(read("lib/enterprise/ngo/beneficiaries.ts").includes("distinctEnrolledProfiles"));
assert.ok(read("lib/enterprise/ngo/beneficiaries.ts").includes("UNION SELECT"));
const affiliationService=read("lib/enterprise/ngo/association-roster.ts");
for(const token of ['moduleCode:"ADMIN_DASHBOARD"','moduleCode:"CRM_CUSTOMERS"','organizationId_businessPartyId_kind','ngoBeneficiary:{is:null}','tx.auditLog.create'])assert.ok(affiliationService.includes(token),token);
assert.ok(read("prisma/migrations/20261213000900_ngo_association_roster/migration.sql").includes("NgoAffiliation_party_fkey"));
assert.ok(read("components/enterprise/professional/ngo-association-roster-panel.tsx").includes("no employment, salary"));
assert.ok(!/tx\.(enterpriseEmployee|organizationMember)\.(create|update)/.test(affiliationService));
const accountingRegistry=read("lib/enterprise/accounting/chart-template-registry.ts");
assert.ok(accountingRegistry.includes('code: "OHADA_SYCEBNL"'));
assert.ok(accountingRegistry.includes('"QUALIFIED_TEMPLATE_AVAILABLE"'));
assert.ok(accountingRegistry.includes('sectorCode !== "NGO_ASBL"'));
assert.ok(accountingRegistry.split("export const CHART_TEMPLATES =")[1].split("]);")[0].includes("sycebnlRdcV1"));
assert.ok(read("app/api/enterprise/[organizationId]/accounting-setup/route.ts").includes("getSectorAccountingGuidance(organization?.sectorCode, availableTemplates.length > 0)"));
const accountingOnboarding=read("components/enterprise/professional/enterprise-accounting-onboarding-panel.tsx");
assert.ok(accountingOnboarding.includes("payload.sectorAccountingGuidance.titleFr"));
assert.ok(accountingOnboarding.includes("payload.sectorAccountingGuidance.titleEn"));
assert.ok(accountingRegistry.includes('titleFr: "SYCEBNL — référentiel recommandé par défaut"'));
assert.ok(accountingRegistry.includes('titleEn: "SYCEBNL — recommended by default"'));
assert.ok(read("components/enterprise/professional/ngo-admissions-admin-panel.tsx").includes('name="currency" required defaultValue={target.offer?.currency??""}'));
assert.ok(!read("components/enterprise/professional/ngo-admissions-admin-panel.tsx").includes('form.get("currency")||"USD"'));
assert.ok(!/\b\d+n\b/.test(beneficiaryService),"ES2017 compilation must not use BigInt literals");
const upload=read("lib/enterprise/ngo/admission-upload.ts");
for(const token of ["MAX_ADMISSION_BODY_BYTES","reader.read()","reader.cancel()","seen.has(name)","new Response(bytes.buffer"])assert.ok(upload.includes(token),token);
assert.ok(read("lib/enterprise/ngo/http/account-admissions.ts").includes("await readAdmissionForm(req)"));
assert.ok(admissions.includes("ENTERPRISE_NGO_ADMISSION_RECEIPT_ACCESSED"));
const fieldIntervention=read("lib/enterprise/ngo/field-interventions.ts");
for(const token of ["assertBeneficiaryAccess","SELF_APPROVAL_FORBIDDEN","organizationId_idempotencyKey","formatEnterpriseBusinessDate","tx.auditLog.create"])assert.ok(fieldIntervention.includes(token),token);
assert.ok(read("prisma/migrations/20261213001000_ngo_field_interventions/migration.sql").includes("NgoIntervention_enrollment_fkey"));
assert.ok(read("components/enterprise/professional/ngo-field-interventions-panel.tsx").includes("does not measure impact"));
assert.ok(beneficiaryService.includes("distinctServedProfiles"));
assert.ok(!/tx\.(enterpriseStockMovement|enterpriseTreasuryTransaction|enterpriseJournalEntry)\.(create|update)/.test(fieldIntervention));
const mandate=read("lib/enterprise/ngo/association-mandates.ts");
for(const token of ["assertAssociationAccess","NGO_MANDATE_OVERLAP","organizationId_idempotencyKey","formatEnterpriseBusinessDate","tx.auditLog.create"])assert.ok(mandate.includes(token),token);
assert.ok(read("prisma/migrations/20261213001100_ngo_association_mandates/migration.sql").includes("NgoMandate_affiliation_fkey"));
assert.ok(read("lib/enterprise/ngo/association-roster.ts").includes("NGO_MANDATE_ACTIVE"));
assert.ok(read("components/enterprise/professional/ngo-association-mandates-panel.tsx").includes("No automatic DTSC permissions"));
assert.ok(!/tx\.(enterpriseEmployee|organizationMember|enterpriseFundingOperation)\.(create|update)/.test(mandate));
const indicatorService=read("lib/enterprise/ngo/project-indicators.ts");
for(const token of ["status:\"VERIFIED\"","enterpriseNgoBeneficiaryProfile.count","NGO_INDICATOR_PERIOD_IMMUTABLE","tx.auditLog.create"])assert.ok(indicatorService.includes(token),token);
// Actuals now use the same grouped, parameterized SQL for the register and report.
const actuals=indicatorService.slice(indicatorService.indexOf("async function indicatorActuals("),indicatorService.indexOf("function requireActual("));
for(const token of ['COUNT(f.id)::int','COUNT(DISTINCT CASE WHEN f.id IS NOT NULL THEN e."beneficiaryId" END)','f.status=\'VERIFIED\'','f."occurredOn" BETWEEN i."periodStart" AND i."periodEnd"','e."organizationId"=i."organizationId"','f."organizationId"=e."organizationId"','i."organizationId"=${organizationId}','Prisma.join([...ids])'])assert.ok(actuals.includes(token),token);
assert.equal((indicatorService.match(/await indicatorActuals\(tx,organizationId,rows\.map\(row=>row\.id\)\)/g)||[]).length,2,"Same actuals for register and report");
assert.ok(indicatorService.includes('rows.length>targetSummaryLimit'));
for(const token of ["ngoIndicatorFrameworkSchema","baselineProjection","SET_PROJECT_INDICATOR_FRAMEWORK","ENTERPRISE_NGO_INDICATOR_FRAMEWORK_SET","baselineCapturedAt","NGO_INDICATOR_BASELINE_INVALID"])assert.ok(indicatorService.includes(token),token);
assert.ok(read("prisma/migrations/20261213113000_ngo_indicator_framework/migration.sql").includes('NgoIndicator_framework_check'));
assert.ok(read("lib/enterprise/ngo/http/project-indicators.ts").includes("setProjectIndicatorFramework"));
const bodyService=read("lib/enterprise/ngo/governance-bodies.ts");
for(const token of ["assertAssociationAccess","NGO_GOVERNANCE_BODY_MANDATES_ACTIVE","NGO_GOVERNANCE_BODY_DUPLICATE","tx.auditLog.create"])assert.ok(bodyService.includes(token),token);
const bodyMigration=read("prisma/migrations/20261213020000_ngo_governance_bodies/migration.sql");
for(const token of ['NgoMandate_body_fkey','NgoStatMeeting_body_fkey','FOREIGN KEY ("organizationId","governanceBodyId")','ON DELETE RESTRICT'])assert.ok(bodyMigration.includes(token),token);
assert.ok(read("lib/enterprise/ngo/statutory-meetings.ts").includes("assertActiveNgoGovernanceBody"));
assert.ok(mandate.includes("assertActiveNgoGovernanceBody"));
const closure=read("lib/enterprise/ngo/financial-closure-review.ts");
for(const token of ["EnterpriseSalesInvoiceItem","EnterpriseSupplierInvoiceItem","receivableIntegrityIssues","payableIntegrityIssues","r.id IS NULL","IS DISTINCT FROM i.\"currencyCode\""])assert.ok(closure.includes(token),token);
assert.ok(read("prisma/migrations/20261213001200_ngo_meal_project_indicators/migration.sql").includes("NgoIndicator_project_fkey"));
assert.ok(read("app/api/enterprise/[organizationId]/projects/[projectId]/overview/handler.ts").includes('==="indicators"'));
assert.ok(read("components/enterprise/professional/ngo-project-indicators-panel.tsx").includes("No automatic impact measurement"));
assert.ok(admissions.includes("reviewAdmissionPayment"));
assert.ok(admissions.includes("!item.paymentVerifiedAt"));
assert.ok(read("prisma/migrations/20261213001300_ngo_admission_separate_payment_verification/migration.sql").includes("NgoAdmissionRequest_payment_review_check"));
assert.ok(read("components/enterprise/professional/ngo-admissions-admin-panel.tsx").includes("Payment review separate from admission"));
assert.ok(read("lib/enterprise/ngo/http/beneficiaries.ts").includes("REVIEW_ADMISSION_PAYMENT"));
const groupService=read("lib/enterprise/ngo/beneficiary-groups.ts");
for(const token of ["assertBeneficiaryAccess","NGO_GROUP_ACTIVE_MEMBERSHIPS","organizationId_groupId_beneficiaryId","tx.auditLog.create"])assert.ok(groupService.includes(token),token);
assert.ok(read("prisma/migrations/20261213001400_ngo_beneficiary_groups/migration.sql").includes("NgoGroupMember_profile_fkey"));
assert.ok(read("lib/enterprise/ngo/beneficiaries.ts").includes("NGO_BENEFICIARY_ACTIVE_GROUPS"));
assert.ok(read("components/enterprise/professional/ngo-beneficiary-groups-panel.tsx").includes("Membership does not prove collective service delivery"));
const volunteerService=read("lib/enterprise/ngo/volunteer-assignments.ts");
for(const token of ["assertAssociationAccess",'moduleCode:"PROJECTS_SERVICES"',"organizationId_affiliationId_projectId","tx.auditLog.create"])assert.ok(volunteerService.includes(token),token);
assert.ok(read("prisma/migrations/20261213001500_ngo_volunteer_assignments/migration.sql").includes("NgoVolunteer_assignment_project_fkey"));
assert.ok(read("lib/enterprise/ngo/association-roster.ts").includes("NGO_VOLUNTEER_ASSIGNMENTS_ACTIVE"));
assert.ok(read("components/enterprise/professional/ngo-volunteer-assignments-panel.tsx").includes("No automatic salary or DTSC access"));
assert.ok(!/tx\.(enterpriseEmployee|enterpriseProjectMember|organizationMember)\.(create|update)/.test(volunteerService));
const creditService=read("lib/enterprise/ngo/bank-credit-links.ts");
for(const token of ['moduleCode:"FINANCE_BANK"',"NGO_BANK_CREDIT_ALREADY_LINKED","NGO_BANK_CREDIT_LIMIT","bankCreditTotals","tx.auditLog.create"])assert.ok(creditService.includes(token),token);
assert.ok(read("prisma/migrations/20261213001600_ngo_bank_credit_links/migration.sql").includes("NgoCredit_bank_line_fkey"));
assert.ok(read("components/enterprise/professional/ngo-bank-credit-links-panel.tsx").includes("creates no receipt"));
assert.ok(!/tx\.(enterpriseTreasuryTransaction|enterpriseFundingOperation|enterpriseJournalEntry|enterpriseBankStatementLine)\.(create|update)/.test(creditService));
assert.ok(read("lib/enterprise/ngo/programs.ts").includes("NGO_PROGRAM_DEPENDENCIES_ACTIVE"));
assert.ok(read("lib/enterprise/ngo/program-enrollments.ts").includes("NGO_PROGRAM_CLOSED"));
assert.ok(read("lib/enterprise/ngo/admissions.ts").includes('{program:{status:"ACTIVE"}}'));
assert.ok(read("prisma/migrations/20261213001700_ngo_program_lifecycle/migration.sql").includes("NgoProgram_lifecycle_check"));
assert.ok(read("components/enterprise/professional/ngo-program-panel.tsx").includes("Edit / close"));
console.log("PASS: NGO sector experience contract");

// Independent documentary return decisions; no treasury/payment creation.
const returnRequests=read("lib/enterprise/ngo/return-requests.ts");
for(const token of ["assertFundingScheduleAccess","FINANCE_BANK","NGO_RETURN_DECISION_FORBIDDEN","bankReturnTotals","evidenceFingerprint","tx.auditLog.create","updateMany"])assert.ok(returnRequests.includes(token),token);
assert.ok(!/tx\.(enterprisePayment|enterpriseTreasuryTransaction|enterpriseJournalEntry)\.(create|update)/.test(returnRequests));
assert.ok(read("lib/enterprise/ngo/bank-return-links.ts").includes("NGO_RETURN_EVIDENCE_IN_USE"));
assert.ok(read("prisma/migrations/20261213120000_ngo_return_requests/migration.sql").includes("NgoReturnRequest_evidence_fkey"));
