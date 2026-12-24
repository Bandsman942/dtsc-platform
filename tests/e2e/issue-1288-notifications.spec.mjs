import { chromium, expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PrismaClient } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { settled } from "./support/settled.mjs";
const base=process.env.E2E_BASE_URL||"http://127.0.0.1:3000";
const org=process.env.E2E_ORGANIZATION_ID;
const headers={origin:base,referer:base+"/notifications"};
test("Notifications 2.0: server pagination, scope, read idempotency and mobile feed",async({browser},testInfo)=>{
  test.setTimeout(900000);
  const url=new URL(process.env.DATABASE_URL||"postgresql://invalid.invalid/invalid");
  if(process.env.CI!=="true"||!["localhost","127.0.0.1"].includes(url.hostname)||url.pathname!=="/dtsc_browser_acceptance"||!["localhost","127.0.0.1"].includes(new URL(base).hostname)||org!=="e2e-erp-professional-org")throw Error("Disposable CI fixture required");
  const db=new PrismaClient();const ctx=await browser.newContext({viewport:{width:390,height:844}});
  const ids=[];let ownerId,originalLocale,foreignOrg,originalQuiet,quietLoaded=false;
  try{
    const owner=await db.user.findUniqueOrThrow({where:{email:process.env.E2E_ADMIN_EMAIL}});ownerId=owner.id;originalLocale=owner.locale;
    const other=await db.user.findUniqueOrThrow({where:{email:process.env.E2E_USER_EMAIL}});
    originalQuiet=await db.userSessionPreference.findUnique({where:{userId:ownerId},select:{notificationQuietStartMinute:true,notificationQuietEndMinute:true}});
    quietLoaded=true;
    await db.user.update({where:{id:ownerId},data:{locale:"fr"}});
    const token="QA1288-"+randomUUID().slice(0,8);
    foreignOrg=token.toLowerCase();
    await db.organization.create({data:{id:foreignOrg,slug:foreignOrg,name:token,status:"ACTIVE",organizationType:"CLIENT"}});
    const old=new Date(Date.now()-2*86400000);
    const add=async(data)=>{const n=await db.notification.create({data:{userId:ownerId,title:token,body:"Synthetic notification",type:"INFO",...data}});ids.push(n.id);return n;};
    const olderUnread=await add({title:token+" older unread",createdAt:old,organizationId:null});
    for(let i=0;i<31;i++)await add({title:token+" read "+i,readAt:new Date(),createdAt:new Date(Date.now()-i*1000),organizationId:org});
    const hidden=await add({title:token+" foreign organization",organizationId:foreignOrg});
    const otherUser=await add({title:token+" other user",userId:other.id,organizationId:null});
    if(!owner.email.endsWith("@example.test")||!process.env.E2E_ADMIN_PASSWORD)throw Error("Synthetic credentials required");
    const login=await ctx.request.post(base+"/api/auth/sign-in",{headers:{origin:base,referer:base+"/auth/sign-in"},data:{email:owner.email,password:process.env.E2E_ADMIN_PASSWORD,organizationId:org,next:"/notifications"}});
    expect(login.status()).toBe(200);
    const page=await ctx.newPage();
    const location=base+"/notifications?q="+encodeURIComponent(token);
    await page.goto(location);
    await expect(page.locator("[data-notification-id]")).toHaveCount(30);
    await expect(page.locator("[data-notification-result-count]")).toHaveText("Résultats : 32");
    await expect(page.getByText(hidden.title,{exact:true})).toHaveCount(0);
    await expect(page.getByText(otherUser.title,{exact:true})).toHaveCount(0);
    // #1359: the list comes first. The technical type never reaches the page.
    const wholeRows=await page.locator("[data-notification-id]").evaluateAll(rows=>{const dock=document.querySelector("[data-mobile-bottom-nav]").getBoundingClientRect().top;return rows.filter(row=>row.getBoundingClientRect().bottom<=dock).length;});
    expect(wholeRows,"whole notifications on the first screen").toBeGreaterThanOrEqual(3);
    await expect(page.locator("main [data-notification-feed]")).not.toContainText(/Enterprise|Coo |[A-Z]+_[A-Z]+/);
    await expect(page.locator("[data-notification-id] input[type=checkbox]")).toHaveCount(0);
    await verifyFilterPanel(page,location,exactLocalDay(old,owner.timezone));
    const newOnServer=await add({title:token+" refreshed from server",organizationId:org});
    const newRow=page.locator(`[data-notification-id="${newOnServer.id}"]`);
    await expect(newRow).toHaveCount(0);
    const moduleRefresh=page.locator("[data-workspace-refresh-action] button");
    await moduleRefresh.click();
    await expect(newRow).toBeVisible();
    await expect(page).toHaveURL(location);
    await expect(page.locator("[data-notification-result-count]")).toHaveText("Résultats : 33");
    await db.notification.delete({where:{id:newOnServer.id}});
    await moduleRefresh.click();
    await expect(newRow).toHaveCount(0);
    await expect(page.locator("[data-notification-result-count]")).toHaveText("Résultats : 32");
    const exactDay=exactLocalDay(old,owner.timezone);
    await page.goto(location+"&from="+exactDay+"&to="+exactDay);
    await expect(page.locator("[data-notification-id]")).toHaveCount(1);
    await expect(page.locator("[data-notification-id='"+olderUnread.id+"']")).toBeVisible();
    await page.goto(location+"&from=2026-02-30");
    await expect(page.getByRole("alert").filter({hasText:"Choisissez des dates valides"})).toBeVisible();
    await expect(page.locator("[data-notification-id]")).toHaveCount(0);
    await db.notification.update({where:{id:olderUnread.id},data:{type:"COLLABORATION_MENTION"}});
    await page.goto(location+"&filter=mentions");
    await expect(page.locator("[data-notification-id]")).toHaveCount(1);
    await page.goto(location);
    await page.getByRole("link",{name:"Page suivante",exact:true}).click();
    await expect(page.locator("[data-notification-id]")).toHaveCount(2);
    await expect(page.locator("[data-notification-id='"+olderUnread.id+"']")).toBeVisible();
    await page.getByRole("link",{name:"Non lues · 1",exact:true}).click();
    await expect(page.locator("[data-notification-id]")).toHaveCount(1);
    await expect(page.locator("[data-notification-result-count]")).toHaveText("Résultats : 1");
    expect((await ctx.request.patch(base+"/api/notifications/"+hidden.id+"/read",{headers})).status()).toBe(404);
    expect((await ctx.request.patch(base+"/api/notifications/"+otherUser.id+"/read",{headers})).status()).toBe(404);
    expect((await ctx.request.delete(base+"/api/notifications/"+olderUnread.id,{headers:{origin:"https://foreign.invalid"}})).status()).toBe(403);
    const readPath=base+"/api/notifications/"+olderUnread.id+"/read";
    expect((await ctx.request.patch(readPath,{headers})).status()).toBe(200);
    const timestamp=(await db.notification.findUniqueOrThrow({where:{id:olderUnread.id}})).readAt;
    expect(timestamp).not.toBeNull();
    expect((await ctx.request.patch(readPath,{headers})).status()).toBe(200);
    expect((await db.notification.findUniqueOrThrow({where:{id:olderUnread.id}})).readAt).toEqual(timestamp);
    await page.reload();
    await expect(page.locator("[data-notification-id]")).toHaveCount(0);
    await page.goto(location);
    for(const width of [320,360,375,390,414,768,1024,1440]){
      await page.setViewportSize({width,height:900});
      await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(2);
      if(width<=414){
        const row=page.locator("[data-notification-id]").first();
        const bounds=await row.evaluate(el=>{
          const p=el.querySelector("[data-notification-primary]").getBoundingClientRect();
          const a=el.querySelector("[data-notification-row-actions]").getBoundingClientRect();
          const r=el.getBoundingClientRect();
          const visible=[...el.querySelectorAll("[data-notification-row-actions] button")].filter(b=>b.getClientRects().length);
          return {primary:p.width,row:r.width,height:r.height,aligned:Math.abs(p.top-a.top)<=2,actions:visible.length,actionWidth:a.width};
        });
        expect(bounds.actions,"mobile actions "+width).toBe(1);
        expect(bounds.aligned,"no wrapped action rail "+width).toBeTruthy();
        expect(bounds.primary,"text column "+width).toBeGreaterThan(bounds.row*0.5);
        expect(bounds.actionWidth).toBeLessThanOrEqual(46);
        expect(bounds.height,"compact row "+width).toBeLessThanOrEqual(132);
      }
    }
    // Test the actual feed with both themes, keyboard focus and a real
    // browser zoom level, not a CSS transform or emulated device scale.
    await page.setViewportSize({width:390,height:844});
    for(const scheme of ["light","dark"]){
      await page.evaluate(value=>localStorage.setItem("theme",value),scheme);
      await page.reload();
      await expect(page.locator("html")).toHaveClass(new RegExp("\\b"+scheme+"\\b"));
      await expect(page.locator("[data-notification-feed]")).toBeVisible();
      await auditNotifications(page,"Feed "+scheme);
      await page.screenshot({path:testInfo.outputPath("notifications-"+scheme+"-390.png")});
    }
    const firstRow=page.locator("[data-notification-id]").first();
    const detail=firstRow.getByRole("button",{name:"Voir les détails de la notification",exact:true});
    await detail.focus();
    await expect(detail).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("dialog")).toBeVisible();
    await auditNotifications(page,"Notification detail",true);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(detail).toBeFocused();
    await verifyNotificationZoom(ctx,location,testInfo);
    await searchSelectionFailure(page,location);
    await verifySelection(page,db,location);
    // Explicit batch state: a mixed unauthorized batch must change nothing.
    const batch=(action,ids)=>ctx.request.patch(base+"/api/notifications",{headers,data:{action,ids}});
    const forbidden=await batch("archive",[olderUnread.id,hidden.id]);
    expect(forbidden.status()).toBe(404);
    expect((await db.notification.findUniqueOrThrow({where:{id:olderUnread.id}})).archivedAt).toBeNull();
    expect((await batch("favorite",[olderUnread.id])).status()).toBe(200);
    const favoriteAt=(await db.notification.findUniqueOrThrow({where:{id:olderUnread.id}})).favoriteAt;
    expect(favoriteAt).not.toBeNull();
    expect((await batch("favorite",[olderUnread.id])).status()).toBe(200);
    expect((await db.notification.findUniqueOrThrow({where:{id:olderUnread.id}})).favoriteAt).toEqual(favoriteAt);
    expect((await batch("unread",[olderUnread.id])).status()).toBe(200);
    const beforeArchive=await (await ctx.request.get(base+"/api/notifications/unread-count")).json();
    expect((await batch("archive",[olderUnread.id])).status()).toBe(200);
    const afterArchive=await (await ctx.request.get(base+"/api/notifications/unread-count")).json();
    expect(afterArchive.unreadCount).toBe(beforeArchive.unreadCount-1);
    await page.goto(location+"&filter=archives");
    await expect(page.locator("[data-notification-id]")).toHaveCount(1);
    const archivedRow=page.locator("[data-notification-id='"+olderUnread.id+"']");
    await archivedRow.getByRole("button",{name:"Voir les détails de la notification",exact:true}).click();
    await page.getByRole("dialog").getByRole("button",{name:"Restaurer",exact:true}).click();
    await expect(page.locator("[data-notification-id]")).toHaveCount(0);
    await page.goto(location+"&filter=favorites");
    await expect(page.locator("[data-notification-id]")).toHaveCount(1);
    // A favorite mutation changes no unread count. Verify the second tab
    // converges on the authenticated server result after its actual resume.
    const second=await ctx.newPage();
    try{
      await second.goto(location+"&filter=favorites");
      await expect(second.locator("[data-notification-id]")).toHaveCount(1);
      await page.bringToFront();
      await page.locator("[data-notification-id='"+olderUnread.id+"']").getByRole("button",{name:"Voir les détails de la notification",exact:true}).click();
      await page.getByRole("dialog").getByRole("button",{name:"Retirer des favoris",exact:true}).click();
      await expect(page.locator("[data-notification-id]")).toHaveCount(0);
      await second.bringToFront();
      await expect.poll(()=>second.evaluate(()=>document.visibilityState)).toBe("visible");
      await expect(second.locator("[data-notification-id]")).toHaveCount(0,{timeout:20000});
      expect((await db.notification.findUniqueOrThrow({where:{id:olderUnread.id}})).favoriteAt).toBeNull();
    }finally{await second.close();}
    expect((await batch("read",[olderUnread.id])).status()).toBe(200);
    expect((await batch("archive",Array(31).fill(olderUnread.id))).status()).toBe(400);
    // Quiet hours use the account timezone and suppress only system alerts.
    const parts=new Intl.DateTimeFormat("en-GB",{timeZone:owner.timezone,hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(new Date());
    const localMinute=Number(parts.find(p=>p.type==="hour").value)*60+Number(parts.find(p=>p.type==="minute").value);
    const quietPath=base+"/api/account/notification-privacy";
    expect((await ctx.request.patch(quietPath,{headers,data:{enabled:true,start:60,end:60}})).status()).toBe(400);
    expect((await ctx.request.patch(quietPath,{headers:{origin:"https://foreign.invalid"},data:{enabled:false}})).status()).toBe(403);
    expect((await ctx.request.patch(quietPath,{headers,data:{enabled:true,start:(localMinute+1380)%1440,end:(localMinute+60)%1440}})).status()).toBe(200);
    expect((await batch("unread",[olderUnread.id])).status()).toBe(200);
    const muted=await ctx.request.get(base+"/api/notifications/foreground");
    expect(muted.status()).toBe(200);
    expect((await muted.json()).notifications).toEqual([]);
    expect((await db.notification.findUniqueOrThrow({where:{id:olderUnread.id}})).readAt).toBeNull();
    expect((await ctx.request.patch(quietPath,{headers,data:{enabled:false}})).status()).toBe(200);
    expect((await batch("read",[olderUnread.id])).status()).toBe(200);
    // Account invitations are independent of notification read status.
    await db.organizationMember.create({data:{organizationId:foreignOrg,userId:ownerId,status:"INVITED",role:"MEMBER"}});
    await page.getByRole("link",{name:"À traiter",exact:true}).click();
    await expect(page.locator("[data-notification-action-inbox]")).toBeVisible();
    await auditNotifications(page,"Action inbox");
    await page.screenshot({path:testInfo.outputPath("notification-action-inbox.png")});
    const invitation=page.locator('[data-action-kind="invitation"]').filter({hasText:token});
    await expect(invitation).toBeVisible();
    await invitation.getByRole("link",{name:token,exact:true}).click();
    await expect(page).toHaveURL(/enterprise-invitations\?organizationId=/);
    await expect(page.getByRole("dialog",{name:"Invitations reçues",exact:true}).getByRole("heading",{name:token,exact:true})).toBeVisible();
    await page.goto(location);
    await db.user.update({where:{id:ownerId},data:{locale:"en"}});
    await page.reload();
    await expect(page.locator("[data-notification-result-count]")).toHaveText("Results : 32");
    await expect(page.getByRole("link",{name:"Next page",exact:true})).toBeVisible();
  }finally{
    await ctx.close();
    if(ids.length)await db.notification.deleteMany({where:{id:{in:ids}}});
    if(foreignOrg)await db.organization.deleteMany({where:{id:foreignOrg}});
    if(ownerId&&quietLoaded)await db.userSessionPreference.updateMany({where:{userId:ownerId},data:originalQuiet??{notificationQuietStartMinute:null,notificationQuietEndMinute:null}});
    if(ownerId&&originalLocale)await db.user.update({where:{id:ownerId},data:{locale:originalLocale}});
    await db.$disconnect();
  }
});


test("Notifications 2.0: DTSC internal assigned records and exact authorized deep links",async({browser})=>{
  test.setTimeout(120000);
  const url=new URL(process.env.DATABASE_URL||"postgresql://invalid.invalid/invalid");
  if(process.env.CI!=="true"||!["localhost","127.0.0.1"].includes(url.hostname)||url.pathname!=="/dtsc_browser_acceptance"||!["localhost","127.0.0.1"].includes(new URL(base).hostname)||org!=="e2e-erp-professional-org")throw Error("Disposable CI fixture required");
  const db=new PrismaClient();const ctx=await browser.newContext({viewport:{width:390,height:844}});
  const id="dtsc-internal";let createdOrg=false,person,employee,member;
  const tasks=[],requests=[];
  try{
    const owner=await db.user.findUniqueOrThrow({where:{email:process.env.E2E_ADMIN_EMAIL}});
    if(!owner.email.endsWith("@example.test")||!process.env.E2E_ADMIN_PASSWORD)throw Error("Synthetic credentials required");
    const suffix=randomUUID().slice(0,8);
    person=await db.user.create({data:{email:"qa-notification-"+suffix+"@example.test",name:"QA internal user",passwordHash:owner.passwordHash,role:"CLIENT",status:"ACTIVE",locale:"fr"}});
    const existing=await db.organization.findUnique({where:{id}});
    if(!existing){await db.organization.create({data:{id,slug:id,name:"DTSC",status:"ACTIVE",organizationType:"DTSC_INTERNAL"}});createdOrg=true;}
    else {expect(existing.organizationType).toBe("DTSC_INTERNAL");expect(existing.status).toBe("ACTIVE");expect(existing.deletedAt).toBeNull();}
    employee=await db.hrcfoEmployee.create({data:{userId:person.id,fullName:person.name,department:"QA",jobTitle:"QA agent",status:"ACTIVE"}});
    member=await db.organizationMember.create({data:{organizationId:id,userId:person.id,role:"MEMBER",status:"ACTIVE",joinedAt:new Date()}});
    const assigned=await db.cooTask.create({data:{title:"QA task assigned "+suffix,assigneeEmployeeId:employee.id,priority:"HIGH",status:"TODO"}});tasks.push(assigned.id);
    const unrelated=await db.cooTask.create({data:{title:"QA hidden task "+suffix,status:"TODO"}});tasks.push(unrelated.id);
    const completed=await db.cooTask.create({data:{title:"QA completed task "+suffix,assigneeEmployeeId:employee.id,status:"COMPLETED",closedAt:new Date()}});tasks.push(completed.id);
    const requested=await db.collaboratorRequest.create({data:{title:"QA request assigned "+suffix,requesterEmployeeId:"qa-"+suffix,requesterName:"QA requester",targetEmployeeId:employee.id,targetName:person.name,targetUserId:person.id,message:"QA private request body "+suffix,status:"SUBMITTED"}});requests.push(requested.id);
    const login=await ctx.request.post(base+"/api/auth/sign-in",{headers:{origin:base,referer:base+"/auth/sign-in"},data:{email:person.email,password:process.env.E2E_ADMIN_PASSWORD,organizationId:"",next:"/notifications"}});
    expect(login.status()).toBe(200);
    const switched=await ctx.request.post(base+"/api/account/context",{headers,data:{organizationId:id}});
    expect(switched.status()).toBe(200);
    const page=await ctx.newPage();
    await page.goto(base+"/notifications?view=actions");
    const task=page.locator('[data-internal-action-kind="task"]');
    await expect(task).toHaveCount(1);
    await expect(task.getByText(assigned.title,{exact:true})).toBeVisible();
    await expect(page.getByText(unrelated.title,{exact:true})).toHaveCount(0);
    await expect(page.getByText(completed.title,{exact:true})).toHaveCount(0);
    await task.getByRole("link",{name:assigned.title,exact:true}).click();
    await expect(page.getByRole("dialog",{name:assigned.title,exact:true})).toBeVisible();
    await page.goto(base+"/notifications?view=actions&internalKind=request");
    const request=page.locator('[data-internal-action-kind="request"]');
    await expect(request).toHaveCount(1);
    await expect(request.getByText(requested.title,{exact:true})).toBeVisible();
    await expect(page.getByText(requested.message,{exact:true})).toHaveCount(0);
    await request.getByRole("link",{name:requested.title,exact:true}).click();
    await expect(page.getByRole("dialog",{name:requested.title,exact:true})).toBeVisible();
    await page.goto(base+"/activities?task="+unrelated.id);
    await expect(page.getByRole("dialog",{name:unrelated.title,exact:true})).toHaveCount(0);
    expect((await ctx.request.post(base+"/api/account/context",{headers,data:{organizationId:null}})).status()).toBe(200);
    await page.goto(base+"/notifications?view=actions");
    await expect(page.locator("[data-internal-action-kind]")).toHaveCount(0);
  }finally{
    await ctx.close();
    if(requests.length)await db.collaboratorRequest.deleteMany({where:{id:{in:requests}}});
    if(tasks.length)await db.cooTask.deleteMany({where:{id:{in:tasks}}});
    if(employee)await db.hrcfoEmployee.deleteMany({where:{id:employee.id}});
    if(member)await db.organizationMember.deleteMany({where:{id:member.id}});
    if(person)await db.user.deleteMany({where:{id:person.id}});
    if(createdOrg)await db.organization.deleteMany({where:{id}});
    await db.$disconnect();
  }
});

async function auditNotifications(page,label,dialog=false){
  const builder=new AxeBuilder({page}).withTags(["wcag2a","wcag2aa","wcag21a","wcag21aa","wcag22aa"]);
  if(dialog)builder.include('[role="dialog"]');
  await settled(page);
  const result=await builder.analyze();
  expect(result.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>({target:n.target,failureSummary:n.failureSummary}))})),label).toEqual([]);
}

