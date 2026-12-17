import {expect,test} from "@playwright/test";
import {PrismaClient} from "@prisma/client";
import {randomUUID} from "node:crypto";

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
    const created=await owner.request.post(base+"/api/calendar/series",{headers,data:payload});expect(created.status(),await created.text()).toBe(201);
    const first=(await created.json()).event;
    const replay=await owner.request.post(base+"/api/calendar/series",{headers,data:payload});expect(replay.status(),await replay.text()).toBe(200);expect((await replay.json()).event.id).toBe(first.id);
    expect(await db.internalCalendarEvent.count({where:{organizationId:org,recurrenceSeriesId:first.recurrenceSeriesId}})).toBe(2);
    expect((await member.request.patch(base+"/api/calendar/events/"+first.id+"/reminder",{headers,data:{minutes:0}})).status()).toBe(404);
    const page=await owner.newPage();
    await page.goto(base+"/calendar?event="+first.id);
    const calendar=page.locator("[data-calendar-period]");
    await expect(calendar).toBeVisible();
    await expect(page.getByRole("heading",{name:payload.title,exact:true})).toBeVisible();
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
    await testInfo.attach("calendar-shared-mobile",{body:await page.screenshot(),contentType:"image/png"});
  }finally{
    await db.internalCalendarEvent.deleteMany({where:{organizationId:org,title:{startsWith:marker}}});
    if(temporaryMemberId){if(priorMember)await db.organizationMember.update({where:{id:temporaryMemberId},data:{role:priorMember.role,status:priorMember.status,removedAt:priorMember.removedAt}});else await db.organizationMember.delete({where:{id:temporaryMemberId}});}
    if(adminId)await db.user.update({where:{id:adminId},data:{locale:originalLocale,timezone:originalZone}});
    await owner.close();await member.close();await db.$disconnect();
  }
});
