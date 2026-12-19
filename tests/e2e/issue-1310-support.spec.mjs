import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { PrismaClient } from "@prisma/client";

const base = process.env.E2E_BASE_URL || "http://127.0.0.1:3000";
const org = process.env.E2E_ORGANIZATION_ID;
const headers = { origin: base, referer: base + "/support" };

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
    throw Error("QA1310 requires isolated synthetic CI acceptance");
}

async function login(context, email, password, organizationId) {
  const response = await context.request.post(base + "/api/auth/sign-in", {
    headers,
    data: { email, password, organizationId: organizationId || "", next: "/support" },
  });
  expect(response.ok()).toBeTruthy();
  const auth = await response.json();
  expect(auth.ok).toBe(true);
  expect(auth.mfaRequired || auth.mfaEnrollmentRequired || false).toBe(false);
}

test("QA1310 · isolated ticket, deep link, 51 messages, privacy and feedback", async ({ browser }) => {
  assertIsolated();
  test.setTimeout(120000);
  const db = new PrismaClient();
  const client = await browser.newContext();
  const other = await browser.newContext();
  let ticketId;
  try {
    await login(client, process.env.E2E_ADMIN_EMAIL, process.env.E2E_ADMIN_PASSWORD, org);
    await login(other, process.env.E2E_USER_EMAIL, process.env.E2E_USER_PASSWORD, "");
    const subject = "QA1310-" + crypto.randomUUID();
    const sent = await client.request.post(base + "/api/support/tickets", {
      headers,
      data: { subject, description: "Support isolated test", priority: "HIGH", category: "ERP" },
    });
    expect(sent.status()).toBe(201);
    const { ticket } = await sent.json();
    ticketId = ticket.id;
    const path = base + "/api/support/tickets/" + ticketId;
    const stamp = Date.now() - 60000;
    await db.ticketMessage.createMany({
      data: Array.from({ length: 51 }, (_, i) => ({
        ticketId,
        userId: ticket.userId,
        content: "QA1310-message-" + i,
        createdAt: new Date(stamp + i * 1000),
      })),
    });
    const first = await db.ticketMessage.findFirstOrThrow({ where: { ticketId }, orderBy: { createdAt: "asc" } });
    const privateNote = crypto.randomUUID();
    await db.supportTicketEvent.create({
      data: { actorId: ticket.userId, ticketId, priority: "HIGH", status: "OPEN", internalNote: privateNote },
    });
    expect([403, 404]).toContain((await other.request.get(path + "/messages")).status());
    const page = await client.newPage();
    const html = await page.goto(base + "/support?ticketId=" + ticketId + "&messageId=" + first.id);
    expect(await html.text()).not.toContain(privateNote);
    const detail = page.locator('[data-ticket-id="' + ticketId + '"]');
    await expect(detail).toContainText(subject);
    await expect(detail.locator('[data-ticket-comment-id="' + first.id + '"]')).toBeVisible();
    await expect(detail.locator("[data-collapsible-thread]")).toHaveCount(1);
    await expect(detail.locator("[data-ticket-comment-id]")).toHaveCount(21);
    const older = detail.getByRole("button", { name: /Charger les précédents|Load previous messages/i });
    await older.click();
    await expect(detail.locator("[data-ticket-comment-id]")).toHaveCount(41);
    await older.click();
    await expect(detail.locator("[data-ticket-comment-id]")).toHaveCount(51);
    await expect(older).toHaveCount(0);
    const ids = await detail
      .locator("[data-ticket-comment-id]")
      .evaluateAll((nodes) => nodes.map((node) => node.getAttribute("data-ticket-comment-id")));
    expect(new Set(ids).size).toBe(51);
    for (const width of [320, 360, 375, 390, 414, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 844 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(2);
    }
    const audit = await new AxeBuilder({ page })
      .include("#support-detail")
      .withTags(["wcag2a", "wcag2aa"])
      .analyze();
    expect(audit.violations.filter((v) => v.impact === "critical").map((v) => v.id)).toEqual([]);
    const reply = await client.request.post(path + "/messages", {
      headers,
      data: { content: "Customer update", replyToId: first.id },
    });
    expect(reply.ok()).toBeTruthy();
    expect((await db.supportTicket.findUniqueOrThrow({ where: { id: ticketId } })).status).toBe("OPEN");
    await db.supportTicket.update({
      where: { id: ticketId },
      data: { status: "CLOSED", resolvedAt: new Date(), closedAt: new Date() },
    });
    expect(
      (await client.request.post(path + "/messages", { headers, data: { content: "Test closed" } })).status(),
    ).toBe(409);
    expect(
      (
        await client.request.post(path + "/attachments", {
          headers,
          multipart: {
            photo: { name: "qa.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.7 QA %%EOF") },
          },
        })
      ).status(),
    ).toBe(409);
    const rating = { headers, data: { rating: 5, comment: "Merci" } };
    expect((await other.request.post(path + "/rating", rating)).status()).toBe(404);
    expect((await client.request.post(path + "/rating", rating)).ok()).toBeTruthy();
    expect((await db.supportTicket.findUniqueOrThrow({ where: { id: ticketId } })).satisfactionRating).toBe(5);
  } finally {
    if (ticketId)
      await db.supportTicket.deleteMany({ where: { id: ticketId, subject: { startsWith: "QA1310-" } } });
    await Promise.all([client.close(), other.close(), db.$disconnect()]);
  }
});
