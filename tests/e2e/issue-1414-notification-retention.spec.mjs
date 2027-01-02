import AxeBuilder from "@axe-core/playwright";
import { PrismaClient } from "@prisma/client";
import { answerIdentityDialog } from "./support/identity.mjs";
import { expect, test } from "./support/test.mjs";

const base = process.env.E2E_BASE_URL || "http://127.0.0.1:3000";
const internal = "dtsc-internal";
const prefix = `qa1414-${Date.now()}`;
const [left, joined] = [`${prefix}-left`, `${prefix}-joined`];
const worker = `${base}/api/internal/workflows/process?notificationRetention=1`;
const counter = `${base}/api/admin/settings?notificationRetentionDays=`;
const daysAgo = (days) => new Date(Date.now() - days * 86_400_000);
let db; let previous;

test.use({ serviceWorkers: "block", locale: "fr-FR" });
test.describe.configure({ mode: "serial" });

const notification = (name, days, data = {}) => db.notification.create({ data: { id: `${prefix}-${name}`, userId: `${prefix}-admin`, title: `${name} ${prefix}`, body: `secret ${prefix}`, type: "INFO", targetUrl: "/notifications", createdAt: daysAgo(days), ...data } });
const kept = async () => (await db.notification.findMany({ where: { id: { startsWith: prefix } }, select: { id: true } })).map(({ id }) => id.slice(prefix.length + 1)).sort();
const duration = async () => (await db.appSetting.findUniqueOrThrow({ where: { id: "global" } })).notificationRetentionDays;
const run = async (request) => {
  const response = await request.get(worker, { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } });
  expect(response.status()).toBe(200);
  return (await response.json()).retention;
};
async function signIn(context, suffix) {
  const response = await context.request.post(`${base}/api/auth/sign-in`, { headers: { origin: base, referer: `${base}/auth/sign-in`, "x-forwarded-for": "203.0.113.114" }, data: { email: `${prefix}-${suffix}@example.test`, password: process.env.E2E_ADMIN_PASSWORD, organizationId: internal, next: "/admin" } });
  expect(response.ok(), await response.text()).toBeTruthy();
}

test.beforeAll(async () => {
  const url = new URL(process.env.DATABASE_URL);
  if (process.env.CI !== "true" || base !== "http://127.0.0.1:3000" || !["127.0.0.1", "localhost"].includes(url.hostname) || url.pathname !== "/dtsc_browser_acceptance" || !process.env.E2E_ADMIN_EMAIL?.endsWith("@example.test")) throw new Error("Requires the isolated browser fixture");
  db = new PrismaClient();
  const { passwordHash } = await db.user.findUniqueOrThrow({ where: { email: process.env.E2E_ADMIN_EMAIL } });
  await db.organization.upsert({ where: { id: internal }, update: {}, create: { id: internal, name: "DTSC", slug: internal, organizationType: "DTSC_INTERNAL", status: "ACTIVE" } });
  for (const id of [left, joined]) await db.organization.create({ data: { id, name: id, slug: id, organizationType: "CLIENT", status: "ACTIVE" } });
  for (const [suffix, role] of [["admin", "ADMIN"], ["member", "CLIENT"]]) {
    const id = `${prefix}-${suffix}`;
    await db.user.create({ data: { id, email: `${id}@example.test`, name: `QA Retention ${suffix}`, passwordHash, role, status: "ACTIVE", locale: "fr" } });
    await db.organizationMember.create({ data: { organizationId: internal, userId: id, role: "MEMBER", status: "ACTIVE", joinedAt: new Date() } });
  }
  await db.organizationMember.create({ data: { organizationId: joined, userId: `${prefix}-admin`, role: "MEMBER", status: "ACTIVE", joinedAt: new Date() } });
  await db.organizationMember.create({ data: { organizationId: left, userId: `${prefix}-admin`, role: "MEMBER", status: "REMOVED", removedAt: daysAgo(80) } });
  previous = await db.appSetting.upsert({ where: { id: "global" }, update: {}, create: { id: "global" } });
  await db.appSetting.update({ where: { id: "global" }, data: { notificationRetentionDays: 60 } });

  await notification("old-unread", 61);
  await notification("old-archived", 200, { readAt: daysAgo(199), archivedAt: daysAgo(198) });
  await notification("old-favorite", 90, { favoriteAt: daysAgo(89), readAt: daysAgo(89) });
  await notification("old-favorite-joined", 90, { favoriteAt: daysAgo(89), organizationId: joined });
  await notification("old-favorite-left", 90, { favoriteAt: daysAgo(89), organizationId: left });
  await notification("recent-unread", 59);
  await notification("recent-read", 40, { readAt: daysAgo(39) });
  await db.enterpriseDomainEvent.create({ data: { id: `${prefix}-delivery`, organizationId: internal, eventType: "PLATFORM_WEB_PUSH_NOTIFICATION", entityType: "Notification", entityId: `${prefix}-old-unread`, idempotencyKey: `platform:web-push:${prefix}-old-unread`, processingStatus: "PROCESSED" } });
});

