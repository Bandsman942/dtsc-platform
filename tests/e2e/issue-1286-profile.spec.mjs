import { chromium } from "@playwright/test";
import { expect, test, prepareContext, exchangesDone } from "./support/test.mjs";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { PrismaClient } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { settled } from "./support/settled.mjs";
const base = process.env.E2E_BASE_URL || "http://127.0.0.1:3000";
const org = process.env.E2E_ORGANIZATION_ID;
const headers = { origin: base, referer: base + "/profile" };
test("Profil 2.0: isolated identity, owner edit, opt-in sharing, blocking and mobile widths", async ({browser}, testInfo) => {
  test.setTimeout(180000);
  const dbUrl = new URL(process.env.DATABASE_URL || "postgresql://invalid.invalid/invalid");
  if (process.env.CI !== "true" || !["localhost","127.0.0.1"].includes(dbUrl.hostname) || dbUrl.pathname !== "/dtsc_browser_acceptance" || !["localhost","127.0.0.1"].includes(new URL(base).hostname) || org !== "e2e-erp-professional-org") throw Error("Disposable CI fixture required");
  const db = new PrismaClient();
  const owner = await browser.newContext({viewport:{width:390,height:844}});
  const peer = await browser.newContext();
  const outsider = await browser.newContext();
  const ids = [];
  let requestId, blockId, ownerId, original, secondOrg, invitedOrg, internalCreated, internalMemberId, internalEmployeeId, internalPositionId, internalDepartmentId;
  const postIds = [];
  const switchContext = async (ctx, organizationId) => {
    await exchangesDone(ctx);
    const response = await ctx.request.post(base + "/api/account/context", {headers,data:{organizationId}});
    expect(response.status()).toBe(200);
    expect((await response.json()).context.activeOrganizationId || null).toBe(organizationId);
  };
  const login = async (ctx,email,password,organizationId="") => {
    if(!email?.endsWith("@example.test") || !password) throw Error("Synthetic credentials required");
    const r=await ctx.request.post(base+"/api/auth/sign-in",{headers:{origin:base,referer:base+"/auth/sign-in"},data:{email,password,organizationId,next:"/profile"}});
    expect(r.status()).toBe(200);expect((await r.json()).ok).toBe(true);
  };
  try {
    const fixture = await db.user.findUniqueOrThrow({where:{email:process.env.E2E_ADMIN_EMAIL}});
    ownerId=fixture.id;
    original={profileHandle:fixture.profileHandle,name:fixture.name,companyName:fixture.companyName,phone:fixture.phone,jobTitle:fixture.jobTitle,bio:fixture.bio,location:fixture.location,website:fixture.website,publicProfileConsent:fixture.publicProfileConsent,profileSharedFields:fixture.profileSharedFields,locale:fixture.locale};
    const synthetic = randomUUID().slice(0,8);
    const b=await db.user.create({data:{email:"profile-peer-"+synthetic+"@example.test",name:"QA Profile peer",passwordHash:fixture.passwordHash,role:"CLIENT",status:"ACTIVE"}});ids.push(b.id);
    const c=await db.user.create({data:{email:"profile-outsider-"+synthetic+"@example.test",name:"QA Profile outsider",passwordHash:fixture.passwordHash,role:"CLIENT",status:"ACTIVE"}});ids.push(c.id);
    secondOrg = "qa-profile-org-" + synthetic;
    await db.organization.create({data:{id:secondOrg,name:"QA second workspace "+synthetic,slug:secondOrg,status:"ACTIVE",organizationType:"CLIENT",sectorCode:"COMMERCE_RETAIL",createdByDtscUserId:fixture.id}});
    invitedOrg = "qa-profile-invitation-" + synthetic;
    const invitedName = "QA profile invitation " + synthetic;
    await db.organization.create({data:{id:invitedOrg,name:invitedName,slug:invitedOrg,status:"ACTIVE",organizationType:"CLIENT",createdByDtscUserId:fixture.id}});
    await db.organizationMember.create({data:{organizationId:invitedOrg,userId:fixture.id,role:"MEMBER",status:"INVITED"}});
    const invitationCount = await db.organizationMember.count({where:{userId:fixture.id,status:"INVITED",removedAt:null,organization:{status:"ACTIVE",deletedAt:null,organizationType:"CLIENT"}}});
    const plan = await db.organizationSubscription.findFirstOrThrow({where:{organizationId:org,status:"ACTIVE"},select:{planId:true}});
    await db.organizationSubscription.create({data:{organizationId:secondOrg,planId:plan.planId,status:"ACTIVE",startedAt:new Date(),expiresAt:new Date(Date.now()+86400000)}});
    await db.organizationMember.create({data:{organizationId:secondOrg,userId:fixture.id,role:"OWNER",status:"ACTIVE",joinedAt:new Date()}});
    const retailPosition=await db.enterprisePosition.create({data:{organizationId:secondOrg,positionCode:"QA-"+synthetic,labelFr:"QA Caissier "+synthetic,labelEn:"QA Cashier "+synthetic,isActive:true}});
    await db.organizationMember.create({data:{organizationId:secondOrg,userId:c.id,role:"MEMBER",status:"ACTIVE",positionId:retailPosition.id,positionCode:retailPosition.positionCode,joinedAt:new Date()}});
    const retailNames={own:"QA assigned shop "+synthetic,other:"QA unassigned shop "+synthetic,inactive:"QA inactive assignment "+synthetic,archived:"QA archived shop "+synthetic};
    for(const [key,name] of Object.entries(retailNames)){
      const site=await db.enterpriseSite.create({data:{organizationId:secondOrg,code:"QA-"+key+"-"+synthetic,name,siteType:"SHOP",createdByUserId:fixture.id,...(key==="archived"?{archivedAt:new Date()}: {})}});
      if(key!=="other") await db.enterpriseRetailSiteAssignment.create({data:{organizationId:secondOrg,userId:c.id,siteId:site.id,roleCode:"CASHIER",isActive:key!=="inactive",createdByUserId:fixture.id}});
    }
    const labels = {a:"QA scope A "+synthetic,b:"QA scope B "+synthetic,personal:"QA personal "+synthetic,private:"QA owner only "+synthetic,draft:"QA unpublished "+synthetic};
    for (const [key,organizationId,scope,status] of [["a",org,"ORGANIZATION_ONLY","PUBLISHED"],["b",secondOrg,"ORGANIZATION_ONLY","PUBLISHED"],["personal",null,"COMMUNITY","PUBLISHED"],["private",null,"GLOBAL_PRIVATE","PUBLISHED"],["draft",org,"ORGANIZATION_ONLY","DRAFT"]]) {
      const post=await db.announcement.create({data:{authorId:fixture.id,organizationId,scope,title:labels[key],content:"<p>QA synthetic profile content</p>",status,moderationStatus:status==="DRAFT"?"DRAFT":"PUBLISHED",publishedAt:status==="PUBLISHED"?new Date():null}});
      postIds.push(post.id);
    }
    await login(owner,fixture.email,process.env.E2E_ADMIN_PASSWORD,org);
    await login(peer,b.email,process.env.E2E_ADMIN_PASSWORD);
    await login(outsider,c.email,process.env.E2E_ADMIN_PASSWORD);
    const page=await owner.newPage();
    await page.goto(base+"/profile?tab=posts");
    const assertPosts = async (visible, hidden) => {
      for (const title of visible) await expect(page.getByText(title,{exact:true})).toBeVisible();
      for (const title of hidden) await expect(page.getByText(title,{exact:true})).toHaveCount(0);
    };
    await assertPosts([labels.a],[labels.b,labels.personal,labels.private,labels.draft]);
    await switchContext(owner,secondOrg);
    await page.goto(base+"/profile?tab=posts");
    await assertPosts([labels.b],[labels.a,labels.personal,labels.private,labels.draft]);
    await switchContext(owner,null);
    await page.goto(base+"/profile?tab=posts");
    await assertPosts([labels.personal,labels.private],[labels.a,labels.b,labels.draft]);
    await switchContext(owner,org);
    await page.goto(base+"/profile");
    await expect(page.locator("[data-profile-identity]")).toBeVisible();
    const invitationLink = page.locator("[data-profile-invitations]");
    await expect(invitationLink).toHaveAttribute("href","/enterprise-invitations");
    await expect(invitationLink).toContainText("(" + invitationCount.toLocaleString(fixture.locale) + ")");
    await invitationLink.click();
    await expect(page).toHaveURL(/\/enterprise-invitations(?:\?|$)/);
    // ModuleSection is collapsed by default: open the actual accessible control.
    const receivedInvitations=page.getByRole("region",{name:"Invitations reçues",exact:true});
    const invitationDisclosure=receivedInvitations.getByRole("button",{name:/^Invitations reçues/});
    await expect(invitationDisclosure).toHaveAttribute("aria-expanded","false");
    await invitationDisclosure.click();
    // ModuleSection changes its accessible role from region to full-screen
    // dialog on opening, at every viewport. Scope actions to the actual card.
    const invitationDialog=page.getByRole("dialog",{name:"Invitations reçues",exact:true});
    await expect(invitationDialog).toBeVisible();
    const invitationCard=invitationDialog.getByRole("article").filter({has:page.getByRole("heading",{name:invitedName,exact:true})});
    await expect(invitationCard.getByRole("heading",{name:invitedName,exact:true})).toBeVisible();
    await expect(invitationCard.getByRole("button",{name:"Accepter",exact:true})).toBeEnabled();
    await expect(invitationCard.getByRole("button",{name:"Refuser",exact:true})).toBeEnabled();
    await invitationDialog.getByRole("button",{name:"Retour au module",exact:true}).click();
    await expect(invitationDialog).toHaveCount(0);
    await expect(invitationDisclosure).toHaveAttribute("aria-expanded","false");
    await page.goto(base+"/profile?tab=career");
    await expect(page.locator("[data-profile-invitations]")).toHaveAttribute("href","/enterprise-invitations");
    await expect(page.getByText(invitedName,{exact:true})).toHaveCount(0);
    await page.goto(base+"/profile");
    for(const width of [320,360,375,390,414,768,1024,1440]){
      await page.setViewportSize({width,height:900});
      await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(2);
    }
    await page.setViewportSize({width:390,height:844});
    await page.screenshot({path:testInfo.outputPath("profile-mobile.png")});
    for (const scheme of ["light","dark"]) {
      await page.evaluate(value => localStorage.setItem("theme",value),scheme);
      await page.reload();
      await expect(page.locator("html")).toHaveClass(new RegExp("\\b"+scheme+"\\b"));
      await expect(page.locator("[data-profile-identity]")).toBeVisible();
      await settled(page);
      const audit=await new AxeBuilder({page}).withTags(["wcag2a","wcag2aa","wcag21a","wcag21aa","wcag22aa"]).analyze();
      expect(audit.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>({target:n.target,failureSummary:n.failureSummary}))})), "Profile WCAG "+scheme).toEqual([]);
      await page.screenshot({path:testInfo.outputPath("profile-"+scheme+"-390.png")});
    }
    await page.setViewportSize({width:1440,height:1000});
    await page.screenshot({path:testInfo.outputPath("profile-desktop-dark.png")});
    await page.setViewportSize({width:720,height:500});
    await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(2);
    await page.setViewportSize({width:390,height:844});
    await page.getByRole("button",{name:/Modifier le profil|Edit profile/}).first().click();
    const editor=page.getByRole("dialog",{name:/Modifier le profil|Edit profile/});
    await expect(editor).toBeVisible();
    const editorAudit=await new AxeBuilder({page}).include('[role="dialog"]').withTags(["wcag2a","wcag2aa","wcag21a","wcag21aa","wcag22aa"]).analyze();
    expect(editorAudit.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>({target:n.target,failureSummary:n.failureSummary}))})), "Profile editor WCAG").toEqual([]);
    const png=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAwAAAAICAIAAABChommAAAAFUlEQVR4nGMUTdvNQAgwEVQx7BUBAG3VAUZzMl6vAAAAAElFTkSuQmCC","base64");
    await editor.locator("input[type=file]").setInputFiles({name:"qa.png",mimeType:"image/png",buffer:png});
    const crop=editor.locator("[data-profile-image-crop]");
    await expect(crop).toBeVisible();
    await expect(crop.getByRole("button",{name:/Appliquer le cadrage|Apply crop/})).toBeEnabled();
    await crop.getByRole("slider").first().fill("2");
    await expect(crop.getByRole("slider").first()).toHaveValue("2");
    await crop.getByRole("button",{name:/Appliquer le cadrage|Apply crop/}).click();
    await expect(editor.getByRole("button",{name:/Envoyer la photo|Upload photo/})).toBeEnabled();
    await page.keyboard.press("Escape");
    await expect(editor).not.toBeVisible();
    expect((await owner.request.post(base+"/api/account/profile",{headers,multipart:{cover:{name:"fake.png",mimeType:"image/png",buffer:Buffer.from("not an image")}}})).status()).toBe(400);
    expect((await outsider.request.get(base+"/api/users/"+fixture.id+"/avatar?kind=cover")).status()).toBe(404);
    expect((await outsider.request.get(base+"/api/users/"+fixture.id+"/avatar?kind=shared-avatar")).status()).toBe(404);
    for(const suffix of ["?kind=unknown","?kind=cover","?kind=shared-avatar",""]){
      const denied=await outsider.request.get(base+"/api/users/"+fixture.id+"/avatar"+suffix);
      expect(denied.status()).toBe(404);
      expect(denied.headers()["cache-control"]).toContain("no-store");
      expect(denied.headers()["vary"].toLowerCase()).toContain("cookie");
      expect(denied.headers()["x-content-type-options"]).toBe("nosniff");
    }
    expect((await owner.request.post(base+"/api/account/profile",{headers:{origin:"https://foreign.invalid"},multipart:{cover:{name:"qa.png",mimeType:"image/png",buffer:png}}})).status()).toBe(403);
    // Isolated CI does not use a production storage credential. A valid image
    // must fail closed without replacing existing media or recording success.
    if(process.env.SUPABASE_STORAGE_URL || process.env.SUPABASE_STORAGE_SERVICE_ROLE_KEY) throw Error("Profile failure-path acceptance requires unconfigured storage");
    const mediaSelect={avatarUrl:true,avatarStoragePath:true,profileCoverStoragePath:true};
    const beforeMedia=await db.user.findUniqueOrThrow({where:{id:fixture.id},select:mediaSelect});
    const auditWhere={userId:fixture.id,action:{in:["ACCOUNT_AVATAR_UPDATED","ACCOUNT_COVER_UPDATED"]}};
    const beforeAudit=await db.auditLog.count({where:auditWhere});
    for(const [endpoint,field] of [["avatar","avatar"],["profile","cover"]]){
      const result=await owner.request.post(base+"/api/account/"+endpoint,{headers,multipart:{[field]:{name:"qa.png",mimeType:"image/png",buffer:png}}});
      expect(result.status()).toBe(503);
    }
    expect(await db.user.findUniqueOrThrow({where:{id:fixture.id},select:mediaSelect})).toEqual(beforeMedia);
    expect(await db.auditLog.count({where:auditWhere})).toBe(beforeAudit);
    const handle="qa_"+synthetic;
    const patch={profileHandle:handle.toUpperCase(),name:fixture.name,bio:"QA profile biography "+synthetic,phone:"QA private "+synthetic,companyName:fixture.companyName||"",jobTitle:fixture.jobTitle||"",location:fixture.location||"",website:"",publicProfileConsent:false,profileSharedFields:[]};
    expect((await owner.request.patch(base+"/api/account/profile",{headers:{origin:"https://foreign.invalid"},data:patch})).status()).toBe(403);
    expect((await owner.request.patch(base+"/api/account/profile",{headers,data:{...patch,profileSharedFields:["phone"]}})).status()).toBe(400);
    expect((await owner.request.patch(base+"/api/account/profile",{headers,data:patch})).status()).toBe(200);
    expect((await db.user.findUniqueOrThrow({where:{id:fixture.id},select:{profileHandle:true}})).profileHandle).toBe(handle);
    for (const bad of ["admin","dtsc_official","bad-name","ab","équipe"]) expect((await owner.request.patch(base+"/api/account/profile",{headers,data:{...patch,profileHandle:bad}})).status()).toBe(400);
    const collision=await peer.request.patch(base+"/api/account/profile",{headers,data:{name:b.name,publicProfileConsent:false,profileHandle:handle.toUpperCase()}});
    expect(collision.status()).toBe(409);expect((await collision.json()).error).toBe("HANDLE_TAKEN");
    await page.goto(base+"/profile");
    await expect(page.locator("[data-profile-handle]")).toHaveText("@"+handle);
    const accepted=await db.collaborationContactRequest.create({data:{requesterId:b.id,targetUserId:fixture.id,status:"ACCEPTED",respondedAt:new Date()}});requestId=accepted.id;
    const target=base+"/profile?profileId="+encodeURIComponent(fixture.id);
    // Root loading.tsx streams the shell before asynchronous notFound().
    // A transport 200 is acceptable ONLY for an actual streamed 404, never
    // for a rendered profile. Check the browser and the entire HTML/RSC body.
    const assertProfileDenied = async (ctx) => {
      const response = await ctx.request.get(target, { maxRedirects: 0 });
      expect([404,200]).toContain(response.status());
      const body = await response.text();
      if (response.status() === 200) {
        expect(body).toContain("NEXT_HTTP_ERROR_FALLBACK;404");
      }
      expect(body).not.toContain(patch.bio);
      expect(body).not.toContain(patch.phone);
      expect(body).not.toContain("@"+handle);
      for (const label of Object.values(labels)) expect(body).not.toContain(label);
      const deniedPage = await ctx.newPage();
      try {
        await deniedPage.goto(target);
        await expect(deniedPage.getByRole("heading",{name:"Page introuvable"})).toBeVisible();
        await expect(deniedPage.locator("[data-profile-shared]")).toHaveCount(0);
        await expect(deniedPage.getByText(patch.bio,{exact:true})).toHaveCount(0);
        await expect(deniedPage.getByText(patch.phone,{exact:true})).toHaveCount(0);
      } finally { await deniedPage.close(); }
    };
    await assertProfileDenied(peer);
    expect((await owner.request.patch(base+"/api/account/profile",{headers,data:{...patch,profileSharedFields:["name","bio"]}})).status()).toBe(200);
    const shared=await peer.newPage();await shared.goto(target);
    await expect(shared.locator("[data-profile-shared]")).toBeVisible();
    await expect(shared.getByText(patch.bio,{exact:true})).toBeVisible();
    await expect(shared.getByText(patch.phone,{exact:true})).toHaveCount(0);
    await expect(shared.locator("[data-profile-handle]")).toHaveCount(0);
    expect((await owner.request.patch(base+"/api/account/profile",{headers,data:{...patch,profileSharedFields:["name","bio","handle"]}})).status()).toBe(200);
    await shared.reload();
    await expect(shared.locator("[data-profile-handle]")).toHaveText("@"+handle);
    await assertProfileDenied(outsider);
    await switchContext(outsider,secondOrg);
    const sameCompany=await outsider.newPage();
    await sameCompany.goto(base+"/profile?tab=about");
    await expect(sameCompany.locator("[data-profile-identity]")).toBeVisible();
    await expect(sameCompany.locator("[data-profile-identity]").getByText(/QA Caissier|QA Cashier/)).toBeVisible();
    await expect(sameCompany.getByText(retailNames.own,{exact:true})).toBeVisible();
    for(const name of [retailNames.other,retailNames.inactive,retailNames.archived]) await expect(sameCompany.getByText(name,{exact:true})).toHaveCount(0);
    await switchContext(outsider,null);
    await sameCompany.goto(base+"/profile?tab=about");
    await expect(sameCompany.locator("[data-profile-identity]")).toBeVisible();
    for(const name of Object.values(retailNames)) await expect(sameCompany.getByText(name,{exact:true})).toHaveCount(0);
    await expect(sameCompany.getByText(/QA Caissier|QA Cashier/)).toHaveCount(0);
    await switchContext(outsider,secondOrg);
    await sameCompany.goto(target);
    await expect(sameCompany.getByText(patch.bio,{exact:true})).toBeVisible();
    await expect(sameCompany.getByText(patch.phone,{exact:true})).toHaveCount(0);
    await owner.request.patch(base+"/api/account/profile",{headers,data:{...patch,profileSharedFields:["name","bio","posts"]}}).then(r=>expect(r.status()).toBe(200));
    await sameCompany.reload();
    await expect(sameCompany.getByText(labels.b,{exact:true})).toBeVisible();
    for(const label of [labels.a,labels.personal,labels.private,labels.draft]) await expect(sameCompany.getByText(label,{exact:true})).toHaveCount(0);
    await shared.reload();
    await expect(shared.getByText(labels.personal,{exact:true})).toBeVisible();
    for(const label of [labels.a,labels.b,labels.private,labels.draft]) await expect(shared.getByText(label,{exact:true})).toHaveCount(0);
    await db.organizationMember.update({where:{organizationId_userId:{organizationId:secondOrg,userId:c.id}},data:{status:"REMOVED",removedAt:new Date()}});
    await sameCompany.goto(target);
    await expect(sameCompany.locator("[data-profile-shared]")).toHaveCount(0);
    const block=await db.collaborationUserBlock.create({data:{blockerId:fixture.id,blockedId:b.id}});blockId=block.id;
    await assertProfileDenied(peer);
    await db.collaborationUserBlock.delete({where:{id:blockId}});blockId=undefined;
    expect((await owner.request.patch(base+"/api/account/profile",{headers,data:{...patch,profileSharedFields:[]}})).status()).toBe(200);
    await assertProfileDenied(peer);
    expect((await owner.request.patch(base+"/api/account/profile",{headers,data:{...patch,profileHandle:""}})).status()).toBe(200);
    expect((await db.user.findUniqueOrThrow({where:{id:fixture.id},select:{profileHandle:true}})).profileHandle).toBeNull();
    await page.goto(base+"/profile?tab=activity");
    await expect(page.getByRole("heading",{name:/Mon activité privée|My private activity/})).toBeVisible();
    await page.goto(base+"/profile?tab=contacts");
    await expect(page.locator("[data-profile-identity]")).toBeVisible();
    await page.goto(base+"/profile?tab=posts");
    await expect(page.getByRole("heading",{name:/Mes publications|My posts/})).toBeVisible();
    // Qualify the actual internal membership and official HR position without
    // treating the global user role or self-declared job title as authority.
    const internalId="dtsc-internal";
    const existingInternal=await db.organization.findUnique({where:{id:internalId}});
    if(!existingInternal){
      await db.organization.create({data:{id:internalId,name:"DTSC",slug:internalId,status:"ACTIVE",organizationType:"DTSC_INTERNAL"}});
      internalCreated=true;
    } else {
      expect(existingInternal.organizationType).toBe("DTSC_INTERNAL");
      expect(existingInternal.status).toBe("ACTIVE");
      expect(existingInternal.deletedAt).toBeNull();
    }
    const officialTitle="QA official internal position "+synthetic;
    const officialDepartment="QA official department "+synthetic;
    const privateHrNote="QA confidential HR note "+synthetic;
    const internalDepartment=await db.department.create({data:{name:officialDepartment,status:"ACTIVE"}});internalDepartmentId=internalDepartment.id;
    const internalPosition=await db.dtscPosition.create({data:{title:officialTitle,code:"QA_PROFILE_"+synthetic,departmentId:internalDepartmentId,status:"ACTIVE"}});internalPositionId=internalPosition.id;
    const internalEmployee=await db.hrcfoEmployee.create({data:{userId:b.id,fullName:b.name,department:officialDepartment,departmentId:internalDepartmentId,jobTitle:"QA legacy title "+synthetic,positionId:internalPositionId,positionCode:internalPosition.code,status:"ACTIVE",notes:privateHrNote}});internalEmployeeId=internalEmployee.id;
    const internalMember=await db.organizationMember.create({data:{organizationId:internalId,userId:b.id,role:"MEMBER",status:"ACTIVE",joinedAt:new Date()}});internalMemberId=internalMember.id;
    await switchContext(peer,internalId);
    await shared.goto(base+"/profile?tab=about");
    await expect(shared.locator("[data-profile-identity]").getByText(officialTitle,{exact:true})).toBeVisible();
    await expect(shared.getByText(officialDepartment,{exact:true})).toBeVisible();
    await expect(shared.getByText(privateHrNote,{exact:true})).toHaveCount(0);
    await expect(shared.getByText("QA legacy title "+synthetic,{exact:true})).toHaveCount(0);
    await switchContext(peer,null);
    await shared.goto(base+"/profile?tab=about");
    await expect(shared.locator("[data-profile-identity]")).toBeVisible();
    await expect(shared.getByText(officialTitle,{exact:true})).toHaveCount(0);
    await expect(shared.getByText(officialDepartment,{exact:true})).toHaveCount(0);
    // Account locale is read from the current user, independent of the session label.
    for (const [locale,heading,label] of [["en","My profile","Company invitations"],["fr","Mon profil","Invitations entreprise"]]) {
      await db.user.update({where:{id:fixture.id},data:{locale}});
      await page.goto(base+"/profile");
      await expect(page.getByRole("heading",{name:heading,exact:true})).toBeVisible();
      await expect(page.locator("[data-profile-invitations]")).toContainText(label);
    }
    await verifyBrowserZoom(owner,testInfo);
  } finally {
    await Promise.all([owner.close(),peer.close(),outsider.close()]);
    if(internalEmployeeId) await db.hrcfoEmployee.deleteMany({where:{id:internalEmployeeId}});
    if(internalPositionId) await db.dtscPosition.deleteMany({where:{id:internalPositionId}});
    if(internalDepartmentId) await db.department.deleteMany({where:{id:internalDepartmentId}});
    if(internalMemberId) await db.organizationMember.deleteMany({where:{id:internalMemberId}});
    if(internalCreated) await db.organization.deleteMany({where:{id:"dtsc-internal"}});
    if(blockId) await db.collaborationUserBlock.deleteMany({where:{id:blockId}});
    if(requestId) await db.collaborationContactRequest.deleteMany({where:{id:requestId}});
    if(ownerId && original) await db.user.update({where:{id:ownerId},data:original});
    if(postIds.length) await db.announcement.deleteMany({where:{id:{in:postIds}}});
    if(secondOrg) {
      await db.enterpriseRetailSiteAssignment.deleteMany({where:{organizationId:secondOrg}});
      await db.enterpriseSite.deleteMany({where:{organizationId:secondOrg}});
      await db.organization.deleteMany({where:{id:secondOrg}});
    }
    if(invitedOrg) await db.organization.deleteMany({where:{id:invitedOrg}});
    await db.user.deleteMany({where:{id:{in:ids}}});
    await db.$disconnect();
  }
});

