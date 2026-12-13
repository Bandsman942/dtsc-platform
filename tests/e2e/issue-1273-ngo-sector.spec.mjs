import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { expect, test } from "@playwright/test";
import { workflowTestLoader } from "../../scripts/lib/workflow-test-loader.mjs";

const baseUrl = process.env.E2E_BASE_URL;
const workspacePath = "/enterprise-modules/PROJECTS_SERVICES";
const { getEnterpriseModuleDefinition } = workflowTestLoader({})("@/lib/enterprise/module-registry");

function assertIsolatedAcceptance() {
  const expectedDatabase = "postgresql://postgres:postgres@localhost:5432/dtsc_gaming_646_acceptance?schema=public";
  if (
    process.env.E2E_NGO_1273_ISOLATED !== "true" ||
    baseUrl !== "http://127.0.0.1:3000" ||
    process.env.DATABASE_URL !== expectedDatabase
  ) {
    throw new Error("NGO acceptance requires the disposable PostgreSQL and local app from the browser CI workflow.");
  }
}

function moduleFixtures(codes) {
  const definitions = new Map();
  function enable(code) {
    if (definitions.has(code)) return;
    const definition = getEnterpriseModuleDefinition(code);
    if (!definition) throw new Error("Missing canonical fixture module: " + code);
    definitions.set(code, {
      moduleCode: code,
      labelFr: definition.labelFr,
      labelEn: definition.labelEn,
      moduleCategory: definition.domain,
      isEnabled: true,
      requiresPlanLevel: definition.minimumPlan,
    });
    for (const dependency of definition.dependencies) enable(dependency);
  }
  for (const code of codes) enable(code);
  return [...definitions.values()];
}

async function seedOrganizations() {
  assertIsolatedAcceptance();
  const prisma = new PrismaClient();
  try {
    const owner = await prisma.user.findUniqueOrThrow({ where: { email: process.env.E2E_ADMIN_EMAIL } });
    const subscription = await prisma.organizationSubscription.findFirstOrThrow({
      where: { organizationId: process.env.E2E_ORGANIZATION_ID, status: "ACTIVE" },
      orderBy: { startedAt: "desc" },
    });
    const identifier = randomUUID().slice(0, 8);
    const sectors = [
      { code: "NGO_ASBL", name: "ONG E2E", modules: ["PROJECTS_SERVICES", "FINANCE_ACCOUNTING"] },
      { code: "RETAIL", name: "Retail E2E", modules: ["PROJECTS_SERVICES"] },
    ];
    return await prisma.$transaction(async tx => {
      const organizations = {};
      for (const sector of sectors) {
        const id = "e2e-1273-" + sector.code.toLowerCase() + "-" + identifier;
        const name = sector.name + " " + identifier;
        await tx.organization.create({
          data: {
            id, slug: id, name, sectorCode: sector.code, organizationType: "CLIENT",
            status: "ACTIVE", timezone: "Africa/Kinshasa", createdByDtscUserId: owner.id,
          },
        });
        await tx.organizationMember.create({
          data: { organizationId: id, userId: owner.id, role: "OWNER", status: "ACTIVE", joinedAt: new Date() },
        });
        await tx.organizationSubscription.create({
          data: {
            organizationId: id, planId: subscription.planId, status: "ACTIVE",
            startedAt: subscription.startedAt, expiresAt: subscription.expiresAt,
            createdByDtscUserId: owner.id, updatedByDtscUserId: owner.id,
          },
        });
        await tx.enterpriseModule.createMany({
          data: moduleFixtures(sector.modules).map(definition => ({ ...definition, organizationId: id })),
        });
        organizations[sector.code] = { id, name };
      }
      return organizations;
    });
  } finally {
    await prisma.$disconnect();
  }
}

function programPanel(page) {
  return page.locator("[data-workspace-section]").filter({
    has: page.getByText("Programmes", { exact: true }),
  });
}

async function openPrograms(page) {
  await programPanel(page).locator("[data-workspace-section-header][aria-expanded=false]").click();
  const dialog = page.getByRole("dialog", { name: "Programmes", exact: true });
  await expect(dialog).toBeVisible();
  return dialog;
}

