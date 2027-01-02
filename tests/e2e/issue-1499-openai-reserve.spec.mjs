import AxeBuilder from "@axe-core/playwright";
import { createServer } from "node:http";
import { PrismaClient } from "@prisma/client";
import { expect, test } from "./support/test.mjs";

// A stand-in for OpenRouter and OpenAI on this machine: no outside call, and each one answers as the test decides.
const base = process.env.E2E_BASE_URL || "http://127.0.0.1:3001";
const org = process.env.E2E_ORGANIZATION_ID;
const ROUTER = "qa1499-router";
const LUNA = "gpt-6-luna";
const ROUTER_ANSWER = "Réponse du parcours habituel.";
const LUNA_ANSWER = "Réponse du secours.";
const SECRET_WORDS = "qa1499 words of the provider";
const suffix = Date.now();
const adminId = `qa1499-admin-${suffix}`;
const sourceId = `qa1499-source-${suffix}`;
let db;
let provider;
let mode = {};
let calls = [];

test.use({ serviceWorkers: "block", locale: "fr-FR" });
test.describe.configure({ mode: "serial" });

const sse = (response, events) => {
  response.writeHead(200, { "content-type": "text/event-stream" });
  for (const event of events) response.write(`data: ${typeof event === "string" ? event : JSON.stringify(event)}\n\n`);
  response.end();
};
const refuse = (response, status, error) => {
  response.writeHead(status, { "content-type": "application/json" });
  response.end(JSON.stringify({ error: { message: SECRET_WORDS, ...error } }));
};
const CREDIT = { type: "insufficient_quota", code: "credit_balance_exhausted", message: SECRET_WORDS };

test.beforeAll(async () => {
  const url = new URL(process.env.DATABASE_URL);
  if (process.env.CI !== "true" || new URL(base).hostname !== "127.0.0.1" || !["127.0.0.1", "localhost"].includes(url.hostname) || url.pathname !== "/dtsc_browser_acceptance" || !process.env.E2E_ADMIN_EMAIL?.endsWith("@example.test") || [process.env.OPENAI_BASE_URL, process.env.OPENROUTER_BASE_URL].some((address) => new URL(address).hostname !== "127.0.0.1")) throw new Error("Requires the isolated browser fixture and local providers");
  provider = createServer(async (request, response) => {
    let text = "";
    for await (const part of request) text += part;
    const body = JSON.parse(text);
    calls.push({ path: request.url, model: body.model, store: body.store });
    if (request.url === "/router/chat/completions") {
      if (mode.router === "refused") return refuse(response, 403, { code: 403, message: `violation of provider Terms Of Service. ${SECRET_WORDS}` });
      return sse(response, [{ choices: [{ delta: { content: ROUTER_ANSWER } }] }, { choices: [{ delta: {}, finish_reason: "stop" }], usage: { prompt_tokens: 5, completion_tokens: 7, total_tokens: 12 } }, "[DONE]"]);
    }
    if (request.url === "/v1/embeddings") {
      if (mode.embeddings === "credit") return refuse(response, 429, CREDIT);
      response.writeHead(200, { "content-type": "application/json" });
      return response.end(JSON.stringify({ data: body.input.map((_, index) => ({ index, embedding: Array.from({ length: 1536 }, () => 0.01) })) }));
    }
    // OpenAI accepts the request, then says that nothing can be answered.
    if (mode.openai === "credit") return sse(response, [{ type: "response.created" }, { type: "error", error: CREDIT }]);
    return sse(response, [{ type: "response.created" }, { type: "response.output_text.delta", delta: LUNA_ANSWER }, { type: "response.completed", response: { usage: { input_tokens: 1000, output_tokens: 100, total_tokens: 1100 } } }]);
  });
  await new Promise((resolve) => provider.listen(Number(new URL(process.env.OPENAI_BASE_URL).port), "127.0.0.1", resolve));
  db = new PrismaClient();
  const owner = await db.user.findUniqueOrThrow({ where: { email: process.env.E2E_ADMIN_EMAIL } });
  await db.organization.upsert({ where: { id: "dtsc-internal" }, update: {}, create: { id: "dtsc-internal", name: "DTSC", slug: "dtsc-internal", organizationType: "DTSC_INTERNAL", status: "ACTIVE" } });
  await db.user.create({ data: { id: adminId, email: `${adminId}@example.test`, name: "QA Secours", passwordHash: owner.passwordHash, role: "ADMIN", status: "ACTIVE", locale: "fr" } });
  await db.organizationMember.create({ data: { organizationId: "dtsc-internal", userId: adminId, role: "MEMBER", status: "ACTIVE", joinedAt: new Date() } });
  await db.enterpriseAiKnowledgeSource.create({ data: { id: sourceId, organizationId: org, title: "Procédure de caisse", status: "FAILED", errorMessage: "EMBEDDING_PROVIDER_FAILED:429", extractedText: "Compter la caisse chaque soir avant la fermeture du magasin.", fileName: "caisse.pdf", mimeType: "application/pdf", createdById: owner.id } });
});