// Real Chromium page zoom through the browser extension API (not CSS zoom or
// a smaller synthetic viewport). No extension or persistent profile ships.
async function verifyBrowserZoom(owner,testInfo) {
  const work=await mkdtemp(join(tmpdir(),"dtsc-profile-zoom-"));
  let context;
  try {
    const extension=join(work,"extension");await mkdir(extension);
    await writeFile(join(extension,"manifest.json"),JSON.stringify({manifest_version:3,name:"Disposable profile zoom test",version:"1.0.0",permissions:["tabs"],background:{service_worker:"worker.js"}}));
    await writeFile(join(extension,"worker.js"),"chrome.runtime.onInstalled.addListener(() => {});");
    context=prepareContext(await chromium.launchPersistentContext(join(work,"browser"),{channel:"chromium",headless:true,viewport:null,args:["--window-size=1440,1000","--disable-extensions-except="+extension,"--load-extension="+extension]}));
    await context.addCookies(await owner.cookies(base));
    const zoomPage=context.pages()[0] || await context.newPage();
    await zoomPage.goto(base+"/profile");
    await expect(zoomPage.locator("[data-profile-identity]")).toBeVisible();
    const worker=context.serviceWorkers()[0] || await context.waitForEvent("serviceworker",{timeout:15000});
    const originalWidth=await zoomPage.evaluate(()=>innerWidth);
    const actual=await worker.evaluate(async url=>{const tabs=await chrome.tabs.query({url:url+"*"});const tab=tabs.find(t=>t.active)||tabs[0];if(tab?.id===undefined)throw Error("Missing test tab");await chrome.tabs.setZoomSettings(tab.id,{mode:"automatic",scope:"per-tab"});await chrome.tabs.setZoom(tab.id,2);return chrome.tabs.getZoom(tab.id);},base+"/profile");
    expect(actual).toBe(2);
    await expect.poll(()=>zoomPage.evaluate(()=>innerWidth)).toBeLessThanOrEqual(Math.ceil(originalWidth*0.55));
    await expect.poll(()=>zoomPage.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(2);
    const button=zoomPage.getByRole("button",{name:/Modifier le profil|Edit profile/}).first();
    await button.focus();await expect(button).toBeFocused();await zoomPage.keyboard.press("Enter");
    await expect(zoomPage.getByRole("dialog",{name:/Modifier le profil|Edit profile/})).toBeVisible();
    await zoomPage.screenshot({path:testInfo.outputPath("profile-native-zoom-200.png")});
    await zoomPage.keyboard.press("Escape");
    await expect(zoomPage.getByRole("dialog",{name:/Modifier le profil|Edit profile/})).not.toBeVisible();
  } finally { await context?.close();await rm(work,{recursive:true,force:true}); }
}
