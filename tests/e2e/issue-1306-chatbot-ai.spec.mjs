import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./support/test.mjs";
import { PrismaClient } from "@prisma/client";

const base = process.env.E2E_BASE_URL || "http://127.0.0.1:3000";
const org = process.env.E2E_ORGANIZATION_ID;
const headers = { origin: base, referer: base + "/chat" };

function assertIsolated() {
  const db = new URL(process.env.DATABASE_URL || "postgresql://invalid.invalid/invalid");
  if (process.env.CI !== "true" || base !== "http://127.0.0.1:3000" || !["localhost", "127.0.0.1"].includes(db.hostname) || db.pathname !== "/dtsc_browser_acceptance" || org !== "e2e-erp-professional-org" || !process.env.E2E_ADMIN_EMAIL?.endsWith("@example.test") || !process.env.E2E_USER_EMAIL?.endsWith("@example.test")) throw Error("QA1306 requires isolated synthetic CI acceptance");
}

async function login(context, email, password, organizationId) {
  const response = await context.request.post(base + "/api/auth/sign-in", { headers, data: { email, password, organizationId: organizationId || "", next: "/chat" } });
  expect(response.ok()).toBeTruthy();
  const auth = await response.json();
  expect(auth.ok).toBe(true);
  expect(auth.mfaRequired || auth.mfaEnrollmentRequired || false).toBe(false);
}

