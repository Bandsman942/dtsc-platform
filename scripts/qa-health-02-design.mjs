import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {stripTypeScriptTypes} from "node:module";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const admin=read("components/enterprise/healthcare-admin-workspace.tsx");
const modules=["PATIENTS","APPOINTMENTS","CONSULTATIONS","MEDICAL_RECORDS","CARE_TEAM","LABORATORY","INTERNAL_PHARMACY","MEDICAL_BILLING","INSURANCE_COVERAGE","QUALITY_INCIDENTS","MEDICAL_DOCUMENTS"];
for(const code of modules){
  assert.ok(admin.includes('code: "'+code+'"'),"Missing canonical section "+code);
  assert.ok(admin.includes('"'+code+'":')||admin.includes(code+':{label:'),"English module label missing "+code);
  assert.ok(admin.includes('activeModuleCode === "'+code+'"'),"Missing active section rendering "+code);
}
assert.ok(admin.includes('grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4'),"Compact responsive section cards missing");
assert.ok(admin.includes('aria-label={inEnglish?"Healthcare modules":"Modules du secteur Santé"}'),"Module directory needs accessible landmark");
assert.ok(admin.includes('focus-visible:outline'),"Module directory needs keyboard focus");
assert.ok(admin.includes('Retour aux modules'),"Fullscreen back navigation missing");
assert.ok(admin.includes('Changer de module'),"Compact module switcher missing");
assert.ok(admin.includes("setModuleSearch"),"Section search missing");
assert.ok(admin.includes('Aucun module Santé ne correspond'),"Section search empty-state missing");
assert.ok(!admin.includes('w-64 shrink-0 rounded-2xl border p-4 text-left transition'),"Legacy scroll-only navigation must not remain");
assert.ok(admin.includes('setActiveModuleCode("HEALTH_DASHBOARD")'),"Entitlement change must reset active section");
assert.ok(read("scripts/qa-regression-checks.mjs").includes("qa-health-02-design.mjs"),"Regression runner must include HEALTH-02");
const sectorRouter=read("components/enterprise/enterprise-sector-module-workspace.tsx");
assert.match(sectorRouter,/data-health-sector-nav/,"Actual module routes must render the common health navigation");
assert.match(sectorRouter,/definition\.routeKind === "SECTOR_HEALTH"/,"Health navigation must never render for Pharmacy or other sectors");
assert.match(sectorRouter,/enabledModuleCodes\.includes\(m\.code\)/,"Health navigation can only show entitled modules");
assert.match(sectorRouter,/aria-current=\{module\.code===moduleCode/,"Accessible current health module marker required");
assert.match(sectorRouter,/role="status"/,"Search empty-state feedback required");
for(const code of modules)assert.ok(sectorRouter.includes('{code:"'+code+'"'),"Healthcare section missing from real routes: "+code);
console.log("✅ HEALTH-02 navigation : 11 modules, cartes compactes, recherche, clavier et accès responsive");

const modulePage=read("app/enterprise-modules/[moduleCode]/page.tsx");
assert.match(modulePage,/resolveEnterpriseShellModuleAccess\(\{ userId: user\.id, organizationId \}\)/,"Sector navigation must use canonical per-user access");
assert.match(modulePage,/decision\.allowed && decision\.definition\?\.routeKind === "SECTOR_HEALTH"/);
assert.match(modulePage,/enabledModuleCodes=\{visibleModuleCodes\}/);
assert.match(sectorRouter,/variant="outline" aria-expanded=\{expanded\}/);
assert.match(sectorRouter,/event\.key==="Escape"/);
assert.match(sectorRouter,/toggleRef\.current\?\.focus\(\)/);
assert.match(sectorRouter,/disabled:bg-dtsc-selected/);
assert.doesNotMatch(sectorRouter,/bg-cyan-600|disabled:text-cyan-700/);
assert.match(sectorRouter,/definition\.routeKind === "SECTOR_PHARMACY"/);
console.log("OK: Health navigation follows per-user shell access, neutral controls, focus return and accessible disclosure.");

// Execute the same pure state helper used by the patient workspace, without a browser or PHI.
const readState=stripTypeScriptTypes(read("lib/health-patient-read-state.ts"),{mode:"strip"});
const {createHealthPatientReadGate,normalizeHealthPatientPermissions,healthPatientPermissionDowngraded,NO_PATIENT_PERMISSIONS}=await import("data:text/javascript;base64,"+Buffer.from(readState).toString("base64"));
const list=createHealthPatientReadGate(), detail=createHealthPatientReadGate();
const a=list.begin(), d=detail.begin(), b=list.begin();
assert.equal(a.signal.aborted,true);
assert.equal(list.current(a),false);
assert.equal(list.current(b),true);
assert.equal(detail.current(d),true);
list.cancel();
assert.equal(b.signal.aborted,true);
assert.equal(list.current(b),false);
assert.equal(detail.current(d),true);
const d2=detail.begin();
assert.equal(detail.current(d),false);
assert.equal(detail.current(d2),true);
detail.cancel();
assert.equal(detail.current(d2),false);
const strict=normalizeHealthPatientPermissions({canCreate:1,canUpdate:true,canArchive:"true",canViewSensitive:null});
assert.deepEqual(strict,{canCreate:false,canUpdate:true,canArchive:false,canViewSensitive:false});
assert.equal(healthPatientPermissionDowngraded(strict,NO_PATIENT_PERMISSIONS),true);
assert.equal(healthPatientPermissionDowngraded(NO_PATIENT_PERMISSIONS,strict),false);
assert.equal(healthPatientPermissionDowngraded(strict,strict),false);
const patients=read("components/enterprise/health-patients-workspace.tsx");
for(const fragment of ['key={props.organizationId}','listRequest.begin()','detailRequest.begin()','listRequest.current(controller)','detailRequest.current(controller)','setTotalPatients(0)','setTotalUnfiltered(0)','clearDetail();','clearForm();','loadError ?','permissions={detailPermissions}','body.patient.id === patient.id','healthPatientPermissionDowngraded(prior, fromDetail)','totalUnfiltered === 0 ?','role="alert"']) assert.ok(patients.includes(fragment),"Patient read contract missing: "+fragment);
assert.ok(sectorRouter.includes('key={definition.routeKind === "SECTOR_HEALTH" ?'),"Health workspace state must be scoped to tenant and module");
const api=read("app/api/enterprise/[organizationId]/healthcare/patients/route.ts");
assert.match(api,/prisma\.\$transaction\(\[/);
assert.match(api,/isolationLevel: "RepeatableRead"/);
assert.ok(api.includes('orderBy: [{ createdAt: "desc" }, { id: "desc" }]'));
for(const path of ["app/api/enterprise/[organizationId]/healthcare/patients/route.ts","app/api/enterprise/[organizationId]/healthcare/patients/[patientId]/route.ts"]) {
  const route=read(path);
  assert.ok(route.includes('"Cache-Control": "no-store"'));
  assert.match(route,/getHealthPatientAccess/);
  assert.match(route,/maskHealthPatientSensitive/);
}
console.log("PASS HEALTH-02 patient read state: stale response cancellation, independent gates, deny-by-default permissions, tenant remount, transactional counts and no-store.");

// Appointment register uses server pagination and does not search concealed clinical reasons.
const appointmentState=stripTypeScriptTypes(read("lib/health-appointment-read-state.ts"),{mode:"strip"});
const {maskHealthAppointmentSensitive,healthAppointmentSearchFields,normalizeHealthAppointmentPermissions,healthAppointmentPermissionDowngraded,NO_APPOINTMENT_PERMISSIONS}=await import("data:text/javascript;base64,"+Buffer.from(appointmentState).toString("base64"));
const restrictedSearch=healthAppointmentSearchFields("synthetic-needle",false),clinicalSearch=healthAppointmentSearchFields("synthetic-needle",true);
assert.equal(restrictedSearch.length,2);
assert.ok(restrictedSearch.every(where=>!("reason" in where)));
assert.deepEqual(clinicalSearch[1],{reason:{contains:"synthetic-needle",mode:"insensitive"}});
assert.equal(healthAppointmentPermissionDowngraded(normalizeHealthAppointmentPermissions({canCreate:true,canViewSensitive:true}),NO_APPOINTMENT_PERMISSIONS),true);
assert.equal(normalizeHealthAppointmentPermissions({canUpdate:"true",canTransition:1}).canUpdate,false);
assert.equal(normalizeHealthAppointmentPermissions({canUpdate:"true",canTransition:1}).canTransition,false);
const appointmentWorkspace=read("components/enterprise/health-appointments-workspace.tsx");
for(const fragment of ['key={props.organizationId}','listRequest.begin()','detailRequest.begin()','listRequest.current(controller)','detailRequest.current(controller)','setTotal(0)','setTotalUnfiltered(0)','clearForms();','body?.appointment?.id === item.id','permissions={detailPermissions}','healthAppointmentPermissionDowngraded(prior, fromDetail)','totalUnfiltered === 0 ?','role="alert"','pageSize: "12"','params.set("q", settledQuery)','params.set("dateFrom", dateFrom)','params.set("professionalId", professionalId)','totalCount={totalUnfiltered}','filteredCount={total}','appointment.planningPage','!editing || permissions.canViewSensitive ?','!loading && !loadError && permissions.canCreate']) assert.ok(appointmentWorkspace.includes(fragment),"Appointment read contract missing: "+fragment);
assert.doesNotMatch(appointmentWorkspace,/useSmartList|appointments\.filter\(/);
const appointmentApi=read("app/api/enterprise/[organizationId]/healthcare/appointments/route.ts");
for(const fragment of ['prisma.$transaction([','isolationLevel: "RepeatableRead"','{ id: "desc" }','skip: (page - 1) * pageSize','take: pageSize','healthAppointmentSearchFields(q, access.canViewSensitive)','"Cache-Control": "no-store"','getHealthAppointmentAccess','organizationId, action: "read"']) assert.ok(appointmentApi.includes(fragment),"Appointment read API missing: "+fragment);
assert.ok(read("app/api/enterprise/[organizationId]/healthcare/appointments/[appointmentId]/route.ts").includes('"Cache-Control": "no-store"'));
console.log("PASS HEALTH-02 appointment paging and read state: strict capabilities, hidden reason excluded from search, server filters/snapshot, local stale-state invalidation and no-store.");

const syntheticAppointment = { id: "qa-synthetic", reason: "private-reason", description: "private-description", internalNotes: "private-note", cancellationReason: "private-cancellation", events: [{ summary: "private-event" }], administrativeNotes: "public-note" };
assert.deepEqual(maskHealthAppointmentSensitive(syntheticAppointment, false), { ...syntheticAppointment, reason: null, description: null, internalNotes: null, cancellationReason: null, events: [] });
assert.equal(maskHealthAppointmentSensitive(syntheticAppointment, true), syntheticAppointment);
assert.equal(syntheticAppointment.reason, "private-reason");
for (const path of ["app/api/enterprise/[organizationId]/healthcare/appointments/route.ts", "app/api/enterprise/[organizationId]/healthcare/appointments/[appointmentId]/route.ts", "app/api/enterprise/[organizationId]/healthcare/appointments/[appointmentId]/actions/route.ts"]) assert.match(read(path), /maskHealthAppointmentSensitive\(.*access\.canViewSensitive\)/);
assert.match(read("app/api/enterprise/[organizationId]/healthcare/appointments/[appointmentId]/route.ts"), /CLINICAL_PERMISSION_REQUIRED/);
console.log("PASS HEALTH-02 mutation response projections and protected field update guard.");
