import { expect, test } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { randomUUID } from "node:crypto";
const base=process.env.E2E_BASE_URL||"http://127.0.0.1:3000";
const org=process.env.E2E_ORGANIZATION_ID;
const headers={origin:base,referer:base+"/notifications"};
test("Notifications 2.0: server pagination, scope, read idempotency and mobile feed",async({browser})=>{
  test.setTimeout(120000);
  const url=new URL(process.env.DATABASE_URL||"postgresql://invalid.invalid/invalid");
  if(process.env.CI!=="true"||!["localhost","127.0.0.1"].includes(url.hostname)||url.pathname!=="/dtsc_browser_acceptance"||!["localhost","127.0.0.1"].includes(new URL(base).hostname)||org!=="e2e-erp-professional-org")throw Error("Disposable CI fixture required");
  const db=new PrismaClient();const ctx=await browser.newContext({viewport:{width:390,height:844}});
  const ids=[];let ownerId,originalLocale,foreignOrg;
  try{
    const owner=await db.user.findUniqueOrThrow({where:{email:process.env.E2E_ADMIN_EMAIL}});ownerId=owner.id;originalLocale=owner.locale;
    const other=await db.user.findUniqueOrThrow({where:{email:process.env.E2E_USER_EMAIL}});
    await db.user.update({where:{id:ownerId},data:{locale:"fr"}});
    const token="QA1288-"+randomUUID().slice(0,8);
    foreignOrg=token.toLowerCase();
    await db.organization.create({data:{id:foreignOrg,slug:foreignOrg,name:token,status:"ACTIVE",organizationType:"CLIENT"}});
    const old=new Date(Date.now()-300000);
    const add=async(data)=>{const n=await db.notification.create({data:{userId:ownerId,title:token,body:"Synthetic notification",type:"INFO",...data}});ids.push(n.id);return n;};
    const olderUnread=await add({title:token+" older unread",createdAt:old,organizationId:null});
    for(let i=0;i<31;i++)await add({title:token+" read "+i,readAt:new Date(),createdAt:new Date(Date.now()-i*1000),organizationId:org});
    const hidden=await add({title:token+" foreign organization",organizationId:foreignOrg});
    const otherUser=await add({title:token+" other user",userId:other.id,organizationId:null});
    const login=await ctx.request.post(base+"/api/auth/sign-in",{headers:{origin:base,referer:base+"/auth/sign-in"},data:{email:owner.email,password:process.env.E2E_ADMIN_PASSWORD,organizationId:org,next:"/notifications"}});
    expect(login.status()).toBe(200);
    const page=await ctx.newPage();
    const location=base+"/notifications?q="+encodeURIComponent(token);
    await page.goto(location);
    await expect(page.locator("[data-notification-id]")).toHaveCount(30);
    await expect(page.locator("[data-notification-result-count]")).toHaveText("Résultats : 32");
    await expect(page.getByText(hidden.title,{exact:true})).toHaveCount(0);
    await expect(page.getByText(otherUser.title,{exact:true})).toHaveCount(0);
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
    }
    // Account invitations are independent of notification read status.
    await db.organizationMember.create({data:{organizationId:foreignOrg,userId:ownerId,status:"INVITED",role:"MEMBER"}});
    await page.getByRole("link",{name:"À traiter",exact:true}).click();
    await expect(page.locator("[data-notification-action-inbox]")).toBeVisible();
    const invitation=page.locator('[data-action-kind="invitation"]').filter({hasText:token});
    await expect(invitation).toBeVisible();
    await invitation.getByRole("link",{name:"Examiner",exact:true}).click();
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
    if(ownerId&&originalLocale)await db.user.update({where:{id:ownerId},data:{locale:originalLocale}});
    await db.$disconnect();
  }
});
