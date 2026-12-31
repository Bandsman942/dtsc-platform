import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ASSET_SCREENS, assetAddresses, assetHandler, assetScreens } from "./lib/asset-screens.mjs";
import { database, day, Decimal, loader } from "./lib/domain-doubles.mjs";

const read = (path) => readFileSync(path, "utf8");
const LIB = "@/lib/enterprise/projects-assets/";
const TABLES = {
  names: {
    enterpriseAsset: "assets", enterpriseAssetAssignment: "assignments", enterpriseAssetMaintenance: "works", enterpriseAssetIncident: "incidents", enterpriseAssetCategory: "categories", enterpriseAssetAccountingProfile: "profiles", enterpriseModule: "modules",
    enterpriseOperationalEvent: "events", organizationMember: "people", enterpriseEmployee: "employees", enterpriseDepartment: "departments", enterpriseSite: "sites", enterpriseStorageLocation: "locations", enterpriseSupplier: "suppliers", enterprisePurchase: "purchases", user: "users",
  },
  states: { assignments: "ACTIVE", works: "PLANNED", assets: "AVAILABLE", categories: "ACTIVE" },
  joined: (name, row, db) => ["assignments", "works", "incidents"].includes(name) ? { ...row, asset: db.assets.find((asset) => asset.id === row.assetId) } : row,
};
const common = { organizationId: "org", archivedAt: null, revision: 1 };
const asset = (extra = {}) => ({ ...common, id: "a", code: "INF-1", name: "Portable", description: null, categoryId: "c", serialNumber: null, siteId: "s", storageLocationId: null, responsibleEmployeeId: null, supplierId: "f", purchaseId: "pu", acquisitionDate: null, indicativeValue: new Decimal(850), currency: "USD", status: "AVAILABLE", condition: "GOOD", warrantyEndsAt: null, notes: null, ...extra });
const assignment = (extra = {}) => ({ ...common, id: "g", assetId: "a", employeeId: "e", departmentId: null, assignedAt: day("2026-03-01"), status: "ACTIVE", notes: null, ...extra });
const work = (id, status, extra = {}) => ({ ...common, id, assetId: "a", reference: id, maintenanceType: "PREVENTIVE", title: id, description: null, status, priority: "NORMAL", responsibleUserId: null, supplierId: "f", plannedAt: null, dueAt: null, startedAt: null, completedAt: null, cancelledAt: null, cancellationReason: null, indicativeCost: null, currency: null, notes: null, ...extra });
const incident = (id, status, severity, extra = {}) => ({ ...common, id, assetId: "a", reference: id, incidentType: "DAMAGE", title: id, description: "Panne", severity, status, reportedByUserId: "reporter", responsibleUserId: null, occurredAt: null, resolvedAt: null, resolution: null, maintenanceId: null, ...extra });
const MANAGE = { write: true, manage: true }, WRITE = { write: true, manage: false };

function system(seed = {}) {
  const store = database({
    assets: [asset()], assignments: [], works: [], incidents: [], profiles: [], events: [], modules: [{ id: "x", organizationId: "org", moduleCode: "TIME_ATTENDANCE", isEnabled: true }], categories: [{ ...common, id: "c", code: "INFO", name: "Informatique", description: null, status: "ACTIVE" }],
    sites: [{ ...common, id: "s", status: "ACTIVE" }], suppliers: [{ ...common, id: "f" }], purchases: [{ ...common, id: "pu", supplierId: "f" }], employees: [{ ...common, id: "e", employmentStatus: "ACTIVE" }], departments: [{ id: "d", organizationId: "org", isActive: true }],
    people: ["boss", "tech", "reporter"].map((userId) => ({ id: `m-${userId}`, organizationId: "org", userId, status: "ACTIVE", removedAt: null })), ...seed,
  }, TABLES);
  const told = [];
  const tell = (kind) => async (_tx, notice) => { if (notice.recipientUserId !== notice.actorUserId) told.push([notice.kind || kind, notice.targetEntityType, notice.recipientUserId, notice.targetUrl, notice.approvalId]); };
  const load = loader({
    "@prisma/client": { Prisma: { Decimal, TransactionIsolationLevel: {} } }, "@/lib/prisma": { prisma: store.tx },
    "@/lib/enterprise/business-context": { enterpriseBusinessToday: async () => "2026-12-31" },
    "@/lib/enterprise/accounting/finance-notices": { tellDecision: tell("told"), tellAssignment: tell("assigned") },
    "@/lib/enterprise/hr-payroll/decision-notices": { employeeAccount: async (_tx, _org, employeeId) => employeeId === "e" ? "holder" : null },
    "@/lib/enterprise/workflows/domain-events": { enqueueWorkflowDomainEvent: async () => {} },
  });
  return { ...store, told, load, assets: load(`${LIB}assets`), edit: load(`${LIB}asset-editing`), life: load(`${LIB}asset-lifecycle`), status: () => store.db.assets[0].status };
}
const refused = (promise, code) => assert.rejects(promise, (error) => { assert.equal(error.code, code, error.stack); return true; });

