import { createServer } from "node:http";
import AxeBuilder from "@axe-core/playwright";
import { PrismaClient } from "@prisma/client";
import { expect, test } from "./support/test.mjs";

const base = process.env.E2E_BASE_URL || "http://127.0.0.1:3001";
const org = process.env.E2E_ORGANIZATION_ID;
const suffix = Date.now().toString(36);
const storedId = `qa1514-source-${suffix}`;
let db;
let provider;
let sent = [];

test.use({ serviceWorkers: "block", locale: "fr-FR" });
test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  const url = new URL(process.env.DATABASE_URL);
  if (process.env.CI !== "true" || new URL(base).hostname !== "127.0.0.1" || !["127.0.0.1", "localhost"].includes(url.hostname) || url.pathname !== "/dtsc_browser_acceptance" || !process.env.E2E_ADMIN_EMAIL?.endsWith("@example.test") || new URL(process.env.OPENAI_BASE_URL).hostname !== "127.0.0.1") throw new Error("Requires the isolated browser fixture and a local provider");
  provider = createServer(async (request, response) => {
    let text = "";
    for await (const part of request) text += part;
    sent.push(text);
    const input = JSON.parse(text).input ?? [];
    response.writeHead(200, { "content-type": "application/json" });
    response.end(JSON.stringify({ data: input.map((_, index) => ({ index, embedding: Array.from({ length: 1536 }, () => 0.01) })) }));
  });
  await new Promise((resolve) => provider.listen(Number(new URL(process.env.OPENAI_BASE_URL).port), "127.0.0.1", resolve));
  db = new PrismaClient();
  const owner = await db.user.findUniqueOrThrow({ where: { email: process.env.E2E_ADMIN_EMAIL } });
  // Added before the rule: a finance document that failed, with its text kept.
  await db.enterpriseAiKnowledgeSource.create({ data: { id: storedId, organizationId: org, title: "Bilan de l’année", moduleCode: "Finances", status: "FAILED", errorMessage: "EMBEDDING_PROVIDER_FAILED:429", extractedText: "Résultat net de l’exercice.", fileName: "bilan.pdf", mimeType: "application/pdf", createdById: owner.id } });
});

test.beforeEach(() => { sent = []; });

test.afterAll(async () => {
  await db.enterpriseAiKnowledgeSource.deleteMany({ where: { organizationId: org, OR: [{ id: storedId }, { title: { contains: suffix } }] } });
  await db.$disconnect();
  await new Promise((resolve) => provider.close(resolve));
});

async function signIn(context) {
  const response = await context.request.post(`${base}/api/auth/sign-in`, { headers: { origin: base, referer: `${base}/auth/sign-in`, "x-forwarded-for": "203.0.113.214" }, data: { email: process.env.E2E_ADMIN_EMAIL, password: process.env.E2E_ADMIN_PASSWORD, organizationId: org, next: "/enterprise-modules/AI_ASSISTANT" } });
  expect(response.ok(), await response.text()).toBeTruthy();
}
const file = { name: "procedure.txt", mimeType: "text/plain", buffer: Buffer.from("Ouvrir le magasin à huit heures et vérifier les rayons.") };

test("a sensitive document is refused by the server, before it is stored", async ({ context }) => {
  await signIn(context);
  const headers = { origin: base, referer: `${base}/enterprise-modules/AI_ASSISTANT` };
  const add = (fields) => context.request.post(`${base}/api/enterprise/ai/knowledge-sources`, { headers, multipart: { organizationId: org, title: `Refusé ${suffix}`, confidentiality: "INTERNAL", language: "fr", file, ...fields } });
  for (const fields of [{ moduleCode: "FINANCE" }, { moduleCode: "Paie" }, { moduleCode: "Juridique", confidentiality: "MANAGERS_ONLY" }, { sectorCode: "PHARMACY" }]) {
    const response = await add(fields);
    expect([response.status(), (await response.json()).reasonCode]).toEqual([422, "KNOWLEDGE_SENSITIVE_REFUSED"]);
  }
  expect(await db.enterpriseAiKnowledgeSource.count({ where: { organizationId: org, title: `Refusé ${suffix}` } })).toBe(0);

  const again = await context.request.patch(`${base}/api/enterprise/ai/knowledge-sources/${storedId}`, { headers, data: { organizationId: org, action: "reindex" } });
  expect(again.status()).toBe(422);
  expect((await db.enterpriseAiKnowledgeSource.findUniqueOrThrow({ where: { id: storedId } })).status).toBe("FAILED");

  // Archived, then restored: it is not ready, since nothing was prepared.
  for (const action of ["archive", "restore"]) expect((await context.request.patch(`${base}/api/enterprise/ai/knowledge-sources/${storedId}`, { headers, data: { organizationId: org, action } })).ok()).toBe(true);
  expect((await db.enterpriseAiKnowledgeSource.findUniqueOrThrow({ where: { id: storedId } })).status).toBe("FAILED");
  expect(sent).toEqual([]);
});

test("the form explains the refusal, and confirms a document that can be added", async ({ page, context }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(context);
  await page.goto(`${base}/enterprise-modules/AI_ASSISTANT`, { waitUntil: "load" });
  await page.getByRole("button", { name: "Sources internes", exact: true }).first().click();
  const stored = page.locator(`#enterprise-ai-source-${storedId}`);
  await expect(stored.locator("[data-enterprise-ai-source-failed]")).toHaveText("Document sensible : son texte n’est pas envoyé au service externe qui prépare les sources. Un responsable peut l’archiver.");
  await stored.getByRole("button").last().click();
  await expect(page.getByRole("menuitem", { name: "Archiver" })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "Relancer la préparation" })).toHaveCount(0);
  await page.keyboard.press("Escape");

  const form = page.locator("[data-enterprise-ai-source-form]");
  const refusal = form.locator("[data-enterprise-ai-source-refused]");
  const submit = form.getByRole("button", { name: "Ajouter" });
  const choose = async (list, option) => { await form.getByLabel(list).click(); await page.getByRole("option", { name: option, exact: true }).click(); };
  for (const width of [390, 320, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await choose("Sujet du document", "Finance");
    await expect(refusal).toHaveText("Ce document ne peut pas être ajouté : son texte serait envoyé à un service externe. DTSC le refuse pour la santé, la paie, la finance et le juridique.");
    await expect(submit).toBeDisabled();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await choose("Qui peut le lire", "Public");
    await expect(refusal).toHaveCount(0);
    await expect(submit).toBeEnabled();
    await choose("Qui peut le lire", "Interne");
  }
  expect((await new AxeBuilder({ page }).include("[data-enterprise-ai-source-form]").analyze()).violations.filter(({ impact }) => ["serious", "critical"].includes(impact))).toEqual([]);

  // The general subject: confirmed, listed, then prepared.
  await choose("Sujet du document", "Général");
  await form.getByLabel("Titre lisible").fill(`Ouverture ${suffix}`);
  await form.getByLabel("Fichier").setInputFiles(file);
  await submit.click();
  await expect(page.getByText("Document reçu. Sa préparation commence.")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText(`Ouverture ${suffix}`)).toBeVisible();
  await expect(form.getByLabel("Titre lisible")).toHaveValue("");
  await expect.poll(async () => (await db.enterpriseAiKnowledgeSource.findFirst({ where: { organizationId: org, title: `Ouverture ${suffix}` } }))?.status, { timeout: 30_000 }).toBe("READY");
  expect(sent).toHaveLength(1);
  expect(sent[0]).toContain("Ouvrir le magasin");
});
