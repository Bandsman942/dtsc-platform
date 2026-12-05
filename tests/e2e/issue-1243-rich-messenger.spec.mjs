import { expect, test } from "@playwright/test";

const baseUrl = process.env.E2E_BASE_URL || "http://127.0.0.1:3000";
const organizationId = process.env.E2E_ORGANIZATION_ID;
const email = process.env.E2E_ADMIN_EMAIL;
const password = process.env.E2E_ADMIN_PASSWORD;

async function login(context, address, secret, org) {
  // Never run this mutation test on a deployed site.
  if (!["127.0.0.1", "localhost"].includes(new URL(baseUrl).hostname) || organizationId !== "e2e-erp-professional-org" || !address?.endsWith("@example.test") || !secret) {
    throw new Error("Requires the isolated synthetic acceptance environment");
  }
  const response = await context.request.post(baseUrl + "/api/auth/sign-in", {
    data: {email: address, password: secret, organizationId: org || "", next: "/collaborators"},
    headers: {origin: baseUrl, referer: baseUrl + "/auth/sign-in"},
  });
  const payload = await response.json().catch(() => ({}));
  expect(response.ok(), `Synthetic authentication HTTP ${response.status()}: ${payload.error || "unknown"}`).toBeTruthy();
  expect(payload.ok).toBe(true);
  expect(payload.mfaRequired || payload.mfaEnrollmentRequired || false).toBe(false);
}
async function group(context, name) {
  const response = await context.request.post(baseUrl + "/api/collaborators/groups", {
    data: {name, groupType: "GROUP", visibility: "PRIVATE"},
    headers: {origin: baseUrl, referer: baseUrl + "/collaborators"},
  });
  expect(response.status()).toBe(201);
  return (await response.json()).group.id;
}