test("QA1306 unified chat and Agent, history filters, isolation, persisted context notice and explicit continuation", async ({ browser }) => {
  assertIsolated();
  test.setTimeout(120_000);
  const db = new PrismaClient();
  const owner = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  const outsider = await browser.newContext();
  const ids = [];
  const unique = "QA1306-" + crypto.randomUUID();
  try {
    await login(owner, process.env.E2E_ADMIN_EMAIL, process.env.E2E_ADMIN_PASSWORD, org);
    await login(outsider, process.env.E2E_USER_EMAIL, process.env.E2E_USER_PASSWORD, "");
    const create = async title => {
      const response = await owner.request.post(base + "/api/conversations", { headers });
      expect(response.ok()).toBeTruthy();
      const conversation = (await response.json()).conversation;
      ids.push(conversation.id);
      expect((await owner.request.patch(base + "/api/conversations/" + conversation.id, { headers, data: { action: "update", title } })).ok()).toBeTruthy();
      return conversation;
    };
    const chat = await create(unique + " chat");
    const message = text => ({ conversationId: chat.id, organizationId: chat.organizationId, role: "assistant", content: text });
    await db.message.create({ data: message(unique + " private message") });
    const search = async (context, filter = "ALL") => {
      const response = await context.request.get(base + "/api/conversations?history=1&filter=" + filter + "&q=" + encodeURIComponent(unique + " private message"));
      expect(response.ok()).toBeTruthy();
      return (await response.json()).conversations.map(item => item.id);
    };
    expect(await search(owner)).toContain(chat.id);
    expect(await search(outsider)).not.toContain(chat.id);
    expect((await outsider.request.get(base + "/api/conversations/" + chat.id)).status()).toBe(404);
    for (const [action, filter] of [["pin", "PINNED"], ["archive", "ARCHIVED"], ["restore", "ALL"]]) {
      expect((await owner.request.patch(base + "/api/conversations/" + chat.id, { headers, data: { action } })).ok()).toBeTruthy();
      expect(await search(owner, filter)).toContain(chat.id);
    }
    const alternate = await create(unique + " alternate");
    const page = await owner.newPage();
    await page.goto(base + "/chat?conversationId=" + chat.id);
    // Direct history actions target the selected row without switching the open thread.
    const row = page.locator('[data-assistant-history-pane] [data-conversation-id="' + alternate.id + '"]');
    const actions = row.getByRole("button", {name: /Conversation actions|Actions de la conversation/i});
    await expect(row).toBeVisible();
    await actions.click();
    await page.getByRole("menuitem", {name: /Rename|Renommer/i}).click();
    const rename = page.getByRole("dialog", {name: /Rename and organize|Renommer et classer/i});
    await rename.getByLabel(/Title|Titre/i).fill(unique + " renamed");
    await rename.getByRole("button", {name: /Save|Enregistrer/i}).click();
    await expect(row).toContainText(unique + " renamed");
    await expect(page).toHaveURL(new RegExp("conversationId=" + chat.id));
    await actions.click();
    await page.getByRole("menuitem", {name: /Delete|Supprimer/i}).click();
    const remove = page.getByRole("dialog", {name: /Delete conversation|Supprimer la conversation/i});
    await expect(remove).toContainText(unique + " renamed");
    await remove.getByRole("button", {name: /Delete|Supprimer/i}).click();
    await expect(row).toHaveCount(0);
    expect((await owner.request.get(base + "/api/conversations/" + alternate.id)).status()).toBe(404);
    await expect(page).toHaveURL(new RegExp("conversationId=" + chat.id));
    const mode = page.locator("[data-chat-mode-switch]");
    await expect(mode).toBeVisible();
    await mode.getByRole("button", { name: "Agent" }).click();
    await expect(page.locator("[data-agent-inline]")).toBeVisible();
    await expect(page.locator("[data-assistant-message-pane]")).toContainText(unique + " private message");
    await mode.getByRole("button", { name: /chat|discussion/i }).click();
    await expect(page.locator("[data-agent-inline]")).toBeHidden();
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(2);
    // The previous successful turn was near (not full) according to the selected-model estimate.
    // Seed the persisted metadata for browser/DB acceptance without calling a hosted provider.
    await db.message.create({ data: { ...message("QA1306 prior successful answer"), contextWindowNear: true } });
    await page.reload();
    const advisory = page.locator("[data-chat-history-limit]");
    await expect(advisory).toContainText(/Approaching the model context limit|Limite de contexte du modèle bientôt atteinte/i);
    await expect(page.locator("[data-assistant-message-pane] textarea:visible").first()).toBeEnabled();
    await page.locator("[data-chat-mode-switch]").getByRole("button", { name: "Agent" }).click();
    await expect(advisory).toBeVisible();
    await page.locator("[data-chat-mode-switch]").getByRole("button", { name: /chat|discussion/i }).click();
    // Seed a representative persisted provider notice, not an external model call.
    await db.message.create({ data: { ...message("QA1306 persisted context notice"), noticeCode: "MODEL_CONTEXT_LIMIT", createdAt: new Date(Date.now() + 1000) } });
    await page.reload();
    const banner = page.locator("[data-chat-history-limit]");
    await expect(banner).toBeVisible();
    await expect(page.locator("[data-assistant-message-pane]")).toContainText("QA1306 persisted context notice");
    const createResponse = page.waitForResponse(response => response.url().endsWith("/api/conversations") && response.request().method() === "POST");
    await banner.getByRole("button", { name: /continue|continuer/i }).click();
    const response = await createResponse;
    expect(response.ok()).toBeTruthy();
    const next = (await response.json()).conversation;
    ids.push(next.id);
    expect(next.id).not.toBe(chat.id);
    const composer = page.locator("[data-assistant-message-pane] textarea:visible").first();
    await expect(composer).toHaveValue(new RegExp(unique + " private message"));
    await expect(composer).not.toHaveValue(/QA1306 persisted context notice/);
    expect(await db.message.count({ where: { conversationId: next.id } })).toBe(0);
    expect(await db.message.count({ where: { conversationId: chat.id, noticeCode: "MODEL_CONTEXT_LIMIT" } })).toBe(1);

    // Exact server boundary: no prompt insertion, no external request.
    const full = await create(unique + " bounded");
    await db.message.createMany({ data: Array.from({ length: 256 }, (_, i) => ({ conversationId: full.id, organizationId: full.organizationId, role: "assistant", content: "fixture " + i })) });
    for (const route of ["/api/chat/v2", "/api/chat/agent"]) {
      const rejection = await owner.request.post(base + route, { headers, data: { conversationId: full.id, content: "QA1306 boundary prompt" } });
      expect(rejection.status()).toBe(409);
      expect((await rejection.json()).reasonCode).toBe("CONVERSATION_HISTORY_FULL");
      expect(await db.message.count({ where: { conversationId: full.id } })).toBe(256);
    }

    // These are already separate, authenticated contexts. Keep the real sign-in budget for the whole suite.
    await test.step("QA1458 personal agenda, confirmation, concurrency and account boundaries", async () => {
      await checkPersonalAgenda(db, outsider, owner);
    });
  } finally {
    if (ids.length) await db.conversation.deleteMany({ where: { id: { in: ids } } });
    await Promise.all([owner.close(), outsider.close(), db.$disconnect()]);
  }
});

