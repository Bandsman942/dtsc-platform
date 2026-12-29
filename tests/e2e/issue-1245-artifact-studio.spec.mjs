import { expect, test } from "./support/test.mjs";
import { PrismaClient } from "@prisma/client";
import ExcelJS from "exceljs";
const base = process.env.E2E_BASE_URL || "http://127.0.0.1:3000";
const org = process.env.E2E_ORGANIZATION_ID;
function assertIsolated(){
  const db=new URL(process.env.DATABASE_URL || "postgresql://invalid.invalid/invalid");
  if(!["localhost","127.0.0.1"].includes(new URL(base).hostname)||!["localhost","127.0.0.1"].includes(db.hostname)||db.pathname!=="/dtsc_browser_acceptance"||org!=="e2e-erp-professional-org"||!process.env.E2E_ADMIN_EMAIL?.endsWith("@example.test")||!process.env.E2E_USER_EMAIL?.endsWith("@example.test")) throw Error("QA1245 requires isolated synthetic acceptance");
}
async function login(context,email,password,organizationId){
  const response=await context.request.post(base+"/api/auth/sign-in",{headers:{origin:base,referer:base+"/auth/sign-in"},data:{email,password,organizationId:organizationId||"",next:"/dashboard"}});
  expect(response.ok()).toBeTruthy();const auth=await response.json();expect(auth.ok).toBe(true);expect(auth.mfaRequired||auth.mfaEnrollmentRequired||false).toBe(false);
}
test("QA1245 real version save, conflict, source preservation and owner isolation",async({browser})=>{
  assertIsolated();test.setTimeout(120_000);
  const db=new PrismaClient(), owner=await browser.newContext(), outsider=await browser.newContext();
  let personal, enterprise, module, shareGroup, radarModule, radarTask;
  const sourceIds=[];
  const headers={origin:base,referer:base+"/dashboard"};
  try{
    const existing=await db.enterpriseModule.findUnique({where:{organizationId_moduleCode:{organizationId:org,moduleCode:"AI_ASSISTANT"}}});
    if(!existing)module=await db.enterpriseModule.create({data:{organizationId:org,moduleCode:"AI_ASSISTANT",labelFr:"Assistant QA",labelEn:"QA assistant",moduleCategory:"INTELLIGENCE",isEnabled:true,isCore:true,requiresPlanLevel:"BUSINESS"}});
    else expect(existing.isEnabled).toBe(true);
    await login(owner,process.env.E2E_ADMIN_EMAIL,process.env.E2E_ADMIN_PASSWORD,org);
    await login(outsider,process.env.E2E_USER_EMAIL,process.env.E2E_USER_PASSWORD);
    const personalResponse=await owner.request.post(base+"/api/conversations",{headers});expect(personalResponse.ok()).toBeTruthy();personal=(await personalResponse.json()).conversation;
    const enterpriseResponse=await owner.request.post(base+"/api/enterprise/ai/conversations",{headers,data:{organizationId:org,title:"QA1245"}});expect(enterpriseResponse.status()).toBe(201);enterprise=(await enterpriseResponse.json()).conversation;
    const original="QA1245 original\n<script>window.__qa1245=1</script>";
    const p=await db.message.create({data:{conversationId:personal.id,organizationId:personal.organizationId??null,role:"assistant",content:original}});
    const actor=await db.user.findUniqueOrThrow({where:{email:process.env.E2E_ADMIN_EMAIL}});
    shareGroup=await db.collaborationGroup.create({data:{name:"QA1245 private share",ownerId:actor.id,organizationId:org,visibility:"PRIVATE",groupType:"GROUP",contextType:"ORGANIZATION",members:{create:{userId:actor.id,role:"OWNER",status:"ACTIVE"}}}});
    const currentSource=await db.enterpriseAiKnowledgeSource.create({data:{organizationId:org,createdById:actor.id,title:"QA1245 verified source",status:"READY",confidentiality:"INTERNAL",sourceVersion:2,indexVersion:"qa1245-index",indexedAt:new Date()}});
    sourceIds.push(currentSource.id);
    const changedSource=await db.enterpriseAiKnowledgeSource.create({data:{organizationId:org,createdById:actor.id,title:"QA1245 changed source",status:"READY",confidentiality:"INTERNAL",sourceVersion:3,indexVersion:"qa1245-index"}});
    sourceIds.push(changedSource.id);
    const archivedSource=await db.enterpriseAiKnowledgeSource.create({data:{organizationId:org,createdById:actor.id,title:"QA1245 hidden archived source",status:"ARCHIVED",archivedAt:new Date(),confidentiality:"INTERNAL"}});
    sourceIds.push(archivedSource.id);
    const citationsJson=[{sourceId:currentSource.id,sourceVersion:2,indexVersion:"qa1245-index",pageNumber:5,section:"QA section"},{sourceId:changedSource.id,sourceVersion:1,indexVersion:"qa1245-index",pageNumber:7},{sourceId:archivedSource.id,sourceVersion:1,indexVersion:"legacy-openai-1536-v1",title:"QA1245 hidden archived source"},{sourceId:"qa1245-missing-source",sourceVersion:1,indexVersion:"qa1245-index",title:"QA1245 fake source"}];
    const e=await db.enterpriseAiMessage.create({data:{conversationId:enterprise.id,organizationId:org,role:"assistant",content:original,citationsJson}});
    const page=await owner.newPage();
    page.setDefaultTimeout(15_000);
    await db.assistantMemoryNote.deleteMany({where:{userId:actor.id,organizationId:org}});
    const pollMessages=base+"/api/collaborators/groups/"+shareGroup.id+"/messages";
    const pollInput={messageType:"POLL",content:JSON.stringify({question:"QA1245 poll",options:["First","Second"]}),clientMessageId:"qa1245-poll-"+crypto.randomUUID()};
    expect([403,404]).toContain((await outsider.request.post(pollMessages,{headers,data:pollInput})).status());
    expect((await owner.request.post(pollMessages,{headers,data:{...pollInput,mentionedUserIds:[actor.id]}})).status()).toBe(400);
    const pollCreated=await owner.request.post(pollMessages,{headers,data:pollInput});expect(pollCreated.status()).toBe(201);
    const pollMessage=(await pollCreated.json()).message;
    const pollUrl=base+"/api/collaborators/messages/"+pollMessage.id+"?operation=poll";
    expect((await owner.request.post(pollMessages,{headers,data:pollInput})).status()).toBe(200);
    expect(await (await owner.request.get(pollUrl)).json()).toEqual({counts:[0,0],total:0,own:null});
    expect((await owner.request.get(base+"/api/collaborators/messages/"+pollMessage.id+"?operation=unknown")).status()).toBe(404);
    expect((await owner.request.post(base+"/api/collaborators/messages/"+pollMessage.id+"?operation=unknown",{headers,data:{option:0}})).status()).toBe(404);
    expect([403,404]).toContain((await outsider.request.get(pollUrl)).status());
    expect([403,404]).toContain((await outsider.request.post(pollUrl,{headers,data:{option:0}})).status());
    expect((await owner.request.post(pollUrl,{headers,data:{option:2}})).status()).toBe(400);
    const vote=await owner.request.post(pollUrl,{headers,data:{option:0}});expect(vote.status()).toBe(200);expect(await vote.json()).toEqual({counts:[1,0],total:1,own:0});
    const changeVote=await owner.request.post(pollUrl,{headers,data:{option:1}});expect(changeVote.status()).toBe(200);expect(await changeVote.json()).toEqual({counts:[0,1],total:1,own:1});
    const withdraw=await owner.request.post(pollUrl,{headers,data:{option:null}});expect(withdraw.status()).toBe(200);expect(await withdraw.json()).toEqual({counts:[0,0],total:0,own:null});
    expect((await owner.request.patch(base+"/api/collaborators/messages/"+pollMessage.id,{headers,data:{content:"Modified poll"}})).status()).toBe(409);
    expect((await owner.request.delete(base+"/api/collaborators/messages/"+pollMessage.id,{headers})).status()).toBe(200);
    expect((await owner.request.get(pollUrl)).status()).toBe(404);
    const sharedMemory=base+"/api/chat/v2?operation=shared-memory";
    await db.assistantSharedMemory.deleteMany({where:{organizationId:org}});
    const sharedInitial=await owner.request.get(sharedMemory);expect(sharedInitial.ok()).toBeTruthy();expect(await sharedInitial.json()).toEqual({note:null,canEdit:true});
    const sharedInput={action:"save",expected:null,content:"QA1245 shared guidance",confirmed:true};
    expect((await owner.request.post(sharedMemory,{headers,data:{...sharedInput,confirmed:false}})).status()).toBe(400);
    expect([403,404]).toContain((await outsider.request.post(sharedMemory,{headers,data:sharedInput})).status());
    const createdShared=await owner.request.post(sharedMemory,{headers,data:sharedInput});expect(createdShared.status()).toBe(201);
    const sharedNote=(await createdShared.json()).note;
    expect((await (await owner.request.get(sharedMemory)).json()).note.content).toBe(sharedInput.content);
    expect([403,404]).toContain((await outsider.request.get(sharedMemory)).status());
    expect((await owner.request.post(sharedMemory,{headers,data:sharedInput})).status()).toBe(409);
    const sharedDelete={action:"delete",expected:{id:sharedNote.id,revision:sharedNote.revision},confirmed:true};
    expect((await owner.request.post(sharedMemory,{headers,data:{...sharedDelete,expected:{id:sharedNote.id,revision:sharedNote.revision+1}}})).status()).toBe(409);
    expect((await owner.request.post(sharedMemory,{headers,data:sharedDelete})).status()).toBe(200);
    expect(await db.assistantSharedMemory.count({where:{organizationId:org}})).toBe(0);
    for(const [scope,msg,path] of [["personal",p,"/chat?conversationId="+personal.id],["enterprise",e,"/enterprise-modules/AI_ASSISTANT?conversationId="+enterprise.id]]){
      const query="/api/chat/v2?operation=artifact&scope="+scope+"&messageId="+msg.id;
      const memory=base+"/api/chat/v2?operation=memory", memoryUrl=memory+"&scope="+scope;
      const initialMemory=await owner.request.get(memoryUrl);expect(initialMemory.ok()).toBeTruthy();expect((await initialMemory.json()).note).toBeNull();
      const createMemory=await owner.request.post(memory,{headers,data:{scope,action:"save",expected:null,content:"QA1245 "+scope+" preference"}});expect(createMemory.status()).toBe(201);
      const note=(await createMemory.json()).note;
      const invalidMemory=await owner.request.post(memory,{headers,data:{scope,action:"save",expected:null,content:"Conflict"}});expect(invalidMemory.status()).toBe(409);
      const otherMemory=await outsider.request.get(memoryUrl);if(otherMemory.ok())expect(JSON.stringify(await otherMemory.json())).not.toContain(note.content);else expect([403,404]).toContain(otherMemory.status());
      const otherScope=await owner.request.get(memory+"&scope="+(scope==="personal"?"enterprise":"personal"));expect(otherScope.ok()).toBeTruthy();expect((await otherScope.json()).note).toBeNull();
      const editMemory=await owner.request.post(memory,{headers,data:{scope,action:"save",expected:{id:note.id,revision:note.revision},content:"QA1245 edited "+scope}});expect(editMemory.status()).toBe(200);
      const updatedMemory=(await editMemory.json()).note;
      const staleDelete=await owner.request.post(memory,{headers,data:{scope,action:"delete",expected:{id:note.id,revision:note.revision},confirmed:true}});expect(staleDelete.status()).toBe(409);
      const removed=await owner.request.post(memory,{headers,data:{scope,action:"delete",expected:{id:updatedMemory.id,revision:updatedMemory.revision},confirmed:true}});expect(removed.ok()).toBeTruthy();expect((await removed.json()).note).toBeNull();
      expect(await db.assistantMemoryNote.count({where:{id:note.id}})).toBe(0);
      {
        const research="/api/chat/v2?operation=research";
        const payload={scope,messageId:msg.id,queries:["open source databases","database scalability"],publicOnly:true};
        expect([403,404]).toContain((await outsider.request.post(base+research,{headers,data:payload})).status());
        expect((await owner.request.post(base+research,{headers,data:{...payload,queries:["my customer invoice","database scalability"]}})).status()).toBe(400);
        expect((await owner.request.post(base+research,{headers,data:{...payload,publicOnly:false}})).status()).toBe(400);
        const checkpoint=base+"/api/chat/v2?operation=research-run", readCheckpoint=checkpoint+"&scope="+scope+"&messageId="+msg.id;
        expect([403,404]).toContain((await outsider.request.get(readCheckpoint)).status());
        expect((await owner.request.post(checkpoint,{headers,data:{...payload,action:"create",queries:["my customer invoice","database scalability"]}})).status()).toBe(400);
        const createdRun=await owner.request.post(checkpoint,{headers,data:{...payload,action:"create"}});expect(createdRun.status()).toBe(201);
        const run=(await createdRun.json()).run;expect(run.results).toEqual([null,null]);
        const synthUrl=base+"/api/chat/v2?operation=research-synthesis",synthInput={scope,messageId:msg.id,expected:{id:run.id,revision:run.revision},confirmed:true};
        expect([403,404]).toContain((await outsider.request.post(synthUrl,{headers,data:synthInput})).status());
        expect((await owner.request.post(synthUrl,{headers,data:{...synthInput,confirmed:false}})).status()).toBe(400);
        expect((await owner.request.post(synthUrl,{headers,data:{...synthInput,excerpts:[]}})).status()).toBe(400);
        expect((await owner.request.post(synthUrl,{headers,data:synthInput})).status()).toBe(409);
        expect((await (await owner.request.get(readCheckpoint)).json()).run).toEqual(run);
        expect((await owner.request.post(checkpoint,{headers,data:{...payload,action:"create"}})).status()).toBe(409);
        const mutation={scope,messageId:msg.id,action:"delete",expected:{id:run.id,revision:run.revision},confirmed:true};
        expect([403,404]).toContain((await outsider.request.post(checkpoint,{headers,data:mutation})).status());
        expect((await owner.request.post(checkpoint,{headers,data:{...mutation,expected:{id:run.id,revision:run.revision+1}}})).status()).toBe(409);
        expect((await owner.request.post(checkpoint,{headers,data:mutation})).status()).toBe(200);
        expect((await (await owner.request.get(readCheckpoint)).json()).run).toBeNull();
      }
      const read=await owner.request.get(base+query);expect(read.ok()).toBeTruthy();
      const initial=await read.json();expect(initial.latestRevision).toBe(0);
      if(scope==="enterprise"){
        expect(initial.evidence.status).toBe("recorded");
        expect(initial.evidence.unavailableCount).toBe(2);
        expect(initial.evidence.sources.map(x=>[x.title,x.status,x.pageNumber])).toEqual([["QA1245 verified source","current",5],["QA1245 changed source","changed",null]]);
        expect(JSON.stringify(initial.evidence)).not.toContain("QA1245 hidden archived source");
        expect(JSON.stringify(initial.evidence)).not.toContain("QA1245 fake source");
      }else{expect(initial.evidence.status).toBe("not_recorded");expect(initial.evidence.sources).toEqual([]);}
      expect((await owner.request.get(base+"/api/chat/v2")).status()).toBe(404);
      expect([403,404]).toContain((await outsider.request.get(base+query)).status());
      const payload={scope,messageId:msg.id,expectedRevision:0,title:"QA1245 document",content:"Edited version one\né"};
      expect([403,404]).toContain((await outsider.request.post(base+"/api/chat/v2?operation=artifact",{headers,data:payload})).status());
      const tooLarge = await owner.request.post(base+"/api/chat/v2?operation=artifact", {headers:{...headers,"content-type":"application/json"},data:JSON.stringify({...payload,content:"é".repeat(325_001)})});
      expect(tooLarge.status()).toBe(413);
      const invalidJson = await owner.request.post(base+"/api/chat/v2?operation=artifact", {headers:{...headers,"content-type":"application/json"},data:"{"});
      expect(invalidJson.status()).toBe(400);
      expect((await (await owner.request.get(base+query)).json()).latestRevision).toBe(0);
      const created=await owner.request.post(base+"/api/chat/v2?operation=artifact",{headers,data:payload});expect(created.status()).toBe(201);expect((await created.json()).version.revision).toBe(1);
      const concurrent=await Promise.all([1,2].map(i=>owner.request.post(base+"/api/chat/v2?operation=artifact",{headers,data:{...payload,expectedRevision:1,content:"Concurrent "+i}})));
      expect(concurrent.map(x=>x.status()).sort()).toEqual([201,409]);
      const history=await owner.request.get(base+query+"&revision=1");expect(history.ok()).toBeTruthy();expect((await history.json()).selected.content).toBe(payload.content);
      expect((await owner.request.post(base+"/api/chat/v2?operation=artifact",{headers,data:{...payload,organizationId:"foreign"}})).status()).toBe(400);
      await page.setViewportSize({width:1440,height:900});
      await page.goto(base+path);
      const open=page.locator("[data-assistant-artifact-open]");await expect(open).toHaveCount(1);await open.focus();await open.click();
      const studio=page.locator("[data-assistant-artifact-studio]");await expect(studio).toBeVisible();await expect(studio.locator("[data-artifact-title]")).toHaveValue(payload.title);
      await studio.locator("[data-artifact-evidence] summary").click();
      if(scope==="enterprise"){await expect(studio.getByText("QA1245 verified source",{exact:true})).toBeVisible();await expect(studio.getByText("QA1245 changed source",{exact:true})).toBeVisible();await expect(studio.getByText("QA1245 hidden archived source",{exact:true})).toHaveCount(0);}
      await page.setViewportSize({width:320,height:844});
      // #1472: the Studio is the result panel: a sheet on a phone, a panel on the right from 1024 px.
      const panel=page.locator('[data-dtsc-dialog-panel][data-dtsc-dialog-presentation="panel"]');
      await expect(panel).toBeVisible();
      await expect.poll(async () => Math.abs((await panel.boundingBox())?.width - 320)).toBeLessThanOrEqual(2);
      await page.setViewportSize({ width: 320, height: 420 });
      await expect.poll(async () => {
        const bounds = await panel.boundingBox();
        return bounds ? Math.abs(bounds.y + bounds.height - 420) : Infinity;
      }).toBeLessThanOrEqual(2);
      await page.setViewportSize({ width: 1440, height: 900 });
      await expect.poll(async () => {
        const bounds = await panel.boundingBox();
        return bounds ? [Math.abs(bounds.x + bounds.width - 1440) <= 2, Math.abs(bounds.height - 900) <= 2, bounds.width < 1440] : null;
      }).toEqual([true, true, true]);
      await page.setViewportSize({ width: 320, height: 844 });
      // The Studio opens in the rich editor; the Markdown source is one tap away.
      await expect(studio.getByRole("button",{name:/^(Mise en forme|Formatted)$/})).toHaveAttribute("aria-pressed","true");
      await expect(studio.locator("[data-artifact-rich-editor] [data-artifact-rich-content]")).toBeVisible();
      await studio.getByRole("button",{name:"Source",exact:true}).click();
      await studio.locator("[data-artifact-content]").fill("Browser saved version");
      for(const id of ["versions","presentation","widgets","forms","evidence","exports","document"]){
        await studio.locator('[data-studio-nav="'+id+'"]').click();
        await expect(studio.locator('[data-studio-section="'+id+'"]')).toBeFocused();
      }
      if(scope==="enterprise"){
        const radar=studio.locator("[data-enterprise-radar]");
        await expect(radar).toHaveCount(1);
        await radar.locator("summary").click();
        await radar.getByRole("button",{name:/Actualiser le statut|Refresh status/}).click();
        await expect(radar.getByRole("status")).toHaveText(/^(Disponible|Désactivé|Activé mais indisponible|Available|Disabled|Enabled but unavailable)$/);
        await radar.locator("summary").click();
      }
      await expect(studio.locator("[data-artifact-content]")).toHaveValue("Browser saved version");
      expect((await (await owner.request.get(base+query)).json()).latestRevision).toBe(2);
      expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(2);
      const toolbar=studio.locator("[data-artifact-format-toolbar]");
      const accents=studio.locator("[data-studio-nav] [data-studio-accent]");
      await expect(accents).toHaveCount(await studio.locator("[data-studio-nav]").count());
      expect(await accents.evaluateAll(nodes=>new Set(nodes.map(node=>getComputedStyle(node).color)).size)).toBeGreaterThanOrEqual(5);
      await expect(toolbar.locator("button")).toHaveCount(8);
      for (const width of [320,360,375,390,414,768,1024,1440]) {
        await page.setViewportSize({width,height:844});
        await expect.poll(async()=>toolbar.locator("button").evaluateAll(buttons=>buttons.slice(0,7).every(button=>{
          const {width,height}=button.getBoundingClientRect();return width>=43&&width<=46&&height>=43&&height<=46;
        }))).toBe(true);
        expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(2);
        expect(await accents.evaluateAll(nodes=>nodes.every(node=>{const box=node.getBoundingClientRect();return box.width<=32&&box.height<=32&&box.width>=20&&box.height>=20;}))).toBe(true);
      }
      await page.setViewportSize({width:390,height:844});
      await studio.locator('[data-studio-nav="document"]').click();
      await page.screenshot({path:test.info().outputPath("studio-"+scope+"-390.png"),animations:"disabled"});
      await page.emulateMedia({colorScheme:"dark"});
      expect(await accents.evaluateAll(nodes=>new Set(nodes.map(node=>getComputedStyle(node).color)).size)).toBeGreaterThanOrEqual(5);
      await page.screenshot({path:test.info().outputPath("studio-"+scope+"-390-dark-preference.png"),animations:"disabled"});
      await page.emulateMedia({colorScheme:"light"});
      await page.setViewportSize({width:1440,height:900});
      await page.screenshot({path:test.info().outputPath("studio-"+scope+"-1440.png"),animations:"disabled"});
      const documentEditor=studio.locator("[data-artifact-content]");
      await studio.getByRole("button",{name:/^(Blocs visuels|Visual blocks)$/}).click();
      const visual=studio.locator("[data-artifact-visual-document]");
      await expect(visual).toBeVisible();
      await visual.getByRole("combobox",{name:/Style du bloc 1|Block style 1/}).selectOption("heading2");
      await visual.getByRole("textbox",{name:/Texte du bloc 1|Block text 1/}).fill("Titre QA");
      await visual.getByRole("button",{name:/Dupliquer le bloc 1|Duplicate block 1/}).click();
      await expect(visual.getByRole("textbox")).toHaveCount(2);
      await visual.getByRole("textbox",{name:/Texte du bloc 2|Block text 2/}).fill("Deuxième bloc QA");
      await visual.getByRole("button",{name:/Monter le bloc 2|Move block up 2/}).click();
      await expect(visual.getByRole("textbox",{name:/Texte du bloc 1|Block text 1/})).toHaveValue("Deuxième bloc QA");
      await studio.getByRole("button",{name:"Source",exact:true}).click();
      await expect(documentEditor).toHaveValue("## Deuxième bloc QA\n## Titre QA");
      await documentEditor.fill("Premier\n\nSecond");
      const recovery=studio.locator("[data-artifact-recovery]");
      await recovery.locator("summary").click();
      await recovery.getByRole("button",{name:/Enregistrer le brouillon|Save recovery copy/}).click();
      await expect(recovery.getByRole("status")).toHaveText(/Copie de récupération enregistrée|Recovery copy saved/);
      const draftUrl=base+"/api/chat/v2?operation=artifact-draft&scope="+scope+"&messageId="+msg.id;
      const draftReply=await owner.request.get(draftUrl);expect(draftReply.ok()).toBeTruthy();
      expect((await draftReply.json()).draft.content).toBe("Premier\n\nSecond");
      expect([403,404]).toContain((await outsider.request.get(draftUrl)).status());
      expect((await (await owner.request.get(base+query)).json()).latestRevision).toBe(2);
      await recovery.locator("summary").click();
      await documentEditor.evaluate(node=>node.setSelectionRange(0,node.value.length));
      await studio.getByRole("button",{name:/^(Gras|Bold)$/}).click();
      await expect(documentEditor).toHaveValue("**Premier**\n\n**Second**");
      await documentEditor.fill("Browser saved version");
      await studio.locator("[data-artifact-content]").evaluate(node=>node.setSelectionRange(0,7));
      await studio.getByRole("button",{name:/^(Gras|Bold)$/}).click();
      await expect(studio.locator("[data-artifact-content]")).toHaveValue("**Browser** saved version");
      await studio.getByRole("button",{name:/Aperçu formaté|Formatted preview/}).click();
      await expect(studio.locator("[data-artifact-preview] strong")).toHaveText("Browser");
      // Rich editor: it shows the bold word, formats a new line and writes Markdown back.
      await studio.getByRole("button",{name:/^(Mise en forme|Formatted)$/}).click();
      const rich=studio.locator("[data-artifact-rich-editor]");
      await expect(rich.locator("[data-artifact-rich-content] strong")).toHaveText("Browser");
      await expect(rich.locator("[data-rich-action]")).toHaveCount(14);
      expect(await rich.locator("[data-rich-action]").evaluateAll(buttons=>buttons.every(button=>{const {width,height}=button.getBoundingClientRect();return width>=43&&height>=43;}))).toBe(true);
      await rich.locator("[data-artifact-rich-content]").click();
      await page.keyboard.press("ControlOrMeta+End");
      await page.keyboard.press("Enter");
      await rich.locator('[data-rich-action="h2"]').click();
      await page.keyboard.type("Titre riche QA");
      await expect(rich.locator("[data-artifact-rich-content] h2")).toHaveText("Titre riche QA");
      await expect(studio.locator("[data-artifact-content]")).toHaveValue("**Browser** saved version\n\n## Titre riche QA");
      expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(2);
      await studio.getByRole("button",{name:"Source",exact:true}).click();
      await studio.locator("[data-artifact-content]").fill("Browser saved version");
      await studio.getByRole("button",{name:/Enregistrer une version|Save a version/}).click();
      await expect.poll(async()=>{const r=await owner.request.get(base+query);return (await r.json()).latestRevision;}).toBe(3);
      const download=page.waitForEvent("download");await studio.getByRole("button",{name:"JSON (.json)"}).click();expect((await download).suggestedFilename()).toBe("QA1245-document-v3.json");
      const htmlDownload=page.waitForEvent("download");await studio.getByRole("button",{name:"HTML (.html)",exact:true}).click();const htmlFile=await htmlDownload;expect(htmlFile.suggestedFilename()).toBe("QA1245-document-v3.html");
      const htmlBytes=await (await import("node:fs/promises")).readFile(await htmlFile.path(),"utf8");expect(htmlBytes).toContain("<pre>Browser saved version</pre>");expect(htmlBytes).toContain("Content-Security-Policy");
      const wordDownload=page.waitForEvent("download");await studio.getByRole("button",{name:"Word (.docx)",exact:true}).click();const word=await wordDownload;expect(word.suggestedFilename()).toBe("QA1245-document-v3.docx");
      const wordBytes=await (await import("node:fs/promises")).readFile(await word.path());expect(wordBytes.readUInt32LE(0)).toBe(0x04034b50);expect(wordBytes.includes(Buffer.from("word/document.xml"))).toBe(true);expect(wordBytes.includes(Buffer.from("Browser saved version"))).toBe(true);
      const pdfDownload=page.waitForEvent("download");await studio.getByRole("button",{name:"PDF (.pdf)",exact:true}).click();const pdfFile=await pdfDownload;expect(pdfFile.suggestedFilename()).toBe("QA1245-document-v3.pdf");
      const pdfBytes=await (await import("node:fs/promises")).readFile(await pdfFile.path());expect(pdfBytes.subarray(0,8).toString()).toBe("%PDF-1.4");expect(pdfBytes.includes(Buffer.from("Browser saved version"))).toBe(true);
      expect(await page.evaluate(()=>window.__qa1245)).toBeUndefined();
      for(const width of [320,390,768,1440]){await page.setViewportSize({width,height:844});expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(2);}
      await page.reload();
      const readAfter=await owner.request.get(base+query);expect((await readAfter.json()).selected.content).toBe("Browser saved version");
      const shareTargets=base+"/api/chat/v2?operation=artifact-share-targets&scope="+scope+"&messageId="+msg.id+"&revision=3";
      const targets=await owner.request.get(shareTargets);expect(targets.ok()).toBeTruthy();
      expect((await targets.json()).targets.map(g=>g.id)).toContain(shareGroup.id);
      const sharePayload={content:"UNTRUSTED_PLACEHOLDER",messageType:"TEXT",clientMessageId:"qa1245-share-"+scope,artifactShare:{scope,messageId:msg.id,revision:3,memberIds:[actor.id],confirmed:true}};
      const groupUrl=base+"/api/collaborators/groups/"+shareGroup.id+"/messages";
      expect([403,404]).toContain((await outsider.request.post(groupUrl,{headers,data:sharePayload})).status());
      expect((await owner.request.post(groupUrl,{headers,data:{...sharePayload,artifactShare:{...sharePayload.artifactShare,memberIds:[actor.id,"foreign-user"]}}})).status()).toBe(403);
      const shared=await owner.request.post(groupUrl,{headers,data:sharePayload});expect(shared.status()).toBe(201);
      const sharedBody=await shared.json();expect(sharedBody.message.content).toBe("QA1245 document · v3\n\nBrowser saved version");
      const repeat=await owner.request.post(groupUrl,{headers,data:sharePayload});expect(repeat.status()).toBe(200);
      expect((await repeat.json()).message.id).toBe(sharedBody.message.id);
      expect((await db.collaborationGroupMessage.count({where:{groupId:shareGroup.id,clientMessageId:sharePayload.clientMessageId}}))).toBe(1);
      const structured={kind:"table",title:"QA1245 structured data",context:"Synthetic data, no real accounts",headers:["Reference","Amount"],rows:[["000123","12.3400"],["=1+1","-0.50"]]};
      const tableSource="\x60\x60\x60dtsc-widget\n"+JSON.stringify(structured)+"\n\x60\x60\x60";
      const v4=await owner.request.post(base+"/api/chat/v2?operation=artifact",{headers,data:{...payload,expectedRevision:3,content:tableSource}});expect(v4.status()).toBe(201);
      await page.reload();
      await page.locator("[data-assistant-artifact-open]").click();
      const sheetDownload=page.waitForEvent("download");
      await page.locator("[data-assistant-artifact-studio]").getByRole("button",{name:/Excel \(\.xlsx\).*QA1245 structured data/}).click();
      const sheet=await sheetDownload;expect(sheet.suggestedFilename()).toBe("QA1245-document-v4-table-1.xlsx");
      const workbook=new ExcelJS.Workbook();await workbook.xlsx.readFile(await sheet.path());
      const dataSheet=workbook.getWorksheet("Données");expect(dataSheet.getCell("A2").value).toBe("000123");expect(dataSheet.getCell("B2").value).toBe("12.3400");expect(dataSheet.getCell("A3").value).toBe("=1+1");expect(dataSheet.getCell("B3").value).toBe("-0.50");
      const editor=page.locator("[data-artifact-table-editor]");
      await editor.getByRole("button",{name:/Modifier le tableau|Edit table/}).click();
      await editor.locator("[data-artifact-table-cell=\"0:1\"]").fill("12.3500");
      await editor.getByRole("button",{name:/Appliquer au brouillon|Apply to draft/}).click();
      await expect(page.locator("[data-artifact-content]")).toHaveValue(/12\.3500/);
      await page.locator("[data-assistant-artifact-studio]").getByRole("button",{name:/Enregistrer une version|Save a version/}).click();
      await expect.poll(async()=>{const r=await owner.request.get(base+query);return (await r.json()).latestRevision;}).toBe(5);
      const persisted=(await (await owner.request.get(base+query)).json()).selected.content;expect(persisted).toContain("12.3500");expect(persisted).toContain("000123");expect(persisted).toContain("=1+1");
      const previous=(await (await owner.request.get(base+query+"&revision=4")).json()).selected.content;expect(previous).toBe(tableSource);
      const presentation=page.locator("[data-artifact-presentation]");
      await presentation.locator("summary").click();
      await presentation.getByRole("button",{name:/Créer une présentation|Create presentation/}).click();
      await presentation.locator("[data-artifact-slide-title]").fill("QA1245 native slide");
      await presentation.locator("[data-artifact-slide-line]").fill("12.3400");
      await presentation.getByRole("combobox", { name: /Modèle|Template/ }).selectOption("contrast");
      await presentation.locator("[data-presentation-branding]").fill("QA1258 & Entreprise");
      await expect(presentation.locator("[data-slide-branding-preview]")).toHaveText("QA1258 & Entreprise · 1/1");
      await presentation.getByRole("button", { name: /Dupliquer la diapositive|Duplicate slide/ }).click();
      await presentation.locator("[data-artifact-slide-title]").nth(1).fill("QA1246 ordered slide");
      await presentation.getByRole("button", { name: /Monter la diapositive|Move slide up/ }).nth(1).click();
      await presentation.getByRole("button",{name:/Appliquer la présentation au brouillon|Apply presentation to draft/}).click();
      const startSlideshow = presentation.getByRole("button", { name: /Lancer le diaporama|Start slideshow/ });
      await expect(startSlideshow).toBeVisible();
      await startSlideshow.click();
      const slideshow = page.locator("[data-artifact-slideshow]");
      await expect(slideshow.getByRole("heading")).toHaveText("QA1246 ordered slide");
      await page.getByRole("button", { name: /Diapositive suivante|Next slide/ }).click();
      await expect(slideshow.getByRole("heading")).toHaveText("QA1245 native slide");
      await page.keyboard.press("Escape");
      await expect(slideshow).toHaveCount(0);
      await expect(page.locator("[data-artifact-content]")).toHaveValue(/QA1245 native slide/);
      await page.locator("[data-assistant-artifact-studio]").getByRole("button",{name:/Enregistrer une version|Save a version/}).click();
      await expect.poll(async()=>{const r=await owner.request.get(base+query);return (await r.json()).latestRevision;}).toBe(6);
      const pptDownload=page.waitForEvent("download");
      await page.locator("[data-assistant-artifact-studio]").getByRole("button",{name:"PowerPoint (.pptx)",exact:true}).click();
      const ppt=await pptDownload;expect(ppt.suggestedFilename()).toBe("QA1245-document-v6.pptx");
      const pptBytes=await (await import("node:fs/promises")).readFile(await ppt.path());
      expect(pptBytes.readUInt32LE(0)).toBe(0x04034b50);
      expect(pptBytes.includes(Buffer.from("ppt/slides/slide1.xml"))).toBe(true);
      expect(pptBytes.includes(Buffer.from("QA1245 native slide"))).toBe(true);
      const slidesPdfDownload = page.waitForEvent("download");
      await page.getByRole("button", { name: /Diapositives \(\.pdf\)|Slides \(\.pdf\)/ }).click();
      const slidesPdf = await slidesPdfDownload;
      expect(slidesPdf.suggestedFilename()).toBe("QA1245-document-v6-slides.pdf");
      const slidePdfBytes = await (await import("node:fs/promises")).readFile(await slidesPdf.path(), "latin1");
      expect(slidePdfBytes).toContain("/Count 2");
      expect(slidePdfBytes).toContain("QA1246 ordered slide");
      expect((await (await owner.request.get(base+query+"&revision=5")).json()).selected.content).toBe(persisted);
      const chart={kind:"bar",title:"QA1245 chart",context:"Synthetic values",unit:"CDF",items:[{label:"Debit",value:"-12.3400"},{label:"Credit",value:"2.50"}]};
      const chartSource="\x60\x60\x60dtsc-widget\n"+JSON.stringify(chart)+"\n\x60\x60\x60";
      const v7=await owner.request.post(base+"/api/chat/v2?operation=artifact",{headers,data:{...payload,expectedRevision:6,content:chartSource}});expect(v7.status()).toBe(201);
      await page.reload();await page.locator("[data-assistant-artifact-open]").click();
      const svgDownload=page.waitForEvent("download");await page.locator("[data-assistant-artifact-studio]").getByRole("button",{name:/SVG \(\.svg\).*QA1245 chart/}).click();
      const svgFile=await svgDownload;expect(svgFile.suggestedFilename()).toBe("QA1245-document-v7-graphic-1.svg");const svgBytes=await (await import("node:fs/promises")).readFile(await svgFile.path(),"utf8");expect(svgBytes).toContain("-12.3400 · CDF");
      const pngDownload=page.waitForEvent("download");await page.locator("[data-assistant-artifact-studio]").getByRole("button",{name:/PNG \(\.png\).*QA1245 chart/}).click();
      const pngFile=await pngDownload;expect(pngFile.suggestedFilename()).toBe("QA1245-document-v7-graphic-1.png");const pngBytes=await (await import("node:fs/promises")).readFile(await pngFile.path());expect(pngBytes.subarray(0,8).toString("hex")).toBe("89504e470d0a1a0a");expect(pngBytes.readUInt32BE(16)).toBe(1200);
      const widgetEditor=page.locator("[data-artifact-widget-editor]");await widgetEditor.locator("summary").click();
      await widgetEditor.getByRole("button",{name:/Modifier l’objet|Edit object/}).click();
      await widgetEditor.locator("[data-artifact-widget-value=\"0\"]").fill("-12.3500");
      await widgetEditor.getByRole("button",{name:/Appliquer au brouillon|Apply to draft/}).click();
      await expect(page.locator("[data-artifact-content]")).toHaveValue(/-12\.3500/);
      await page.locator("[data-assistant-artifact-studio]").getByRole("button",{name:/Enregistrer une version|Save a version/}).click();
      await expect.poll(async()=>{const r=await owner.request.get(base+query);return (await r.json()).latestRevision;}).toBe(8);
      expect((await (await owner.request.get(base+query+"&revision=7")).json()).selected.content).toBe(chartSource);
      const formEditor=page.locator("[data-artifact-form-editor]");await formEditor.locator("summary").click();
      await formEditor.getByRole("button",{name:/Créer un formulaire|Create form/}).click();
      await formEditor.locator("[data-artifact-form-title]").fill("QA1245 private form");
      await formEditor.getByLabel(/^(Contexte|Context)$/).fill("Synthetic form");
      await formEditor.locator("[data-artifact-form-label=\"0\"]").fill("QA answer");
      await formEditor.getByRole("button", { name: /Ajouter un champ|Add field/ }).click();
      await formEditor.locator('[data-artifact-form-label="1"]').fill("QA decimal");
      await formEditor.getByRole("combobox").nth(1).selectOption("number");
      await formEditor.getByLabel(/Minimum/).fill("9007199254740992.000001");
      await formEditor.getByLabel("Maximum (optional)",{exact:true}).or(formEditor.getByLabel("Maximum (facultatif)",{exact:true})).fill("9007199254740992.000002");
      await formEditor.getByRole("button", { name: /Ajouter un champ|Add field/ }).click();
      await formEditor.locator('[data-artifact-form-label="2"]').fill("QA contact");
      await formEditor.getByRole("combobox").nth(2).selectOption("email");
      await formEditor.getByRole("button", { name: /Ajouter un champ|Add field/ }).click();
      await formEditor.locator('[data-artifact-form-label="3"]').fill("QA choices");
      await formEditor.getByRole("combobox").nth(3).selectOption("multiple");
      await formEditor.getByLabel(/^(Option 1|Choix 1)$/).fill("A");
      await formEditor.getByLabel(/^(Option 2|Choix 2)$/).fill("B");
      await formEditor.getByRole("button",{name:/^(Remplissage|Fill)$/}).click();
      await formEditor.locator("[data-artifact-form-answer=\"0\"]").fill("QA1245 exact answer");
      await formEditor.locator('[data-artifact-form-answer="1"]').fill("9007199254740992,000000");
      await expect(formEditor.getByRole("button",{name:/Appliquer au brouillon|Apply to draft/})).toBeDisabled();
      await formEditor.locator('[data-artifact-form-answer="1"]').fill("9007199254740992,000001");
      await formEditor.locator('[data-artifact-form-answer="2"]').fill("invalid");
      await expect(formEditor.getByRole("button",{name:/Appliquer au brouillon|Apply to draft/})).toBeDisabled();
      await formEditor.locator('[data-artifact-form-answer="2"]').fill("qa@example.test");
      const multi=formEditor.locator('[data-artifact-form-answer="3"]');
      await multi.getByRole("checkbox",{name:"B",exact:true}).check();
      await multi.getByRole("checkbox",{name:"A",exact:true}).check();
      await formEditor.getByRole("button",{name:/Appliquer au brouillon|Apply to draft/}).click();
      await expect(page.locator("[data-artifact-content]")).toHaveValue(/QA1245 exact answer/);
      await page.locator("[data-assistant-artifact-studio]").getByRole("button",{name:/Enregistrer une version|Save a version/}).click();
      await expect.poll(async()=>{const r=await owner.request.get(base+query);return (await r.json()).latestRevision;}).toBe(9);
      const formDownload = page.waitForEvent("download");
      await page.getByRole("button", { name: /Exporter les réponses|Export answers/ }).click();
      const savedResponses = JSON.parse(await (await import("node:fs/promises")).readFile(await (await formDownload).path(), "utf8"));
      expect(savedResponses.revision).toBe(9);
      expect(savedResponses.forms[0].fields[1].answer).toBe("9007199254740992.000001");
      expect(savedResponses.forms[0].fields[1].constraints).toEqual({minimum:"9007199254740992.000001",maximum:"9007199254740992.000002"});
      expect(savedResponses.forms[0].fields[2].answer).toBe("qa@example.test");
      expect(savedResponses.forms[0].fields[3].selections).toEqual(["A","B"]);
      await page.reload();await page.locator("[data-assistant-artifact-open]").click();
      const reopenedForm=page.locator("[data-artifact-form-editor]");await reopenedForm.locator("summary").click();await reopenedForm.getByRole("button",{name:/Ouvrir le formulaire|Open form/}).click();
      await expect(reopenedForm.locator("[data-artifact-form-answer=\"0\"]")).toHaveValue("QA1245 exact answer");
      const revisions = page.getByRole("combobox", { name: /^(Saved versions|Versions enregistrées)$/i });
      await revisions.selectOption("6");
      await expect(page.locator("[data-artifact-content]")).toHaveValue(/QA1246 ordered slide/);
      await page.getByRole("button", { name: /Rétablir dans le brouillon|Restore to draft/ }).click();
      await expect(revisions).toHaveValue("9");
      await expect(page.locator("[data-artifact-content]")).toHaveValue(/QA1246 ordered slide/);
      expect((await (await owner.request.get(base+query)).json()).latestRevision).toBe(9);
      await page.getByRole("button", { name: /Enregistrer une version|Save a version/ }).click();
      await expect.poll(async () => (await (await owner.request.get(base+query)).json()).latestRevision).toBe(10);
      expect((await (await owner.request.get(base+query+"&revision=9")).json()).selected.content).toContain("QA1245 exact answer");
      if (scope === "personal") {
        await page.setViewportSize({ width: 320, height: 844 });
        await studio.locator('[data-studio-nav="workbook"]').click();
        const workbookEditor = studio.locator('[data-studio-section="workbook"]');
        await workbookEditor.getByRole("button", { name: /Ajouter une feuille|Add sheet/ }).click();
        await workbookEditor.getByRole("button", { name: /Ajouter une colonne|Add column/ }).click();
        const kind = workbookEditor.getByLabel(/Type de cellule|Cell type/);
        const value = workbookEditor.getByLabel(/Valeur de la cellule|Cell value/);
        const apply = workbookEditor.getByRole("button", { name: /Appliquer à la cellule|Apply to cell/ });
        await kind.selectOption("number");
        await value.fill("12.34");
        await apply.click();
        await workbookEditor.getByRole("button", { name: /^(Cellule|Cell) B1$/ }).click();
        await kind.selectOption("formula");
        await value.fill("A1+2");
        await apply.click();
        const calculatedB1 = workbookEditor.getByRole("button", { name: /^(Cellule|Cell) B1$/ });
        await expect(calculatedB1.locator("[data-workbook-preview]")).toHaveText(/≈ 14[.,]34/);
        await workbookEditor.getByRole("button", { name: /^(Cellule|Cell) A1$/ }).click();
        await value.fill("20");
        await apply.click();
        await expect(calculatedB1.locator("[data-workbook-preview]")).toHaveText("≈ 22");
        await workbookEditor.getByText(/Recherche et tri de la vue|View search and sort/).click();
        const sheetSearch = workbookEditor.getByLabel(/Rechercher dans la feuille|Search sheet/);
        await workbookEditor.locator("[data-workbook-chart] summary").click();
        const chart = workbookEditor.locator("[data-workbook-chart]");
        await expect(chart.locator("[data-workbook-chart-row='1'] [data-workbook-chart-value]")).toHaveText("≈ 22");
        await sheetSearch.fill("no-match-1252");
        await expect(chart.locator("[data-workbook-chart-row]")).toHaveCount(0);
        await expect(calculatedB1).toHaveCount(0);
        await expect(workbookEditor.getByText(/Aucune ligne correspondante|No matching rows/)).toBeVisible();
        await expect(apply).toBeHidden();
        await workbookEditor.getByRole("button", { name: /Réinitialiser la vue|Reset view/ }).click();
        await expect(calculatedB1.locator("[data-workbook-preview]")).toHaveText("≈ 22");
        await value.fill("12.34");
        await apply.click();
        await expect(calculatedB1.locator("[data-workbook-preview]")).toHaveText(/≈ 14[.,]34/);
        await workbookEditor.getByRole("button", { name: /Ajouter une feuille|Add sheet/ }).click();
        await value.fill("=1+1");
        await apply.click();
        await workbookEditor.getByLabel(/Importer un CSV dans une nouvelle feuille|Import CSV as a new sheet/).setInputFiles({
          name: "synthetic.csv", mimeType: "text/csv", buffer: Buffer.from("Code;Valeur\r\n00123;=1+1\r\n"),
        });
        await expect(workbookEditor.getByRole("button", { name: /^(Cellule|Cell) A2$/ })).toHaveText("00123");
        const importedWorkbook = new ExcelJS.Workbook();
        const importedSheet = importedWorkbook.addWorksheet("XLSX source");
        importedSheet.getCell("A1").value = 7.5;
        importedSheet.getCell("B1").value = { formula: "A1+2" };
        importedWorkbook.addWorksheet("XLSX text").getCell("A1").value = "0080";
        await workbookEditor.getByLabel(/Importer les feuilles d’un fichier XLSX|Import sheets from an XLSX file/).setInputFiles({
          name: "synthetic.xlsx",
          mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          buffer: Buffer.from(await importedWorkbook.xlsx.writeBuffer()),
        });
        await expect(workbookEditor.getByRole("button", { name: /^(Cellule|Cell) A1$/ })).toHaveText("7.5");
        expect((await (await owner.request.get(base+query)).json()).latestRevision).toBe(10);
        await expect(studio.getByRole("button", { name: /Classeur \(\.xlsx\)|Workbook \(\.xlsx\)/ })).toHaveCount(0);
        await studio.getByRole("button", { name: /Enregistrer une version|Save a version/ }).click();
        await expect.poll(async () => (await (await owner.request.get(base+query)).json()).latestRevision).toBe(11);
        const nativeDownload = page.waitForEvent("download");
        await studio.getByRole("button", { name: /Classeur \(\.xlsx\)|Workbook \(\.xlsx\)/ }).click();
        const nativeFile = await nativeDownload;
        expect(nativeFile.suggestedFilename()).toBe("QA1245-document-v11.xlsx");
        const nativeWorkbook = new ExcelJS.Workbook();
        await nativeWorkbook.xlsx.readFile(await nativeFile.path());
        expect(nativeWorkbook.worksheets).toHaveLength(5);
        expect(nativeWorkbook.worksheets[0].getCell("A1").value).toBe(12.34);
        expect(nativeWorkbook.worksheets[0].getCell("B1").formula).toBe("A1+2");
        expect(nativeWorkbook.worksheets[1].getCell("A1").value).toBe("=1+1");
        expect(nativeWorkbook.worksheets[2].getCell("A2").value).toBe("00123");
        expect(nativeWorkbook.worksheets[2].getCell("B2").value).toBe("=1+1");
        expect(nativeWorkbook.getWorksheet("XLSX source").getCell("A1").value).toBe(7.5);
        expect(nativeWorkbook.getWorksheet("XLSX source").getCell("B1").formula).toBe("A1+2");
        expect(nativeWorkbook.getWorksheet("XLSX text").getCell("A1").value).toBe("0080");
        const csvDownload = page.waitForEvent("download");
        await studio.getByRole("button", { name: /CSV \(\.csv\) · (Feuille|Sheet) 3$/ }).click();
        const csvFile = await csvDownload;
        expect(csvFile.suggestedFilename()).toBe("QA1245-document-v11-sheet-3.csv");
        const csv = await (await import("node:fs/promises")).readFile(await csvFile.path(), "utf8");
        expect(csv.replace(/^\uFEFF/, "")).toBe('"Code","Valeur"\r\n"00123","\'=1+1"\r\n');
        await expect(studio.locator("[data-artifact-content]")).toHaveValue(/QA1246 ordered slide/);
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(2);
      }
      await page.reload();
      if (scope === "enterprise") {
        await test.step("Radar persists confirmed consent and only reads authorized tasks", async () => {
          const moduleCode = "TASKS_OPERATIONS";
          const existingTasksModule = await db.enterpriseModule.findUnique({
            where: { organizationId_moduleCode: { organizationId: org, moduleCode } },
          });
          if (!existingTasksModule) {
            radarModule = await db.enterpriseModule.create({ data: {
              organizationId: org, moduleCode, labelFr: "Tâches QA", labelEn: "QA Tasks",
              moduleCategory: "OPERATIONS", isEnabled: true, isCore: true, requiresPlanLevel: "BUSINESS",
            } });
          } else expect(existingTasksModule.isEnabled).toBe(true);
          radarTask = await db.enterpriseTask.create({ data: {
            organizationId: org, createdByUserId: actor.id, title: "QA1246 overdue task",
            dueAt: new Date(Date.now() - 86_400_000),
          } });
          const endpoint = base + "/api/enterprise/ai/settings?feature=radar";
          const settingsUrl = endpoint + "&organizationId=" + org;
          const analysis = { organizationId: org, analysis: { rule: "OVERDUE_TASKS" } };
          const readSettings = async () => {
            const response = await owner.request.get(settingsUrl, { headers });
            expect(response.status()).toBe(200);
            return response.json();
          };
          expect(await readSettings()).toMatchObject({ enabled: false, available: false, canManageSettings: true });
          expect((await outsider.request.get(settingsUrl, { headers })).status()).toBe(403);
          await page.setViewportSize({ width: 1440, height: 900 });
          const shell = page.locator("[data-enterprise-ai-shell]");
          await expect(shell.locator("[data-assistant-history-pane]")).toBeVisible();
          await page.getByRole("button", { name: /Réduire le panneau latéral|Collapse sidebar/ }).click();
          await expect(shell.locator("[data-assistant-history-pane]")).toHaveCount(0);
          await page.getByRole("button", { name: /Développer le panneau latéral|Expand sidebar/ }).click();
          await expect(shell.locator("[data-assistant-history-pane]")).toBeVisible();
          await page.setViewportSize({ width: 320, height: 800 });
          await expect.poll(() => page.evaluate(() => {
            const main = document.querySelector(".dtsc-private-main")?.getBoundingClientRect();
            const top = document.querySelector("[data-mobile-top-nav]");
            const bottom = document.querySelector("[data-mobile-bottom-nav]");
            return Boolean(main && top && bottom && getComputedStyle(top).display === "none" && getComputedStyle(bottom).display === "none" && main.height > 0 && main.top >= -1 && main.bottom <= innerHeight + 1);
          })).toBe(true);
          await page.getByRole("button", { name: /Retour aux conversations|Back to conversations/ }).click();
          const menu = page.getByRole("dialog", { name: /IA Assistant Entreprise|Enterprise AI assistant/ });
          await menu.getByRole("button", { name: /^(Paramètres|Settings)$/ }).click();
          await expect(menu).not.toBeVisible();
          const panel = shell.locator("[data-enterprise-ai-settings]");
          await panel.getByRole("button", { name: /^(Général|General)$/ }).click();
          const assistantSwitch = panel.getByRole("switch", { name: /Assistant actif|Assistant enabled/ });
          await expect(assistantSwitch).toBeEnabled();
          const oldState = await assistantSwitch.getAttribute("aria-checked");
          await assistantSwitch.click();
          await expect(assistantSwitch).toHaveAttribute("aria-checked", oldState === "true" ? "false" : "true");
          await panel.getByRole("button", { name: /^(Annuler|Cancel)$/ }).click();
          await expect(assistantSwitch).toHaveAttribute("aria-checked", oldState);
          await panel.getByRole("button", { name: /Retour aux paramètres|Back to settings/ }).click();
          await panel.getByRole("button", { name: /^(Radar Entreprise|Enterprise Radar)$/ }).click();
          expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(2);
          const radar = page.getByRole("region", { name: /^(Radar Entreprise|Enterprise Radar)$/ });
          await radar.getByRole("button", { name: /Afficher l’état du Radar|Show Radar status/ }).click();
          const enable = /^(Activer le Radar|Enable Radar)$/;
          const disable = /^(Désactiver le Radar|Disable Radar)$/;
          await radar.getByRole("button", { name: enable }).click();
          await page.getByRole("dialog", { name: enable }).getByRole("button", { name: /^(Annuler|Cancel)$/ }).click();
          expect((await readSettings()).enabled).toBe(false);
          await radar.getByRole("button", { name: enable }).click();
          await page.getByRole("dialog", { name: enable }).getByRole("button", { name: enable }).click();
          await expect(radar.getByRole("button", { name: disable })).toBeEnabled();
          expect(await readSettings()).toMatchObject({ enabled: true, available: true });
          await radar.getByRole("combobox").selectOption("OVERDUE_TASKS");
          await radar.getByRole("button", { name: /^(Lancer la vérification|Run check)$/ }).click();
          await expect(radar.getByText(radarTask.title, { exact: true })).toBeVisible();
          expect((await outsider.request.post(endpoint, { headers, data: analysis })).status()).toBe(403);
          await radar.getByRole("button", { name: disable }).click();
          await page.getByRole("dialog", { name: disable }).getByRole("button", { name: disable }).click();
          await expect(radar.getByRole("button", { name: enable })).toBeEnabled();
          expect((await readSettings()).enabled).toBe(false);
          expect((await owner.request.post(endpoint, { headers, data: analysis })).status()).toBe(403);
          expect((await db.enterpriseTask.findUniqueOrThrow({ where: { id: radarTask.id } })).revision).toBe(1);
        });
      }
    }
    expect((await db.message.findUniqueOrThrow({where:{id:p.id}})).content).toBe(original);
    expect((await db.enterpriseAiMessage.findUniqueOrThrow({where:{id:e.id}})).content).toBe(original);
  } finally {
    await Promise.allSettled([owner.close(), outsider.close()]);
    await db.assistantMemoryNote.deleteMany({where:{organizationId:org,user:{email:process.env.E2E_ADMIN_EMAIL}}});
    await db.assistantSharedMemory.deleteMany({where:{organizationId:org}});
    if(shareGroup)await db.collaborationGroup.deleteMany({where:{id:shareGroup.id}});
    if(personal)await db.conversation.deleteMany({where:{id:personal.id}});
    if(enterprise){await db.enterpriseAiConversationPreference.deleteMany({where:{organizationId:org,conversationId:enterprise.id}});await db.enterpriseAiConversation.deleteMany({where:{id:enterprise.id,organizationId:org}});}
    if(sourceIds.length)await db.enterpriseAiKnowledgeSource.deleteMany({where:{organizationId:org,id:{in:sourceIds}}});
    if(radarTask)await db.enterpriseTask.delete({where:{id:radarTask.id}});
    if(radarModule)await db.enterpriseModule.delete({where:{id:radarModule.id}});
    if(module)await db.enterpriseModule.delete({where:{id:module.id}});
    await db.$disconnect();
  }
});