async function switchOrganization(page, organization) {
  const selector = page.locator("[data-workspace-context-switcher] select:visible").first();
  const [response] = await Promise.all([
    page.waitForResponse(result => result.url() === baseUrl + "/api/account/context" && result.request().method() === "POST"),
    page.waitForEvent("framenavigated", frame => frame === page.mainFrame()),
    selector.selectOption({ label: organization.name }),
  ]);
  expect(response.status()).toBe(200);
  await expect(page.locator("[data-module-workspace]")).toBeVisible();
  await expect(selector).toHaveValue(organization.id);
}

test("ONG #1273 program survives a retail context switch and is usable on mobile", async ({ page }, testInfo) => {
  test.setTimeout(90_000);
  const organizations = await seedOrganizations();
  const ngo = organizations.NGO_ASBL;
  const retail = organizations.RETAIL;
  const projectUrl = baseUrl + workspacePath;
  const programsUrl = baseUrl + "/api/enterprise/" + ngo.id + "/projects?ngoOperation=programs";

  await page.setViewportSize({ width: 1440, height: 950 });
  await test.step("Sign in and open the actual NGO project workspace", async () => {
    const response = await page.request.post(baseUrl + "/api/auth/sign-in", {
      headers: { origin: baseUrl, referer: baseUrl + "/auth/sign-in" },
      data: {
        email: process.env.E2E_ADMIN_EMAIL, password: process.env.E2E_ADMIN_PASSWORD,
        organizationId: ngo.id, next: workspacePath,
      },
    });
    expect(response.status()).toBe(200);
    expect(await response.json()).toMatchObject({ ok: true });
    await page.goto(projectUrl);
    await expect(page.locator("[data-module-workspace]")).toBeVisible();
  });

  const programName = "Programme E2E - unité mobile";
  const program = await test.step("Create a program from the form and read its persisted reference", async () => {
    const dialog = await openPrograms(page);
    const opener = dialog.getByRole("button", { name: "Nouveau programme", exact: true });
    await opener.click();
    await dialog.getByLabel("Nom du programme (obligatoire)").fill(programName);
    const [response] = await Promise.all([
      page.waitForResponse(result => result.url() === programsUrl && result.request().method() === "POST"),
      dialog.getByRole("button", { name: "Créer", exact: true }).click(),
    ]);
    expect(response.status(), await response.text()).toBe(201);
    const { program: saved } = await response.json();
    expect(saved).toMatchObject({ name: programName, status: "ACTIVE" });
    await expect(dialog.getByText(saved.reference + " · " + programName, { exact: true })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(programPanel(page).locator("button[aria-expanded=false]")).toBeFocused();
    return saved;
  });

  await test.step("Keep the uncertified accounting framework unavailable for adoption", async () => {
    const response = await page.request.get(baseUrl + "/api/enterprise/" + ngo.id + "/accounting-setup");
    await expect(response).toBeOK();
    const setup = await response.json();
    expect(setup.frameworks.map(framework => framework.code)).toContain("OHADA_SYCEBNL");
    expect(setup.templates.map(template => template.frameworkCode)).not.toContain("OHADA_SYCEBNL");
    expect(setup.defaultTemplateReference).toBeNull();
  });

  await test.step("Switch to Retail and enforce the active tenant across UI and API", async () => {
    await switchOrganization(page, retail);
    await expect(programPanel(page)).toHaveCount(0);
    const response = await page.request.get(programsUrl);
    expect(response.status()).toBe(403);
    expect(await response.text()).not.toContain(program.id);
    await switchOrganization(page, ngo);
    await expect(programPanel(page)).toBeVisible();
  });

  await test.step("Reopen the saved program at 320 px", async () => {
    await page.setViewportSize({ width: 320, height: 780 });
    const dialog = await openPrograms(page);
    await expect(dialog.getByText(program.reference + " · " + programName, { exact: true })).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(1);
    await page.screenshot({ path: testInfo.outputPath("ngo-program-mobile.png") });
  });
});
