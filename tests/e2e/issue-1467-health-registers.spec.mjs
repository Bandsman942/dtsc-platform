import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { expect, test } from "./support/test.mjs";
import { workflowTestLoader } from "../../scripts/lib/workflow-test-loader.mjs";

const base = process.env.E2E_BASE_URL;
const workspace = "/enterprise-modules/APPOINTMENTS";
const { getEnterpriseModuleDefinition } = workflowTestLoader({})("@/lib/enterprise/module-registry");
const db = "postgresql://postgres:postgres@localhost:5432/dtsc_health_1467_acceptance?schema=public";
const privateNeedle = "synthetic-confidential-reason-1467";
const n = 505;

function moduleFixtures(codes) {
  const definitions = new Map();
  function enable(code) {
    if (definitions.has(code)) return;
    const def = getEnterpriseModuleDefinition(code);
    if (!def) throw new Error("Missing canonical module: " + code);
    definitions.set(code, { moduleCode: code, labelFr: def.labelFr, labelEn: def.labelEn, moduleCategory: def.domain, isEnabled: true, requiresPlanLevel: def.minimumPlan });
    for (const dependency of def.dependencies) enable(dependency);
  }
  codes.forEach(enable);
  return [...definitions.values()];
}

async function seed() {
  if (process.env.E2E_HEALTH_1467_ISOLATED !== "true" || base !== "http://127.0.0.1:3000" || process.env.DATABASE_URL !== db) throw new Error("Synthetic Health acceptance requires disposable local PostgreSQL and local app.");
  const prisma = new PrismaClient();
  try {
    const owner = await prisma.user.findUniqueOrThrow({ where: { email: process.env.E2E_ADMIN_EMAIL } });
    const reviewer = await prisma.user.findUniqueOrThrow({ where: { email: process.env.E2E_USER_EMAIL } });
    await prisma.user.update({ where: { id: reviewer.id }, data: { locale: "en" } });
    const subscription = await prisma.organizationSubscription.findFirstOrThrow({ where: { organizationId: process.env.E2E_ORGANIZATION_ID, status: "ACTIVE" }, orderBy: { startedAt: "desc" } });
    const suffix = randomUUID().slice(0, 8);
    const first = "health-1467-a-" + suffix, second = "health-1467-b-" + suffix;
    const ids = [];
    for (const org of [first, second]) {
      await prisma.organization.create({ data: { id: org, slug: org, name: org, sectorCode: "HEALTH_CARE", organizationType: "CLIENT", status: "ACTIVE", country: "CD", timezone: "Africa/Kinshasa", createdByDtscUserId: owner.id } });
      const ownerMembership = await prisma.organizationMember.create({ data: { organizationId: org, userId: owner.id, role: "OWNER", status: "ACTIVE", joinedAt: new Date() } });
      await prisma.organizationSubscription.create({ data: { organizationId: org, planId: subscription.planId, status: "ACTIVE", startedAt: subscription.startedAt, expiresAt: subscription.expiresAt, createdByDtscUserId: owner.id, updatedByDtscUserId: owner.id } });
      await prisma.enterpriseModule.createMany({ data: moduleFixtures(["PATIENTS", "APPOINTMENTS"]).map(def => ({ ...def, organizationId: org })) });
      if (org !== first) continue;
      await prisma.organizationMember.create({ data: { organizationId: org, userId: reviewer.id, role: "ADMIN_ENTREPRISE", status: "ACTIVE", joinedAt: new Date() } });
      const department = await prisma.enterpriseDepartment.create({ data: { organizationId: org, departmentCode: "QA", labelFr: "Service fictif", labelEn: "Synthetic service" } });
      const position = await prisma.enterprisePosition.create({ data: { organizationId: org, positionCode: "DOCTOR", labelFr: "Médecin fictif", labelEn: "Synthetic doctor", departmentId: department.id } });
      await prisma.healthStaffAssignment.create({ data: { organizationId: org, organizationMemberId: ownerMembership.id, userId: owner.id, enterprisePositionId: position.id, enterpriseDepartmentId: department.id, permissionsJson: ["health.consultations.view_sensitive", "health.medical_records.view_sensitive"], createdById: owner.id } });
      for (let i = 0; i < 13; i++) {
        const legacy = await prisma.enterpriseSectorRecord.create({ data: { organizationId: org, sectorCode: "HEALTH_CARE", moduleCode: "PATIENTS", recordType: "PATIENT", title: "Patient synthétique", createdById: owner.id, status: "ACTIVE" } });
        const patient = await prisma.healthPatient.create({ data: { organizationId: org, legacyRecordId: legacy.id, patientNumber: "QA-PT-" + String(i).padStart(3, "0"), fullName: "Synthetic 1467 patient " + i, sex: "F", phonePrimary: "+243000000000", address: "Test only", emergencyContactName: "Synthetic contact", emergencyContactPhone: "+243000000001", createdById: owner.id } });
        ids.push(patient.id);
      }
      await prisma.healthAppointment.createMany({ data: Array.from({ length: n }, (_, i) => ({ organizationId: org, patientId: ids[0], appointmentNumber: "QA-RDV-" + String(i).padStart(3, "0"), appointmentDate: new Date(Date.UTC(2030, 0, 1, 0, i)), estimatedDurationMinutes: 30, reason: i === n - 1 ? privateNeedle : "Synthetic appointment", description: i === n - 1 ? "synthetic-private-description" : null, internalNotes: i === n - 1 ? "synthetic-private-note" : null, appointmentType: "GENERAL_CONSULTATION", priority: "NORMAL", status: "SCHEDULED", createdById: owner.id })) });
    }
    const target = await prisma.healthAppointment.findUniqueOrThrow({ where: { organizationId_appointmentNumber: { organizationId: first, appointmentNumber: "QA-RDV-504" } } });
    return { first, second, targetId: target.id, patientId: ids[0] };
  } finally { await prisma.$disconnect(); }
}