test("QA1306 history pagination is stable across equal dates and scoped to the authenticated owner", async ({ browser }) => {
  assertIsolated();
  const db = new PrismaClient();
  const owner = await browser.newContext();
  const outsider = await browser.newContext();
  const prefix = "QA1306-page-" + crypto.randomUUID();
  const date = new Date("2026-01-01T12:00:00Z");
  const ids = Array.from({ length: 43 }, (_, i) => prefix + "-" + String(i).padStart(2, "0"));
  let anchorId;
  try {
    await login(owner, process.env.E2E_ADMIN_EMAIL, process.env.E2E_ADMIN_PASSWORD, org);
    await login(outsider, process.env.E2E_USER_EMAIL, process.env.E2E_USER_PASSWORD, "");
    const created = await owner.request.post(base + "/api/conversations", { headers });
    expect(created.ok()).toBeTruthy();
    anchorId = (await created.json()).conversation.id;
    const scope = await db.conversation.findUniqueOrThrow({ where: { id: anchorId }, select: { userId: true, organizationId: true } });
    await db.conversation.createMany({ data: ids.map(id => ({ ...scope, id, title: prefix, createdAt: date, updatedAt: date })) });
    const mutate = (id, action) => owner.request.patch(base + "/api/conversations/" + id, { headers, data: { action } });
    expect((await mutate(ids[0], "pin")).ok()).toBeTruthy();
    expect((await mutate(ids[1], "archive")).ok()).toBeTruthy();
    const path = base + "/api/conversations?history=1&q=" + encodeURIComponent(prefix);
    const read = async (context, suffix = "") => {
      const result = await context.request.get(path + suffix);
      expect(result.ok()).toBeTruthy();
      return await result.json();
    };
    const first = await read(owner);
    expect(first.hasMore).toBe(true);
    expect(first.nextOffset).toBe(40);
    const last = await read(owner, "&offset=" + first.nextOffset);
    expect(last.hasMore).toBe(false);
    const order = [ids[0], ...ids.slice(2).reverse()];
    expect(first.conversations.map(row => row.id)).toEqual(order.slice(0, 40));
    expect(last.conversations.map(row => row.id)).toEqual(order.slice(40));
    expect((await read(owner, "&filter=ARCHIVED")).conversations.map(row => row.id)).toEqual([ids[1]]);
    expect((await read(owner, "&filter=PINNED")).conversations.map(row => row.id)).toEqual([ids[0]]);
    expect((await read(outsider)).conversations).toEqual([]);
    expect((await owner.request.get(path + "&offset=-1")).status()).toBe(400);
  } finally {
    try {
      await db.conversation.deleteMany({ where: { id: { in: anchorId ? [...ids, anchorId] : ids } } });
    } finally {
      await Promise.all([owner.close(), outsider.close(), db.$disconnect()]);
    }
  }
});

test("QA1306 reopens the exact Agent conversation and rejects the recovered confirmation without execution", async ({ browser }) => {
  assertIsolated();
  const db = new PrismaClient();
  const owner = await browser.newContext({ viewport: { width: 1260, height: 860 } });
  const outsider = await browser.newContext();
  const runId = crypto.randomUUID();
  const confirmationId = crypto.randomUUID();
  const marker = "QA1306 recovery " + crypto.randomUUID();
  const conversations = [];
  try {
    await login(owner, process.env.E2E_ADMIN_EMAIL, process.env.E2E_ADMIN_PASSWORD, org);
    await login(outsider, process.env.E2E_USER_EMAIL, process.env.E2E_USER_PASSWORD, "");
    for (const suffix of [" source", " other"]) {
      const response = await owner.request.post(base + "/api/conversations", { headers });
      expect(response.ok()).toBeTruthy();
      const id = (await response.json()).conversation.id;
      conversations.push(id);
      expect((await owner.request.patch(base + "/api/conversations/" + id, { headers, data: { action: "update", title: marker + suffix } })).ok()).toBeTruthy();
    }
    const [source, other] = conversations;
    const {userId, organizationId} = await db.conversation.findUniqueOrThrow({where:{id:source},select:{userId:true,organizationId:true}});
    const prompt = await db.message.create({data:{conversationId:source,organizationId,role:"user",content:marker+" prompt"}});
    const args = {subject: marker, message: "Synthetic preview only. This test never approves or executes the action.", priority: "LOW"};
    // Synthetic persisted predecessor. Confirmation and run are recovered through their real server routes.
    await db.aiToolConfirmation.create({data:{id:confirmationId,userId,organizationId,conversationId:source,toolCode:"SUPPORT_TICKET_CREATE",
      argumentsHash:"a".repeat(64),argumentsJson:args,status:"PENDING",expiresAt:new Date(Date.now()+600_000)}});
    await db.aiAgentRun.create({data:{id:runId,userId,organizationId,scope:"GLOBAL_CHAT",executionClass:"INTERACTIVE",contextCode:"PERSONAL",
      conversationId:source,status:"WAITING_CONFIRMATION",pendingConfirmationId:confirmationId,maxSteps:3,maxToolCalls:1,maxTokens:512,maxEstimatedCost:0.01,
      maxDurationMs:30000,allowedToolModesJson:["READ","MUTATE"],metadataJson:{sourceMessageId:prompt.id}}});
    const active = base + "/api/ai/agent/runs/active?variant=chatbot";
    const detail = base + "/api/ai/agent/runs/" + runId;
    const pending = base + "/api/ai/tools/pending?confirmationId=" + confirmationId;
    expect(await (await owner.request.get(active)).json()).toEqual({runId,status:"WAITING_CONFIRMATION",conversationId:source});
    expect((await outsider.request.get(detail)).status()).toBe(404);
    expect((await outsider.request.get(pending,{headers})).status()).toBe(200);
    expect((await (await outsider.request.get(pending,{headers})).json()).confirmations).toEqual([]);
    expect((await outsider.request.post(detail+"/resume",{headers})).status()).toBe(404);
    expect((await owner.request.post(detail+"/resume",{headers})).status()).toBe(409);
    expect(await db.aiToolExecution.count({where:{confirmationId}})).toBe(0);

    const page = await owner.newPage();
    await page.goto(base + "/chat?conversationId=" + other);
    const mode = page.locator("[data-chat-mode-switch]");
    await mode.getByRole("button",{name:"Agent"}).click();
    const reopen = page.getByRole("button",{name:/Ouvrir la conversation|Open conversation/i,exact:true});
    await expect(reopen).toBeVisible();
    await expect(page.getByLabel(/Texte intégral à valider|Full text to approve/)).toHaveCount(0);
    await reopen.click();
    await expect(page).toHaveURL(new RegExp("conversationId=" + source));
    await expect(page.locator("[data-assistant-message-pane]")).toContainText(marker+" prompt");
    const preview = page.getByLabel(/Texte intégral à valider|Full text to approve/);
    await expect(preview).toHaveText(args.message);
    await page.reload();
    await mode.getByRole("button",{name:"Agent"}).click();
    await expect(preview).toHaveText(args.message);
    await expect(page.locator('[data-assistant-thinking]')).toHaveCount(0);
    expect(await db.aiToolExecution.count({where:{confirmationId}})).toBe(0);
    const rejected = page.waitForResponse(response => response.url().endsWith("/api/ai/tools/cancel") && response.request().method()==="POST");
    await page.locator("[data-agent-inline]").getByRole("button",{name:/^(Refuser|Reject)$/i}).click();
    expect((await rejected).ok()).toBeTruthy();
    await expect(preview).toHaveCount(0);
    expect((await db.aiAgentRun.findUniqueOrThrow({where:{id:runId}})).status).toBe("CANCELLED");
    expect((await db.aiToolConfirmation.findUniqueOrThrow({where:{id:confirmationId}})).status).toBe("CANCELLED");
    expect(await db.aiToolExecution.count({where:{confirmationId}})).toBe(0);
  } finally {
    try {
      await db.aiAgentRun.deleteMany({where:{id:runId}});
      await db.aiToolConfirmation.deleteMany({where:{id:confirmationId}});
      if (conversations.length) await db.conversation.deleteMany({where:{id:{in:conversations}}});
    } finally {
      await Promise.all([owner.close(),outsider.close(),db.$disconnect()]);
    }
  }
});