test("Rich Messenger: authenticated send, formatting, safe clipboard, local overflow, thread isolation", async ({browser}) => {
  const context = await browser.newContext({viewport: {width: 1440, height: 900}});
  try {
    await login(context, email, password, organizationId);
    const first = await group(context, "QA1243 Rich A " + Date.now());
    const second = await group(context, "QA1243 Rich B " + Date.now());
    const page = await context.newPage();
    // SSR exposes the composer before React has attached handlers. The initial
    // message request originates from the mounted conversation effect, not SSR.
    const waitForConversationReady = () => page.waitForResponse(response =>
      response.request().method() === "GET" &&
      new URL(response.url()).pathname === "/api/collaborators/groups/" + first + "/messages" &&
      new URL(response.url()).searchParams.get("firstUnread") === "1",
      {timeout:15_000});
    const initialReady = waitForConversationReady();
    await page.goto(baseUrl + "/collaborators?groupId=" + first);
    expect((await initialReady).ok()).toBeTruthy();
    const pane = page.locator("[data-collaborators-conversation-pane]");
    const editor = pane.getByRole("textbox", {name: /écrire un message|write a message/i});
    await expect(editor).toBeVisible();
    await editor.fill("Draft A 1243");
    await pane.getByRole("button",{name:/^(Brouillon privé|Private draft)$/}).click();
    const draftUrl=baseUrl+"/api/collaborators/groups/"+first+"/draft";
    const savedResponse=page.waitForResponse(response => response.url()===draftUrl && response.request().method()==="PUT",{timeout:15_000});
    await page.getByRole("dialog").getByRole("button",{name:/Enregistrer le texte actuel|Save current text/}).click({timeout:15_000});
    expect((await savedResponse).ok()).toBeTruthy();
    await expect(page.getByRole("dialog")).toBeHidden();
    const persisted=await context.request.get(draftUrl);
    expect(persisted.ok()).toBeTruthy();
    expect((await persisted.json()).draft?.content).toBe("Draft A 1243");
    const reloadReady=waitForConversationReady();
    await page.reload();
    expect((await reloadReady).ok()).toBeTruthy();
    await expect(editor).toBeVisible();
    const restoreResponse=page.waitForResponse(response => response.url()===draftUrl && response.request().method()==="GET",{timeout:15_000});
    await pane.getByRole("button",{name:/^(Brouillon privé|Private draft)$/}).click({timeout:15_000});
    const restored=await restoreResponse;
    expect(restored.ok()).toBeTruthy();
    expect((await restored.json()).draft?.content).toBe("Draft A 1243");
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.getByRole("dialog").getByRole("button",{name:/Restaurer et remplacer le texte|Restore and replace text/}).click({timeout:15_000});
    await expect(editor).toHaveValue("Draft A 1243");
    const stored=(await (await context.request.get(draftUrl)).json()).draft;
    expect(stored.content).toBe("Draft A 1243");
    const badRevision=await context.request.put(draftUrl,{headers:{origin:baseUrl},data:{content:"stale",revision:"00000000-0000-4000-8000-000000000000"}});
    expect(badRevision.status()).toBe(409);
    await page.locator('[data-conversation-id="' + second + '"]').click();
    await expect(editor).toHaveValue("");
    await editor.fill("Draft B 1243");
    await page.locator('[data-conversation-id="' + first + '"]').click();
    await expect(editor).toHaveValue("Draft A 1243");
    await editor.fill("");
    await page.setViewportSize({width:390,height:844});
    await expect(editor).toBeVisible();
    await editor.evaluate(node => {
      const data = new DataTransfer();
      data.setData("text/plain", "Rapport\nImportant");
      data.setData("text/html", "<h2>Rapport</h2><p><strong>Important</strong></p>");
      node.dispatchEvent(new ClipboardEvent("paste", {clipboardData:data, bubbles:true, cancelable:true}));
    });
    await expect(editor).toHaveValue(/## Rapport[\s\S]*\*\*Important\*\*/);
    await pane.getByRole("button",{name:/^(Mise en forme|Formatting)$/}).click();
    await pane.getByRole("button",{name:/^(Édition visuelle|Visual editor)$/}).click();
    const dialog = page.getByRole("dialog");
    const visual = dialog.getByRole("textbox",{name:/^(Édition visuelle|Visual editor)$/});
    await expect(visual.locator("strong")).toHaveText("Important");
    // Edit only the existing heading: its semantic block must survive the
    // visual-editor round trip, not be silently converted to plain text.
    await expect(visual.locator("h2")).toHaveText("Rapport");
    const heading = visual.locator("h2");
    await heading.click();
    await heading.evaluate(node => {
      const selection = window.getSelection();
      const range = document.createRange();
      range.selectNodeContents(node);
      selection.removeAllRanges();
      selection.addRange(range);
    });
    await page.keyboard.insertText("Texte visuel 1243");
    await expect(heading).toHaveText("Texte visuel 1243");
    await expect(visual.locator("strong")).toHaveText("Important");
    await dialog.getByRole("button",{name:/Appliquer au brouillon|Apply to draft/}).click();
    await expect(editor).toHaveValue(/^## Texte visuel 1243\s+\*\*Important\*\*$/);
    await editor.fill("**Rapport 1243**\n\n| Date | USD |\n| --- | --- |\n| 04/12 | 10 |\n\n++Souligné++ et ==Vérifier==\n\n[[color:red]]Alerte[[/color]]\n\n[[math:x^{2}+1]]\n\n<script>window.__qa1243Executed=1</script>");
    const sent = await editor.inputValue();
    const request = page.waitForResponse(response => response.url().endsWith("/api/collaborators/groups/" + first + "/messages") && response.request().method() === "POST",{timeout:15_000});
    await pane.getByRole("button", {name:/^(Envoyer|Send)$/i}).click();
    const response = await request;
    expect(response.ok()).toBeTruthy();
    await expect(editor).toHaveValue("");
    const message = pane.locator("[data-message-id]").filter({hasText:"Rapport 1243"});
    await expect(message.locator("strong").filter({hasText:"Rapport 1243"})).toBeVisible();
    await expect(message.getByRole("table")).toBeVisible();
    await expect(message.getByRole("cell",{name:"10",exact:true})).toBeVisible();
    await expect(message.locator("u")).toHaveText("Souligné");
    await expect(message.locator("mark")).toHaveText("Vérifier");
    await expect(message.locator("math msup")).toBeVisible();
    await expect(message.getByText("Alerte",{exact:true})).toBeVisible();
    expect(await page.evaluate(() => window.__qa1243Executed)).toBeUndefined();
    const data = await context.request.get(baseUrl + "/api/collaborators/groups/" + first + "/messages");
    expect(data.ok()).toBeTruthy();
    expect((await data.json()).messages.some(m => m.content === sent)).toBeTruthy();
    const messageReloadReady=waitForConversationReady();
    await page.reload();
    expect((await messageReloadReady).ok()).toBeTruthy();
    await expect(message.getByRole("table")).toBeVisible();
    for (const width of [320,360,375,390,414,768,1024,1440]) {
      await page.setViewportSize({width,height:844});
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(2);
    }
    const other = await browser.newContext();
    try {
      await login(other, process.env.E2E_USER_EMAIL, process.env.E2E_USER_PASSWORD);
      expect((await other.request.get(baseUrl + "/api/collaborators/groups/" + first + "/messages")).status()).toBe(403);
      expect((await other.request.get(draftUrl)).status()).toBe(403);
    } finally { await other.close(); }
  } finally { await context.close(); }
});
