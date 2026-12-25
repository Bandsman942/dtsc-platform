import { chromium } from "@playwright/test";
import { expect, test, prepareContext } from "./support/test.mjs";
import {mkdtemp,mkdir,writeFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {PrismaClient} from "@prisma/client";
import {createHash,randomUUID,randomBytes,pbkdf2Sync} from "node:crypto";
import AxeBuilder from "@axe-core/playwright";

test("Calendar 2.0: authenticated shared scope, private isolation, series replay and responsive period navigation",async({browser},testInfo)=>{
  test.setTimeout(240000);
  const base=process.env.E2E_BASE_URL||"";
  const database=new URL(process.env.DATABASE_URL||"postgresql://invalid/invalid");
  const org=process.env.E2E_ORGANIZATION_ID;
  if(process.env.CI!=="true"||!["localhost","127.0.0.1"].includes(database.hostname)||database.pathname!=="/dtsc_browser_acceptance"||!["localhost","127.0.0.1"].includes(new URL(base).hostname)||org!=="e2e-erp-professional-org")throw Error("Isolated synthetic acceptance required");
  const db=new PrismaClient(), owner=await browser.newContext({viewport:{width:390,height:844}}), member=await browser.newContext();
  const marker="QA1294-"+randomUUID();
  const headers={origin:base,referer:base+"/calendar"};
  let temporaryMemberId, priorMember, originalLocale, originalZone, adminId;
  const reminderIds=[];
  const projectIds=[];
  let priorProjectModule, projectModuleId;
  try{
    const admin=await db.user.findUniqueOrThrow({where:{email:process.env.E2E_ADMIN_EMAIL}});
    const other=await db.user.findUniqueOrThrow({where:{email:process.env.E2E_USER_EMAIL}});
    if(!admin.email.endsWith("@example.test")||!other.email.endsWith("@example.test"))throw Error("Synthetic accounts required");
    adminId=admin.id;originalLocale=admin.locale;originalZone=admin.timezone;
    await db.user.update({where:{id:admin.id},data:{locale:"fr",timezone:"Africa/Kinshasa"}});
    const adminMembership=await db.organizationMember.findUniqueOrThrow({where:{organizationId_userId:{organizationId:org,userId:admin.id}}});
    priorMember=await db.organizationMember.findUnique({where:{organizationId_userId:{organizationId:org,userId:other.id}}});
    const ordinary=await db.organizationMember.upsert({where:{organizationId_userId:{organizationId:org,userId:other.id}},update:{role:"MEMBER",status:"ACTIVE",removedAt:null},create:{organizationId:org,userId:other.id,role:"MEMBER",status:"ACTIVE",joinedAt:new Date()}});
    temporaryMemberId=ordinary.id;
    for(const [ctx,email,password] of [[owner,admin.email,process.env.E2E_ADMIN_PASSWORD],[member,other.email,process.env.E2E_USER_PASSWORD]]){
      const response=await ctx.request.post(base+"/api/auth/sign-in",{headers,data:{email,password,organizationId:org,next:"/calendar"}});
      expect(response.status(),await response.text()).toBe(200);
    }
    const tomorrow=new Date(Date.now()+48*3600000);tomorrow.setUTCHours(9,0,0,0);
    const end=new Date(tomorrow.getTime()+3600000);
    const common={organizationId:org,createdBy:admin.id,ownerCollaboratorId:adminMembership.id,sourceModule:"CALENDAR",eventType:"Autre",startDateTime:tomorrow,endDateTime:end,status:"Planifié"};
    const publicEvent=await db.internalCalendarEvent.create({data:{...common,title:marker+" public",visibility:"Public interne"}});
    const privateEvent=await db.internalCalendarEvent.create({data:{...common,title:marker+" private",visibility:"Privé"}});
    const invitedEvent=await db.internalCalendarEvent.create({data:{...common,title:marker+" pending",visibility:"Participants",participants:{create:{collaboratorId:ordinary.id,participantStatus:"Actif",responseStatus:"En attente"}}}});
    // A historical conflict on a visible event must not reveal a private event or reason.
    await db.internalCalendarConflict.create({data:{eventId:publicEvent.id,collaboratorId:adminMembership.id,conflictType:"Chevauchement événement",conflictWithEventId:privateEvent.id,severity:"Avertissement",message:marker+" secret legacy title"}});
    const publicDetail=await member.request.get(base+"/api/calendar/events/"+publicEvent.id);
    expect(publicDetail.status()).toBe(200);
    const detail=(await publicDetail.json()).event;
    expect(detail.conflicts).toHaveLength(1);
    expect(JSON.stringify(detail.conflicts)).not.toContain(marker);
    expect(JSON.stringify(detail.conflicts)).not.toContain(privateEvent.id);
    const overlap=await member.request.post(base+"/api/calendar",{headers,data:{title:marker+" overlap check",eventType:"Autre",startDateTime:tomorrow.toISOString(),endDateTime:end.toISOString(),participantIds:[adminMembership.id],allowConflicts:false}});
    expect(overlap.status(),await overlap.text()).toBe(409);
    const warning=(await overlap.json()).conflicts;
    expect(warning.some(conflict=>conflict.conflictType==="Chevauchement événement")).toBe(true);
    expect(JSON.stringify(warning)).not.toContain(marker);
    expect(JSON.stringify(warning)).not.toContain(privateEvent.id);
    const from=new Date(tomorrow);from.setUTCHours(0,0,0,0);
    const to=new Date(from.getTime()+3*86400000);
    const query=new URLSearchParams({projection:"events",scope:"shared",start:from.toISOString(),end:to.toISOString(),q:marker});
    const list=async(ctx,scope="shared")=>{query.set("scope",scope);const res=await ctx.request.get(base+"/api/calendar?"+query);expect(res.status(),await res.text()).toBe(200);expect(res.headers()["cache-control"]).toContain("no-store");return (await res.json()).events.map(e=>e.id);};
    expect(await list(member)).toEqual([publicEvent.id]);
    expect(await list(member,"team")).not.toContain(privateEvent.id);
    expect(await list(owner)).not.toContain(privateEvent.id);
    expect((await member.request.get(base+"/api/calendar/events/"+privateEvent.id)).status()).toBe(404);
    await db.internalCalendarEventParticipant.updateMany({where:{eventId:invitedEvent.id,collaboratorId:ordinary.id},data:{responseStatus:"Accepté"}});
    expect(await list(member)).toEqual(expect.arrayContaining([publicEvent.id,invitedEvent.id]));
    expect((await member.request.get(base+"/api/calendar?projection=own-schedule&scope=team&collaboratorId="+adminMembership.id)).status()).toBe(403);
    expect((await owner.request.get(base+"/api/calendar?projection=events&start=invalid&end="+to.toISOString())).status()).toBe(400);
    for(const ctx of [owner,member])expect((await ctx.request.get(base+"/api/calendar?projection=team-schedule&collaboratorId="+adminMembership.id+"&start="+from.toISOString().slice(0,10)+"&end="+to.toISOString().slice(0,10))).status()).toBe(403);
    // Canonical project deadline, not a writable calendar copy. The project
    // module is independent (STARTER, no registry dependencies).
    priorProjectModule=await db.enterpriseModule.findUnique({where:{organizationId_moduleCode:{organizationId:org,moduleCode:"PROJECTS_SERVICES"}}});
    const projectModule=await db.enterpriseModule.upsert({
      where:{organizationId_moduleCode:{organizationId:org,moduleCode:"PROJECTS_SERVICES"}},
      update:{isEnabled:true,requiresPlanLevel:"STARTER"},
      create:{organizationId:org,moduleCode:"PROJECTS_SERVICES",labelFr:"Projets & services",labelEn:"Projects & services",moduleCategory:"E2E",isEnabled:true,isCore:false,requiresPlanLevel:"STARTER",sortOrder:900},
    });
    projectModuleId=projectModule.id;
    const projectDate=new Date(from.getTime()+86400000);
    for(const [suffix,status,archivedAt] of [["active","ACTIVE",null],["closed","CLOSED",null],["archived","ACTIVE",new Date()]]){
      const project=await db.enterpriseProject.create({data:{organizationId:org,reference:marker+"-"+suffix,name:marker+" "+suffix,status,archivedAt,targetEndDate:projectDate,ownerUserId:admin.id,createdByUserId:admin.id}});
      projectIds.push(project.id);
    }
    const unifiedPath=(scope,projection="erp")=>base+"/api/calendar/unified?"+new URLSearchParams({scope,projection,from:from.toISOString(),to:to.toISOString()});
    const projectEvents=async(ctx,scope)=>{
      const response=await ctx.request.get(unifiedPath(scope));
      expect(response.status(),await response.text()).toBe(200);
      expect(response.headers()["cache-control"]).toContain("no-store");
      return (await response.json()).events.filter(item=>item.sourceType==="EnterpriseProject"&&projectIds.includes(item.sourceId));
    };
    for(const scope of ["mine","team"]){
      const events=await projectEvents(owner,scope);
      expect(events).toHaveLength(1);
      expect(events[0]).toMatchObject({sourceType:"EnterpriseProject",sourceId:projectIds[0],organizationId:org,allDay:true,civilDate:projectDate.toISOString().slice(0,10),startsAt:projectDate.toISOString(),endsAt:projectDate.toISOString(),timezone:"UTC",deepLink:"/enterprise-modules/PROJECTS_SERVICES?project="+projectIds[0],canEdit:false,canDelete:false});
    }
    expect(await projectEvents(member,"mine")).toEqual([]);
    expect(await projectEvents(owner,"shared")).toEqual([]);
    expect(await db.enterpriseProject.count({where:{organizationId:org,id:{in:projectIds}}})).toBe(3);
    expect(await db.internalCalendarEvent.count({where:{organizationId:org,sourceEntityType:"EnterpriseProject",sourceEntityId:{in:projectIds}}})).toBe(0);
    const seriesStart=new Date(tomorrow.getTime()+10*86400000);
    const payload={requestId:randomUUID(),title:marker+" series",startDateTime:seriesStart.toISOString(),endDateTime:new Date(seriesStart.getTime()+3600000).toISOString(),recurrence:{frequency:"WEEKLY",interval:1,count:2},allowConflicts:true};
    const created=await owner.request.post(base+"/api/calendar?calendarOperation=series",{headers,data:payload});expect(created.status(),await created.text()).toBe(201);
    const first=(await created.json()).event;
    const replay=await owner.request.post(base+"/api/calendar?calendarOperation=series",{headers,data:payload});expect(replay.status(),await replay.text()).toBe(200);expect((await replay.json()).event.id).toBe(first.id);
    expect(await db.internalCalendarEvent.count({where:{organizationId:org,recurrenceSeriesId:first.recurrenceSeriesId}})).toBe(2);
    expect((await member.request.patch(base+"/api/calendar/events/"+first.id+"?calendarOperation=reminder",{headers,data:{minutes:0}})).status()).toBe(404);
    // Exercise real scheduling and queue reconciliation, not a mocked API.
    const reminderType="CALENDAR_OWNER_START_1294";
    const reminderScope=entityId=>({organizationId:org,entityType:"InternalCalendarEvent",entityId,reminderType});
    const reminder=entityId=>base+"/api/calendar/events/"+entityId+"?calendarOperation=reminder";
    const setting=await owner.request.patch(reminder(first.id),{headers,data:{minutes:30}});
    expect(setting.status(),await setting.text()).toBe(200);
    let scheduled=await db.enterpriseWorkReminder.findMany({where:{...reminderScope(first.id),status:"SCHEDULED"}});
    expect(scheduled).toHaveLength(1);
    expect(scheduled[0].remindAt.getTime()).toBe(new Date(first.startDateTime).getTime()-30*60000);
    expect((await owner.request.patch(reminder(first.id),{headers,data:{minutes:60}})).status()).toBe(200);
    expect(await db.enterpriseWorkReminder.count({where:{...reminderScope(first.id),status:"CANCELLED"}})).toBe(1);
    expect(await db.enterpriseWorkReminder.count({where:{...reminderScope(first.id),status:"SCHEDULED"}})).toBe(1);
    expect((await owner.request.patch(reminder(first.id),{headers,data:{minutes:0}})).status()).toBe(200);
    expect(await db.enterpriseWorkReminder.count({where:{...reminderScope(first.id),status:"SCHEDULED"}})).toBe(0);

    const worker=base+"/api/internal/workflows/process?calendarReminders=1";
    expect((await owner.request.get(worker)).status()).toBe(401);
    expect((await owner.request.get(worker,{headers:{authorization:"Bearer invalid-qa-secret"}})).status()).toBe(401);
    const workerHeaders={authorization:"Bearer "+process.env.E2E_CRON_SECRET};
    expect((await owner.request.post(worker,{headers:workerHeaders})).status()).toBe(403);
    // Make two due rows on the disposable clock without waiting 15 minutes.
    // Both match the durable queue format, but the second is stale by cancellation.
    const upcoming=new Date(Date.now()+10*60000);
    for(const cancelled of [false,true]){
      const event=await db.internalCalendarEvent.create({data:{...common,title:marker+(cancelled?" cancelled reminder":" private reminder"),description:marker+" secret",visibility:"Privé",startDateTime:upcoming,endDateTime:new Date(upcoming.getTime()+3600000),reminderMinutes:15,...(cancelled?{status:"Annulé",deletedAt:new Date()}: {})}});
      const idempotencyKey=JSON.stringify([reminderType,org,event.id,admin.id,upcoming.toISOString(),15]);
      const id="wf_"+createHash("sha256").update(idempotencyKey).digest("hex").slice(0,48);
      reminderIds.push(id);
      const row=await db.enterpriseWorkReminder.create({data:{...reminderScope(event.id),userId:admin.id,idempotencyKey,remindAt:new Date(upcoming.getTime()-15*60000),status:"SCHEDULED"}});
      expect(row.status).toBe("SCHEDULED");
    }
    const dispatch=()=>owner.request.get(worker,{headers:workerHeaders});
    const responses=await Promise.all([dispatch(),dispatch()]);
    for(const response of responses)expect(response.status(),await response.text()).toBe(200);
    const notice=await db.notification.findUniqueOrThrow({where:{id:reminderIds[0]}});
    expect(notice.userId).toBe(admin.id);
    expect(notice.organizationId).toBe(org);
    expect(notice.title).toBe("Rappel calendrier");
    expect(notice.body).not.toContain(marker);
    expect(await db.notification.count({where:{id:reminderIds[0]}})).toBe(1);
    expect(await db.notification.count({where:{id:reminderIds[1]}})).toBe(0);
    expect(await db.enterpriseDomainEvent.count({where:{idempotencyKey:"platform:web-push:"+reminderIds[0]}})).toBe(1);
    expect(await db.enterpriseWorkReminder.count({where:{organizationId:org,reminderType,status:"SENT",entityId:notice.targetUrl.split("=")[1]}})).toBe(1);
    const repeat=await dispatch();expect(repeat.status()).toBe(200);
    expect(await db.notification.count({where:{id:{in:reminderIds}}})).toBe(1);

    const page=await owner.newPage();
    await page.goto(base+"/calendar?event="+first.id);
    const calendar=page.locator("[data-calendar-period]");
    await expect(calendar).toBeVisible();
    // The event detail is an h2; the same occurrence may also be listed as an h3 in the unified agenda.
    await expect(page.getByRole("heading",{level:2,name:payload.title,exact:true})).toBeVisible();
    for(const label of ["Jour","Semaine","Mois","Année","Agenda"]){
      await calendar.getByRole("button",{name:label,exact:true}).click();
      await expect(calendar.getByRole("button",{name:label,exact:true})).toHaveAttribute("aria-pressed","true");
    }
    await page.getByRole("button",{name:"Agenda partagé",exact:true}).click();
    await expect(calendar).toContainText("Les événements privés et les projections ERP sont exclus");
    for(const width of [320,360,375,390,414,768,1024,1440]){
      await page.setViewportSize({width,height:844});
      expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),"page width "+width).toBe(true);
    }
    await page.setViewportSize({width:390,height:844});
    await calendar.getByRole("button",{name:"Jour",exact:true}).click();
    await expect(calendar.getByRole("button",{name:"Jour",exact:true})).toHaveAttribute("aria-pressed","true");
    const audit=await new AxeBuilder({page}).include("[data-calendar-period]").withTags(["wcag2a","wcag2aa","wcag21a","wcag21aa"]).analyze();
    expect(audit.violations.map(v=>({id:v.id,impact:v.impact,targets:v.nodes.map(n=>n.target)}))).toEqual([]);
    await testInfo.attach("calendar-shared-mobile",{body:await page.screenshot(),contentType:"image/png"});
    // Exercise actual hydrated theme and translation rather than just dictionary keys.
    const auditPeriod=async(theme,english,width)=>{
      await page.setViewportSize({width,height:844});
      await page.evaluate(value=>localStorage.setItem("theme",value),theme);
      await page.goto(base+"/calendar?event="+encodeURIComponent(first.id));
      await expect(page.locator("html")).toHaveClass(new RegExp("\\b"+theme+"\\b"));
      await expect(calendar).toBeVisible();
      await expect(page.getByRole("heading",{level:2,name:payload.title,exact:true})).toBeVisible();
      const labels=english?["Day","Week","Month","Year","Agenda"]:["Jour","Semaine","Mois","Année","Agenda"];
      for(const label of labels){
        const control=calendar.getByRole("button",{name:label,exact:true});
        await control.focus();
        await expect(control).toBeFocused();
        await control.press("Enter");
        await expect(control).toHaveAttribute("aria-pressed","true");
        await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(2);
      }
      await calendar.getByRole("button",{name:labels[0],exact:true}).click();
      const previous=calendar.getByRole("button",{name:english?"Previous period":"Période précédente",exact:true});
      const next=calendar.getByRole("button",{name:english?"Next period":"Période suivante",exact:true});
      // Native date input has no stable textbox role across engines; locate by label.
      const anchor=calendar.getByLabel(english?"Specific date":"Date précise",{exact:true});
      const old=await anchor.inputValue();
      await previous.click();
      await expect(anchor).not.toHaveValue(old);
      await next.click();
      await expect(anchor).toHaveValue(old);
      const result=await new AxeBuilder({page}).include("[data-calendar-period]").withTags(["wcag2a","wcag2aa","wcag21a","wcag21aa"]).analyze();
      expect(result.violations.map(v=>({id:v.id,impact:v.impact,targets:v.nodes.map(n=>n.target)})),theme+" calendar").toEqual([]);
      await testInfo.attach("calendar-"+theme+"-"+(english?"en":"fr"),{body:await page.screenshot(),contentType:"image/png"});
    };
    await auditPeriod("light",false,390);
    const languageChange=await owner.request.patch(base+"/api/account/preferences?section=general",{headers:{origin:base,referer:base+"/settings"},data:{locale:"en"}});
    expect(languageChange.status(),await languageChange.text()).toBe(200);
    await auditPeriod("dark",true,1280);
    await verifyNativeCalendarZoom(owner,base,first.id,payload.title,testInfo);
  }finally{
    await db.enterpriseProject.deleteMany({where:{organizationId:org,id:{in:projectIds}}});
    if(projectModuleId){
      if(priorProjectModule)await db.enterpriseModule.update({where:{id:projectModuleId},data:{isEnabled:priorProjectModule.isEnabled,requiresPlanLevel:priorProjectModule.requiresPlanLevel}});
      else await db.enterpriseModule.delete({where:{id:projectModuleId}});
    }
    const fixtureEvents=await db.internalCalendarEvent.findMany({where:{organizationId:org,title:{startsWith:marker}},select:{id:true}});
    await db.enterpriseWorkReminder.deleteMany({where:{organizationId:org,entityType:"InternalCalendarEvent",entityId:{in:fixtureEvents.map(event=>event.id)}}});
    await db.enterpriseDomainEvent.deleteMany({where:{organizationId:org,idempotencyKey:{in:reminderIds.map(id=>"platform:web-push:"+id)}}});
    await db.notification.deleteMany({where:{organizationId:org,id:{in:reminderIds}}});
    await db.internalCalendarEvent.deleteMany({where:{organizationId:org,title:{startsWith:marker}}});
    if(temporaryMemberId){if(priorMember)await db.organizationMember.update({where:{id:temporaryMemberId},data:{role:priorMember.role,status:priorMember.status,removedAt:priorMember.removedAt}});else await db.organizationMember.delete({where:{id:temporaryMemberId}});}
    if(adminId)await db.user.update({where:{id:adminId},data:{locale:originalLocale,timezone:originalZone}});
    await owner.close();await member.close();await db.$disconnect();
  }
});

