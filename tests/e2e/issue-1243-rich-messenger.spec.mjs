import { expect, test } from "./support/test.mjs";
import { PrismaClient } from "@prisma/client";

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
  test.setTimeout(120_000);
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
    const actionRail = pane.locator("[data-collaboration-composer-actions]");
    const composerForm = pane.locator('[data-collaboration-composer="true"] > form');
    const draftHeight = () => editor.evaluate(node => node.getBoundingClientRect().height);
    for (const width of [320,360,390,414]) {
      await page.setViewportSize({width,height:844});
      await expect(editor).toBeVisible();
      await expect.poll(draftHeight).toBeLessThanOrEqual(44);
      expect(await composerForm.evaluate(node => node.getBoundingClientRect().height)).toBeLessThanOrEqual(115);
      const controls = actionRail.getByRole("button");
      await expect(controls).toHaveCount(5);
      const boxes = await controls.evaluateAll(nodes => nodes.map(node => {
        const r = node.getBoundingClientRect();
        return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height};
      }));
      for (let i=0;i<boxes.length;i++) {
        expect(boxes[i].width).toBeGreaterThanOrEqual(40);
        expect(boxes[i].height).toBeGreaterThanOrEqual(40);
        for (let j=i+1;j<boxes.length;j++) {
          const a=boxes[i],b=boxes[j];
          expect(a.right<=b.left+1 || b.right<=a.left+1 || a.bottom<=b.top+1 || b.bottom<=a.top+1).toBeTruthy();
        }
      }
      await expect(actionRail.getByRole("button",{name:/^(Joindre|Attach)$/})).toBeVisible();
      await expect(actionRail.getByRole("button",{name:/^(Copilote IA DTSC|DTSC AI copilot)$/})).toBeVisible();
      await editor.fill("Ligne 1\nLigne 2\nLigne 3");
      await expect.poll(draftHeight).toBeGreaterThan(44);
      await editor.fill(Array.from({length:20},(_,i)=>"Ligne "+i).join("\n"));
      await expect.poll(draftHeight).toBeLessThanOrEqual(145);
      await expect.poll(()=>editor.evaluate(node=>node.scrollHeight-node.clientHeight)).toBeGreaterThan(0);
      await editor.fill("");
      await expect.poll(draftHeight).toBeLessThanOrEqual(44);
    }
    await page.setViewportSize({width:390,height:844});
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
    // Real HTML and plain TSV wrapped in non-table HTML must converge on the
    // same canonical table, including a literal vertical bar in a cell.
    const canonicalTable = "| Produit | Note |\n| --- | --- |\n| Alpha\\|Beta | 10 |";
    for (const html of ["<table><tr><th>Produit</th><th>Note</th></tr><tr><td>Alpha|Beta</td><td>10</td></tr></table>","<span>Produit Note Alpha|Beta 10</span>"]) {
      await editor.fill("");
      await editor.evaluate((node, html) => {
        const data = new DataTransfer();
        data.setData("text/plain", "Produit\tNote\nAlpha|Beta\t10");
        data.setData("text/html", html);
        node.dispatchEvent(new ClipboardEvent("paste", {clipboardData:data, bubbles:true, cancelable:true}));
      }, html);
      await expect(editor).toHaveValue(canonicalTable);
    }
    // Plain Markdown copied from an IA response is a table in the visual
    // editor, not raw pipe-delimited lines. Preserve the edited cell.
    await editor.fill("Remplacer ce texte");
    const formatButton=pane.getByRole("button",{name:/^(Mise en forme|Formatting)$/});
    if(await formatButton.getAttribute("aria-expanded")!=="true") await formatButton.click();
    await pane.getByRole("button",{name:/^(Édition visuelle|Visual editor)$/}).click();
    await expect(visual).toBeVisible();
    await visual.click();
    await visual.evaluate(node=>{
      const selection=window.getSelection();
      const range=document.createRange();
      range.selectNodeContents(node);
      selection.removeAllRanges();
      selection.addRange(range);
      const data=new DataTransfer();
      data.setData("text/plain","|Produit|Note|\n|---|---|\n|Alpha\\|Beta|10|");
      node.dispatchEvent(new ClipboardEvent("paste",{clipboardData:data,bubbles:true,cancelable:true}));
    });
    await expect(visual.locator("table")).toBeVisible();
    const pastedCell=visual.getByRole("cell",{name:"Alpha|Beta",exact:true});
    await expect(pastedCell).toBeVisible();
    const numericCell=visual.getByRole("cell",{name:"10",exact:true});
    await numericCell.click();
    await numericCell.evaluate(node=>{
      const selection=window.getSelection();
      const range=document.createRange();
      range.selectNodeContents(node);
      selection.removeAllRanges();
      selection.addRange(range);
    });
    await page.keyboard.insertText("20");
    await dialog.getByRole("button",{name:/Appliquer au brouillon|Apply to draft/}).click();
    await expect(editor).toHaveValue(canonicalTable.replace("10","20"));
    // Overflow is refused instead of letting the textarea truncate a paste.
    await editor.fill("a".repeat(3999));
    expect(await editor.evaluate(node=>{
      node.setSelectionRange(node.value.length,node.value.length);
      const data=new DataTransfer();data.setData("text/plain","too long");
      const event=new ClipboardEvent("paste",{clipboardData:data,bubbles:true,cancelable:true});
      node.dispatchEvent(event);
      return event.defaultPrevented;
    })).toBe(true);
    await expect(editor).toHaveValue("a".repeat(3999));
    await editor.fill("**Rapport 1243**\n\n| Date | Entrée | Sortie | Détail |\n| --- | --- | --- | --- |\n| Vendredi 4 décembre 2026 | 10 | — | Rapport de test du tableau défilant \\| contrôle |\n\n++Souligné++ et ==Vérifier==\n\n[[color:red]]Alerte[[/color]]\n\n[[math:x^{2}+1]]\n\n<script>window.__qa1243Executed=1</script>");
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
    await expect(message.getByRole("cell",{name:"Rapport de test du tableau défilant | contrôle",exact:true})).toBeVisible();
    await expect(message.locator("u")).toHaveText("Souligné");
    await expect(message.locator("mark")).toHaveText("Vérifier");
    await expect(message.locator("math msup")).toBeVisible();
    await expect(message.getByText("Alerte",{exact:true})).toBeVisible();
    expect(await page.evaluate(() => window.__qa1243Executed)).toBeUndefined();
    const data = await context.request.get(baseUrl + "/api/collaborators/groups/" + first + "/messages");
    expect(data.ok()).toBeTruthy();
    expect((await data.json()).messages.some(m => m.content === sent)).toBeTruthy();
    await message.getByRole("button",{name:"Message",exact:true}).click();
    await page.getByRole("menuitem",{name:/^(Modifier|Edit)$/}).click();
    const edit=page.locator("[data-collaboration-message-editor]");
    await expect(edit).toBeVisible();
    const sourceButton=edit.getByRole("button",{name:/^(Texte source|Source text)$/});
    await sourceButton.click();
    const editSource=edit.locator("[data-collaboration-edit-source]");
    await expect(editSource).toHaveValue(sent);
    const changedTable=sent.replace("contrôle","audité");
    await editSource.evaluate(node=>{
      const start=node.value.indexOf("| Date |");
      const end=node.value.indexOf("\n\n++Souligné++",start);
      node.setSelectionRange(start,end);
      const data=new DataTransfer();
      data.setData("text/plain","Date\tEntrée\tSortie\tDétail\nVendredi 4 décembre 2026\t10\t—\tRapport de test du tableau défilant | audité");
      node.dispatchEvent(new ClipboardEvent("paste",{clipboardData:data,bubbles:true,cancelable:true}));
    });
    await expect(editSource).toHaveValue(changedTable);
    const changed=changedTable.replace("Rapport 1243","Rapport 1243 modifié");
    await editSource.fill(changed);
    await expect(edit.locator("[data-collaboration-edit-preview] strong").filter({hasText:"Rapport 1243 modifié"})).toBeVisible();
    const messageId=await message.getAttribute("data-message-id");
    const patch=page.waitForResponse(response=>response.request().method()==="PATCH" && new URL(response.url()).pathname==="/api/collaborators/messages/"+messageId);
    await edit.getByRole("button",{name:/^(Enregistrer|Save)$/}).click();
    expect((await patch).ok()).toBeTruthy();
    await expect(edit).toHaveCount(0);
    await expect(message.locator("strong").filter({hasText:"Rapport 1243 modifié"})).toBeVisible();
    await expect(message.getByRole("table")).toBeVisible();
    await expect(message.locator("math msup")).toBeVisible();
    const reread=await context.request.get(baseUrl+"/api/collaborators/groups/"+first+"/messages");
    expect((await reread.json()).messages.find(m=>m.id===messageId).content).toBe(changed);
    const messageReloadReady=waitForConversationReady();
    await page.reload();
    expect((await messageReloadReady).ok()).toBeTruthy();
    await expect(message.getByRole("table")).toBeVisible();
    await expect(message.getByRole("cell",{name:"Rapport de test du tableau défilant | audité",exact:true})).toBeVisible();
    for (const width of [320,360,375,390,414,768,1024,1440]) {
      await page.setViewportSize({width,height:844});
      const rail=message.locator("[data-collaboration-table-scroll]");
      await expect(rail).toBeVisible();
      if(width<=414) {
        await expect.poll(()=>rail.evaluate(node=>node.scrollWidth-node.clientWidth)).toBeGreaterThan(8);
        await rail.evaluate(node=>{node.scrollLeft=node.scrollWidth;});
        await expect.poll(()=>rail.evaluate(node=>node.scrollLeft)).toBeGreaterThan(0);
        await expect(rail.getByRole("columnheader",{name:"Date",exact:true})).toHaveCSS("word-break","normal");
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(2);
    }
    const other = await browser.newContext();
    const dbUrl = new URL(process.env.DATABASE_URL || "postgresql://invalid.invalid/invalid");
    if (!["127.0.0.1","localhost"].includes(dbUrl.hostname) || dbUrl.pathname !== "/dtsc_browser_acceptance") throw Error("Requires isolated attachment fixture database");
    const db = new PrismaClient();
    let imageMessage;
    try {
      await login(other, process.env.E2E_USER_EMAIL, process.env.E2E_USER_PASSWORD);
      expect((await other.request.get(baseUrl + "/api/collaborators/groups/" + first + "/messages")).status()).toBe(403);
      expect((await other.request.get(draftUrl)).status()).toBe(403);
      const actor=await db.user.findUniqueOrThrow({where:{email}});
      imageMessage=await db.collaborationGroupMessage.create({data:{groupId:first,authorId:actor.id,content:"QA1245.png",messageType:"IMAGE",status:"SENT"}});
      const attachment=await db.collaborationMessageAttachment.create({data:{groupId:first,messageId:imageMessage.id,uploaderId:actor.id,storageBucket:"qa1245-fixture",storagePath:"collaboration/"+first+"/attachments/"+imageMessage.id+"/qa.png",originalName:"QA1245.png",mimeType:"image/png",sizeBytes:95}});
      const attachmentUrl=baseUrl+"/api/collaborators/attachments/"+attachment.id;
      expect((await other.request.get(attachmentUrl)).status()).toBe(404);
      // Real DB metadata and authorization above; only the unavailable isolated
      // object-storage signing/bytes are intercepted for the renderer test.
      // Model the actual external signed storage origin, not a public same-origin PNG
      // (the production PWA service worker handles and caches same-origin static images).
      // Keep the service worker and all authorization/rendering assertions enabled.
      const syntheticUrl="https://qa1245-storage.example.test/qa1245-synthetic-image.png";
      await page.route(attachmentUrl,route=>route.fulfill({status:200,contentType:"application/json",body:JSON.stringify({url:syntheticUrl,mimeType:"image/png",originalName:"QA1245.png",sizeBytes:95})}));
      await page.route(syntheticUrl,route=>route.fulfill({status:200,contentType:"image/png",headers:{"Cache-Control":"private, no-store"},body:Buffer.from("iVBORw0KGgoAAAANSUhEUgAAACAAAAAYCAIAAAAUMWhjAAAAJklEQVR4nGOU69nCQEvARFPTRy0YtWDUglELRi0YtWDUglELqAYAT5kBjraI9qEAAAAASUVORK5CYII=","base64")}));
      const imageReady=waitForConversationReady();
      await page.reload();expect((await imageReady).ok()).toBeTruthy();
      const image=page.locator('[data-message-id="'+imageMessage.id+'"] [data-collaboration-image-attachment]');
      await image.scrollIntoViewIfNeeded();
      await expect(image.locator("img")).toBeVisible();
      await expect.poll(()=>image.locator("img").evaluate(node=>node.naturalWidth)).toBeGreaterThan(0);
      await image.getByRole("button",{name:/Agrandir l’image|Enlarge image/i}).click();
      await expect(page.getByRole("dialog").locator("img")).toBeVisible();
      await expect(page.getByRole("dialog").getByRole("link",{name:/Ouvrir l’image originale|Open original image/i})).toHaveAttribute("href",syntheticUrl);
      await page.keyboard.press("Escape");
      await db.collaborationGroupMessage.update({where:{id:imageMessage.id},data:{deletedAt:new Date(),status:"DELETED"}});
      expect((await context.request.get(attachmentUrl)).status()).toBe(404);
    } finally { await other.close(); if(imageMessage)await db.collaborationGroupMessage.deleteMany({where:{id:imageMessage.id}});await db.$disconnect(); }
  } finally { await context.close(); }
});
