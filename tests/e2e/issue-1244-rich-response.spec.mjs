import { expect, test } from "./support/test.mjs";
import { PrismaClient } from "@prisma/client";

const base = process.env.E2E_BASE_URL || "http://127.0.0.1:3000";
const organizationId = process.env.E2E_ORGANIZATION_ID;
const fence = widget => "\x60\x60\x60dtsc-widget\n" + JSON.stringify(widget) + "\n\x60\x60\x60";
const common = {title:"QA1244 synthetic",context:"Synthetic fixture, not provider output"};
const fixtures = [
  {...common,kind:"kpi",items:[{label:"QA1244 balance",value:"12.3400",unit:"USD"}]},
  {...common,kind:"bar",unit:"CDF",items:[{label:"Negative",value:"-10.25"},{label:"Positive",value:"20.00"}]},
  {...common,kind:"table",headers:["Date","Entrée","Sortie","Détail","Référence"],rows:[["2026-12-05","12.00 USD","0","QA1244 transaction","TEST-1244"]]},
  {...common,kind:"timeline",items:[{when:"2026-12-05",label:"QA1244 timeline",detail:"Test only"}]},
  {...common,kind:"alert",tone:"warning",detail:"QA1244 warning"},
  {...common,kind:"calendar",month:"2026-12",events:[{date:"2026-12-05",label:"QA1244 day five"},{date:"2026-12-06",label:"QA1244 day six"}]},
  {...common,kind:"flow",steps:[{label:"QA1244 first"},{label:"QA1244 second"}]},
  {...common,kind:"comparison",options:[{label:"A"},{label:"B"}],criteria:[{label:"Price",values:["10.00 USD","12.00 USD"]}]},
  {...common,kind:"formula",expression:"x^{2}+1"},
  {...common,kind:"preview",label:"QA1244 preview",text:"<script>window.__qa1244Executed=1</script>"},
];
const contents = [fixtures.slice(0,5).map(fence).join("\n\n"),fixtures.slice(5).map(fence).join("\n\n")];
function assertIsolated(){
  const db=new URL(process.env.DATABASE_URL || "postgresql://invalid.invalid/invalid");
  if (!["127.0.0.1","localhost"].includes(new URL(base).hostname) ||
      !["127.0.0.1","localhost"].includes(db.hostname) ||
      db.pathname!=="/dtsc_browser_acceptance" ||
      organizationId!=="e2e-erp-professional-org" ||
      !process.env.E2E_ADMIN_EMAIL?.endsWith("@example.test") ||
      !process.env.E2E_ADMIN_PASSWORD) throw new Error("Requires isolated QA1244 browser database");
}

