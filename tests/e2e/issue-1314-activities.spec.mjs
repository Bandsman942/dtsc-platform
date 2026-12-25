import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./support/test.mjs";
import { PrismaClient } from "@prisma/client";

const base = process.env.E2E_BASE_URL || "http://127.0.0.1:3000";
const org = process.env.E2E_ORGANIZATION_ID;
const headers = { origin: base, referer: base + "/activities" };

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
    throw Error("QA1314 requires isolated synthetic CI acceptance");
}

async function login(context, email, password, organizationId) {
  const response = await context.request.post(base + "/api/auth/sign-in", {
    headers,
    data: { email, password, organizationId: organizationId || "", next: "/activities" },
  });
  expect(response.ok()).toBeTruthy();
  const auth = await response.json();
  expect(auth.ok).toBe(true);
  expect(auth.mfaRequired || auth.mfaEnrollmentRequired || false).toBe(false);
}

test("QA1314 · scoped day, board beyond 120, checklist, review, deep links and reports", async ({ browser })=>{
  assertIsolated();
  test.setTimeout(180000);
  const db=new PrismaClient();
  const worker=await browser.newContext();
  const manager=await browser.newContext();
  const outside=await browser.newContext();
  const individual=await browser.newContext();
  const prefix="qa1314-"+crypto.randomUUID();
  const organizationId="dtsc-internal";
  const taskId=prefix+"-task-0";
  const endpoint=base+"/api/activities/tasks/"+taskId;
  const checklist=base+"/api/operations/checklists";
  const email=i=>prefix+"-"+i+"@example.test";
  const user=i=>prefix+"-user-"+i;
  const employee=i=>prefix+"-employee-"+i;
  try {
    const credentials=await db.user.findUniqueOrThrow({where:{email:process.env.E2E_ADMIN_EMAIL},select:{passwordHash:true}});
    await db.organization.upsert({where:{id:organizationId},update:{},create:{
      id:organizationId,name:"DTSC",slug:organizationId,organizationType:"DTSC_INTERNAL",status:"ACTIVE",
    }});
    for (const i of [0,1]){
      await db.user.create({data:{id:user(i),email:email(i),name:"QA1314 "+i,role:i?"MANAGER":"SUPPORT",
        status:"ACTIVE",locale:i?"en":"fr",passwordHash:credentials.passwordHash}});
      await db.organizationMember.create({data:{organizationId,userId:user(i),role:"MEMBER",status:"ACTIVE",joinedAt:new Date()}});
      await db.hrcfoEmployee.create({data:{id:employee(i),userId:user(i),jobTitle:i?"Operations":"COO",positionCode:i?"COO":null,
        fullName:"QA1314 "+i,department:"QA"}});
    }
    await db.cooTask.createMany({data:Array.from({length:126},(_,i)=>({
      id:prefix+"-task-"+i,title:prefix+" mission "+i,assigneeEmployeeId:i===125?employee(1):employee(0),
      assigneeName:"QA1314",responsibleEmployeeId:i===125?employee(1):employee(0),
      status:i===124?"COMPLETED":i===123?"VALIDATED":"TODO",priority:i===0?"CRITICAL":"NORMAL",
      plannedDate:new Date(Date.UTC(2026,11,1+i%24)),
    }))});
    await login(worker,email(0),process.env.E2E_ADMIN_PASSWORD,organizationId);
    await login(manager,email(1),process.env.E2E_ADMIN_PASSWORD,organizationId);
    // Only the seeded client owner is a member of the ERP organization.
    await login(outside,process.env.E2E_ADMIN_EMAIL,process.env.E2E_ADMIN_PASSWORD,org);
    await login(individual,process.env.E2E_USER_EMAIL,process.env.E2E_USER_PASSWORD,"");
    const page=await worker.newPage();
    const url=base+"/activities?view=tasks&q="+prefix;
    await page.goto(url);
    const workspace=page.locator("[data-module-workspace].aw");
    await expect(workspace).toBeVisible();
    await expect(workspace.locator('[data-metric="TODO"] strong')).toHaveText("123");
    await expect(workspace.locator("[data-activity-record]")).toHaveCount(20);
    for(const width of [320,360,375,390,414,768,1024,1440]){
      await page.setViewportSize({width,height:844});
      expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(2);
      const cards=await workspace.locator("[data-metric]").evaluateAll(nodes=>nodes.map(n=>n.getBoundingClientRect().right));
      expect(Math.max(...cards)).toBeLessThanOrEqual(width+1);
      expect(await workspace.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(2);
    }
    const audit=await new AxeBuilder({page}).include(".aw-shell").withTags(["wcag2a","wcag2aa"]).analyze();
    expect(audit.violations.filter(v=>v.impact==="critical").map(v=>v.id)).toEqual([]);
    await workspace.locator('[data-mode="kanban"]').click();
    await expect(workspace.locator('[data-lane="TODO"] strong').first()).toHaveText("123");
    await expect(workspace.locator('[data-lane="TODO"] article')).toHaveCount(6);
    await page.goto(url+"&page=7");
    await expect(workspace.locator("[data-activity-record]")).toHaveCount(5);
    await page.goto(base+"/activities?task="+prefix+"-task-125");
    await expect(page.locator("body")).not.toContainText(prefix+" mission 125");
    for (const external of [outside,individual]) {
      const blocked=await external.request.patch(endpoint,{headers,data:{status:"IN_PROGRESS",revision:new Date().toISOString()}});
      expect([401,403]).toContain(blocked.status());
    }
    const read=()=>db.cooTask.findUniqueOrThrow({where:{id:taskId}});
    const planning=endpoint+"?q="+encodeURIComponent(prefix);
    expect((await worker.request.get(planning)).status()).toBe(403);
    const choices=await manager.request.get(planning);
    expect(choices.status()).toBe(200);
    const {options}=await choices.json();
    expect(options.length).toBe(30);
    expect(options.every(option=>option.id!==taskId)).toBeTruthy();
    const plan=async (index,dependency)=>{
      const id=prefix+"-task-"+index;
      const row=await db.cooTask.findUniqueOrThrow({where:{id}});
      return manager.request.patch(base+"/api/activities/tasks/"+id,{
        headers,data:{revision:row.updatedAt.toISOString(),estimatedMinutes:90,prerequisiteId:prefix+"-task-"+dependency},
      });
    };
    expect((await plan(1,2)).status()).toBe(200);
    const cycle=await plan(2,1);
    expect(cycle.status()).toBe(409);
    expect((await cycle.json()).error).toBe("INVALID_DEPENDENCY");
    const stale=(await read()).updatedAt.toISOString();
    await page.goto(base+"/activities?task="+taskId);
    await expect(page.locator(".aw-detail")).toBeVisible();
    await page.locator('[data-task-step="IN_PROGRESS"]').click();
    await page.route(endpoint, route=>route.abort("failed"), {times:1});
    await page.locator("[data-confirm-step]").click();
    await expect(page.locator("form.aw [role=alert]")).toBeVisible();
    expect((await read()).status).toBe("TODO");
    await page.locator("[data-confirm-step]").click();
    await expect.poll(async()=>(await read()).status).toBe("IN_PROGRESS");
    const patch=(context,status,revision)=>context.request.patch(endpoint,{headers,data:{status,revision}});
    expect((await patch(worker,"BLOCKED",stale)).status()).toBe(409);
    expect((await patch(worker,"PENDING_VALIDATION",(await read()).updatedAt.toISOString())).status()).toBe(409);
    const added=await worker.request.post(checklist,{headers,data:{objectType:"TASK",objectId:taskId,label:"Recette mobile"}});
    expect(added.status()).toBe(201);
    const {item}=await added.json();
    expect((await worker.request.patch(checklist,{headers,data:{id:item.id,completed:true}})).status()).toBe(200);
    await page.reload();
    await page.locator('[data-task-step="PENDING_VALIDATION"]').click();
    await page.locator("[data-confirm-step]").click();
    await expect.poll(async()=>(await read()).status).toBe("PENDING_VALIDATION");
    expect((await patch(worker,"VALIDATED",(await read()).updatedAt.toISOString())).status()).toBe(403);
    const review=await manager.newPage();
    await review.goto(base+"/activities?view=reviews&q="+prefix);
    await review.locator("[data-activity-record] .aw-main").first().click();
    await review.locator('[data-task-step="VALIDATED"]').click();
    await review.locator("[data-confirm-step]").click();
    await expect.poll(async()=>(await read()).status).toBe("VALIDATED");
    expect(await db.operationalStatusTransition.count({where:{objectType:"TASK",objectId:taskId}})).toBe(3);
    await page.goto(base+"/activities?view=reports&q="+prefix);
    await expect(page.locator("[data-activity-report] dd").first()).toHaveText("125");
    for (const ext of ["PDF","Excel"]){
      const event=page.waitForEvent("download");
      await page.locator("[data-activity-report] button").filter({hasText:ext}).click();
      expect((await event).suggestedFilename()).toMatch(ext==="PDF"?/\.pdf$/:/\.xlsx$/);
    }
    await db.organizationMember.updateMany({where:{userId:user(0),organizationId},data:{status:"SUSPENDED"}});
    const denied=await worker.request.get(checklist+"?objectType=TASK&objectId="+taskId);
    expect([401,403]).toContain(denied.status());
  } finally {
    await Promise.all([worker.close(),manager.close(),outside.close(),individual.close()]);
    await db.operationalChecklistItem.deleteMany({where:{objectId:taskId}});
    await db.operationalStatusTransition.deleteMany({where:{objectId:taskId}});
    await db.cooTask.deleteMany({where:{id:{startsWith:prefix}}});
    await db.organizationMember.deleteMany({where:{userId:{in:[user(0),user(1)]},organizationId}});
    await db.hrcfoEmployee.deleteMany({where:{id:{in:[employee(0),employee(1)]}}});
    await db.$disconnect();
  }
});