// Reuse the already qualified Chromium extension approach from Relations #1292.
// Native browser zoom is asserted independently of viewport/device emulation.
async function verifyNativeCalendarZoom(owner,base,eventId,title,testInfo){
  const work=await mkdtemp(join(tmpdir(),"dtsc-calendar-zoom-"));
  let context;
  try{
    const extension=join(work,"extension");
    await mkdir(extension);
    await writeFile(join(extension,"manifest.json"),JSON.stringify({manifest_version:3,name:"Disposable calendar zoom test",version:"1.0.0",permissions:["tabs"],background:{service_worker:"worker.js"}}));
    await writeFile(join(extension,"worker.js"),"chrome.runtime.onInstalled.addListener(() => {});");
    context=prepareContext(await chromium.launchPersistentContext(join(work,"browser"),{channel:"chromium",headless:true,viewport:null,args:["--window-size=1440,1000","--disable-extensions-except="+extension,"--load-extension="+extension]}));
    await context.addCookies(await owner.cookies(base));
    const page=context.pages()[0]||await context.newPage();
    await page.goto(base+"/calendar?event="+encodeURIComponent(eventId));
    const calendar=page.locator("[data-calendar-period]");
    await expect(calendar).toBeVisible();
    await expect(page.getByRole("heading",{level:2,name:title,exact:true})).toBeVisible();
    const worker=context.serviceWorkers()[0]||await context.waitForEvent("serviceworker",{timeout:15000});
    const width=await page.evaluate(()=>innerWidth);
    const actual=await worker.evaluate(async url=>{
      const tabs=await chrome.tabs.query({url:url+"*"});
      const tab=tabs.find(item=>item.active)||tabs[0];
      if(tab?.id===undefined)throw Error("Missing calendar tab");
      await chrome.tabs.setZoomSettings(tab.id,{mode:"automatic",scope:"per-tab"});
      await chrome.tabs.setZoom(tab.id,2);
      return chrome.tabs.getZoom(tab.id);
    },base+"/calendar");
    expect(actual).toBe(2);
    await expect.poll(()=>page.evaluate(()=>innerWidth)).toBeLessThanOrEqual(Math.ceil(width*0.55));
    for(const label of ["Day","Week","Month","Year","Agenda"]){
      await calendar.getByRole("button",{name:label,exact:true}).click();
      await expect(calendar.getByRole("button",{name:label,exact:true})).toHaveAttribute("aria-pressed","true");
      await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(2);
    }
    await expect(page.getByRole("heading",{level:2,name:title,exact:true})).toBeVisible();
    await testInfo.attach("calendar-native-zoom-200",{body:await page.screenshot(),contentType:"image/png"});
  }finally{
    try{await context?.close();}finally{await rm(work,{recursive:true,force:true});}
  }
}

