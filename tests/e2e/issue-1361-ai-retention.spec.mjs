import AxeBuilder from "@axe-core/playwright";
import { PrismaClient } from "@prisma/client";
import { expect, test } from "./support/test.mjs";

const base = process.env.E2E_BASE_URL || "http://127.0.0.1:3000";
const org = process.env.E2E_ORGANIZATION_ID;
const prefix = `qa1361-${Date.now()}`;
const other = `${prefix}-other`;
const worker = `${base}/api/internal/workflows/process?aiRetention=1`;
const daysAgo = (days) => new Date(Date.now() - days * 86_400_000);
let db; let owner; let assistants; let previous;

test.use({ serviceWorkers: "block", locale: "fr-FR" });
test.describe.configure({ mode: "serial" });

async function conversation(organizationId, name, { last, created = last, messageAt = last, ...data }) {
  const id = `${prefix}-${name}`;
  await db.enterpriseAiConversation.create({ data: { id, organizationId, assistantId: assistants[organizationId], userId: owner.id, title: id, createdAt: daysAgo(created), lastMessageAt: daysAgo(last), ...data } });
  await db.enterpriseAiMessage.create({ data: { id: `${id}-m`, organizationId, conversationId: id, userId: owner.id, role: "user", content: `secret ${id}`, createdAt: daysAgo(messageAt) } });
  return id;
}
const left = async () => (await db.enterpriseAiConversation.findMany({ where: { id: { startsWith: prefix } }, select: { id: true } })).map(({ id }) => id.slice(prefix.length + 1)).sort();
const run = async (page) => {
  const response = await page.request.get(worker, { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } });
  expect(response.status()).toBe(200);
  return (await response.json()).retention;
};

test.beforeAll(async () => {
  const url = new URL(process.env.DATABASE_URL);
  if (process.env.CI !== "true" || base !== "http://127.0.0.1:3000" || !["127.0.0.1", "localhost"].includes(url.hostname) || url.pathname !== "/dtsc_browser_acceptance" || !process.env.E2E_ADMIN_EMAIL?.endsWith("@example.test")) throw new Error("Requires the isolated browser fixture");
  db = new PrismaClient();
  owner = await db.user.findUniqueOrThrow({ where: { email: process.env.E2E_ADMIN_EMAIL }, select: { id: true, locale: true } });
  await db.organization.create({ data: { id: other, name: other, slug: other, organizationType: "CLIENT", status: "ACTIVE" } });
  assistants = {};
  for (const organizationId of [org, other]) {
    const assistant = await db.enterpriseAiAssistant.upsert({ where: { organizationId_moduleCode: { organizationId, moduleCode: "AI_ASSISTANT" } }, update: {}, create: { organizationId, moduleCode: "AI_ASSISTANT" } });
    assistants[organizationId] = assistant.id;
  }
  previous = await db.enterpriseAiSetting.findUnique({ where: { organizationId: org } });
  await db.enterpriseAiSetting.upsert({ where: { organizationId: org }, update: { retentionDays: 90 }, create: { organizationId: org, retentionDays: 90 } });
});

test.afterAll(async () => {
  await db.enterpriseAiConversation.deleteMany({ where: { id: { startsWith: prefix } } });
  await db.enterpriseAiToolCall.deleteMany({ where: { id: { startsWith: prefix } } });
  await db.aiToolExecution.deleteMany({ where: { id: { startsWith: prefix } } });
  await db.aiAgentRun.deleteMany({ where: { id: { startsWith: prefix } } });
  await db.enterpriseAiSetting.update({ where: { organizationId: org }, data: { retentionDays: previous?.retentionDays ?? 365 } });
  await db.organization.delete({ where: { id: other } });
  await db.$disconnect();
});