function exactLocalDay(at,timeZone){
  const parts=new Intl.DateTimeFormat("en-CA",{timeZone,year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(at);
  const field=type=>parts.find(p=>p.type===type).value;
  return field("year")+"-"+field("month")+"-"+field("day");
}

// #1359: status, category and period behind one button; the address keeps them.
async function verifyFilterPanel(page,location,day){
  const open=page.locator("[data-notification-filters]");
  const dialog=page.getByRole("dialog",{name:"Filtrer les notifications",exact:true});
  await open.click();
  await expect(dialog.getByRole("radio")).toHaveCount(27);
  await expect(dialog.getByRole("radio",{name:"Toutes",exact:true})).toBeChecked();
  await auditNotifications(page,"Filter panel",true);
  await dialog.getByLabel("Du",{exact:true}).fill("2026-12-02");
  await dialog.getByLabel("Au",{exact:true}).fill("2026-12-01");
  await dialog.getByRole("button",{name:"Appliquer",exact:true}).click();
  await expect(dialog.getByRole("alert")).toHaveText("Choisissez des dates valides et une période chronologique.");
  await dialog.getByLabel("Du",{exact:true}).fill(day);
  await dialog.getByLabel("Au",{exact:true}).fill(day);
  await dialog.getByRole("radio",{name:"Non lues",exact:true}).focus();
  await page.keyboard.press("Space");
  await dialog.getByRole("button",{name:"Appliquer",exact:true}).click();
  await expect(dialog).toHaveCount(0);
  await expect(page).toHaveURL(url=>url.searchParams.get("filter")==="unread"&&url.searchParams.get("from")===day&&url.searchParams.get("to")===day&&url.searchParams.get("q")===new URL(location).searchParams.get("q"));
  await expect(page.locator("[data-notification-id]")).toHaveCount(1);
  await expect(open).toHaveText(/Filtres.*1/);
  // An applied filter is visible and leaves in one tap. The others stay.
  await page.getByRole("link",{name:/^Retirer le filtre : /}).click();
  await expect(page).toHaveURL(url=>url.searchParams.get("filter")==="unread"&&!url.searchParams.has("from")&&url.searchParams.has("q"));
  await page.goto(location);
  await expect(page.locator("[data-notification-id]")).toHaveCount(30);
}

// #1372: on one run two rows were touched and none was selected. If it happens again, the log of the CI says what the page received.
async function recordPointer(page){
  await page.evaluate(()=>{
    if(window.selectionTrail)return;
    window.selectionTrail=[];
    const row=node=>node.closest?.("[data-notification-id]")?.dataset.notificationId?.slice(-6);
    for(const type of ["pointerdown","mousedown","mouseup","click","change","focusin","scroll","selectionchange","visibilitychange"])addEventListener(type,event=>{
      const node=event.target instanceof Element?event.target:document.documentElement;
      window.selectionTrail.push([Math.round(performance.now()),type,node.tagName.toLowerCase(),row(node)||node.textContent?.slice(0,24),node.checked,event.clientX&&[Math.round(event.clientX),Math.round(event.clientY)],getSelection().type,event.defaultPrevented]);
    },true);
    new MutationObserver(records=>window.selectionTrail.push([Math.round(performance.now()),"dom",records.length,document.querySelector("[data-notification-selection] [role=status]")?.textContent])).observe(document.body,{childList:true,subtree:true,characterData:true});
  });
}
async function expectSelected(page,status,text){
  try{await expect(status).toHaveText(text);}
  catch(error){console.log("#1372 selection trail",JSON.stringify(await page.evaluate(()=>window.selectionTrail)));throw error;}
}

// TEMPORARY (#1372): looks for the failure many times. Removed before the review.
async function searchSelectionFailure(page,location){
  let failures=0;const rounds=150;
  for(let round=0;round<rounds;round++){
    await page.goto(location);
    const ids=await page.locator("[data-notification-id]").evaluateAll(items=>items.slice(0,2).map(item=>item.dataset.notificationId));
    const start=page.getByRole("button",{name:"Sélectionner",exact:true});
    await recordPointer(page);await start.click();
    const bar=page.locator("[data-notification-selection]");
    await bar.getByRole("checkbox",{name:"Sélectionner cette page",exact:true}).check();
    await expect(bar.getByRole("status")).toHaveText("30 sélectionnées");
    await page.keyboard.press("Escape");await expect(bar).toHaveCount(0);await start.click();
    for(const id of ids)await page.locator(`[data-notification-id="${id}"] [data-notification-title]`).click();
    await page.waitForTimeout(60);
    const text=await bar.getByRole("status").innerText();
    if(text!=="2 sélectionnées"){failures++;if(failures<6)console.log("#1372 round",round,text,JSON.stringify(await page.evaluate(()=>window.selectionTrail)).slice(-6000));}
  }
  console.log("#1372 search:",failures,"failures in",rounds,"rounds");
}

// #1359: checkboxes on request, for the chosen rows only; the bar stays under the header.
async function verifySelection(page,db,location){
  await page.goto(location);
  const rows=page.locator("[data-notification-id]");
  const ids=await rows.evaluateAll(items=>items.slice(0,2).map(item=>item.dataset.notificationId));
  const start=page.getByRole("button",{name:"Sélectionner",exact:true});
  await recordPointer(page);
  await start.click();
  const bar=page.locator("[data-notification-selection]");
  const all=bar.getByRole("checkbox",{name:"Sélectionner cette page",exact:true});
  await expect(all).toBeFocused();
  await expect(bar.getByRole("button",{name:"Archiver",exact:true})).toBeDisabled();
  await expect(rows.getByRole("checkbox")).toHaveCount(30);
  await all.check();
  await expect(bar.getByRole("status")).toHaveText("30 sélectionnées");
  await page.keyboard.press("Escape");
  await expect(bar).toHaveCount(0);
  await expect(start).toBeFocused();
  await start.click();
  // The whole row chooses: it opens nothing while selecting.
  for(const id of ids)await page.locator(`[data-notification-id="${id}"] [data-notification-title]`).click();
  await expectSelected(page,bar.getByRole("status"),"2 sélectionnées");
  await auditNotifications(page,"Selection");
  await rows.nth(12).scrollIntoViewIfNeeded();
  const [head,actions]=await Promise.all([page.locator("[data-mobile-top-nav]").boundingBox(),bar.boundingBox()]);
  expect(Math.abs(actions.y-(head.y+head.height)),"the bar follows the header").toBeLessThanOrEqual(2);
  await bar.getByRole("button",{name:"Autres actions",exact:true}).click();
  await page.getByRole("menuitem",{name:"Marquer non lu",exact:true}).click();
  await expect(bar).toHaveCount(0);
  expect(await db.notification.count({where:{id:{in:ids},readAt:null}})).toBe(2);
  await expect(page.getByRole("link",{name:"Non lues · 2",exact:true})).toBeVisible();
  await page.getByRole("button",{name:"Autres actions",exact:true}).last().click();
  await page.getByRole("menuitem",{name:"Marquer cette page comme lue",exact:true}).click();
  await expect(page.getByRole("link",{name:"Non lues · 0",exact:true})).toBeVisible();
  expect(await db.notification.count({where:{id:{in:ids},readAt:null}})).toBe(0);
}

async function verifyNotificationZoom(owner,location,testInfo){
  const work=await mkdtemp(join(tmpdir(),"dtsc-notifications-zoom-"));
  let context;
  try{
    const extension=join(work,"extension");await mkdir(extension);
    await writeFile(join(extension,"manifest.json"),JSON.stringify({manifest_version:3,name:"Disposable notification zoom test",version:"1.0.0",permissions:["tabs"],background:{service_worker:"worker.js"}}));
    await writeFile(join(extension,"worker.js"),"chrome.runtime.onInstalled.addListener(() => {});");
    context=await chromium.launchPersistentContext(join(work,"browser"),{channel:"chromium",headless:true,viewport:null,args:["--window-size=1440,1000","--disable-extensions-except="+extension,"--load-extension="+extension]});
    await context.addCookies(await owner.cookies(base));
    const page=context.pages()[0]||await context.newPage();await page.goto(location);
    await expect(page.locator("[data-notification-feed]")).toBeVisible();
    const worker=context.serviceWorkers()[0]||await context.waitForEvent("serviceworker",{timeout:15000});
    const width=await page.evaluate(()=>innerWidth);
    const actual=await worker.evaluate(async url=>{const tabs=await chrome.tabs.query({url:url+"*"});const tab=tabs.find(t=>t.active)||tabs[0];if(tab?.id===undefined)throw Error("Missing test tab");await chrome.tabs.setZoomSettings(tab.id,{mode:"automatic",scope:"per-tab"});await chrome.tabs.setZoom(tab.id,2);return chrome.tabs.getZoom(tab.id);},base+"/notifications");
    expect(actual).toBe(2);
    await expect.poll(()=>page.evaluate(()=>innerWidth)).toBeLessThanOrEqual(Math.ceil(width*0.55));
    await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(2);
    await page.screenshot({path:testInfo.outputPath("notifications-native-zoom-200.png")});
  }finally{await context?.close();await rm(work,{recursive:true,force:true});}
}


test("Notifications 2.0: canonical ERP work, deadline and private meeting approval scope",async({browser})=>{
  test.setTimeout(120000);
  const url=new URL(process.env.DATABASE_URL||"postgresql://invalid.invalid/invalid");
  if(process.env.CI!=="true"||!["localhost","127.0.0.1"].includes(url.hostname)||url.pathname!=="/dtsc_browser_acceptance"||!["localhost","127.0.0.1"].includes(new URL(base).hostname)||org!=="e2e-erp-professional-org")throw Error("Disposable CI fixture required");
  const db=new PrismaClient();const ctx=await browser.newContext({viewport:{width:390,height:844}});
  const modules=[],tasks=[],meetings=[],approvals=[],notifications=[];
  let owner;
  try{
    owner=await db.user.findUniqueOrThrow({where:{email:process.env.E2E_ADMIN_EMAIL}});
    const other=await db.user.findUniqueOrThrow({where:{email:process.env.E2E_USER_EMAIL}});
    if(!owner.email.endsWith("@example.test")||!process.env.E2E_ADMIN_PASSWORD)throw Error("Synthetic credentials required");
    await db.user.update({where:{id:owner.id},data:{locale:"fr"}});
    for(const moduleCode of ["TASKS_OPERATIONS","VALIDATIONS","MEETINGS"]){
      const old=await db.enterpriseModule.findUnique({where:{organizationId_moduleCode:{organizationId:org,moduleCode}}});
      modules.push({moduleCode,old});
      await db.enterpriseModule.upsert({where:{organizationId_moduleCode:{organizationId:org,moduleCode}},update:{isEnabled:true,requiresPlanLevel:"BUSINESS"},create:{organizationId:org,moduleCode,labelFr:moduleCode,labelEn:moduleCode,moduleCategory:"E2E",isEnabled:true,requiresPlanLevel:"BUSINESS",sortOrder:999}});
    }
    const suffix=randomUUID().slice(0,8);
    const task=async(title,assignedToUserId,dueAt,status="TODO")=>{
      const row=await db.enterpriseTask.create({data:{organizationId:org,title:title+" "+suffix,createdByUserId:other.id,assignedToUserId,dueAt,status}});
      tasks.push(row.id);return row;
    };
    const overdue=await task("QA overdue",owner.id,new Date(Date.now()-86400000));
    const soon=await task("QA upcoming",owner.id,new Date(Date.now()+3600000));
    const unrelated=await task("QA unrelated",other.id,new Date(Date.now()-86400000));
    const terminal=await task("QA completed",owner.id,new Date(Date.now()-86400000),"COMPLETED");
    const meeting=async(organizerUserId,linked,label=linked?" hidden":" visible")=>{
      const row=await db.enterpriseMeeting.create({data:{organizationId:org,title:"QA private meeting "+suffix+label,organizerUserId,startAt:new Date(Date.now()+3600000),endAt:new Date(Date.now()+7200000),...(linked?{collaborationGroupId:"qa-group-"+suffix}:{})}});
      meetings.push(row.id);return row;
    };
    const visibleMeeting=await meeting(owner.id,false);
    const hiddenMeeting=await meeting(other.id,true);
    const approval=async(targetEntityId,requestedByUserId=other.id)=>{
      const row=await db.enterpriseApproval.create({data:{organizationId:org,targetEntityType:"EnterpriseMeeting",targetEntityId,requestedByUserId,approverUserId:owner.id,status:"PENDING"}});
      approvals.push(row.id);return row;
    };
    const visible=await approval(visibleMeeting.id);
    const hidden=await approval(hiddenMeeting.id);
    // Each source may have only one pending validation. Test independence
    // with a distinct source, not a duplicate pending assignment.
    const selfMeeting=await meeting(owner.id,false," self");
    const self=await approval(selfMeeting.id,owner.id);
    // Orphan specialized assignments must never appear as actionable work.
    const orphan=await db.enterpriseApproval.create({data:{organizationId:org,targetEntityType:"EnterpriseCashSession",targetEntityId:"missing-cash-"+suffix,requestedByUserId:other.id,approverUserId:owner.id,status:"PENDING"}});
    approvals.push(orphan.id);
    const event=await db.notification.create({data:{organizationId:org,userId:owner.id,type:"ENTERPRISE_TASK",title:"QA task event "+suffix,body:"Synthetic",targetUrl:"/enterprise-modules/TASKS_OPERATIONS?task="+overdue.id}});notifications.push(event.id);
    const login=await ctx.request.post(base+"/api/auth/sign-in",{headers:{origin:base,referer:base+"/auth/sign-in"},data:{email:owner.email,password:process.env.E2E_ADMIN_PASSWORD,organizationId:org,next:"/notifications"}});
    expect(login.status()).toBe(200);
    const page=await ctx.newPage();
    await page.goto(base+"/notifications?view=actions&action=task&deadline=overdue");
    await expect(page.getByText(overdue.title,{exact:true})).toBeVisible();
    for(const row of [soon,unrelated,terminal])await expect(page.getByText(row.title,{exact:true})).toHaveCount(0);
    await page.goto(base+"/notifications?view=actions&action=task&deadline=soon");
    await expect(page.getByText(soon.title,{exact:true})).toBeVisible();
    await expect(page.getByText(overdue.title,{exact:true})).toHaveCount(0);
    // #1359: a deadline keeps the kind of work, and the event reads in French.
    await page.getByRole("button",{name:"Échéance : Dans les prochaines 24 h",exact:true}).click();
    await page.getByRole("menuitem",{name:"En retard",exact:true}).click();
    await expect(page).toHaveURL(url=>url.searchParams.get("action")==="task"&&url.searchParams.get("deadline")==="overdue");
    await expect(page.getByRole("link",{name:overdue.title,exact:true})).toBeVisible();
    await page.goto(base+"/notifications?q="+encodeURIComponent(event.title));
    await expect(page.locator(`[data-notification-id="${event.id}"] [data-notification-type]`)).toHaveText("Tâche");
    expect((await ctx.request.patch(base+"/api/notifications/"+event.id+"/read",{headers})).status()).toBe(200);
    expect((await db.enterpriseTask.findUniqueOrThrow({where:{id:overdue.id}})).status).toBe("TODO");
    await page.goto(base+"/notifications?view=actions&action=approval");
    const target=id=>page.locator('a[href="/enterprise-modules/VALIDATIONS?approval='+id+'"]');
    await expect(target(visible.id)).toBeVisible();
    await expect(target(hidden.id)).toHaveCount(0);
    await expect(target(self.id)).toHaveCount(0);
    await expect(target(orphan.id)).toHaveCount(0);
    await expect(page.getByText(visibleMeeting.title,{exact:true})).toHaveCount(0);
    await expect(page.getByText(hiddenMeeting.title,{exact:true})).toHaveCount(0);
    await db.enterpriseModule.update({where:{organizationId_moduleCode:{organizationId:org,moduleCode:"MEETINGS"}},data:{isEnabled:false}});
    await page.reload();
    await expect(target(visible.id)).toHaveCount(0);
    expect((await db.enterpriseApproval.findUniqueOrThrow({where:{id:visible.id}})).status).toBe("PENDING");
  }finally{
    await ctx.close();
    if(notifications.length)await db.notification.deleteMany({where:{id:{in:notifications}}});
    if(approvals.length)await db.enterpriseApproval.deleteMany({where:{id:{in:approvals}}});
    if(meetings.length)await db.enterpriseMeeting.deleteMany({where:{id:{in:meetings}}});
    if(tasks.length)await db.enterpriseTask.deleteMany({where:{id:{in:tasks}}});
    for(const {moduleCode,old} of modules){
      if(old)await db.enterpriseModule.updateMany({where:{id:old.id},data:{isEnabled:old.isEnabled,requiresPlanLevel:old.requiresPlanLevel}});
      else await db.enterpriseModule.deleteMany({where:{organizationId:org,moduleCode}});
    }
    if(owner)await db.user.update({where:{id:owner.id},data:{locale:owner.locale}});
    await db.$disconnect();
  }
});