test.beforeEach(async () => {
  calls = [];
  mode = {};
  await db.usageLog.deleteMany({ where: { userId: adminId } });
  await db.conversation.deleteMany({ where: { userId: adminId } });
  await db.aiProviderAttempt.deleteMany({ where: { modelCode: { in: [ROUTER, LUNA] } } });
});

test.afterAll(async () => {
  await db.enterpriseAiKnowledgeSource.deleteMany({ where: { id: sourceId } });
  await db.aiProviderAttempt.deleteMany({ where: { modelCode: { in: [ROUTER, LUNA] } } });
  await db.usageLog.deleteMany({ where: { userId: adminId } });
  await db.conversation.deleteMany({ where: { userId: adminId } });
  await db.organizationMember.deleteMany({ where: { userId: adminId } });
  await db.user.update({ where: { id: adminId }, data: { status: "SUSPENDED" } });
  await db.$disconnect();
  await new Promise((resolve) => provider.close(resolve));
});

async function signIn(context, next, { email = `${adminId}@example.test`, organizationId = "" } = {}) {
  const response = await context.request.post(`${base}/api/auth/sign-in`, { headers: { origin: base, referer: `${base}/auth/sign-in`, "x-forwarded-for": "203.0.113.199" }, data: { email, password: process.env.E2E_ADMIN_PASSWORD, organizationId, next } });
  expect(response.ok(), await response.text()).toBeTruthy();
}

async function newConversation(context) {
  const headers = { origin: base, referer: `${base}/chat` };
  const { id } = (await (await context.request.post(`${base}/api/conversations`, { headers })).json()).conversation;
  return { id, ask: async (content, model) => { const response = await context.request.post(`${base}/api/chat/v2`, { headers, data: { conversationId: id, content, ...(model ? { model } : {}) } }); return { ok: response.ok(), text: await response.text() }; } };
}
const models = () => calls.map(({ model }) => model);
const attempts = () => db.aiProviderAttempt.findMany({ where: { userId: adminId }, orderBy: [{ createdAt: "asc" }, { attemptIndex: "asc" }], select: { modelCode: true, status: true, reasonCode: true, upstreamReason: true } });

test("the ended models of the server setting give their place, and OpenAI waits in reserve", async ({ context }) => {
  await signIn(context, "/chat");
  const listed = (await (await context.request.get(`${base}/api/models`)).json()).models.map(({ id, name }) => [id, name]);
  // Nothing is left of gpt-5-nano and gpt-5-mini; Terra starts with the Business plan.
  expect(listed).toEqual([[ROUTER, ROUTER], [LUNA, "GPT-6 Luna · OpenAI"]]);

  const conversation = await newConversation(context);
  expect((await conversation.ask("Une question courante")).text).toContain(ROUTER_ANSWER);
  expect(models()).toEqual([ROUTER]);

  // OpenRouter cannot answer: OpenAI takes over, without keeping the answer, and its cost is known.
  calls = [];
  mode = { router: "refused" };
  expect((await conversation.ask("La même, sans OpenRouter")).text).toContain(LUNA_ANSWER);
  expect(calls).toEqual([{ path: "/router/chat/completions", model: ROUTER, store: undefined }, { path: "/v1/responses", model: LUNA, store: false }]);
  await expect.poll(async () => { const call = await db.aiModelCall.findFirst({ where: { userId: adminId, modelCode: LUNA }, orderBy: { createdAt: "desc" } }); return [call?.costKind, Number(call?.estimatedCost)]; }).toEqual(["ESTIMATED", 0.00015]);

  // Chosen by the person, it answers first.
  calls = [];
  mode = {};
  expect((await conversation.ask("Avec Luna", LUNA)).text).toContain(LUNA_ANSWER);
  expect(models()).toEqual([LUNA]);
});

