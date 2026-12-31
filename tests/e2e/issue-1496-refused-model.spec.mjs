import AxeBuilder from "@axe-core/playwright";
import { createServer } from "node:http";
import { PrismaClient } from "@prisma/client";
import { expect, test } from "./support/test.mjs";

// A stand-in for OpenRouter on this machine: no outside call, and each model answers as the test decides.
const base = process.env.E2E_BASE_URL || "http://127.0.0.1:3001";
const REFUSED = "qa1496-refused";
const ANSWERS = "qa1496-answers";
const ANSWER = "Bonjour, voici la réponse de secours.";
const SECRET_WORDS = "qa1496 words of the provider";
const suffix = Date.now();
const adminId = `qa1496-admin-${suffix}`;
let db;
let provider;
let mode = {};
let calls = [];

test.use({ serviceWorkers: "block", locale: "fr-FR" });
test.describe.configure({ mode: "serial" });

const REFUSALS = {
  terms: [403, { message: `The request is prohibited due to a violation of provider Terms Of Service. ${SECRET_WORDS}` }],
  content: [403, { message: `Input was flagged. ${SECRET_WORDS}`, metadata: { reasons: ["harassment"], flagged_input: SECRET_WORDS } }],
  credit: [402, { message: "Insufficient credits" }],
};

test.beforeAll(async () => {
  const url = new URL(process.env.DATABASE_URL);
  if (process.env.CI !== "true" || new URL(base).hostname !== "127.0.0.1" || !["127.0.0.1", "localhost"].includes(url.hostname) || url.pathname !== "/dtsc_browser_acceptance" || !process.env.E2E_ADMIN_EMAIL?.endsWith("@example.test") || new URL(process.env.OPENROUTER_BASE_URL).hostname !== "127.0.0.1") throw new Error("Requires the isolated browser fixture and a local provider");
  provider = createServer(async (request, response) => {
    let text = "";
    for await (const part of request) text += part;
    const body = JSON.parse(text);
    calls.push({ model: body.model, tools: (body.tools || []).length, text });
    const refusal = REFUSALS[mode[body.model]];
    if (refusal) {
      response.writeHead(refusal[0], { "content-type": "application/json" });
      return response.end(JSON.stringify({ error: { code: refusal[0], ...refusal[1] } }));
    }
    const content = /CREATE_TICKET/.test(body.messages?.[0]?.content || "") ? '```json\n{"action":"CREATE_TICKET","subject":"Panne de caisse","message":"La caisse du magasin ne démarre plus depuis ce matin.","priority":"HIGH"}\n```' : ANSWER;
    response.writeHead(200, { "content-type": "text/event-stream" });
    response.write(`data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\n`);
    response.write(`data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: "stop" }], usage: { prompt_tokens: 5, completion_tokens: 7, total_tokens: 12 } })}\n\n`);
    response.end("data: [DONE]\n\n");
  });
  await new Promise((resolve) => provider.listen(Number(new URL(process.env.OPENROUTER_BASE_URL).port), "127.0.0.1", resolve));
  db = new PrismaClient();
  const { passwordHash } = await db.user.findUniqueOrThrow({ where: { email: process.env.E2E_ADMIN_EMAIL } });
  await db.organization.upsert({ where: { id: "dtsc-internal" }, update: {}, create: { id: "dtsc-internal", name: "DTSC", slug: "dtsc-internal", organizationType: "DTSC_INTERNAL", status: "ACTIVE" } });
  await db.user.create({ data: { id: adminId, email: `${adminId}@example.test`, name: "QA Modèles", passwordHash, role: "ADMIN", status: "ACTIVE", locale: "fr", preferredModel: REFUSED } });
  await db.organizationMember.create({ data: { organizationId: "dtsc-internal", userId: adminId, role: "MEMBER", status: "ACTIVE", joinedAt: new Date() } });
});

test.beforeEach(async () => {
  calls = [];
  mode = { [REFUSED]: "terms" };
  // The daily allowance of the account starts afresh for each test.
  await db.usageLog.deleteMany({ where: { userId: adminId } });
  await db.conversation.deleteMany({ where: { userId: adminId } });
  await db.aiProviderAttempt.deleteMany({ where: { modelCode: { in: [REFUSED, ANSWERS] } } });
});

test.afterAll(async () => {
  await db.aiProviderAttempt.deleteMany({ where: { modelCode: { in: [REFUSED, ANSWERS] } } });
  await db.usageLog.deleteMany({ where: { userId: adminId } });
  await db.conversation.deleteMany({ where: { userId: adminId } });
  await db.organizationMember.deleteMany({ where: { userId: adminId } });
  await db.user.update({ where: { id: adminId }, data: { status: "SUSPENDED" } });
  await db.$disconnect();
  await new Promise((resolve) => provider.close(resolve));
});

