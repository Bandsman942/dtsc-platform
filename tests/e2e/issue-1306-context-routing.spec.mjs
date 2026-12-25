import { expect, test } from "./support/test.mjs";
import { PrismaClient } from "@prisma/client";

test("QA1306 a model context overflow persists a warning and opens an unsent continuation", async ({ browser }) => {
  test.setTimeout(60_000);
  const base = process.env.E2E_BASE_URL;
  const database = new URL(process.env.DATABASE_URL || "postgresql://invalid.invalid/invalid");
  const providers = JSON.parse(process.env.AI_PROVIDER_CATALOG_JSON || "[]");
  if (process.env.CI !== "true" || base !== "http://127.0.0.1:3001" || !["localhost","127.0.0.1"].includes(database.hostname)
    || database.pathname !== "/dtsc_browser_acceptance" || !process.env.E2E_ADMIN_EMAIL?.endsWith("@example.test")
    || providers.length !== 1 || providers[0].baseUrl !== "http://127.0.0.1:1/v1") throw Error("Isolated context acceptance only");
  const db = new PrismaClient();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  const headers = { origin: base, referer: base + "/chat" };
  const ids = [];
  const prompt = "QA1306: analyse ce texte de démonstration sans données privées.";
  try {
    const auth = await ctx.request.post(base + "/api/auth/sign-in", { headers, data: {
      email: process.env.E2E_ADMIN_EMAIL, password: process.env.E2E_ADMIN_PASSWORD, organizationId: "", next: "/chat",
    } });
    const loginBody = await auth.json();
    expect(auth.status(), loginBody.error || "Expected isolated test sign-in").toBe(200);
    expect(loginBody.ok).toBe(true);
    expect(Boolean(loginBody.mfaRequired || loginBody.mfaEnrollmentRequired)).toBe(false);
    const created = await ctx.request.post(base + "/api/conversations", { headers });
    expect(created.ok()).toBeTruthy();
    const { id } = (await created.json()).conversation;
    ids.push(id);
    expect((await ctx.request.patch(base + "/api/conversations/" + id, { headers, data: { action: "update", useKnowledge: false } })).ok()).toBeTruthy();
    const response = await ctx.request.post(base + "/api/chat/v2", { headers, data: { conversationId: id, content: prompt, model: "qa1306-small-window" } });
    expect(response.status(), await response.text()).toBe(200);
    expect(response.headers()["x-dtsc-context-limit"]).toBe("model");
    const saved = await db.message.findMany({ where: { conversationId: id }, orderBy: { createdAt: "asc" } });
    expect(saved).toHaveLength(2);
    expect(saved.find(m => m.role === "user")?.content).toBe(prompt);
    expect(saved.find(m => m.role === "assistant")?.noticeCode).toBe("MODEL_CONTEXT_LIMIT");
    expect(await db.usageLog.count({ where: { conversationId: id } })).toBe(0);
    const page = await ctx.newPage();
    await page.goto(base + "/chat?conversationId=" + id);
    const banner = page.locator("[data-chat-history-limit]");
    await expect(banner).toContainText(/Model context limit reached|Limite de contexte du modèle atteinte/i);
    const createdNext = page.waitForResponse(res => new URL(res.url()).pathname === "/api/conversations" && res.request().method() === "POST");
    await banner.getByRole("button", { name: /Continue in a new chat|Continuer dans un nouveau chat/i }).click();
    const next = (await (await createdNext).json()).conversation.id;
    ids.push(next);
    expect(next).not.toBe(id);
    await expect(page.locator("[data-assistant-message-pane] textarea:visible").first()).toHaveValue(new RegExp(prompt));
    expect(await db.message.count({ where: { conversationId: next } })).toBe(0);
  } finally {
    if (ids.length) await db.conversation.deleteMany({ where: { id: { in: ids } } });
    await Promise.all([ctx.close(), db.$disconnect()]);
  }
});
