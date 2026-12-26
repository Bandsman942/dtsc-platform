import AxeBuilder from "@axe-core/playwright";
import { PrismaClient } from "@prisma/client";
import { randomBytes } from "node:crypto";
import { answerIdentityDialog } from "./support/identity.mjs";
import { expect, test } from "./support/test.mjs";

const base = process.env.E2E_BASE_URL || "http://127.0.0.1:3000";
const internal = "dtsc-internal";
const prefix = `qa1428-${Date.now()}`;
const admin = `${prefix}-admin`;
const address = `${prefix}@example.test`;
const ids = Object.fromEntries(["sent", "failed", "erased"].map((name) => [name, `broadcast_${randomBytes(16).toString("hex")}`]));
let db;

test.use({ serviceWorkers: "block", locale: "fr-FR" });
test.describe.configure({ mode: "serial" });

/** What the queue holds once a broadcast has met this outcome. The mail provider is never called here. */
async function broadcast(name, subject, minutesAgo, master, deliveries) {
  const id = ids[name];
  const row = (entityType, entityId, eventType, data) => ({ id: `${prefix}-${name}-${entityId.split(":")[1] ?? "master"}`, organizationId: internal, eventType, entityType, entityId, idempotencyKey: `${prefix}:${entityId}`, occurredAt: new Date(Date.now() - minutesAgo * 60_000), ...data });
  await db.enterpriseDomainEvent.create({ data: row("AdminBroadcastEmailPayload", id, "PLATFORM_ADMIN_BROADCAST_EMAIL_PAYLOAD", { processingStatus: "PROCESSED", payloadJson: { subject, ...master } }) });
  for (const [key, status, payloadJson] of deliveries) await db.enterpriseDomainEvent.create({ data: row("AdminBroadcastEmailDelivery", `${id}:${key}`, "PLATFORM_ADMIN_BROADCAST_EMAIL_DELIVERY", { processingStatus: status, attemptCount: status === "DEAD" ? 5 : 1, ...(payloadJson ? { payloadJson } : {}) }) });
  await db.auditLog.create({ data: { userId: admin, action: "CONSOLE_BROADCAST_QUEUED", entity: "Broadcast", entityId: id } });
}

test.beforeAll(async () => {
  const url = new URL(process.env.DATABASE_URL);
  if (process.env.CI !== "true" || base !== "http://127.0.0.1:3000" || !["127.0.0.1", "localhost"].includes(url.hostname) || url.pathname !== "/dtsc_browser_acceptance" || !process.env.E2E_ADMIN_EMAIL?.endsWith("@example.test")) throw new Error("Requires the isolated browser fixture");
  db = new PrismaClient();
  const { passwordHash } = await db.user.findUniqueOrThrow({ where: { email: process.env.E2E_ADMIN_EMAIL } });
  await db.organization.upsert({ where: { id: internal }, update: {}, create: { id: internal, name: "DTSC", slug: internal, organizationType: "DTSC_INTERNAL", status: "ACTIVE" } });
  await db.user.create({ data: { id: admin, email: `${admin}@example.test`, name: "QA Diffusion", passwordHash, role: "ADMIN", status: "ACTIVE", locale: "fr" } });
  await db.organizationMember.create({ data: { organizationId: internal, userId: admin, role: "MEMBER", status: "ACTIVE", joinedAt: new Date() } });
  await broadcast("sent", "Nouveaux horaires du support", 10, { recipients: 1240 }, [["group", "PROCESSED"]]);
  await broadcast("failed", "Maintenance prévue dimanche", 20, { message: "Texte", recipients: 3 }, [["a", "PROCESSED"], ["b", "PROCESSED"], ["c", "DEAD", { payloadEventId: `${prefix}-failed-master`, recipientEmail: address, recipientName: "QA", personalized: true }]]);
  await broadcast("erased", "Ancienne annonce", 30, { recipients: 8 }, [["group", "DEAD"]]);
});

test.afterAll(async () => {
  await db.enterpriseDomainEvent.deleteMany({ where: { id: { startsWith: prefix } } });
  await db.organizationMember.deleteMany({ where: { userId: admin } });
  await db.user.update({ where: { id: admin }, data: { status: "SUSPENDED" } });
  await db.$disconnect();
});

test("the Console shows what became of each broadcast, and sends again only what never left", async ({ page, context }) => {
  test.setTimeout(150000);
  const signIn = await context.request.post(`${base}/api/auth/sign-in`, { headers: { origin: base, referer: `${base}/auth/sign-in`, "x-forwarded-for": "203.0.113.128" }, data: { email: `${admin}@example.test`, password: process.env.E2E_ADMIN_PASSWORD, organizationId: internal, next: "/admin" } });
  expect(signIn.ok(), await signIn.text()).toBeTruthy();
  await page.goto(`${base}/admin/platform-settings?focus=platform-preferences`, { waitUntil: "load" });
  const list = page.locator("[data-broadcast-history]");
  const item = (name) => list.locator(`[data-broadcast="${ids[name]}"]`);
  await expect(item("sent").getByText(/^E-mails envoyés : 1.240$/)).toBeVisible();
  await expect(item("sent").getByText("QA Diffusion")).toBeVisible();
  await expect(item("sent").getByRole("button")).toHaveCount(0);
  await expect(item("failed").getByText("E-mails non envoyés : 1")).toBeVisible();
  await expect(item("erased").getByText("E-mails non envoyés : 8")).toBeVisible();
  await expect(item("erased").getByText("Le contenu a été effacé.", { exact: false })).toBeVisible();
  await expect(item("erased").getByRole("button")).toHaveCount(0);
  expect(await page.content(), "no address reaches the browser").not.toContain(address);

  for (const [width, colorScheme] of [[320, "light"], [390, "dark"], [768, "light"], [1280, "dark"]]) {
    await page.setViewportSize({ width, height: 850 });
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${width} px`).toBeLessThanOrEqual(1);
    const axe = await new AxeBuilder({ page }).include("[data-broadcast-history]").withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
    expect(axe.violations.map(({ id, nodes }) => ({ id, nodes: nodes.map((node) => node.target) })), `${width} px`).toEqual([]);
  }

  await item("failed").getByRole("button", { name: "Relancer l’envoi" }).click();
  await answerIdentityDialog(page);
  await expect(item("failed").getByText("Envoi en cours : 2 sur 3")).toBeVisible();
  const rows = await db.enterpriseDomainEvent.findMany({ where: { id: { startsWith: `${prefix}-failed-` }, entityType: "AdminBroadcastEmailDelivery" }, orderBy: { id: "asc" } });
  expect(rows.map((row) => [row.processingStatus, row.attemptCount])).toEqual([["PROCESSED", 1], ["PROCESSED", 1], ["PENDING", 0]]);
  expect(await db.auditLog.findFirst({ where: { action: "CONSOLE_BROADCAST_RETRIED", entityId: ids.failed } })).toMatchObject({ userId: admin, metadata: { emails: 1 } });
  // Already queued, or erased: nothing to send again.
  for (const name of ["failed", "erased"]) expect((await page.request.patch(`${base}/api/admin/broadcast`, { headers: { origin: base }, data: { broadcastId: ids[name] } })).status(), name).toBe(409);
});
