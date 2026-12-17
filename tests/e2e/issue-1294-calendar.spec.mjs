import {expect,test} from "@playwright/test";
import {PrismaClient} from "@prisma/client";
import {createHash,randomUUID} from "node:crypto";
import AxeBuilder from "@axe-core/playwright";

test("Calendar 2.0: authenticated shared scope, private isolation, series replay and responsive period navigation",async({browser},testInfo)=>{
  test.setTimeout(180000);
  const base=process.env.E2E_BASE_URL||"";
  const database=new URL(process.env.DATABASE_URL||"postgresql://invalid/invalid");
  const org=process.env.E2E_ORGANIZATION_ID;
  if(process.env.CI!=="true"||!["localhost","127.0.0.1"].includes(database.hostname)||database.pathname!=="/dtsc_browser_acceptance"||!["localhost","127.0.0.1"].includes(new URL(base).hostname)||org!=="e2e-erp-professional-org")throw Error("Isolated synthetic acceptance required");
  const db=new PrismaClient(), owner=await browser.newContext({viewport:{width:390,height:844}}), member=await browser.newContext();
  const marker="QA1294-"+randomUUID();
  const headers={origin:base,referer:base+"/calendar"};
  let temporaryMemberId, priorMember, originalLocale, originalZone, adminId;
  const reminderIds=[];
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
    for(const width of [320,360,390,768,1024,1440]){
      await page.setViewportSize({width,height:844});
      expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),"page width "+width).toBe(true);
    }
    await page.setViewportSize({width:390,height:844});
    await calendar.getByRole("button",{name:"Jour",exact:true}).click();
    await expect(calendar.getByRole("button",{name:"Jour",exact:true})).toHaveAttribute("aria-pressed","true");
    const audit=await new AxeBuilder({page}).include("[data-calendar-period]").withTags(["wcag2a","wcag2aa","wcag21a","wcag21aa"]).analyze();
    expect(audit.violations.map(v=>({id:v.id,impact:v.impact,targets:v.nodes.map(n=>n.target)}))).toEqual([]);
    await testInfo.attach("calendar-shared-mobile",{body:await page.screenshot(),contentType:"image/png"});
  }finally{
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
