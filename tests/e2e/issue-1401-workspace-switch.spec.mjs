import AxeBuilder from "@axe-core/playwright";
import { PrismaClient } from "@prisma/client";
import { expect, test } from "./support/test.mjs";
import { settled } from "./support/settled.mjs";

const base = process.env.E2E_BASE_URL || "http://127.0.0.1:3000";
const org = process.env.E2E_ORGANIZATION_ID;
const headers = { origin: base, referer: `${base}/dashboard` };

function assertIsolated() {
  const db = new URL(process.env.DATABASE_URL || "postgresql://invalid.invalid/invalid");
  if (process.env.CI !== "true" || base !== "http://127.0.0.1:3000" || !["localhost", "127.0.0.1"].includes(db.hostname) ||
    db.pathname !== "/dtsc_browser_acceptance" || org !== "e2e-erp-professional-org" || !process.env.E2E_ADMIN_EMAIL?.endsWith("@example.test")) {
    throw new Error("QA1401 requires isolated synthetic CI acceptance");
  }
}

test("QA1401 · the last choice of company stands, and the other tabs ask before going on", async ({ browser }, testInfo) => {
  assertIsolated();
  test.setTimeout(180_000);
  const db = new PrismaClient();
  const suffix = crypto.randomUUID().slice(0, 8);
  const second = `qa-1401-${suffix}`;
  const secondName = `QA Clinique ${suffix}`;
  const person = await db.user.findUniqueOrThrow({ where: { email: process.env.E2E_ADMIN_EMAIL }, select: { id: true, locale: true } });
  const { name: firstName } = await db.organization.findUniqueOrThrow({ where: { id: org }, select: { name: true } });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: "light" });
  try {
    await db.user.update({ where: { id: person.id }, data: { locale: "fr" } });
    await db.organization.create({ data: { id: second, slug: second, name: secondName, status: "ACTIVE", organizationType: "CLIENT", createdByDtscUserId: person.id } });
    await db.organizationMember.create({ data: { organizationId: second, userId: person.id, role: "OWNER", status: "ACTIVE", joinedAt: new Date() } });
    const signedIn = await context.request.post(`${base}/api/auth/sign-in`, {
      headers, data: { email: process.env.E2E_ADMIN_EMAIL, password: process.env.E2E_ADMIN_PASSWORD, organizationId: org, next: "/notifications" },
    });
    expect(signedIn.status()).toBe(200);
    expect((await signedIn.json()).ok).toBe(true);
    const cookies = await context.cookies(base);
    const signed = cookies.find((cookie) => cookie.name === "dtsc_session");
    expect(Boolean(signed)).toBe(true);
    const session = () => db.authSession.findFirstOrThrow({ where: { userId: person.id, revokedAt: null }, orderBy: { createdAt: "desc" } });
    const sessionId = (await session()).id;
    const choose = async (organizationId) => expect((await context.request.post(`${base}/api/account/context`, { headers, data: { organizationId } })).status()).toBe(200);
    const renew = async () => {
      const response = await context.request.post(`${base}/api/auth/heartbeat`, { headers });
      expect(response.status()).toBe(200);
      return (await response.json()).workspace;
    };

    // 1. The answer signed before the choice reaches the browser after it: the choice stands.
    await choose(second);
    await context.addCookies([signed]);
    expect(await renew()).toEqual({ id: second, name: secondName });
    await context.addCookies([signed]);
    const tab = await context.newPage();
    const switcher = tab.locator('[data-workspace-context-switcher="header"] select');
    await tab.goto(`${base}/notifications`);
    await expect(switcher).toHaveValue(second);
    await tab.close();
    // 2. Renewals and a choice at the same moment, several times over.
    for (const target of [org, second, org]) {
      await Promise.all([renew(), choose(target), renew(), renew()]);
      expect((await renew()).id).toBe(target);
    }
    expect((await session()).id).toBe(sessionId);
    expect(await db.authSession.findUniqueOrThrow({ where: { id: sessionId }, select: { activeOrganizationId: true, contextRevision: true } }))
      .toEqual({ activeOrganizationId: org, contextRevision: 4 });

    // 3. Two tabs. The one that switches loads again; the other one asks.
    const first = await context.newPage();
    const other = await context.newPage();
    const moved = (page) => page.getByRole("dialog", { name: "Vous avez changé d’espace", exact: true });
    await first.goto(`${base}/notifications`);
    await other.goto(`${base}/notifications`);
    const draft = other.locator('main input[name="q"], main input[type="search"]').first();
    await draft.fill("texte en cours");
    const list = first.locator('[data-workspace-context-switcher="header"] select');
    await Promise.all([first.waitForEvent("load"), list.selectOption(second)]);
    await expect(list).toHaveValue(second);
    await expect(moved(first)).toHaveCount(0);
    await expect(moved(other)).toBeVisible();
    await expect(moved(other)).toContainText(firstName);
    await expect(moved(other)).toContainText(secondName);
    await other.keyboard.press("Escape");
    await expect(moved(other)).toBeVisible();
    for (const width of [320, 390, 768, 1440]) {
      await other.setViewportSize({ width, height: 844 });
      await expect.poll(() => other.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
      for (const button of await moved(other).getByRole("button").all()) {
        const box = await button.boundingBox();
        expect(box.height).toBeGreaterThanOrEqual(44);
        expect(box.y + box.height).toBeLessThanOrEqual(844);
      }
    }
    await settled(other);
    const audit = await new AxeBuilder({ page: other }).include('[role="dialog"]').withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    expect(audit.violations.map((violation) => violation.id)).toEqual([]);
    await other.screenshot({ path: testInfo.outputPath("workspace-moved.png") });

    // 4. Going back keeps what was being written, and tells the first tab in its turn.
    await moved(other).getByRole("button", { name: `Revenir à ${firstName}`, exact: true }).click();
    await expect(moved(other)).toHaveCount(0);
    await expect(draft).toHaveValue("texte en cours");
    expect((await renew()).id).toBe(org);
    await expect(moved(first)).toBeVisible();
    await Promise.all([first.waitForEvent("load"), moved(first).getByRole("button", { name: `Continuer dans ${firstName}`, exact: true }).click()]);
    await expect(list).toHaveValue(org);
    await expect(moved(first)).toHaveCount(0);

    // 5. Once the membership ended, an old cookie opens nothing.
    await choose(second);
    await db.organizationMember.update({ where: { organizationId_userId: { organizationId: second, userId: person.id } }, data: { status: "REMOVED", removedAt: new Date() } });
    await context.addCookies([signed]);
    expect((await context.request.get(`${base}/api/auth/heartbeat`)).status()).toBe(401);
  } finally {
    await context.close();
    await db.user.update({ where: { id: person.id }, data: { locale: person.locale } });
    await db.organization.deleteMany({ where: { id: second } });
    await db.$disconnect();
  }
});