test("the nightly run erases what is past the duration of each company, with its copies and a proof", async ({ page }) => {
  await conversation(org, "old", { last: 91 });
  await conversation(org, "old-pinned-archived", { last: 120, status: "ARCHIVED", archivedAt: daysAgo(100) });
  await conversation(org, "recent", { last: 89 });
  // Created long ago and still in use, or answered after an interrupted turn: both are kept whole.
  await conversation(org, "active", { created: 300, last: 2, messageAt: 200 });
  await conversation(org, "interrupted", { created: 300, last: 200, messageAt: 1 });
  await conversation(org, "deleted-old", { last: 40, status: "DELETED", deletedAt: daysAgo(30) });
  await conversation(org, "deleted-recent", { last: 40, status: "DELETED", deletedAt: daysAgo(10) });
  // No setting: 365 days.
  await conversation(other, "default-old", { last: 366 });
  await conversation(other, "default-recent", { last: 120 });
  const old = `${prefix}-old`;
  await db.enterpriseAiMessage.create({ data: { id: `${prefix}-removed`, organizationId: org, conversationId: `${prefix}-recent`, role: "user", content: "secret", deletedAt: daysAgo(31), createdAt: daysAgo(80) } });
  await db.enterpriseAiConversationPreference.create({ data: { conversationId: old, organizationId: org, userId: owner.id, pinnedAt: new Date(), customInstructions: "secret" } });
  await db.enterpriseAiMessageFeedback.create({ data: { messageId: `${old}-m`, organizationId: org, userId: owner.id, value: 1 } });
  await db.enterpriseAiToolCall.create({ data: { id: `${prefix}-call`, organizationId: org, conversationId: old, userId: owner.id, toolName: "qa", inputJson: { a: "secret" }, outputJson: { a: "secret" } } });
  for (const toolMode of ["READ", "MUTATE"]) await db.aiToolExecution.create({ data: { id: `${prefix}-${toolMode}`, userId: owner.id, organizationId: org, conversationId: old, toolCode: "qa", toolMode, argumentsHash: "x", idempotencyScopeKey: `${prefix}-${toolMode}`, status: "SUCCESS", resultJson: { a: "secret" } } });
  await db.aiAgentRun.create({ data: { id: `${prefix}-run`, userId: owner.id, organizationId: org, scope: "enterprise", contextCode: "ORGANIZATION", enterpriseConversationId: old, status: "SUCCESS", maxSteps: 1, maxToolCalls: 1, maxTokens: 1, maxEstimatedCost: 1, maxDurationMs: 1, allowedToolModesJson: [], steps: { create: { id: `${prefix}-step`, stepIndex: 1, kind: "MODEL", status: "SUCCESS", totalTokens: 7, metadataJson: { a: "secret" } } } } });

  expect((await page.request.get(worker)).status()).toBe(401);
  const since = new Date();
  expect(await run(page)).toMatchObject({ complete: true });
  expect(await left()).toEqual(["active", "default-recent", "deleted-recent", "interrupted", "recent"]);

  expect(await db.enterpriseAiMessage.count({ where: { id: { in: [`${old}-m`, `${prefix}-removed`] } } })).toBe(0);
  expect(await db.enterpriseAiConversationPreference.count({ where: { conversationId: old } })).toBe(0);
  expect(await db.enterpriseAiMessageFeedback.count({ where: { messageId: `${old}-m` } })).toBe(0);
  expect(await db.enterpriseAiToolCall.findUnique({ where: { id: `${prefix}-call` } })).toMatchObject({ toolName: "qa", inputJson: null, outputJson: null, conversationId: null });
  expect((await db.aiToolExecution.findUnique({ where: { id: `${prefix}-READ` } })).resultJson).toBeNull();
  expect((await db.aiToolExecution.findUnique({ where: { id: `${prefix}-MUTATE` } })).resultJson).toEqual({ a: "secret" });
  expect(await db.aiAgentStep.findUnique({ where: { id: `${prefix}-step` } })).toMatchObject({ totalTokens: 7, metadataJson: null });

  const proofs = await db.auditLog.findMany({ where: { action: "ENTERPRISE_AI_RETENTION_APPLIED", createdAt: { gte: since } } });
  const sum = (organizationId, key) => proofs.filter((proof) => proof.organizationId === organizationId).reduce((total, proof) => total + proof.metadata[key], 0);
  expect([sum(org, "expiredConversations"), sum(org, "deletedConversations"), sum(org, "deletedMessages"), sum(other, "expiredConversations")]).toEqual([2, 1, 1, 1]);
  expect(JSON.stringify(proofs)).not.toContain(prefix + "-old");
  // A second run finds nothing and writes no proof.
  expect(await run(page)).toMatchObject({ companies: 0, expiredConversations: 0, deletedConversations: 0, deletedMessages: 0 });
});