test("QA1306 resumes an approved run once with its original prompt and does not replay the tool", async ({ browser }) => {
  assertIsolated();
  const db = new PrismaClient();
  const owner = await browser.newContext();
  const runId = crypto.randomUUID();
  const confirmationId = crypto.randomUUID();
  const executionId = crypto.randomUUID();
  let conversationId;
  try {
    await login(owner, process.env.E2E_ADMIN_EMAIL, process.env.E2E_ADMIN_PASSWORD, org);
    const created = await owner.request.post(base + "/api/conversations", {headers});
    expect(created.ok()).toBeTruthy();
    conversationId = (await created.json()).conversation.id;
    const { userId, organizationId } = await db.conversation.findUniqueOrThrow({where:{id:conversationId},select:{userId:true,organizationId:true}});
    expect((await owner.request.patch(base + "/api/conversations/" + conversationId, {headers,data:{action:"update",useKnowledge:false}})).ok()).toBeTruthy();
    const now = Date.now();
    const source = await db.message.create({data:{conversationId,userId,organizationId,role:"user",content:"QA1306 original approved prompt",createdAt:new Date(now-5000)}});
    // A different but valid newer user prompt must not replace the immutable source.
    const newer = await db.message.create({data:{conversationId,userId,organizationId,role:"user",content:"QA1306 later unrelated question",createdAt:new Date(now-3000)}});
    const hash = "a".repeat(64);
    const turnId = runId + ":1:1";
    const toolCode = "SUPPORT_TICKET_CREATE";
    await db.aiToolConfirmation.create({data:{id:confirmationId,userId,organizationId,conversationId,turnId,toolCode,
      argumentsHash:hash,status:"CONSUMED",expiresAt:new Date(now+600000),confirmedAt:new Date(now-1000),consumedAt:new Date(now-500)}});
    await db.aiToolExecution.create({data:{id:executionId,userId,organizationId,conversationId,turnId,toolCode,toolMode:"MUTATE",argumentsHash:hash,
      confirmationId,idempotencyScopeKey:"qa1306-"+executionId,status:"SUCCESS",auditLevel:"STANDARD",resultJson:{reference:"synthetic-only"},completedAt:new Date(now-500)}});
    await db.aiAgentRun.create({data:{id:runId,userId,organizationId,scope:"GLOBAL_CHAT",executionClass:"INTERACTIVE",contextCode:"PERSONAL",
      conversationId,status:"READY_TO_RESUME",pendingConfirmationId:confirmationId,maxSteps:1,maxToolCalls:1,maxTokens:512,maxEstimatedCost:0.01,
      maxDurationMs:30000,currentStep:1,allowedToolModesJson:["READ"],metadataJson:{sourceMessageId:source.id},createdAt:new Date(now-4000)}});
    // Keep later history large enough that a regression to using the newest prompt,
    // or loading the full updated thread, hits the 256-message guard before resume.
    await db.message.createMany({data:Array.from({length:256},(_,i)=>({conversationId,organizationId,role:"assistant",
      content:"QA1306 later message "+i,createdAt:new Date(now-3500+i)}))});
    const active = await owner.request.get(base + "/api/ai/agent/runs/active?variant=chatbot");
    expect(await active.json()).toEqual({runId,status:"READY_TO_RESUME",conversationId});
    const endpoint = base + "/api/ai/agent/runs/" + runId + "/resume";
    const attempts = await Promise.all([owner.request.post(endpoint,{headers}),owner.request.post(endpoint,{headers})]);
    expect(attempts.map(response=>response.status()).sort()).toEqual([200,409]);
    const resumed = attempts.find(response=>response.ok());
    expect(resumed.headers()["x-ai-execution"]).toBe("AGENT_RESUME_V1");
    expect(resumed.headers()["x-ai-agent-run-id"]).toBe(runId);
    expect(await resumed.text()).toMatch(/limite d’exécution|execution budget/i);
    expect((await db.aiAgentRun.findUniqueOrThrow({where:{id:runId}})).status).toBe("BUDGET_EXHAUSTED");
    expect(await db.aiAgentStep.count({where:{runId,kind:"CONFIRMATION",status:"CONSUMED"}})).toBe(1);
    expect(await db.aiToolExecution.count({where:{confirmationId}})).toBe(1);
    expect((await db.message.findUniqueOrThrow({where:{id:newer.id}})).content).toBe("QA1306 later unrelated question");
  } finally {
    try {
      await db.aiAgentRun.deleteMany({where:{id:runId}});
      await db.aiToolExecution.deleteMany({where:{id:executionId}});
      await db.aiToolConfirmation.deleteMany({where:{id:confirmationId}});
      if (conversationId) await db.conversation.deleteMany({where:{id:conversationId}});
    } finally {
      await Promise.all([owner.close(),db.$disconnect()]);
    }
  }
});