async function signIn(context, next, organizationId = "") {
  const response = await context.request.post(`${base}/api/auth/sign-in`, { headers: { origin: base, referer: `${base}/auth/sign-in`, "x-forwarded-for": "203.0.113.196" }, data: { email: `${adminId}@example.test`, password: process.env.E2E_ADMIN_PASSWORD, organizationId, next } });
  expect(response.ok(), await response.text()).toBeTruthy();
}

async function newConversation(context) {
  const headers = { origin: base, referer: `${base}/chat` };
  const response = await context.request.post(`${base}/api/conversations`, { headers });
  expect(response.ok(), await response.text()).toBeTruthy();
  const { id } = (await response.json()).conversation;
  return { id, ask: (content, route = "/api/chat/v2") => context.request.post(base + route, { headers, data: { conversationId: id, content } }) };
}

const attempts = () => db.aiProviderAttempt.findMany({ where: { userId: adminId }, orderBy: [{ createdAt: "asc" }, { attemptIndex: "asc" }], select: { modelCode: true, status: true, reasonCode: true, upstreamStatusCode: true, upstreamReason: true } });

test("a refused model hands over, the person sees it, and the model rests after two refusals", async ({ page, context }) => {
  test.setTimeout(120_000);
  await signIn(context, "/chat");
  const conversation = await newConversation(context);
  await page.goto(`${base}/chat?conversationId=${conversation.id}`, { waitUntil: "load" });
  const pane = page.locator("[data-assistant-message-pane]");
  const composer = pane.locator("textarea:visible").first();
  await composer.fill("Bonjour, peux-tu m’aider ?");
  await composer.press("Enter");
  await expect(pane).toContainText(ANSWER, { timeout: 30_000 });
  const steps = pane.locator("[data-assistant-steps]").last();
  await steps.getByRole("button").click();
  await expect(steps).toContainText("Un autre modèle a répondu");
  expect(calls.map(({ model }) => model)).toEqual([REFUSED, ANSWERS]);
  await expect.poll(attempts).toEqual([
    { modelCode: REFUSED, status: "FAILED", reasonCode: "MODEL_ACCESS_DENIED", upstreamStatusCode: 403, upstreamReason: "PROVIDER_TERMS" },
    { modelCode: ANSWERS, status: "SUCCESS", reasonCode: null, upstreamStatusCode: null, upstreamReason: null },
  ]);

  // Second refusal, then the model is left alone. The step stays, and it is still there after a reload.
  expect((await conversation.ask("Une deuxième question")).ok()).toBeTruthy();
  calls = [];
  expect((await conversation.ask("Une troisième question")).ok()).toBeTruthy();
  expect(calls.map(({ model }) => model)).toEqual([ANSWERS]);
  await page.reload({ waitUntil: "load" });
  await expect(pane.locator("[data-assistant-steps]")).toHaveCount(3);
  // After an hour it is tried again.
  await db.aiProviderAttempt.updateMany({ where: { modelCode: REFUSED }, data: { createdAt: new Date(Date.now() - 61 * 60_000), startedAt: new Date(Date.now() - 61 * 60_000) } });
  mode = {};
  calls = [];
  expect((await conversation.ask("Une quatrième question")).ok()).toBeTruthy();
  expect(calls.map(({ model }) => model)).toEqual([REFUSED]);
});

test("the Agent hands over too, and says so", async ({ context }) => {
  await signIn(context, "/chat");
  const conversation = await newConversation(context);
  const response = await conversation.ask("Analyse ce que je peux faire dans DTSC Platform.", "/api/chat/agent");
  expect(response.ok(), await response.text()).toBeTruthy();
  await expect.poll(async () => (await db.message.findFirst({ where: { conversationId: conversation.id, role: "assistant" }, orderBy: { createdAt: "desc" } }))?.content, { timeout: 30_000 }).toBe(ANSWER);
  const answer = await db.message.findFirstOrThrow({ where: { conversationId: conversation.id, role: "assistant" }, orderBy: { createdAt: "desc" } });
  expect(answer.stepsJson).toContainEqual({ kind: "MODEL_REPLACED", status: "done" });
});