test("the assistant of the public site keeps OpenAI in reserve", async ({ request }) => {
  const ask = async (content) => { const response = await request.post(`${base}/api/public/dtsc-agent`, { headers: { origin: base, referer: base, "x-forwarded-for": "203.0.113.200" }, data: { locale: "fr", messages: [{ role: "user", content }] } }); const events = (await response.text()).split("\n").filter(Boolean).map((line) => JSON.parse(line)); return { ok: response.ok(), text: events.filter((event) => event.type === "delta").map((event) => event.content).join("") }; };
  expect((await ask("Quels services propose DTSC aux entreprises ?")).text).toContain(ROUTER_ANSWER);
  expect(models()).toEqual([ROUTER]);
  calls = [];
  mode = { router: "refused" };
  expect((await ask("Quels services propose DTSC aux commerces ?")).text).toContain(LUNA_ANSWER);
  expect(models()).toEqual([ROUTER, LUNA]);
});

test("a failure after the request was accepted is relayed, and its reason is known", async ({ context }) => {
  await signIn(context, "/chat");
  const conversation = await newConversation(context);
  mode = { openai: "credit" };
  const answer = await conversation.ask("Avec Luna, sans crédit", LUNA);
  expect([answer.ok, answer.text.includes(ROUTER_ANSWER)]).toEqual([true, true]);
  expect(models()).toEqual([LUNA, ROUTER]);
  await expect.poll(attempts).toEqual([
    { modelCode: LUNA, status: "FAILED", reasonCode: "PROVIDER_LIMIT_REACHED", upstreamReason: "ACCOUNT_CREDIT" },
    { modelCode: ROUTER, status: "SUCCESS", reasonCode: null, upstreamReason: null },
  ]);
  expect(JSON.stringify(await db.aiProviderAttempt.findMany({ where: { userId: adminId } }))).not.toContain(SECRET_WORDS);
});

test("a company prepares a failed document again, without sending it once more", async ({ page, context }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(context, "/enterprise-modules/AI_ASSISTANT", { email: process.env.E2E_ADMIN_EMAIL, organizationId: org });
  await page.goto(`${base}/enterprise-modules/AI_ASSISTANT`, { waitUntil: "load" });
  await page.getByRole("button", { name: "Sources internes", exact: true }).first().click();
  await page.setViewportSize({ width: 390, height: 844 });
  const source = page.locator(`#enterprise-ai-source-${sourceId}`);
  await expect(source.locator("[data-enterprise-ai-source-failed]")).toHaveText("Ce document n’a pas pu être préparé, car le service était indisponible. Relancez la préparation.");
  await expect(source).toContainText("En échec · Interne · FR · v1 · caisse.pdf");
  await expect(source).not.toContainText(/EMBEDDING|FAILED|INTERNAL/);

  const retry = async () => { await source.getByRole("button").last().click(); await page.getByRole("menuitem", { name: "Relancer la préparation" }).click(); };
  const state = async () => { const row = await db.enterpriseAiKnowledgeSource.findUniqueOrThrow({ where: { id: sourceId }, include: { _count: { select: { chunks: true } } } }); return [row.status, row.errorMessage, row._count.chunks]; };
  mode = { embeddings: "credit" };
  await retry();
  await expect.poll(state, { timeout: 30_000 }).toEqual(["FAILED", "EMBEDDING_PROVIDER_FAILED:429:ACCOUNT_CREDIT", 0]);
  await expect(source.locator("[data-enterprise-ai-source-failed]")).toBeVisible({ timeout: 15_000 });

  // DTSC reads the reason in the Console.
  const consoleContext = await page.context().browser().newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: "block", locale: "fr-FR" });
  await signIn(consoleContext, "/admin", { organizationId: "dtsc-internal" });
  const admin = await consoleContext.newPage();
  await admin.goto(`${base}/admin/ai-control-center?focus=ai-safety`, { waitUntil: "load" });
  await expect(admin.locator("[data-ai-knowledge-failures]")).toContainText("Crédit du compte épuisé. 1 document.");
  expect((await new AxeBuilder({ page: admin }).include("[data-ai-knowledge-failures]").analyze()).violations.filter(({ impact }) => ["serious", "critical"].includes(impact))).toEqual([]);
  await admin.goto(`${base}/admin/ai-control-center?focus=ai-models`, { waitUntil: "load" });
  await expect(admin.getByText("Secours : répond si aucun autre fournisseur ne le peut.")).toHaveCount(1);
  await consoleContext.close();

  mode = {};
  await retry();
  await expect.poll(state, { timeout: 30_000 }).toEqual(["READY", null, 1]);
  await expect(source.locator("[data-enterprise-ai-source-failed]")).toHaveCount(0, { timeout: 15_000 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