test("QA1306 mobile history, delayed responses, motion preference and scoped Axe checks", async ({ browser }) => {
  assertIsolated();
  test.setTimeout(120_000);
  const db = new PrismaClient();
  const owner = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
  const needle = "QA1306 slow " + crypto.randomUUID();
  let conversationId;
  let releaseSearch = () => {};
  const held = new Promise(resolve => { releaseSearch = resolve; });
  const releases = [];
  let disposing = false;
  const delay = () => new Promise(resolve => { releases.push(resolve); });
  const heldAgent = delay();
  const heldChat = delay();
  const heldStop = delay();
  try {
    await login(owner, process.env.E2E_ADMIN_EMAIL, process.env.E2E_ADMIN_PASSWORD, org);
    const create = await owner.request.post(base + "/api/conversations", { headers });
    expect(create.ok()).toBeTruthy();
    conversationId = (await create.json()).conversation.id;
    expect((await owner.request.patch(base + "/api/conversations/" + conversationId, { headers, data: { action: "update", title: needle } })).ok()).toBeTruthy();

    const page = await owner.newPage();
    await page.route(url => url.origin === base && url.pathname === "/api/conversations" && url.searchParams.get("history") === "1" && url.searchParams.get("q") === needle, async route => {
      await held;
      await route.continue();
    });
    await page.goto(base + "/chat?conversationId=" + conversationId);
    // #1308: exercise the real immersive gesture and focus controller. A hidden
    // nav still has a DOM box; only visible chrome may reserve viewport height.
    const html = page.locator("html");
    const scroll = page.locator("[data-assistant-message-scroll]");
    const expectGeometry = async (hidden) => {
      await expect.poll(() => page.evaluate(({ hidden }) => {
        const bounds = selector => document.querySelector(selector).getBoundingClientRect();
        const main = bounds(".dtsc-private-main");
        const pane = bounds("[data-assistant-message-pane]");
        const messages = bounds("[data-assistant-message-scroll]");
        const composer = bounds("[data-assistant-composer-root]");
        // Mounted once their actions register: the poll waits for them.
        const actions = document.querySelector("[data-floating-action-hub]");
        const viewportHeight = window.innerHeight;
        const viewportTop = window.visualViewport?.offsetTop || 0;
        const visibleHeight = window.visualViewport?.height || viewportHeight;
        const viewportBottom = viewportTop + visibleHeight;
        const top = hidden ? viewportTop : bounds("[data-mobile-top-nav]").bottom;
        const bottom = hidden ? viewportBottom : bounds("[data-mobile-bottom-nav]").top;
        return {
          top: Math.abs(main.top - top) <= 3,
          bottom: Math.abs(main.bottom - bottom) <= 3,
          pane: Math.abs(pane.bottom - main.bottom) <= 2 && pane.top >= main.top - 2,
          composer: composer.bottom <= main.bottom + 2 && composer.top >= messages.bottom - 2,
          // The quick actions never cover the field or its Send button (#1347).
          actions: Boolean(actions) && (actions.dataset.floatingActionHubVisible === "false" || actions.getBoundingClientRect().bottom <= composer.top + 1),
          reading: messages.height >= Math.min(240, Math.max(60, main.height - 310)),
        };
      }, { hidden })).toEqual({ top: true, bottom: true, pane: true, composer: true, actions: true, reading: true });
    };
    await expect(html).toHaveAttribute("data-private-mobile-nav", "visible");
    await expectGeometry(false);
    await scroll.click({ position: { x: 2, y: 2 } });
    await expect(html).toHaveAttribute("data-private-mobile-nav", "hidden");
    await expectGeometry(true);
    await scroll.click({ position: { x: 2, y: 2 } });
    await expect(html).toHaveAttribute("data-private-mobile-nav", "visible");
    await expectGeometry(false);
    const viewportInput = page.locator("[data-assistant-composer-input]");
    await viewportInput.focus();
    await expect(html).toHaveAttribute("data-dtsc-mobile-input", "active");
    await expectGeometry(true);
    // Reduced viewport models keyboard/browser resize without claiming native IME.
    await page.setViewportSize({ width: 390, height: 500 });
    await expectGeometry(true);
    await viewportInput.blur();
    await page.setViewportSize({ width: 390, height: 844 });
    await expectGeometry(true);
    const drawer = page.getByRole("dialog", { name: "Conversations", exact: true });
    const openHistory = page.getByRole("button", { name: /Back to conversations|Retour aux conversations/i });
    // A deep link opens the conversation, not the history drawer. Open it as a keyboard user.
    await expect(drawer).toHaveCount(0);
    await openHistory.focus();
    await page.keyboard.press("Enter");
    await expect(drawer).toBeVisible();
    const close = drawer.getByRole("button", { name: /Close conversations|Fermer les conversations/i });
    await expect(close).toBeFocused();
    const search = drawer.getByRole("textbox", { name: /Search conversations|Rechercher les conversations/i });
    await search.fill(needle);
    await expect(drawer.getByRole("status")).toContainText(/Loading conversations|Chargement des conversations/i);
    await expect(search).toBeFocused();
    await expect(drawer.getByText(/No matching conversations|Aucune conversation correspondante/i)).toHaveCount(0);
    releaseSearch();
    await expect(drawer.getByRole("button", { name: new RegExp(needle) })).toBeVisible();
    await expect(drawer.getByRole("status")).toHaveCount(0);

    const accessibility = async selector => {
      // Colours are measured once the finite transitions are over, never halfway through one.
      await page.locator(selector).first().evaluate(element => Promise.all(element.getAnimations({ subtree: true })
        .filter(animation => animation.playState === "running" && animation.effect?.getComputedTiming().iterations !== Infinity)
        .map(animation => animation.finished.catch(() => null))));
      const result = await new AxeBuilder({ page }).include(selector)
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
      expect(result.violations.map(({ id, nodes }) => ({ id, targets: nodes.map(({ target }) => target) }))).toEqual([]);
    };
    await accessibility("[data-chat-mobile-history]");
    await page.keyboard.press("Escape");
    await expect(drawer).toHaveCount(0);
    await expect(openHistory).toBeFocused();
    const mode = page.locator("[data-chat-mode-switch]");
    const agent = mode.getByRole("button", { name: "Agent" });
    await agent.focus();
    await page.keyboard.press("Enter");
    await expect(agent).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("[data-agent-inline]")).toBeVisible();
    await accessibility("[data-chat-mode-switch]");
    // The browser intercepts only these synthetic prompts. No hosted provider or tool execution.
    const thinking = page.locator("[data-assistant-thinking]");
    const dots = thinking.locator("[data-thinking-dot]");
    const motion = () => dots.evaluateAll(elements => elements.map(element => getComputedStyle(element).animationName));
    const label = /AI is preparing a response|L’IA prépare sa réponse/i;
    await page.setViewportSize({ width: 320, height: 844 });
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await expect(thinking).toHaveCount(0);
    await page.route(base + "/api/chat/agent", async route => {
      await heldAgent;
      if (disposing) return route.abort().catch(() => {});
      await route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ reasonCode: "PROVIDER_UNAVAILABLE" }) });
    });
    const goal = page.locator("[data-agent-goal]");
    await expect(goal).toBeEnabled();
    await goal.fill("QA1306 synthetic delayed Agent");
    await page.locator("[data-agent-start]").click();
    await expect(thinking).toBeVisible();
    await expect(thinking).toHaveAttribute("role", "status");
    await expect(thinking).toHaveText(label);
    await expect(dots).toHaveCount(3);
    await expect.poll(motion).toEqual(["pulse", "pulse", "pulse"]);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expect.poll(motion).toEqual(["none", "none", "none"]);
    await expect(thinking).toBeVisible();
    await accessibility("[data-assistant-thinking]");
    releases[0]();
    await expect(thinking).toHaveCount(0);
    await expect(goal).toBeEnabled();
    await mode.getByRole("button", { name: /chat|discussion/i }).click();

    const prompt = "QA1306 synthetic delayed chat";
    const reply = "QA1306 synthetic answer";
    const scope = await db.conversation.findUniqueOrThrow({ where: { id: conversationId }, select: { userId: true, organizationId: true } });
    await page.route(base + "/api/chat/v2", async route => {
      if (route.request().postDataJSON().content === prompt) {
        await heldChat;
        if (disposing) return route.abort().catch(() => {});
        // Seed the exact completed turn, then return the real negotiated wire shape.
        await db.message.createMany({ data: [
          { ...scope, conversationId, role: "user", content: prompt },
          { ...scope, conversationId, role: "assistant", content: reply }
        ] });
        await route.fulfill({ status: 200, contentType: "application/vnd.dtsc.assistant-v1+ndjson", headers: { "X-Conversation-Id": conversationId }, body: JSON.stringify({ type: "delta", text: reply }) + "\n" + JSON.stringify({ type: "terminal", status: "completed" }) + "\n" });
      } else {
        await heldStop;
        await route.abort().catch(() => {});
      }
    });
    const root = page.locator("[data-assistant-composer-root]");
    const composer = root.locator("[data-assistant-composer-input]");
    const send = root.getByRole("button", { name: /^(Send|Envoyer)$/i });
    const stop = root.getByRole("button", { name: /Stop response|Arrêter la réponse/i });
    await composer.fill(prompt);
    await send.click();
    await expect(thinking).toBeVisible();
    await expect(thinking).toHaveText(label);
    await expect(stop).toBeVisible();
    await expect.poll(motion).toEqual(["none", "none", "none"]);
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await expect.poll(motion).toEqual(["pulse", "pulse", "pulse"]);
    for (const width of [320, 360, 375, 390, 414, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 844 });
      await expect(thinking).toBeVisible();
      const rect = await thinking.boundingBox();
      expect(rect.x).toBeGreaterThanOrEqual(0);
      expect(rect.x + rect.width).toBeLessThanOrEqual(width + 2);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(2);
      if (width < 1024) {
        await expect(html).toHaveAttribute("data-private-mobile-nav", "hidden");
        await expectGeometry(true);
      }
    }
    releases[1]();
    await expect(thinking).toHaveCount(0);
    await expect(page.locator("[data-assistant-message-pane]")).toContainText(reply);
    await expect(stop).toHaveCount(0);
    await composer.fill("QA1306 synthetic stopped chat");
    await send.click();
    await expect(thinking).toBeVisible();
    await stop.click();
    releases[2]();
    await expect(thinking).toHaveCount(0);
    await expect(stop).toHaveCount(0);
    await expect(page.locator("[data-assistant-message-pane]")).toContainText(/Reception stopped locally|Réception arrêtée localement/i);
    await expect(composer).toBeDisabled();
  } finally {
    disposing = true;
    releaseSearch();
    for (const release of releases) release();
    if (conversationId) await db.conversation.deleteMany({ where: { id: conversationId } });
    await Promise.all([owner.close(), db.$disconnect()]);
  }
});

