import { expect, test } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { randomUUID } from "node:crypto";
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
  let requestId, blockId, ownerId, original;
  const login = async (ctx,email,password,organizationId="") => {
    if(!email?.endsWith("@example.test") || !password) throw Error("Synthetic credentials required");
    const r=await ctx.request.post(base+"/api/auth/sign-in",{headers:{origin:base,referer:base+"/auth/sign-in"},data:{email,password,organizationId,next:"/profile"}});
    expect(r.status()).toBe(200);expect((await r.json()).ok).toBe(true);
  };
  try {
    const fixture = await db.user.findUniqueOrThrow({where:{email:process.env.E2E_ADMIN_EMAIL}});
    ownerId=fixture.id;
    original={name:fixture.name,companyName:fixture.companyName,phone:fixture.phone,jobTitle:fixture.jobTitle,bio:fixture.bio,location:fixture.location,website:fixture.website,publicProfileConsent:fixture.publicProfileConsent,profileSharedFields:fixture.profileSharedFields,locale:fixture.locale};
    const synthetic = randomUUID().slice(0,8);
    const b=await db.user.create({data:{email:"profile-peer-"+synthetic+"@example.test",name:"QA Profile peer",passwordHash:fixture.passwordHash,role:"CLIENT",status:"ACTIVE"}});ids.push(b.id);
    const c=await db.user.create({data:{email:"profile-outsider-"+synthetic+"@example.test",name:"QA Profile outsider",passwordHash:fixture.passwordHash,role:"CLIENT",status:"ACTIVE"}});ids.push(c.id);
    await login(owner,fixture.email,process.env.E2E_ADMIN_PASSWORD,org);
    await login(peer,b.email,process.env.E2E_ADMIN_PASSWORD);
    await login(outsider,c.email,process.env.E2E_ADMIN_PASSWORD);
    const page=await owner.newPage();
    await page.goto(base+"/profile");
    await expect(page.locator("[data-profile-identity]")).toBeVisible();
    for(const width of [320,360,375,390,414,768,1024,1440]){
      await page.setViewportSize({width,height:900});
      await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(2);
    }
    await page.setViewportSize({width:390,height:844});
    await page.screenshot({path:testInfo.outputPath("profile-mobile.png")});
    const patch={name:fixture.name,bio:"QA profile biography "+synthetic,phone:"QA private "+synthetic,companyName:fixture.companyName||"",jobTitle:fixture.jobTitle||"",location:fixture.location||"",website:"",publicProfileConsent:false,profileSharedFields:[]};
    expect((await owner.request.patch(base+"/api/account/profile",{headers:{origin:"https://foreign.invalid"},data:patch})).status()).toBe(403);
    expect((await owner.request.patch(base+"/api/account/profile",{headers,data:{...patch,profileSharedFields:["phone"]}})).status()).toBe(400);
    expect((await owner.request.patch(base+"/api/account/profile",{headers,data:patch})).status()).toBe(200);
    const accepted=await db.collaborationContactRequest.create({data:{requesterId:b.id,targetUserId:fixture.id,status:"ACCEPTED",respondedAt:new Date()}});requestId=accepted.id;
    const target=base+"/profile?profileId="+encodeURIComponent(fixture.id);
    expect((await peer.request.get(target)).status()).toBe(404);
    expect((await owner.request.patch(base+"/api/account/profile",{headers,data:{...patch,profileSharedFields:["name","bio"]}})).status()).toBe(200);
    const shared=await peer.newPage();await shared.goto(target);
    await expect(shared.locator("[data-profile-shared]")).toBeVisible();
    await expect(shared.getByText(patch.bio,{exact:true})).toBeVisible();
    await expect(shared.getByText(patch.phone,{exact:true})).toHaveCount(0);
    expect((await outsider.request.get(target)).status()).toBe(404);
    const block=await db.collaborationUserBlock.create({data:{blockerId:fixture.id,blockedId:b.id}});blockId=block.id;
    expect((await peer.request.get(target)).status()).toBe(404);
    await db.collaborationUserBlock.delete({where:{id:blockId}});blockId=undefined;
    expect((await owner.request.patch(base+"/api/account/profile",{headers,data:{...patch,profileSharedFields:[]}})).status()).toBe(200);
    expect((await peer.request.get(target)).status()).toBe(404);
    await page.goto(base+"/profile?tab=activity");
    await expect(page.getByRole("heading",{name:/Mon activité privée|My private activity/})).toBeVisible();
    await page.goto(base+"/profile?tab=contacts");
    await expect(page.locator("[data-profile-identity]")).toBeVisible();
    await page.goto(base+"/profile?tab=posts");
    await expect(page.getByRole("heading",{name:/Mes publications|My posts/})).toBeVisible();
  } finally {
    await Promise.all([owner.close(),peer.close(),outsider.close()]);
    if(blockId) await db.collaborationUserBlock.deleteMany({where:{id:blockId}});
    if(requestId) await db.collaborationContactRequest.deleteMany({where:{id:requestId}});
    if(ownerId && original) await db.user.update({where:{id:ownerId},data:original});
    await db.user.deleteMany({where:{id:{in:ids}}});
    await db.$disconnect();
  }
});