test("a refused content goes nowhere else, and a spent account stops all its models", async ({ context }) => {
  await signIn(context, "/chat");
  const conversation = await newConversation(context);
  mode = { [REFUSED]: "content" };
  let response = await conversation.ask("Une demande que le fournisseur refuse");
  expect(response.ok()).toBe(false);
  expect(await response.json()).toMatchObject({ reasonCode: "CONTENT_REJECTED", message: "La demande ne peut pas être traitée dans ce contexte." });
  expect(calls.map(({ model }) => model)).toEqual([REFUSED]);

  calls = [];
  mode = { [REFUSED]: "credit", [ANSWERS]: "credit" };
  response = await conversation.ask("Une demande quand le crédit est épuisé");
  expect(await response.json()).toMatchObject({ reasonCode: "PROVIDER_LIMIT_REACHED", message: expect.stringContaining("Aucun modèle IA ne peut répondre pour le moment.") });
  expect(calls).toHaveLength(1);

  // Neither the trace nor the log holds the words of the provider, which can quote the person.
  const kept = JSON.stringify([await db.aiProviderAttempt.findMany({ where: { userId: adminId } }), await db.apiLog.findMany({ where: { userId: adminId } })]);
  expect(kept).not.toContain(SECRET_WORDS);
});

test("a refused question stays ready to change, and the floating button leaves the notice free", async ({ page, context }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 390, height: 780 });
  await signIn(context, "/chat");
  const conversation = await newConversation(context);
  mode = { [REFUSED]: "content" };
  await page.goto(`${base}/chat?conversationId=${conversation.id}`, { waitUntil: "load" });
  const pane = page.locator("[data-assistant-message-pane]");
  const composer = pane.locator("[data-chat-writing-area] textarea:visible").first();
  await composer.fill("Une demande à reformuler");
  await composer.press("Enter");
  await expect(page.getByText("Cette demande a été refusée à cause de son contenu. Modifiez-la, puis renvoyez-la.").first()).toBeVisible({ timeout: 30_000 });
  await expect(pane.locator("[data-assistant-history-recovery]")).toHaveCount(0);
  await expect(pane.locator("[data-assistant-edit-prompt]")).toBeVisible();
  // Another question can be sent at once.
  mode = {};
  await composer.fill("Une autre question");
  await composer.press("Enter");
  await expect(pane).toContainText(ANSWER, { timeout: 30_000 });
  await expect(pane.locator("[data-assistant-edit-prompt]").nth(1)).toBeEnabled();

  // When nobody knows whether the answer was kept, the notice asks to check, and its button stays free.
  await page.route("**/api/chat/v2", (route) => route.abort());
  await composer.fill("Une question sans réseau");
  await composer.press("Enter");
  const notice = pane.locator("[data-assistant-history-recovery]");
  await expect(notice).toBeVisible();
  const hub = page.locator("[data-floating-action-hub]");
  await expect.poll(async () => { const [button, floating] = [await notice.getByRole("button").boundingBox(), await hub.boundingBox()]; return !floating || floating.y + floating.height <= button.y; }).toBe(true);
});

test("the chat still prepares a ticket when the chosen model is refused", async ({ context }) => {
  await signIn(context, "/chat");
  const conversation = await newConversation(context);
  const response = await conversation.ask("Crée un ticket support : la caisse du magasin ne démarre plus depuis ce matin.");
  expect(response.ok(), await response.text()).toBeTruthy();
  const confirmation = await db.aiToolConfirmation.findFirstOrThrow({ where: { userId: adminId }, orderBy: { createdAt: "desc" } });
  expect([confirmation.toolCode, confirmation.status]).toEqual(["SUPPORT_TICKET_CREATE", "PENDING"]);
});

for (const width of [390, 1440]) {
  test(`the Console names the refused model and the reason, ${width} pixels`, async ({ page, context }) => {
    test.setTimeout(90_000);
    await db.aiProviderAttempt.createMany({ data: [0, 1, 2].map((index) => ({ routeRequestId: `qa1496-${width}-${index}`, userId: adminId, contextCode: "PERSONAL", taskType: "GENERAL_CHAT", providerCode: "OPENROUTER", modelCode: REFUSED, providerModelId: REFUSED, attemptIndex: 0, status: "FAILED", reasonCode: "MODEL_ACCESS_DENIED", upstreamStatusCode: 403, upstreamReason: "PROVIDER_TERMS" })) });
    await page.setViewportSize({ width, height: 900 });
    await signIn(context, "/admin", "dtsc-internal");
    await page.goto(`${base}/admin/ai-control-center?focus=ai-models`, { waitUntil: "load" });
    const watch = page.locator("[data-ai-models-to-watch]");
    await expect(watch.getByRole("listitem").filter({ hasText: REFUSED })).toContainText("Aucune réponse en 7 jours, 3 échecs. Refusé par les conditions du fournisseur du modèle.");
    await expect(watch).not.toContainText(ANSWERS);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    expect((await new AxeBuilder({ page }).include("[data-ai-models-to-watch]").analyze()).violations.filter(({ impact }) => ["serious", "critical"].includes(impact))).toEqual([]);
  });
}