test("QA1255 real enterprise assistant scroll, geometry and compact composer", async ({ browser }) => {
  assertIsolated();
  test.setTimeout(180_000);
  const db = new PrismaClient();
  const context = await browser.newContext({ viewport: { width: 390, height: 740 }, hasTouch: true, isMobile: true });
  const headers = { origin: base, referer: base + "/dashboard" };
  const ids = [];
  let module;
  try {
    const existing = await db.enterpriseModule.findUnique({where:{organizationId_moduleCode:{organizationId:org,moduleCode:"AI_ASSISTANT"}}});
    if (!existing) module = await db.enterpriseModule.create({data:{organizationId:org,moduleCode:"AI_ASSISTANT",labelFr:"Assistant QA",labelEn:"QA assistant",moduleCategory:"INTELLIGENCE",isEnabled:true,isCore:true,requiresPlanLevel:"BUSINESS"}});
    else expect(existing.isEnabled).toBe(true);
    await login(context,process.env.E2E_ADMIN_EMAIL,process.env.E2E_ADMIN_PASSWORD,org);
    const response = await context.request.post(base+"/api/enterprise/ai/conversations",{headers,data:{organizationId:org,title:"QA1255 active conversation"}});
    expect(response.status()).toBe(201);
    const conversation = (await response.json()).conversation;
    ids.push(conversation.id);
    const rows = Array.from({length:28},(_,i)=>({id:"qa1255-"+crypto.randomUUID(),organizationId:org,assistantId:conversation.assistantId,userId:conversation.userId,title:"QA1255 long title "+i+" — production layout history and scroll"}));
    // Resolve canonical foreign keys from the actual isolated conversation.
    const seed = await db.enterpriseAiConversation.findUniqueOrThrow({where:{id:conversation.id}});
    for (const row of rows) { row.assistantId=seed.assistantId; row.userId=seed.userId; ids.push(row.id); }
    await db.enterpriseAiConversation.createMany({data:rows});
    await db.enterpriseAiMessage.create({data:{conversationId:conversation.id,organizationId:org,role:"assistant",content:Array.from({length:45},(_,i)=>"QA1255 paragraph "+i+" — Lorem ipsum dolor sit amet, consectetur adipiscing elit.").join("\n\n")}});
    const page = await context.newPage();
    await page.goto(base+"/enterprise-modules/AI_ASSISTANT?conversationId="+conversation.id);
    const shell=page.locator("[data-enterprise-ai-shell]");
    const message=page.locator("[data-enterprise-ai-message-scroll]");
    const composer=page.locator("[data-assistant-composer-root]");
    await expect(message.getByText(/QA1255 paragraph 44/)).toBeAttached();
    for (const width of [320,360,375,390,414,768,1024,1440]) {
      await page.setViewportSize({width,height:width<1024?740:900});
      await expect.poll(()=>page.evaluate(()=>{
        const s=document.querySelector("[data-enterprise-ai-shell]").getBoundingClientRect();
        const m=document.querySelector("[data-enterprise-ai-message-scroll]").getBoundingClientRect();
        const c=document.querySelector("[data-assistant-composer-root]").getBoundingClientRect();
        const h=document.querySelector("[data-enterprise-ai-thread-header]").getBoundingClientRect();
        return s.height>0 && m.height>0 && m.top>=h.bottom-2 && m.bottom<=c.top+2 && Math.abs(c.bottom-s.bottom)<=3 && document.documentElement.scrollWidth<=innerWidth+2;
      })).toBe(true);
      if(width<1024){
        await page.getByRole("button",{name:/Retour aux conversations|Back to conversations/}).click();
        const dialog=page.getByRole("dialog",{name:/IA Assistant Entreprise|Enterprise AI assistant/});
        const scroll=dialog.locator("[data-assistant-rail-scroll]");
        await expect(dialog.getByRole("link",{name:/Retour aux modules ERP|Back to ERP modules/})).toBeVisible();
        await expect.poll(()=>scroll.evaluate(el=>el.scrollHeight>el.clientHeight+20)).toBe(true);
        await scroll.evaluate(el=>{el.scrollTop=0;});
        await scroll.hover();
        await page.mouse.wheel(0,900);
        await expect.poll(()=>scroll.evaluate(el=>el.scrollTop)).toBeGreaterThan(0);
        await expect.poll(()=>dialog.evaluate(el=>{
          const body=el.querySelector("[data-assistant-rail-scroll]").getBoundingClientRect();
          const footer=el.querySelector("[data-assistant-rail-footer]").getBoundingClientRect();
          return body.bottom<=footer.top+1 && footer.bottom<=el.getBoundingClientRect().bottom+1 && footer.height>0;
        })).toBe(true);
        await dialog.getByRole("button",{name:/^(Fermer les conversations|Close conversations)$/}).click();
        await expect(dialog).not.toBeVisible();
      }
    }
    await page.setViewportSize({width:320,height:740});
    await message.evaluate(el=>{el.scrollTop=0;});
    await message.hover(); await page.mouse.wheel(0,600);
    await expect.poll(()=>message.evaluate(el=>el.scrollTop)).toBeGreaterThan(0);
    await message.evaluate(el=>{el.scrollTop=el.scrollHeight;});
    await expect.poll(()=>message.evaluate(el=>el.scrollHeight-el.clientHeight-el.scrollTop)).toBeLessThan(3);
    const input=composer.locator("[data-assistant-composer-input]");
    await input.fill("QA1255 draft only");
    await page.setViewportSize({width:320,height:400});
    await expect(composer.getByRole("button",{name:/^(Envoyer|Send)$/})).toBeInViewport();
    await expect(input).toHaveValue("QA1255 draft only");
    await page.setViewportSize({width:390,height:740});
    await expect(composer.getByRole("button",{name:/Mémoire, sources et outils|Memory, sources and tools/})).toBeInViewport();
    await composer.getByRole("button",{name:/Mémoire, sources et outils|Memory, sources and tools/}).click();
    await expect(page.getByRole("menuitem",{name:/Sources internes|Internal sources/})).toBeVisible();
    await page.keyboard.press("Escape");
    // Theme is changed through browser emulation only; real keyboard/device proof remains owner E2E.
    await page.emulateMedia({colorScheme:"dark"});
    await expect(composer.getByRole("button",{name:/^(Envoyer|Send)$/})).toBeInViewport();
  } finally {
    await context.close();
    if(ids.length) {
      await db.enterpriseAiConversationPreference.deleteMany({where:{organizationId:org,conversationId:{in:ids}}});
      await db.enterpriseAiConversation.deleteMany({where:{organizationId:org,id:{in:ids}}});
    }
    if(module) await db.enterpriseModule.delete({where:{id:module.id}});
    await db.$disconnect();
  }
});
