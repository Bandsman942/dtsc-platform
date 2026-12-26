import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./support/test.mjs";
import { PrismaClient } from "@prisma/client";

const base = process.env.E2E_BASE_URL || "http://127.0.0.1:3000";
const org = process.env.E2E_ORGANIZATION_ID;
const headers = { origin: base, referer: base + "/company" };

function assertIsolated() {
  const db = new URL(process.env.DATABASE_URL || "postgresql://invalid.invalid/invalid");
  if (
    process.env.CI !== "true" ||
    base !== "http://127.0.0.1:3000" ||
    !["localhost", "127.0.0.1"].includes(db.hostname) ||
    db.pathname !== "/dtsc_browser_acceptance" ||
    org !== "e2e-erp-professional-org" ||
    !process.env.E2E_ADMIN_EMAIL?.endsWith("@example.test") ||
    !process.env.E2E_USER_EMAIL?.endsWith("@example.test")
  )
    throw Error("QA1312 requires isolated synthetic CI acceptance");
}

async function login(context, email, password, organizationId) {
  const response = await context.request.post(base + "/api/auth/sign-in", {
    headers,
    data: { email, password, organizationId: organizationId || "", next: "/company" },
  });
  expect(response.ok()).toBeTruthy();
  const auth = await response.json();
  expect(auth.ok).toBe(true);
  expect(auth.mfaRequired || auth.mfaEnrollmentRequired || false).toBe(false);
}