test("a shorter duration announces the number before it is saved, on every width", async ({ page }) => {
  test.setTimeout(150000);
  const signIn = await page.request.post(`${base}/api/auth/sign-in`, { headers: { origin: base, referer: `${base}/auth/sign-in`, "x-forwarded-for": "203.0.113.161" }, data: { email: process.env.E2E_ADMIN_EMAIL, password: process.env.E2E_ADMIN_PASSWORD, organizationId: org } });
  expect(signIn.ok(), await signIn.text()).toBeTruthy();
  // "recent" (89 days) is the only one past 60 days without a newer message.
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(`${base}/enterprise-modules/AI_ASSISTANT`, { waitUntil: "load" });
  await page.getByRole("button", { name: "Paramètres", exact: true }).first().click();
  await page.getByRole("button", { name: "Historique et confidentialité" }).click();
  const field = page.getByRole("spinbutton", { name: /Durée de conservation/ });
  await expect(field).toHaveValue("90");
  await expect(page.getByText("Une conversation est effacée définitivement 90 jours après son dernier message, même épinglée ou archivée.")).toBeVisible();
  await expect(page.getByText("Dernier effacement")).toBeVisible();

  await field.fill("60");
  await page.getByRole("button", { name: "Enregistrer", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Raccourcir la durée de conservation ?" });
  await expect(dialog.getByText("Conversations effacées la nuit prochaine")).toBeVisible();
  await expect(dialog.locator("strong")).toHaveText("1");
  expect((await db.enterpriseAiSetting.findUnique({ where: { organizationId: org } })).retentionDays).toBe(90);
  for (const [width, colorScheme] of [[320, "light"], [390, "dark"], [768, "light"], [1280, "dark"]]) {
    await page.setViewportSize({ width, height: 850 });
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${width} px`).toBeLessThanOrEqual(1);
    const axe = await new AxeBuilder({ page }).include('[role="dialog"]').withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
    expect(axe.violations.map(({ id, nodes }) => ({ id, nodes: nodes.map((node) => node.target) })), `${width} px`).toEqual([]);
  }
  await dialog.getByRole("button", { name: "Annuler" }).click();
  expect((await db.enterpriseAiSetting.findUnique({ where: { organizationId: org } })).retentionDays).toBe(90);

  await page.getByRole("button", { name: "Enregistrer", exact: true }).click();
  await dialog.getByRole("button", { name: "Raccourcir la durée" }).click();
  await expect(page.getByText("Paramètres IA enregistrés.")).toBeVisible();
  await expect.poll(async () => (await db.enterpriseAiSetting.findUnique({ where: { organizationId: org } })).retentionDays).toBe(60);
  const change = await db.auditLog.findFirst({ where: { action: "ENTERPRISE_AI_SETTINGS_UPDATED", organizationId: org }, orderBy: { createdAt: "desc" } });
  expect([change.beforeJson, change.afterJson]).toEqual([{ retentionDays: 90 }, { retentionDays: 60 }]);
  // The author sees when a conversation ends, and what "delete" does.
  await page.goto(`${base}/enterprise-modules/AI_ASSISTANT?conversationId=${prefix}-active`, { waitUntil: "load" });
  await page.getByRole("button", { name: new RegExp(`${prefix}-active`) }).last().click();
  await expect(page.getByRole("dialog").getByText("Effacement prévu")).toBeVisible();
});