// Positive DTSC internal path, separate from the client-organization fixture above.
test("Calendar 2.0: authorized internal availability comparison, effective intervals and privacy",async({browser})=>{
  test.setTimeout(120000);
  const base=process.env.E2E_BASE_URL||"";
  const database=new URL(process.env.DATABASE_URL||"postgresql://invalid/invalid");
  if(process.env.CI!=="true"||!["localhost","127.0.0.1"].includes(database.hostname)||database.pathname!=="/dtsc_browser_acceptance"||!["localhost","127.0.0.1"].includes(new URL(base).hostname)||process.env.E2E_ORGANIZATION_ID!=="e2e-erp-professional-org")throw Error("Isolated synthetic acceptance required");
  const db=new PrismaClient(), manager=await browser.newContext(), employee=await browser.newContext();
  const marker="QA1294-schedule-"+randomUUID();
  const org="dtsc-internal";
  const ids=[],employees=[],records=[];
  let createdOrg=false;
  const password=randomBytes(24).toString("base64url")+"!Aa1";
  const salt=randomBytes(16).toString("base64url");
  const passwordHash="pbkdf2:210000:"+salt+":"+pbkdf2Sync(password,salt,210000,32,"sha256").toString("base64url");
  try{
    const internal=await db.organization.findUnique({where:{id:org}});
    if(!internal){
      await db.organization.create({data:{id:org,name:"DTSC internal synthetic calendar",slug:org,organizationType:"DTSC_INTERNAL",status:"ACTIVE",timezone:"Africa/Kinshasa"}});
      createdOrg=true;
    }else{
      expect(internal.organizationType).toBe("DTSC_INTERNAL");
      expect(internal.status).toBe("ACTIVE");
      expect(internal.deletedAt).toBeNull();
    }
    // No mutation of global MFA policy, existing users, or existing HR records.
    for(const [role,timezone,ctx] of [["ADMIN","Africa/Kinshasa",manager],["SUPPORT","Africa/Lubumbashi",employee]]){
      const user=await db.user.create({data:{name:marker+" "+role,email:marker.toLowerCase()+"-"+role.toLowerCase()+"@example.test",passwordHash,role,status:"ACTIVE",locale:"fr",timezone}});
      ids.push(user.id);
      const hr=await db.hrcfoEmployee.create({data:{userId:user.id,fullName:user.name,email:user.email,department:"Synthetic calendar",jobTitle:"Collaborateur",status:"ACTIVE"}});
      employees.push(hr.id);
      await db.organizationMember.create({data:{organizationId:org,userId:user.id,role:"MEMBER",status:"ACTIVE",joinedAt:new Date()}});
      const login=await ctx.request.post(base+"/api/auth/sign-in",{headers:{origin:base,referer:base+"/calendar"},data:{email:user.email,password,organizationId:org,next:"/calendar"}});
      expect(login.status()).toBe(200);
      const response=await login.json();
      expect(Boolean(response.mfaRequired||response.mfaEnrollmentRequired)).toBe(false);
    }
    const day=new Date(Date.now()+7*86400000);day.setUTCHours(0,0,0,0);
    const date=day.toISOString().slice(0,10);
    const next=new Date(day.getTime()+86400000).toISOString().slice(0,10);
    for(const [index,id] of employees.entries()){
      const weekly=await db.collaboratorAvailability.create({data:{organizationId:org,collaboratorId:id,dayOfWeek:day.getUTCDay(),startTime:index===0?"08:00":"09:00",endTime:"17:00",availabilityStatus:"Disponible",recurrenceType:"Hebdomadaire",notes:marker+" weekly private"}});
      records.push(weekly.id);
    }
    const absence=await db.collaboratorAvailability.create({data:{organizationId:org,collaboratorId:employees[1],specificDate:day,startTime:"12:00",endTime:"14:00",availabilityStatus:"Absence personnelle",recurrenceType:"Aucune",notes:marker+" private reason"}});
    records.push(absence.id);
    const path=(projection,targets,start=date,end=next)=>{
      const params=new URLSearchParams({projection,start,end});
      for(const id of targets)params.append("collaboratorId",id);
      return base+"/api/calendar?"+params;
    };
    const response=await manager.request.get(path("team-schedule",employees));
    expect(response.status()).toBe(200);
    expect(response.headers()["cache-control"]).toContain("no-store");
    const result=await response.json();
    expect(result.schedules).toEqual([
      {collaboratorId:employees[0],timezone:"Africa/Kinshasa",partial:false,days:[{day:date,available:[{start:480,end:1020}],blocked:[]},{day:next,available:[],blocked:[]}]},
      {collaboratorId:employees[1],timezone:"Africa/Lubumbashi",partial:false,days:[{day:date,available:[{start:540,end:720},{start:840,end:1020}],blocked:[{start:720,end:840}]},{day:next,available:[],blocked:[]}]}
    ]);
    expect(JSON.stringify(result)).not.toContain(marker);
    expect(JSON.stringify(result)).not.toContain("Absence personnelle");
    for(const id of records)expect(JSON.stringify(result)).not.toContain(id);
    const own=await employee.request.get(path("own-schedule",[]));
    expect(own.status()).toBe(200);
    const {collaboratorId,...ownExpected}=result.schedules[1];
    expect(await own.json()).toEqual(ownExpected);
    expect((await employee.request.get(path("team-schedule",employees))).status()).toBe(403);
    expect((await manager.request.get(path("team-schedule",[employees[0],employees[0]]))).status()).toBe(400);
    expect((await manager.request.get(path("team-schedule",["unknown-"+randomUUID()]))).status()).toBe(404);
    expect((await manager.request.get(path("team-schedule",employees,date,new Date(day.getTime()+7*86400000).toISOString().slice(0,10)))).status()).toBe(400);
    // Prove the comparison remains read-only and source records unchanged.
    expect(await db.collaboratorAvailability.count({where:{id:{in:records},deletedAt:null}})).toBe(3);
    // The shared module refresh must replace stale server-backed lists without a page reload.
    const page=await employee.newPage();
    const calendarUrl=base+"/calendar";
    await page.goto(calendarUrl);
    const section=page.locator("#weekly-availability");
    const ownSchedule=page.locator("[data-module-workspace]").filter({has:section});
    await expect(ownSchedule).toHaveCount(1);
    await section.locator("button[data-workspace-section-header]").click();
    await expect(section.getByText(marker+" weekly private",{exact:true})).toBeVisible();
    await section.locator("[data-workspace-section-back]").click();
    await db.collaboratorAvailability.update({where:{id:records[1]},data:{notes:marker+" refreshed availability"}});
    const refreshed=page.waitForResponse(response=>response.request().headers().rsc==="1" && new URL(response.url()).pathname==="/calendar");
    await ownSchedule.locator("[data-workspace-refresh-action] button").click();
    expect((await refreshed).ok()).toBe(true);
    await expect(ownSchedule.locator("[data-workspace-refresh-action] button")).toBeEnabled();
    await expect(page).toHaveURL(calendarUrl);
    await section.locator("button[data-workspace-section-header]").click();
    await expect(section.getByText(marker+" refreshed availability",{exact:true})).toBeVisible();
    const contextMenu=section.locator('button[aria-haspopup="menu"]').first();
    await expect(contextMenu).toHaveCSS("border-top-width","0px");
    await page.evaluate(() => {
      window.__calendarMenuFocusTrace = [];
      document.addEventListener("focusin", ({target}) => {
        if (window.__calendarMenuFocusTrace.length >= 20) return;
        window.__calendarMenuFocusTrace.push([target.tagName, target.getAttribute("role"), target.getAttribute("aria-label"), target.hasAttribute("data-workspace-section-back")]);
      }, true);
    });
    await contextMenu.click();
    const popup=page.getByRole("menu").filter({has:page.getByRole("menuitem",{name:"Modifier",exact:true})});
    await expect(popup).toBeVisible();
    const editSlot=popup.getByRole("menuitem",{name:"Modifier",exact:true});
    try {
      await expect(editSlot).toBeFocused();
    } catch (error) {
      const focus = await editSlot.evaluate(item => {
        const active = document.activeElement;
        return {
          active: active && [active.tagName, active.getAttribute("role"), active.getAttribute("aria-label"), active.hasAttribute("data-workspace-section-back")],
          item: [item.tabIndex, item.disabled, getComputedStyle(item).visibility, item.closest("[inert]") !== null],
          withinSection: item.closest("[data-workspace-section-open]") !== null,
          events: window.__calendarMenuFocusTrace,
        };
      });
      console.error("Calendar menu focus diagnostics", JSON.stringify(focus));
      throw error;
    }
    await page.keyboard.press("ArrowDown");
    await expect(popup.getByRole("menuitem").nth(1)).toBeFocused();
    await page.keyboard.press("ArrowUp");
    await expect(editSlot).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(popup).toBeHidden();
    await expect(contextMenu).toBeFocused();
    await expect(section.getByText(marker+" weekly private",{exact:true})).toHaveCount(0);

  }finally{
    try{
      await db.collaboratorAvailability.deleteMany({where:{id:{in:records}}});
      await db.organizationMember.deleteMany({where:{organizationId:org,userId:{in:ids}}});
      await db.hrcfoEmployee.deleteMany({where:{id:{in:employees}}});
      await db.user.deleteMany({where:{id:{in:ids}}});
      if(createdOrg)await db.organization.delete({where:{id:org}});
    }finally{await manager.close();await employee.close();await db.$disconnect();}
  }
});