test("QA1244 persisted rich response widgets in both real assistant workspaces",async({browser})=>{
  test.setTimeout(150_000);
  assertIsolated();
  const db=new PrismaClient();
  const context=await browser.newContext({viewport:{width:1440,height:900}});
  let personal,enterprise,createdModule;
  try {
    const owner = await db.user.findUniqueOrThrow({where:{email:process.env.E2E_ADMIN_EMAIL}});
    const module=await db.enterpriseModule.findUnique({where:{organizationId_moduleCode:{organizationId,moduleCode:"AI_ASSISTANT"}}});
    if(!module) createdModule=await db.enterpriseModule.create({data:{organizationId,moduleCode:"AI_ASSISTANT",labelFr:"Assistant QA",labelEn:"QA assistant",moduleCategory:"INTELLIGENCE",isEnabled:true,isCore:true,requiresPlanLevel:"BUSINESS"}});
    else expect(module.isEnabled).toBe(true);
    const headers={origin:base,referer:base+"/dashboard"};
    const login=await context.request.post(base+"/api/auth/sign-in",{headers:{origin:base,referer:base+"/auth/sign-in"},data:{email:process.env.E2E_ADMIN_EMAIL,password:process.env.E2E_ADMIN_PASSWORD,organizationId,next:"/dashboard"}});
    expect(login.ok()).toBeTruthy();
    const auth=await login.json();expect(auth.ok).toBe(true);expect(auth.mfaRequired||auth.mfaEnrollmentRequired||false).toBe(false);
    const personalResponse=await context.request.post(base+"/api/conversations",{headers});
    expect(personalResponse.ok()).toBeTruthy();
    personal=(await personalResponse.json()).conversation;
    const enterpriseResponse=await context.request.post(base+"/api/enterprise/ai/conversations",{headers,data:{organizationId,title:"QA1244 presentation"}});
    expect(enterpriseResponse.status()).toBe(201);
    enterprise=(await enterpriseResponse.json()).conversation;
    const question = "QA1244 question originale";
    await db.message.create({data:{conversationId:personal.id,userId:owner.id,organizationId:personal.organizationId??null,role:"user",content:question,createdAt:new Date(Date.now()-1000)}});
    await db.enterpriseAiMessage.create({data:{organizationId,conversationId:enterprise.id,userId:owner.id,role:"user",content:question,createdAt:new Date(Date.now()-1000)}});
    // Seed only synthetic assistant messages into authorized conversations.
    // These are renderer/history fixtures, NOT a simulated successful provider.
    for(const [index,content] of contents.entries()){
      const createdAt=new Date(Date.now()+index);
      await db.message.create({data:{conversationId:personal.id,organizationId:personal.organizationId??null,role:"assistant",content,createdAt}});
      await db.enterpriseAiMessage.create({data:{organizationId,conversationId:enterprise.id,role:"assistant",content,createdAt}});
    }
    const page=await context.newPage();
    for(const path of ["/chat?conversationId="+personal.id,"/enterprise-modules/AI_ASSISTANT?conversationId="+enterprise.id]){
      await page.setViewportSize({width:1440,height:900});
      await page.goto(base+path);
      const widgets=page.locator("[data-assistant-rich-widget]");
      await expect(widgets).toHaveCount(10);
      const composer=page.locator("[data-assistant-composer-input]");
      // Lot 8 1/4 (#1479): a sent question is edited in place, as a new version; Escape cancels without sending.
      const edit=page.locator("[data-assistant-edit-prompt]");
      await expect(edit).toHaveCount(1);
      await edit.focus();
      await edit.click();
      const inline=page.locator("[data-assistant-inline-edit-input]");
      await expect(inline).toHaveValue(question);
      await expect(inline).toBeFocused();
      await inline.fill("Modified draft");
      await inline.press("Escape");
      await expect(inline).toHaveCount(0);
      await expect(page.getByText(question,{exact:true})).toBeAttached();
      await expect(composer).toHaveValue("");
      await expect(page.locator("[data-assistant-regenerate]")).toHaveCount(1);
      await expect(page.locator("[data-assistant-version-switcher]")).toHaveCount(0);
      const initialHeight=await composer.evaluate(node=>node.getBoundingClientRect().height);
      await composer.fill("Line one\nLine two\nLine three");
      await expect.poll(()=>composer.evaluate(node=>node.getBoundingClientRect().height)).toBeGreaterThan(initialHeight);
      await composer.fill(Array.from({length:20},(_,i)=>"Line "+i).join("\n"));
      await expect.poll(()=>composer.evaluate(node=>node.getBoundingClientRect().height)).toBeLessThanOrEqual(241);
      await expect.poll(()=>composer.evaluate(node=>node.scrollHeight-node.clientHeight)).toBeGreaterThan(5);
      await composer.fill("");
      await expect.poll(()=>composer.evaluate(node=>node.getBoundingClientRect().height)).toBeLessThanOrEqual(initialHeight+1);
      for(const fixture of fixtures) await expect(page.locator('[data-assistant-rich-widget="'+fixture.kind+'"]')).toHaveCount(1);
      const calendar=page.locator('[data-assistant-rich-widget="calendar"]');
      const preview=page.locator('[data-assistant-rich-widget="preview"]');
      const table=page.locator('[data-assistant-rich-widget="table"]');
      await expect(page.locator('[data-assistant-rich-widget="kpi"]')).toContainText("12.3400");
      await expect(page.locator('[data-assistant-rich-widget="bar"]')).toContainText("-10.25");
      await expect(page.locator('[data-assistant-rich-widget="formula"] math msup')).toBeAttached();
      await expect(calendar.getByText("QA1244 day six",{exact:true})).toBeAttached();
      const day=calendar.locator('[data-assistant-calendar-date="2026-12-05"]');
      await expect(day).toHaveAccessibleName(/\b5 décembre 2026\b|\b5 December 2026\b|December 5, 2026/i);
      await day.click();
      await expect(day).toHaveAttribute("aria-pressed","true");
      await expect(calendar.getByText("QA1244 day five",{exact:true})).toBeVisible();
      await expect(calendar.getByText("QA1244 day six",{exact:true})).toHaveCount(0);
      await day.click();
      await expect(calendar.getByText("QA1244 day six",{exact:true})).toBeAttached();
      await preview.locator("summary").click();
      await expect(preview.getByText("<script>window.__qa1244Executed=1</script>",{exact:true})).toBeVisible();
      expect(await page.evaluate(()=>window.__qa1244Executed)).toBeUndefined();
      for(const width of [320,360,390,414,768,1024,1440]){
        await page.setViewportSize({width,height:844});
        expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(2);
        if(width<=414){
          const rail=table.getByRole("region");
          await expect.poll(()=>rail.evaluate(node=>node.scrollWidth-node.clientWidth)).toBeGreaterThan(4);
        }
      }
      await page.reload();
      await expect(widgets).toHaveCount(10);
    }
    console.log("QA1244 PERSISTED_RENDERER PASS; no live provider, action or resume certification claimed");
  } finally {
    await context.close();
    if(enterprise) {
      await db.enterpriseAiConversationPreference.deleteMany({where:{organizationId,conversationId:enterprise.id}});
      await db.enterpriseAiConversation.deleteMany({where:{id:enterprise.id,organizationId}});
    }
    if(personal) await db.conversation.deleteMany({where:{id:personal.id}});
    if(createdModule) await db.enterpriseModule.delete({where:{id:createdModule.id}});
    await db.$disconnect();
  }
});