test.afterAll(async () => {
  await db.notification.deleteMany({ where: { id: { startsWith: prefix } } });
  await db.enterpriseDomainEvent.deleteMany({ where: { id: { startsWith: prefix } } });
  await db.appSetting.update({ where: { id: "global" }, data: { notificationRetentionDays: previous.notificationRetentionDays } });
  await db.platformSettingHistory.deleteMany({ where: { actorUserId: { startsWith: prefix } } });
  await db.organizationMember.deleteMany({ where: { userId: { startsWith: prefix } } });
  await db.organization.deleteMany({ where: { id: { startsWith: prefix } } });
  await db.user.updateMany({ where: { id: { startsWith: prefix } }, data: { status: "SUSPENDED" } });
  await db.$disconnect();
});

test("the badge, the list and the profile show the same notifications before any erasure", async ({ page, context }) => {
  await signIn(context, "admin");
  // Only the recent one: the badge no longer counts what the list hides.
  expect(await (await page.request.get(`${base}/api/notifications/unread-count`)).json()).toEqual({ unreadCount: 1 });
  await page.goto(`${base}/notifications`, { waitUntil: "load" });
  await expect(page.locator("[data-notification-id]")).toHaveCount(3);
  await expect(page.locator(`[data-notification-id="${prefix}-old-favorite"]`)).toBeVisible();
  await expect(page.getByText("Une notification est effacée après 60 jours. Un favori reste tant que vous gardez l’étoile.")).toBeVisible();
  await page.goto(`${base}/profile?tab=activity&activityType=notification`, { waitUntil: "load" });
  await expect(page.getByText(`old-favorite ${prefix}`)).toBeVisible();
  await expect(page.getByText(`old-unread ${prefix}`)).toHaveCount(0);
});

test("the nightly run erases what is past the duration, keeps favorites and leaves a proof", async ({ page }) => {
  expect((await page.request.get(worker)).status()).toBe(401);
  const since = new Date();
  expect(await run(page.request)).toMatchObject({ retentionDays: 60, complete: true });
  expect(await kept()).toEqual(["old-favorite", "old-favorite-joined", "recent-read", "recent-unread"]);

  const proofs = await db.auditLog.findMany({ where: { action: "NOTIFICATION_RETENTION_APPLIED", createdAt: { gte: since } } });
  expect(proofs.reduce((total, proof) => total + proof.metadata.erased, 0)).toBeGreaterThanOrEqual(3);
  expect(JSON.stringify(proofs)).not.toContain(prefix);
  // The delivery row stays: the same reminder can never be queued again.
  const delivery = await db.enterpriseDomainEvent.findUniqueOrThrow({ where: { id: `${prefix}-delivery` }, select: { organizationId: true, eventType: true, entityType: true, entityId: true, idempotencyKey: true } });
  await expect(db.enterpriseDomainEvent.create({ data: delivery })).rejects.toMatchObject({ code: "P2002" });
  // A second run finds nothing and writes no proof.
  expect(await run(page.request)).toEqual({ retentionDays: 60, erased: 0, complete: true });
  expect(await db.auditLog.count({ where: { action: "NOTIFICATION_RETENTION_APPLIED", createdAt: { gte: since } } })).toBe(proofs.length);

  // Without its star, an old favorite leaves the next night.
  await db.notification.update({ where: { id: `${prefix}-old-favorite` }, data: { favoriteAt: null } });
  await run(page.request);
  expect(await kept()).toEqual(["old-favorite-joined", "recent-read", "recent-unread"]);
  // A wrong duration erases nothing.
  await db.appSetting.update({ where: { id: "global" }, data: { notificationRetentionDays: 0 } });
  expect((await page.request.get(worker, { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } })).status()).toBe(500);
  expect(await kept()).toHaveLength(3);
  await db.appSetting.update({ where: { id: "global" }, data: { notificationRetentionDays: 60 } });
});

