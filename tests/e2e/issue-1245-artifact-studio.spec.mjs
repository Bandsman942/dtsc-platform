import { expect, test } from "@playwright/test";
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
  let personal, enterprise, module, shareGroup;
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
    await db.assistantMemoryNote.deleteMany({where:{userId:actor.id,organizationId:org}});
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
      await studio.locator("[data-artifact-content]").fill("Browser saved version");
      await studio.locator("[data-artifact-content]").evaluate(node=>node.setSelectionRange(0,7));
      await studio.getByRole("button",{name:/^(Gras|Bold)$/}).click();
      await expect(studio.locator("[data-artifact-content]")).toHaveValue("**Browser** saved version");
      await studio.getByRole("button",{name:/Aperçu formaté|Formatted preview/}).click();
      await expect(studio.locator("[data-artifact-preview] strong")).toHaveText("Browser");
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
      await presentation.getByRole("button",{name:/Appliquer la présentation au brouillon|Apply presentation to draft/}).click();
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
      expect((await (await owner.request.get(base+query+"&revision=5")).json()).selected.content).toBe(persisted);
      const chart={kind:"bar",title:"QA1245 chart",context:"Synthetic values",unit:"CDF",items:[{label:"Debit",value:"-12.3400"},{label:"Credit",value:"2.50"}]};
      const chartSource="\x60\x60\x60dtsc-widget\n"+JSON.stringify(chart)+"\n\x60\x60\x60";
      const v7=await owner.request.post(base+"/api/chat/v2?operation=artifact",{headers,data:{...payload,expectedRevision:6,content:chartSource}});expect(v7.status()).toBe(201);
      await page.reload();await page.locator("[data-assistant-artifact-open]").click();
      const svgDownload=page.waitForEvent("download");await page.locator("[data-assistant-artifact-studio]").getByRole("button",{name:/SVG \(\.svg\).*QA1245 chart/}).click();
      const svgFile=await svgDownload;expect(svgFile.suggestedFilename()).toBe("QA1245-document-v7-graphic-1.svg");const svgBytes=await (await import("node:fs/promises")).readFile(await svgFile.path(),"utf8");expect(svgBytes).toContain("-12.3400 · CDF");
      const pngDownload=page.waitForEvent("download");await page.locator("[data-assistant-artifact-studio]").getByRole("button",{name:/PNG \(\.png\).*QA1245 chart/}).click();
      const pngFile=await pngDownload;expect(pngFile.suggestedFilename()).toBe("QA1245-document-v7-graphic-1.png");const pngBytes=await (await import("node:fs/promises")).readFile(await pngFile.path());expect(pngBytes.subarray(0,8).toString("hex")).toBe("89504e470d0a1a0a");expect(pngBytes.readUInt32BE(16)).toBe(1200);
      await page.reload();
    }
    expect((await db.message.findUniqueOrThrow({where:{id:p.id}})).content).toBe(original);
    expect((await db.enterpriseAiMessage.findUniqueOrThrow({where:{id:e.id}})).content).toBe(original);
  } finally {
    await owner.close();await outsider.close();
    await db.assistantMemoryNote.deleteMany({where:{organizationId:org,user:{email:process.env.E2E_ADMIN_EMAIL}}});
    if(shareGroup)await db.collaborationGroup.deleteMany({where:{id:shareGroup.id}});
    if(personal)await db.conversation.deleteMany({where:{id:personal.id}});
    if(enterprise){await db.enterpriseAiConversationPreference.deleteMany({where:{organizationId:org,conversationId:enterprise.id}});await db.enterpriseAiConversation.deleteMany({where:{id:enterprise.id,organizationId:org}});}
    if(sourceIds.length)await db.enterpriseAiKnowledgeSource.deleteMany({where:{organizationId:org,id:{in:sourceIds}}});
    if(module)await db.enterpriseModule.delete({where:{id:module.id}});
    await db.$disconnect();
  }
});
