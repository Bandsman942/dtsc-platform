import { test, expect } from "@playwright/test";
import { PrismaClient } from "@prisma/client";

const base=process.env.E2E_BASE_URL||"http://127.0.0.1:3000";
const org=process.env.E2E_ORGANIZATION_ID;
const headers={origin:base,referer:base+"/settings"};

test("Settings 2.0: scoped writes preserve unrelated settings and reject invalid fields",async({browser})=>{
  const url=new URL(process.env.DATABASE_URL||"postgresql://invalid.invalid/invalid");
  if(process.env.CI!=="true"||!["localhost","127.0.0.1"].includes(url.hostname)||url.pathname!=="/dtsc_browser_acceptance"||!["localhost","127.0.0.1"].includes(new URL(base).hostname)||org!=="e2e-erp-professional-org")throw Error("Disposable CI fixture required");
  const db=new PrismaClient();
  const ctx=await browser.newContext();
  let owner;
  const select={locale:true,timezone:true,dateFormat:true,interfaceDensity:true,notifySupportEnabled:true,notifyUsageEnabled:true,notifyBroadcastEnabled:true,pushNotificationsEnabled:true,preferredModel:true,callSoundVolume:true,callSoundsEnabled:true};
  try{
    const user=await db.user.findUniqueOrThrow({where:{email:process.env.E2E_ADMIN_EMAIL},select:{id:true,email:true,...select}});
    if(!user.email.endsWith("@example.test")||!process.env.E2E_ADMIN_PASSWORD)throw Error("Synthetic credentials required");
    owner=user;
    const login=await ctx.request.post(base+"/api/auth/sign-in",{headers:{origin:base,referer:base+"/auth/sign-in"},data:{email:user.email,password:process.env.E2E_ADMIN_PASSWORD,organizationId:org,next:"/settings"}});
    expect(login.status()).toBe(200);
    const patch=(section,data,h=headers)=>ctx.request.patch(base+"/api/account/preferences?section="+section,{headers:h,data});
    const [one,two]=await Promise.all([patch("general",{timezone:"Africa/Lubumbashi"}),patch("notifications",{notifySupportEnabled:!user.notifySupportEnabled})]);
    expect(one.status()).toBe(200);
    expect(two.status()).toBe(200);
    const read=()=>db.user.findUniqueOrThrow({where:{id:user.id},select});
    const {id,email,...before}=user;
    const expected={...before,timezone:"Africa/Lubumbashi",notifySupportEnabled:!user.notifySupportEnabled};
    expect(await read()).toEqual(expected);
    for(const [section,data] of [["general",{pushNotificationsEnabled:true}],["notifications",{notifyUsageEnabled:"false"}],["general",{timezone:"invalid/timezone"}],["unknown",{locale:"en"}],["calls",{callSoundVolume:101}],["ai",{preferredModel:"not-a-real-model"}],["general",{}]]){
      expect((await patch(section,data)).status(),JSON.stringify({section,data})).toBe(400);
    }
    expect((await patch("general",{locale:"en"},{origin:"https://invalid.example",referer:"https://invalid.example/settings"})).status()).toBe(403);
    expect(await read()).toEqual(expected);
  }finally{
    await ctx.close();
    if(owner){const {id,email,...data}=owner;await db.user.update({where:{id},data});}
    await db.$disconnect();
  }
});