async function signIn(request, organizationId, admin) {
  const res = await request.post(base + "/api/auth/sign-in", { headers: { origin: base, referer: base + "/auth/sign-in" }, data: { email: admin ? process.env.E2E_ADMIN_EMAIL : process.env.E2E_USER_EMAIL, password: admin ? process.env.E2E_ADMIN_PASSWORD : process.env.E2E_USER_PASSWORD, organizationId, next: workspace } });
  expect(res.status()).toBe(200);
  expect(await res.json()).toMatchObject({ ok: true });
}

function api(org, module) { return base + "/api/enterprise/" + org + "/healthcare/" + module; }
async function read(request, url) {
  const res = await request.get(url);
  expect(res.status()).toBe(200);
  expect(res.headers()["cache-control"]).toContain("no-store");
  return res.json();
}
function hidden(item) {
  expect(item.reason).toBeNull();
  expect(item.description).toBeNull();
  expect(item.internalNotes).toBeNull();
  expect(item.cancellationReason).toBeNull();
}
const headers = () => ({ origin: base, referer: base + workspace });

test("Health #1467: authenticated synthetic registers, pages, clinical scope and browser failure recovery", async ({ page, browser }) => {
  test.setTimeout(180_000);
  const { first, second, targetId, patientId } = await seed();
  const url = api(first, "appointments"), patientsUrl = api(first, "patients");
  const itemUrl = url + "/" + targetId;
  await signIn(page.request, first, true);
  await test.step("PostgreSQL-backed HTTP, stable pages beyond 500 and patient counts", async () => {
    const firstPage = await read(page.request, url + "?page=1&pageSize=12");
    expect(firstPage.permissions.canViewSensitive).toBe(true);
    expect(firstPage.pagination).toMatchObject({ total: n, totalUnfiltered: n, pageCount: 43, pageSize: 12 });
    expect(firstPage.appointments).toHaveLength(12);
    expect(firstPage.appointments[0].appointmentNumber).toBe("QA-RDV-000");
    const last = await read(page.request, url + "?page=43&pageSize=12");
    expect(last.appointments).toHaveLength(1);
    expect(last.appointments[0].id).toBe(targetId);
    expect((await read(page.request, url)).appointments).toHaveLength(500);
    const match = await read(page.request, url + "?q=" + privateNeedle + "&pageSize=12");
    expect(match.pagination).toMatchObject({ total: 1, totalUnfiltered: n });
    expect(match.appointments[0].id).toBe(targetId);
    const patientPage = await read(page.request, patientsUrl + "?page=1&pageSize=12");
    expect(patientPage.pagination).toMatchObject({ total: 13, totalUnfiltered: 13, pageCount: 2 });
    expect(patientPage.patients).toHaveLength(12);
    expect((await read(page.request, patientsUrl + "?page=2&pageSize=12")).patients).toHaveLength(1);
    expect((await read(page.request, itemUrl)).appointment.reason).toBe(privateNeedle);
    expect((await read(page.request, patientsUrl + "/" + patientId)).patient.id).toBe(patientId);
  });
  await test.step("Real desktop navigation, search, error then retry", async () => {
    await page.setViewportSize({ width: 1440, height: 950 });
    await page.goto(base + workspace);
    const nav = page.locator("[data-health-sector-nav]");
    const toggle = nav.getByRole("button", { name: "Changer de module" });
    await expect(toggle).toBeVisible();
    await toggle.click();
    const searchModule = nav.getByRole("searchbox");
    await expect(searchModule).toBeFocused();
    await expect(nav.getByRole("button", { name: "Patients", exact: true })).toBeVisible();
    await expect(nav.getByRole("button", { name: "Laboratoire", exact: true })).toHaveCount(0);
    await searchModule.fill("rendez");
    await expect(nav.getByRole("button", { name: "Rendez-vous", exact: true })).toBeVisible();
    await searchModule.press("Escape");
    await expect(toggle).toBeFocused();
    const list = page.locator("[data-workspace-list-controls]").first();
    const search = list.getByRole("searchbox");
    await expect(list).toContainText("505/505");
    await list.getByRole("button", { name: "Page suivante" }).click();
    await expect(list).toContainText("2/43");
    await search.fill("QA-RDV-504");
    await expect(list).toContainText("1/505");
    await expect(page.getByText("QA-RDV-504", { exact: true })).toBeVisible();
    let failed = false;
    const failUrl = candidate => candidate.pathname === new URL(url).pathname;
    const handler = async route => {
      if (!failed && new URL(route.request().url()).searchParams.get("q") === "qa-no-result-1467") {
        failed = true;
        await route.fulfill({ status: 503, contentType: "application/json", body: "{}" });
      } else await route.continue();
    };
    await page.route(failUrl, handler);
    await search.fill("qa-no-result-1467");
    await expect(page.getByText("Chargement des rendez-vous impossible.", { exact: true })).toBeVisible();
    await expect(page.getByText("QA-RDV-504", { exact: true })).toHaveCount(0);
    await expect(list).toHaveCount(0);
    await page.unroute(failUrl, handler);
    await page.getByRole("button", { name: "Réessayer", exact: true }).click();
    await expect(page.getByText("Aucun rendez-vous ne correspond aux filtres.", { exact: true })).toBeVisible();
    await expect(list).toContainText("0/505");
    await toggle.click();
    await nav.getByRole("button", { name: "Patients", exact: true }).click();
    await expect(page).toHaveURL(/\/enterprise-modules\/PATIENTS/);
    const patientList = page.locator("[data-workspace-list-controls]").first();
    await expect(patientList).toContainText("13/13");
    const patientRoute = candidate => candidate.pathname === new URL(patientsUrl).pathname;
    const failPatient = route => route.fulfill({ status: 403, contentType: "application/json", body: "{}" });
    await page.route(patientRoute, failPatient);
    await patientList.getByRole("searchbox").fill("unknown-patient-1467");
    await expect(page.getByText("Chargement des patients impossible.", { exact: true })).toBeVisible();
    await expect(patientList).toHaveCount(0);
    await page.unroute(patientRoute, failPatient);
    await page.getByRole("button", { name: "Réessayer", exact: true }).click();
    await expect(page.getByText("Aucun patient ne correspond aux filtres.", { exact: true })).toBeVisible();
    await expect(patientList).toContainText("0/13");
  });
  const admin = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "en-US", colorScheme: "dark" });
  try {
    const mobile = await admin.newPage();
    await signIn(admin.request, first, false);
    await test.step("Administrative role cannot infer, edit or read hidden clinical fields", async () => {
      const query = await read(admin.request, url + "?q=" + privateNeedle);
      expect(query.permissions.canViewSensitive).toBe(false);
      expect(query.pagination).toMatchObject({ total: 0, totalUnfiltered: n });
      const visible = await read(admin.request, url + "?q=QA-RDV-504");
      hidden(visible.appointments[0]);
      hidden((await read(admin.request, itemUrl)).appointment);
      const denied = await admin.request.patch(itemUrl, { headers: headers(), data: { reason: "overwrite attempt" } });
      expect(denied.status()).toBe(403);
      const update = await admin.request.patch(itemUrl, { headers: headers(), data: { priority: "HIGH", description: "", internalNotes: "" } });
      expect(update.status()).toBe(200);
      hidden((await update.json()).appointment);
      const action = await admin.request.post(itemUrl + "/actions", { headers: headers(), data: { action: "confirm" } });
      expect(action.status()).toBe(200);
      hidden((await action.json()).appointment);
      const actual = (await read(page.request, itemUrl)).appointment;
      expect(actual).toMatchObject({ reason: privateNeedle, description: "synthetic-private-description", internalNotes: "synthetic-private-note", priority: "HIGH", status: "CONFIRMED" });
      expect((await admin.request.get(api(second, "appointments"))).status()).toBe(403);
      expect((await admin.request.get(api(second, "patients"))).status()).toBe(403);
    });
    await test.step("Mobile English rendering does not include hidden clinical reason", async () => {
      await mobile.goto(base + workspace);
      const list = mobile.locator("[data-workspace-list-controls]").first();
      await expect(list).toContainText("505/505");
      const search = list.getByRole("searchbox");
      await expect(search).toHaveAttribute("placeholder", "Patient, phone or identifier...");
      await search.fill("QA-RDV-504");
      await expect(list).toContainText("1/505");
      const card = mobile.getByText("QA-RDV-504", { exact: true });
      await expect(card).toBeVisible();
      await expect(mobile.getByText(privateNeedle, { exact: true })).toHaveCount(0);
      await card.click();
      await expect(mobile.getByRole("dialog")).toBeVisible();
      await expect(mobile.getByText(privateNeedle, { exact: true })).toHaveCount(0);
      expect(await mobile.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    });
    await test.step("Administrative creation does not return clinical values", async () => {
      const created = await admin.request.post(url, { headers: headers(), data: { patientId, appointmentDate: "2030-02-01T09:00:00.000Z", reason: "Synthetic intake reason", description: "Synthetic intake description", internalNotes: "Synthetic internal note", appointmentType: "GENERAL_CONSULTATION", priority: "NORMAL" } });
      expect(created.status()).toBe(201);
      hidden((await created.json()).appointment);
    });
  } finally { await admin.close(); }
  const other = await browser.newContext();
  try {
    await signIn(other.request, second, true);
    const empty = await read(other.request, api(second, "appointments") + "?pageSize=12");
    expect(empty.pagination).toMatchObject({ total: 0, totalUnfiltered: 0 });
    expect((await other.request.get(itemUrl)).status()).toBe(403);
  } finally { await other.close(); }
});