// 1. The record of an asset is corrected. The purchase that this person cannot read stays, and the former values are kept.
{
  const s = system();
  const form = (extra = {}) => ({ code: "INF-1", name: "Portable", categoryId: "c", siteId: "s", indicativeValue: 850, currency: "USD", condition: "GOOD", revision: 1, ...extra });
  await refused(s.edit.updateEnterpriseAsset("org", "a", "boss", form({ siteId: "elsewhere" })), "SITE_NOT_FOUND");
  s.db.sites[0].status = "CLOSED";
  await s.edit.updateEnterpriseAsset("org", "a", "boss", form({ name: "Portable caisse", notes: "Fragile" }));
  assert.deepEqual([s.db.assets[0].name, s.db.assets[0].purchaseId, s.db.assets[0].supplierId, s.db.assets[0].revision], ["Portable caisse", "pu", "f", 2]);
  assert.deepEqual(s.db.events.at(-1).metadataJson.changes, [{ field: "name", from: "Portable", to: "Portable caisse" }, { field: "notes", from: null }]);
  await refused(s.edit.updateEnterpriseAsset("org", "a", "boss", form({ name: "Périmé" })), "REVISION_CONFLICT");
  const events = s.db.events.length;
  await s.edit.updateEnterpriseAsset("org", "a", "boss", form({ name: "Portable caisse", notes: "Fragile", revision: 2 }));
  assert.equal(s.db.events.length, events, "nothing changed, nothing written");
}
// 2. Given, then back. The person is told and sees it in their own space; nobody returns before or after the possible days.
{
  const s = system();
  const give = (extra = {}) => s.assets.assignEnterpriseAsset("org", "a", "boss", { employeeId: "e", assignedAt: day("2026-12-01"), initialCondition: "GOOD", ...extra });
  await refused(give({ expectedReturnAt: day("2026-11-01") }), "ASSET_ASSIGNMENT_DATE_RANGE_INVALID");
  await give();
  assert.deepEqual([s.status(), s.told[0].slice(0, 4)], ["ASSIGNED", ["assigned", "EnterpriseAsset", "holder", "/enterprise-modules/my-hr#my-hr-equipment"]]);
  await refused(give(), "ASSET_NOT_AVAILABLE");
  const back = (returnedAt) => s.assets.returnEnterpriseAsset("org", s.db.assignments[0].id, "boss", { revision: 1, returnedAt, returnCondition: "FAIR" });
  await refused(back(day("2026-11-30")), "ASSET_RETURN_BEFORE_ASSIGNMENT");
  await refused(back(day("2099-01-01")), "ASSET_RETURN_DATE_AHEAD");
  await back(day("2026-12-01"));
  assert.deepEqual([s.status(), s.db.assets[0].condition, s.db.assignments[0].status], ["AVAILABLE", "FAIR", "RETURNED"]);
}
// 3. A serious issue takes the asset out of use. Its repair, once done, closes it, writes the real cost and plans the next service.
{
  const s = system({ incidents: [incident("i", "OPEN", "CRITICAL", { responsibleUserId: "tech" })] });
  const plan = () => s.assets.createEnterpriseAssetMaintenance("org", "a", "boss", { maintenanceType: "CORRECTIVE", title: "Réparer", priority: "HIGH", responsibleUserId: "tech", incidentId: "i", indicativeCost: 20, currency: "USD" });
  await plan();
  assert.deepEqual([s.db.incidents[0].maintenanceId, s.told[0].slice(0, 3)], [s.db.works[0].id, ["assigned", "EnterpriseAssetMaintenance", "tech"]]);
  await refused(plan(), "ASSET_REPAIR_ALREADY_PLANNED");
  const act = (input, actor = "tech", access = WRITE) => s.assets.transitionEnterpriseAssetMaintenance("org", s.db.works[0].id, actor, { revision: s.db.works[0].revision, ...input }, access);
  await refused(act({ action: "START" }, "other"), "ASSET_MAINTENANCE_FORBIDDEN");
  await refused(act({ action: "CANCEL" }), "ASSET_MAINTENANCE_CANCEL_REASON_REQUIRED");
  await act({ action: "START" });
  assert.equal(s.status(), "OUT_OF_SERVICE", "the open issue comes before the work");
  await refused(act({ action: "COMPLETE", nextDueAt: day("2020-01-01") }), "ASSET_MAINTENANCE_NEXT_DATE_INVALID");
  await act({ action: "COMPLETE", comment: "Écran changé", finalCost: 45, condition: "GOOD", nextDueAt: day("2099-06-01"), resolveIncident: true });
  const [done, next] = s.db.works;
  assert.deepEqual([done.status, done.indicativeCost, done.notes, s.status(), s.db.incidents[0].status, s.db.incidents[0].resolution], ["COMPLETED", 45, "Écran changé", "AVAILABLE", "RESOLVED", "Écran changé"]);
  assert.deepEqual([next.status, next.maintenanceType, next.responsibleUserId, next.title], ["PLANNED", "PREVENTIVE", "tech", "Réparer"]);
  assert.deepEqual(s.told.filter((notice) => notice[0] === "resolved").map((notice) => notice[2]), ["reporter"]);
  await refused(act({ action: "CANCEL", comment: "Trop tard" }), "ASSET_MAINTENANCE_TRANSITION_INVALID");
  // Resolved too early: open again, and out of use again.
  const reopen = (access, actor) => s.edit.reopenEnterpriseAssetIncident("org", "i", actor, { revision: s.db.incidents[0].revision, comment: "Encore en panne" }, access);
  await refused(reopen(WRITE, "other"), "ASSET_INCIDENT_FORBIDDEN");
  await reopen(MANAGE, "boss");
  assert.deepEqual([s.status(), s.db.events.at(-1).metadataJson.previousResolution], ["OUT_OF_SERVICE", "Écran changé"]);
  await s.edit.updateEnterpriseAssetIncident("org", "i", "boss", { incidentType: "BREAKDOWN", title: "i", description: "Panne", severity: "LOW", responsibleUserId: "tech", revision: s.db.incidents[0].revision });
  assert.equal(s.status(), "AVAILABLE", "a lighter issue gives the asset back");
  await refused(s.assets.resolveEnterpriseAssetIncident("org", "i", "other", { revision: s.db.incidents[0].revision, resolution: "Réglé" }, WRITE), "ASSET_INCIDENT_FORBIDDEN");
}
// 4. A work noted afterwards is completed without having been started. A closed one is no longer corrected.
{
  const s = system({ works: [work("w", "PLANNED")] });
  await s.assets.transitionEnterpriseAssetMaintenance("org", "w", "boss", { action: "COMPLETE", revision: 1, finalCost: null }, MANAGE);
  assert.equal(s.db.works[0].status, "COMPLETED");
  await refused(s.edit.updateEnterpriseAssetMaintenance("org", "w", "boss", { maintenanceType: "PREVENTIVE", title: "Autre", priority: "LOW", revision: 2 }), "ASSET_MAINTENANCE_CLOSED");
}
// 5. An asset leaves with its reason: nobody holds it, nothing waits on it. It comes back, unless the accounts have sold it.
{
  const s = system({ assets: [asset({ status: "ASSIGNED", responsibleEmployeeId: "e" })], assignments: [assignment()], works: [work("w", "PLANNED"), work("old", "COMPLETED")], incidents: [incident("i", "OPEN", "HIGH")] });
  const change = (input) => s.life.changeAssetLifecycle("org", "a", "boss", { revision: s.db.assets[0].revision, ...input });
  await refused(change({ action: "RETIRE", reason: "OTHER" }), "ASSET_RETIRE_REASON_REQUIRED");
  await refused(change({ action: "RESTORE", comment: "Encore là" }), "ASSET_NOT_RETIRED");
  await change({ action: "RETIRE", reason: "STOLEN", comment: "Vol du 3 mars" });
  assert.deepEqual([s.status(), s.db.assets[0].responsibleEmployeeId, s.db.assignments[0].status, s.db.works.map((item) => [item.status, item.cancellationReason]), s.db.incidents[0].resolution],
    ["DISPOSED", null, "RETURNED", [["CANCELLED", "ASSET_RETIRED"], ["COMPLETED", null]], "ASSET_RETIRED"]);
  assert.deepEqual([s.db.events.at(-1).metadataJson.reason, s.db.events.at(-1).metadataJson.comment], ["STOLEN", "Vol du 3 mars"]);
  await refused(s.assets.createEnterpriseAssetIncident("org", "a", "boss", { incidentType: "DAMAGE", title: "Trop tard", description: "Trop tard", severity: "LOW" }), "ASSET_DISPOSED");
  await refused(s.edit.updateEnterpriseAsset("org", "a", "boss", { code: "INF-1", name: "Autre", condition: "GOOD", revision: 2 }), "ASSET_DISPOSED");
  s.db.profiles = [{ id: "pr", organizationId: "org", assetId: "a", status: "DISPOSED" }];
  await refused(change({ action: "RESTORE", comment: "Retrouvé" }), "ASSET_SOLD_IN_ACCOUNTS");
  s.db.profiles[0].status = "ACTIVE";
  await change({ action: "RESTORE", comment: "Retrouvé" });
  assert.deepEqual([s.status(), s.db.works[0].status], ["AVAILABLE", "CANCELLED"]);
}
// 6. Finance and the register never disagree: posting a disposal takes the asset out in the same transaction.
{
  const closing = read("lib/enterprise/accounting/closing-operations-service.ts");
  assert.match(closing, /retireAssetTx\(tx, \{[\s\S]{0,400}?disposalId/);
  assert.match(read("lib/dashboard/metrics.ts"), /status: \{ not: ASSET_RETIRED \}/);
}
// 7. Categories are renamed or no longer offered; the assets already in one keep it.
{
  const s = system();
  await s.edit.updateEnterpriseAssetCategory("org", "boss", { id: "c", revision: 1, name: "Ordinateurs", status: "INACTIVE" });
  assert.deepEqual([s.db.categories[0].name, s.db.categories[0].status, s.db.assets[0].categoryId], ["Ordinateurs", "INACTIVE", "c"]);
  await refused(s.edit.updateEnterpriseAssetCategory("org", "boss", { id: "c", revision: 1, name: "Autre", status: "ACTIVE" }), "REVISION_CONFLICT");
}
// 8. The same rights in a list and in a record; what is late is counted on the day of the company.
{
  const { maintenanceRights } = loader({
    "@prisma/client": { Prisma: { Decimal } }, "@/lib/prisma": { prisma: {} }, "@/lib/enterprise/business-context": {}, "@/lib/enterprise/common/access": {}, "@/lib/enterprise/procurement/access": {}, "@/lib/enterprise/accounting/access": {},
  })(`${LIB}asset-record`);
  const today = day("2026-12-31"), late = { status: "PLANNED", dueAt: day("2026-12-30"), responsibleUserId: "tech" };
  assert.deepEqual(maintenanceRights(late, "AVAILABLE", "tech", WRITE, today), { late: true, canEdit: true, actions: ["START", "COMPLETE", "CANCEL"] });
  assert.deepEqual(maintenanceRights({ ...late, dueAt: today }, "AVAILABLE", "other", WRITE, today), { late: false, canEdit: true, actions: [] });
  assert.deepEqual(maintenanceRights(late, "DISPOSED", "tech", MANAGE, today), { late: false, canEdit: false, actions: [] });
  const record = read("lib/enterprise/projects-assets/asset-record.ts");
  for (const rule of ["supplierId: suppliers.access ? asset.supplierId : null", "purchaseId: purchase ? asset.purchaseId : null", "profileId: finance ? profile.id : null"]) assert.ok(record.includes(rule), rule);
}
// 9. Every write keeps its own checks behind the address it shares, and its own message in both languages.
{
  const BASE = "app/api/enterprise/[organizationId]/";
  for (const operation of ["details", "lifecycle", "assignments", "maintenance", "incidents"]) for (const guard of ["isSameOriginRequest", "rateLimit", "safeParse", "writeAuditLog"]) assert.ok(read(assetHandler(operation)).includes(guard), `${operation}: ${guard}`);
  for (const operation of ["overview", "history", "details", "lifecycle", "assignments", "maintenance", "incidents"]) assert.ok(assetAddresses().includes(`/${operation}/handler`), operation);
  for (const path of ["asset-maintenance/[maintenanceId]/details", "asset-maintenance/[maintenanceId]/transition", "asset-incidents/[incidentId]/details", "asset-incidents/[incidentId]/resolve", "asset-incidents/[incidentId]/reopen"]) for (const guard of ["isSameOriginRequest", "rateLimit", "safeParse", "writeAuditLog"]) assert.ok(read(`${BASE}${path}/handler.ts`).includes(guard), `${path}: ${guard}`);
  const { ASSET_MESSAGES: messages } = loader({})(`${LIB}error-messages`);
  const http = read("lib/enterprise/common/http.ts") + read("lib/enterprise/hr-payroll/error-messages.ts") + read("lib/enterprise/projects-assets/error-messages.ts");
  assert.ok(http.includes("...ASSET_MESSAGES,"));
  const codes = new Set(["assets", "asset-lifecycle", "asset-editing"].flatMap((name) => [...read(`lib/enterprise/projects-assets/${name}.ts`).matchAll(/DomainError\("([A-Z_]+)"/g)].map((match) => match[1])));
  assert.ok(codes.size > 25, String(codes.size));
  assert.deepEqual([...codes].filter((code) => !(messages[code]?.fr && messages[code]?.en) && !new RegExp(`\\b${code}: ?\\{ ?fr`).test(http)), [], "refusals without a message");
}
// 10. The screens: the list first, words from the catalogue, a code never shown as it is.
{
  const texts = ["fr", "en"].map((locale) => JSON.parse(read(`locales/professional-erp-operations.${locale}.json`)));
  for (const key of new Set([...(assetScreens() + read("components/enterprise/professional/enterprise-my-hr-self-service.tsx")).matchAll(/"((?:as|assets|my\.equipment)[.A-Za-z_]*\.?[A-Za-z_.]+)"/g)].map((match) => match[1]).filter((key) => /^(as|assets)\.|^my\.equipment/.test(key)))) for (const catalogue of texts) assert.ok(catalogue[key], key);
  const rules = loader({})(`${LIB}asset-rules`);
  for (const catalogue of texts) for (const key of [...rules.ASSET_INCIDENT_TYPES.map((code) => `as.kind.${code}`), ...rules.ASSET_RETIRE_REASONS.map((code) => `as.reason.${code}`)]) assert.ok(catalogue[key], key);
  for (const path of ASSET_SCREENS) {
    assert.doesNotMatch(read(path), /ModuleMetrics|ErpDesign2Metric/, path);
    assert.doesNotMatch(read(path), /locale === "en" \? "(?!en)/, `${path}: words outside the catalogue`);
  }
  assert.match(assetScreens(), /value === CLOSED_WITH_ASSET \? professionalErpT/);
  assert.match(read("components/enterprise/professional/enterprise-my-hr-self-service.tsx"), /id="my-hr-equipment"/);
  // A phone shows a notice while it is locked: an issue that is over says nothing of itself there.
  assert.equal([...read("lib/enterprise/accounting/finance-notices.ts").matchAll(/^  EnterpriseAsset(?:Maintenance|Incident)?: \{[^}]*?discreet: true/gm)].length, 3);
}
console.log("PASS #1501 assets and maintenance: record, handover, issues, repairs, leaving, accounts, categories, rights, messages and screens");