/** Every change of a setting is announced, with its reason (#1533). */
const confirmChange = async (page) => {
  const dialog = page.getByRole("dialog", { name: "Enregistrer ces réglages ?" });
  await dialog.locator("textarea, input").first().fill("Recette 1414");
  await dialog.getByRole("button", { name: "Enregistrer", exact: true }).click();
};

test("the Console announces the number before a shorter duration is saved, on every width", async ({ page, context, browser }) => {
  test.setTimeout(180000);
  const other = await browser.newContext();
  expect((await other.request.get(counter + 30)).status()).toBe(401);
  await signIn(other, "member");
  expect((await other.request.get(counter + 30)).status()).toBe(403);
  await other.close();

  await signIn(context, "admin");
  expect((await page.request.get(counter + 3)).status()).toBe(400);
  const { expired } = await (await page.request.get(counter + 30)).json();
  expect(expired).toBeGreaterThanOrEqual(2);

  await page.goto(`${base}/admin/platform-settings?focus=platform-preferences`, { waitUntil: "load" });
  const form = page.locator("[data-platform-settings]");
  const field = form.getByRole("spinbutton", { name: "Notifications", exact: true });
  await expect(field).toHaveValue("60");
  await expect(form.getByText("Dernier effacement")).toBeVisible();
  await expect(form.getByText("Aucun pour le moment")).toHaveCount(0);
  await field.fill("30");
  const save = form.getByRole("button", { name: "Enregistrer", exact: true });
  await save.click();
  const dialog = page.getByRole("dialog", { name: "Garder les notifications 30 jours ?" });
  await expect(dialog.getByText(`Notifications effacées la nuit prochaine, pour tous les comptes : ${expired}.`)).toBeVisible();
  for (const [width, colorScheme] of [[320, "light"], [390, "dark"], [768, "light"], [1280, "dark"]]) {
    await page.setViewportSize({ width, height: 850 });
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${width} px`).toBeLessThanOrEqual(1);
    const axe = await new AxeBuilder({ page }).include('[role="dialog"]').withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
    expect(axe.violations.map(({ id, nodes }) => ({ id, nodes: nodes.map((node) => node.target) })), `${width} px`).toEqual([]);
  }
  await dialog.getByRole("button", { name: "Annuler" }).click();
  expect(await duration()).toBe(60);

  await save.click();
  await dialog.getByRole("button", { name: "Raccourcir la durée" }).click();
  await confirmChange(page);
  await answerIdentityDialog(page);
  await expect.poll(duration).toBe(30);
  const change = await db.auditLog.findFirst({ where: { action: "CONSOLE_SETTINGS_UPDATED", userId: `${prefix}-admin` }, orderBy: { createdAt: "desc" } });
  expect([change.beforeJson.notificationRetentionDays, change.afterJson.notificationRetentionDays]).toEqual([60, 30]);
  // A longer duration loses nothing: no question.
  await expect(field).toHaveValue("30");
  await field.fill("90");
  await save.click();
  await confirmChange(page);
  await expect.poll(duration).toBe(90);
});