test("QA1312 · workspace boundaries, counters, responsive records and activity recovery", async ({ browser }) => {
  assertIsolated();
  test.setTimeout(180000);
  const db = new PrismaClient();
  const client = await browser.newContext();
  const other = await browser.newContext();
  const prefix = "qa1312-" + crypto.randomUUID();
  const ids = Array.from({ length: 32 }, (_, i) => prefix + "-" + i);
  const organizationId = ids[31];
  const personIdentityId = prefix + "-person";
  const data = { title: prefix, description: "Synthetic company activity" };
  try {
    await login(client, process.env.E2E_ADMIN_EMAIL, process.env.E2E_ADMIN_PASSWORD, org);
    await login(other, process.env.E2E_USER_EMAIL, process.env.E2E_USER_PASSWORD, "");
    const { id: userId } = await db.user.findUniqueOrThrow({ where: { email: process.env.E2E_ADMIN_EMAIL } });
    const page = await client.newPage();
    async function visit(path) {
      const response = await page.goto(base + path);
      expect(response.ok()).toBeTruthy();
      await expect(page.locator(".company-workspace")).toBeVisible();
    }
    async function metric(id) {
      const text = await page.locator('[data-company-metric="' + id + '"]').innerText();
      return Number(text.match(/\d+/)?.[0] ?? NaN);
    }
    await visit("/company");
    const before = await Promise.all(["members", "active", "action"].map(metric));
    await db.organization.createMany({ data: ids.map(id => ({ id, name: id, status: "ACTIVE", sector: "QA1312" })) });
    await db.organizationMember.createMany({ data: ids.slice(0, 31).map(id => ({ organizationId: id, userId, status: "ACTIVE", role: "MEMBER" })) });
    await db.enterprisePersonIdentity.createMany({
      data: Array.from({ length: 206 }, (_, i) => ({
        id: personIdentityId + i, organizationId, displayName: prefix + " " + i, createdByUserId: userId,
      }))
    });
    const states = [...Array(201).fill("ACTIVE"), "REFUSED", "DRAFT", "INVITATION_PENDING", "USER_CONSENT_REQUIRED", "REQUEST_PENDING"];
    await db.enterpriseIdentityLink.createMany({
      data: states.map((status, i) => ({
        id: prefix + "-link-" + i, userId, personIdentityId: personIdentityId + i, organizationId, status, initiatedByUserId: userId,
        origin: status === "REQUEST_PENDING" ? "USER" : "ENTERPRISE", requestedRelationType: "CUSTOMER",
        expiresAt: status === "INVITATION_PENDING" ? new Date(Date.now() - 60000) : new Date(Date.now() + 3600000),
        purpose: prefix + "-purpose-" + i, consentTextVersion: "2026-08-01.v1",
      }))
    });
    await visit("/company?q=" + organizationId);
    expect(await metric("members")).toBe(before[0] + 31);
    expect(await metric("active")).toBe(before[1] + 201);
    expect(await metric("action")).toBe(before[2] + 1);
    await expect(page.locator("[data-company-row]")).toHaveCount(1);
    await expect(page.locator("[data-open-company]")).toHaveCount(0);
    for (const width of [320, 360, 375, 390, 414, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 844 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(2);
      const cards = await page.locator("[data-company-metric]").evaluateAll(items => items.map(item => item.getBoundingClientRect().right));
      expect(Math.max(...cards)).toBeLessThanOrEqual(width + 1);
    }
    const audit = await new AxeBuilder({ page }).include(".company-workspace").withTags(["wcag2a", "wcag2aa"]).analyze();
    expect(audit.violations.filter(v => v.impact === "critical").map(v => v.id)).toEqual([]);
    const direct = "/company?org=" + organizationId + "&relation=" + prefix + "-link-0";
    await visit(direct);
    await expect(page.locator("[data-company-relation]").first()).toContainText(prefix + "-purpose-0");
    await expect(page.locator("[data-open-company]")).toHaveCount(0);
    const stranger = await other.newPage();
    await stranger.goto(base + direct);
    await expect(stranger.locator(".company-workspace")).toBeVisible();
    await expect(stranger.locator("[data-company-record]")).toHaveCount(0);
    await expect(stranger.locator("body")).not.toContainText(prefix + "-purpose-0");
    const denied = await client.request.post(base + "/api/account/context", { headers, data: { organizationId } });
    expect(denied.status()).toBe(403);
    const stale = await client.request.post(base + "/api/company/activities", { headers: { ...headers, "X-Company-Scope": organizationId }, data });
    expect(stale.status()).toBe(409);
    await page.goto(base + "/enterprise-links?view=active&q=" + prefix);
    await expect(page.locator("[data-relationship-total]")).toContainText("201");
    await page.goto(base + "/enterprise-links?view=history&q=" + prefix);
    await expect(page.locator("[data-relationship-total]")).toHaveText(/^2\s/);
    await page.goto(base + "/enterprise-links?view=active&link=" + prefix + "-link-0");
    const detail = page.locator("[data-relationship-detail]");
    await expect(detail).toContainText(prefix + "-purpose-0");
    await detail.locator('a[href^="/company?org="]').click();
    await expect(page.locator("[data-company-record]")).toBeVisible();
    await visit("/company?view=profile");
    await page.locator("[data-add-activity]").click();
    const dialog = page.locator('[role="dialog"]').filter({ has: page.locator("[data-company-save]") });
    await dialog.locator('[name="title"]').fill(data.title);
    await dialog.locator('[name="description"]').fill(data.description);
    await page.route("**/api/company/activities", route => route.fulfill({ status: 503, json: { ok: false } }), { times: 1 });
    await dialog.locator("[data-company-save]").click();
    await expect(dialog.locator('[role="alert"]')).toBeVisible();
    await expect(dialog.locator('[name="title"]')).toHaveValue(data.title);
    await dialog.locator("[data-company-save]").click();
    await expect(dialog).toHaveCount(0);
    await expect(page.locator("[data-activity]").filter({ hasText: prefix })).toHaveCount(1);
    expect(await db.companyActivity.count({ where: { title: prefix, userId } })).toBe(1);
    const saved = await db.companyActivity.findFirstOrThrow({ where: { userId, title: prefix } });
    await db.knowledgeDocument.createMany({
      data: Array.from({ length: 101 }, (_, i) => ({
        id: prefix + "-doc-" + i, organizationId: saved.organizationId, userId, title: prefix + "-doc-" + i,
        fileName: prefix + "-" + i + ".txt", sizeBytes: 32, mimeType: "text/plain",
        status: i === 0 ? "FAILED" : "READY", createdAt: new Date(Date.now() - 1000 * (101 - i)),
      }))
    });
    await visit("/company?view=documents&q=" + prefix + "-doc-0");
    await expect(page.locator('[data-document-status="FAILED"]')).toHaveCount(1);
    await expect(page.locator("[data-document-counts]")).toBeVisible();
  } finally {
    await Promise.all([client.close(), other.close()]);
    await db.knowledgeDocument.deleteMany({ where: { id: { startsWith: prefix + "-doc-" } } });
    await db.companyActivity.deleteMany({ where: { title: prefix } });
    await db.enterpriseIdentityLink.deleteMany({ where: { organizationId } });
    await db.enterprisePersonIdentity.deleteMany({ where: { organizationId } });
    await db.organizationMember.deleteMany({ where: { organizationId: { in: ids } } });
    await db.organization.deleteMany({ where: { id: { in: ids } } });
    await db.$disconnect();
  }
});