async function checkPersonalAgenda(db, personal, team) {
  assertIsolated();
  const title = "QA1458-" + crypto.randomUUID();
  const endpoint = base + "/api/chat/v2?operation=personal-agenda";
  const send = data => personal.request.post(endpoint, { headers, data });
  const week = { action: "week", conversationId: null, offset: 0 };
  let entryId, conversationId;
  const docId = crypto.randomUUID();
  const foreignId = crypto.randomUUID();
  try {
    expect((await team.request.post(endpoint, { headers, data: week })).status()).toBe(403);
    const user = await db.user.findUniqueOrThrow({ where: { email: process.env.E2E_USER_EMAIL }, select: { id: true } });
    const admin = await db.user.findUniqueOrThrow({ where: { email: process.env.E2E_ADMIN_EMAIL }, select: { id: true } });
    const document = { title, status: "READY", fileName: "sample.txt", mimeType: "text/plain", sizeBytes: 12 };
    await db.knowledgeDocument.createMany({ data: [
      { ...document, id: docId, userId: user.id },
      { ...document, id: foreignId, userId: admin.id },
    ] });
    const list = await send({ action: "documents", query: title, current: foreignId });
    expect((await list.json()).documents.map(doc => doc.id)).toEqual([docId]);
    const created = await personal.request.post(base + "/api/conversations", { headers });
    const { conversation } = await created.json();
    conversationId = conversation.id;
    expect(conversation.preference.usePersonalMemory).toBe(false);
    expect(conversation.preference.usePersonalAgenda).toBe(false);
    const configure = (data) => personal.request.patch(base + "/api/conversations/" + conversationId, {
      headers, data: { action: "configure", ...data },
    });
    expect((await configure({ focusDocumentId: foreignId })).status()).toBe(404);
    const settings = await configure({ focusDocumentId: docId, usePersonalMemory: true, usePersonalAgenda: true });
    expect((await settings.json()).preference).toMatchObject({ focusDocumentId: docId, usePersonalMemory: true, usePersonalAgenda: true });
    const revoke = await configure({ useKnowledge: false, usePersonalMemory: false, usePersonalAgenda: false });
    expect((await revoke.json()).preference).toMatchObject({ focusDocumentId: null, usePersonalMemory: false, usePersonalAgenda: false });
    const initial = await send(week);
    expect(initial.status()).toBe(200);
    const { today, timeZone } = await initial.json();
    const next = new Date(Date.parse(today + "T00:00:00Z") + 86400000).toISOString().slice(0, 10);
    const draft = { action: "preview", local: next + "T10:00", timeZone, minutes: 45, title };
    const first = await send(draft);
    expect(first.status()).toBe(200);
    const { review } = await first.json();
    entryId = review.id;
    expect(await db.personalAgendaEntry.count({ where: { id: entryId } })).toBe(0);
    const confirm = review => ({ action: "confirm", review, confirmed: true });
    expect((await send({ ...confirm(review), confirmed: false })).status()).toBe(400);
    expect((await send(confirm({ ...review, title: "changed" }))).status()).toBe(409);
    const second = await (await send(draft)).json();
    const responses = await Promise.all([send(confirm(review)), send(confirm(second.review))]);
    expect(responses.map(r => r.status()).sort()).toEqual([200, 409]);
    const winner = responses[0].ok() ? review : second.review;
    entryId = winner.id;
    expect((await send(confirm(winner))).status()).toBe(200);
    expect(await db.personalAgendaEntry.count({ where: { title } })).toBe(1);
    const page = await personal.newPage();
    await page.setViewportSize({ width: 390, height: 844 });
    // On mobile /chat opens the history drawer. Enter the personal thread created above.
    await page.goto(base + "/chat?conversationId=" + encodeURIComponent(conversationId));
    await expect(page.getByRole("dialog", { name: "Conversations", exact: true })).toHaveCount(0);
    const open = page.locator("[data-chat-mode-switch]").getByRole("button", { name: /^(Mon travail|My work)$/i });
    await open.click();
    const dialog = page.getByRole("dialog", { name: /^(Mon travail|My work)$/i });
    await expect(dialog.getByText(title, { exact: true })).toBeVisible();
    for (const width of [320, 360, 375, 390, 414, 768, 1024]) {
      await page.setViewportSize({ width, height: 844 });
      await expect.poll(() => dialog.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    }
    const download = page.waitForEvent("download");
    await dialog.getByRole("button", { name: /\.ics/i }).click();
    expect((await download).suggestedFilename()).toMatch(/\.ics$/);
    await dialog.locator("[data-agenda-entry]").filter({ hasText: title }).getByRole("button").click();
    const remove = dialog.getByRole("button", { name: /Confirmer le retrait|Confirm removal/i });
    await expect(remove).toBeVisible();
    expect((await db.personalAgendaEntry.findUniqueOrThrow({ where: { id: entryId } })).cancelledAt).toBeNull();
    await remove.click();
    await expect(dialog.getByText(/Créneau retiré|Time slot removed/)).toBeVisible();
    expect((await send(confirm(winner))).status()).toBe(409);
    const events = await db.auditLog.findMany({ where: { entity: "PersonalAgendaEntry", entityId: entryId } });
    expect(events).toHaveLength(2);
    expect(JSON.stringify(events)).not.toContain(title);
    console.log("QA1458 PASS personal settings, agenda, conflict, replay, iCalendar and cancellation");
  } finally {
    if (conversationId) {
      await db.chatConversationPreference.deleteMany({ where: { conversationId } });
      await db.conversation.deleteMany({ where: { id: conversationId } });
    }
    await db.knowledgeDocument.deleteMany({ where: { id: { in: [docId, foreignId] } } });
    if (entryId) await db.personalAgendaEntry.deleteMany({ where: { id: entryId } });
    await db.personalAgendaEntry.deleteMany({ where: { title } });
  }
}
