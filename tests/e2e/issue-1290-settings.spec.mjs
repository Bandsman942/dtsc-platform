import { test, expect } from "./support/test.mjs";
import AxeBuilder from "@axe-core/playwright";
import { PrismaClient } from "@prisma/client";
import { randomUUID } from "node:crypto";

const base=process.env.E2E_BASE_URL||"http://127.0.0.1:3000";
const org=process.env.E2E_ORGANIZATION_ID;
const headers={origin:base,referer:base+"/settings"};

test("Settings 2.0: scoped writes preserve unrelated settings and reject invalid fields",async({browser})=>{
  test.setTimeout(180000);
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
    const page=await ctx.newPage();
    await page.setViewportSize({width:390,height:844});
    await page.goto(base+"/settings");
    await expect(page.locator("[data-settings-navigation]")).toBeVisible();
    await expect(page.locator("[data-settings-detail]")).toBeHidden();
    await page.locator('[data-settings-navigation] a[href="/settings?section=general"]').click();
    await expect(page.locator('[data-settings-form="general"]')).toBeVisible();
    const nextFormat=user.dateFormat==="ISO"?"FR":"ISO";
    await page.locator('select[name="dateFormat"]').selectOption(nextFormat);
    const response=page.waitForResponse(r=>r.url().includes("/api/account/preferences?section=general")&&r.request().method()==="PATCH");
    await page.locator('[data-settings-form="general"] button[type="submit"]').click();
    expect((await response).status()).toBe(200);
    expect(await read()).toEqual({...expected,dateFormat:nextFormat});
    await page.goto(base+"/settings?section=notifications");
    await expect(page.locator('[data-settings-form="notifications"]')).toBeVisible();
    await expect(page.locator("[data-notification-quiet-hours]")).toBeVisible();
    await expect(page.locator('[name="pushNotificationsEnabled"]')).toHaveCount(0);
    await page.goto(base+"/settings?section=security");
    await expect(page.locator("[data-account-security-workspace]")).toBeVisible();
    await page.locator("#security-switch-sessions").click();
    await expect(page.locator("#security-panel-sessions")).toBeVisible();
    const sessionResponse=await ctx.request.get(base+"/api/account/security/sessions?q=never-a-real-device-1290",{headers});
    expect(sessionResponse.status()).toBe(200);
    expect((await sessionResponse.json()).sessions).toEqual([]);
    expect((await ctx.request.get(base+"/api/account/security/sessions?cursor=00000000-0000-4000-8000-000000000000",{headers})).status()).toBe(400);
    // Exercise real PostgreSQL rows, not just a nonexistent cursor.
    const other=await db.user.findUniqueOrThrow({where:{email:process.env.E2E_USER_EMAIL},select:{id:true,email:true}});
    expect(other.id).not.toBe(user.id);
    expect(other.email.endsWith("@example.test")).toBe(true);
    const marker="settings-1290-"+randomUUID();
    const now=Date.now();
    const makeSession=(userId,userAgent,overrides={})=>({
      id:randomUUID(),userId,userAgent,lastSeenAt:new Date(now-1000),
      absoluteExpiresAt:new Date(now+3600000),...overrides
    });
    const owned=Array.from({length:21},()=>makeSession(user.id,marker+"%_"));
    const foreign=makeSession(other.id,marker+"%_");
    const wildcardDecoy=makeSession(user.id,marker+"AB");
    const revoked=makeSession(user.id,marker+"%_",{revokedAt:new Date(now-500)});
    const expired=makeSession(user.id,marker+"%_",{absoluteExpiresAt:new Date(now-500)});
    const fixtures=[...owned,foreign,wildcardDecoy,revoked,expired];
    const listSessions=(q,cursor)=>ctx.request.get(base+"/api/account/security/sessions?"+new URLSearchParams({q,...(cursor?{cursor}:{})}),{headers});
    try{
      await db.authSession.createMany({data:fixtures});
      const first=await listSessions(marker+"%_");
      expect(first.status()).toBe(200);
      const firstBody=await first.json();
      expect(firstBody.sessions).toHaveLength(20);
      expect(firstBody.nextCursor).toBe(firstBody.sessions[19].id);
      const second=await listSessions(marker+"%_",firstBody.nextCursor);
      expect(second.status()).toBe(200);
      const secondBody=await second.json();
      expect(secondBody.sessions).toHaveLength(1);
      expect(secondBody.nextCursor).toBeNull();
      const seen=[...firstBody.sessions,...secondBody.sessions].map(row=>row.id);
      expect(seen).toEqual(owned.map(row=>row.id).sort().reverse());
      for(const invalid of [foreign,wildcardDecoy,revoked,expired]){
        expect((await listSessions(marker+"%_",invalid.id)).status()).toBe(400);
      }
      expect((await listSessions("x".repeat(121))).status()).toBe(400);
    }finally{
      await db.authSession.deleteMany({where:{id:{in:fixtures.map(row=>row.id)},userId:{in:[user.id,other.id]}}});
    }
    expect((await ctx.request.patch(base+"/api/account/password",{headers:{origin:"https://invalid.example"},data:{currentPassword:"invalid",newPassword:"SyntheticPassword1290!"}})).status()).toBe(403);
    const verifyWidth=async(section)=>{
      for(const width of [320,360,375,390,414,768,1024,1440]){
        await page.setViewportSize({width,height:844});
        expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),section+" width "+width).toBeTruthy();
      }
    };
    await verifyWidth("security");
    await page.goto(base+"/settings?section=calls");
    await expect(page.locator("[data-meeting-device-preview]")).toBeVisible();
    await expect(page.locator('select[name="incomingCallRingtone"]')).toBeVisible();
    const callsForm=page.locator('[data-settings-form="calls"]');
    const slider=callsForm.locator('input[name="callSoundVolume"]');
    const submit=callsForm.locator('button[type="submit"]');
    const originalVolume=user.callSoundVolume??45;
    const changedVolume=originalVolume===100?0:100;
    await expect(slider).toHaveValue(String(originalVolume));
    await expect(submit).toBeDisabled();
    // Native keyboard interaction exercises React's controlled range change,
    // rather than assigning its DOM value through Playwright fill().
    await slider.focus();
    await slider.press(changedVolume===100?"End":"Home");
    await expect(slider).toHaveValue(String(changedVolume));
    await expect(callsForm.locator("output")).toHaveText(changedVolume+"%");
    await expect(submit).toBeEnabled();
    const [saved]=await Promise.all([
      page.waitForResponse(r=>r.url().includes("/api/account/preferences?section=calls")&&r.request().method()==="PATCH",{timeout:15000}),
      submit.click()
    ]);
    expect(saved.status()).toBe(200);
    expect(saved.request().postDataJSON()).toEqual({callSoundVolume:changedVolume});
    expect((await read()).callSoundVolume).toBe(changedVolume);
    await verifyWidth("calls");
    await page.goto(base+"/settings?section=appearance");
    const themes=page.locator('[data-settings-detail="appearance"] button[aria-pressed]');
    await expect(themes).toHaveCount(3);
    // next-themes resolves browser storage after hydration; assert the actual
    // enabled selection instead of sampling the server-rendered false state.
    await expect(themes.first()).toBeEnabled();
    await expect(page.locator('[data-settings-detail="appearance"] button[aria-pressed="true"]')).toHaveCount(1);
    await themes.nth(0).click();
    await expect(themes.nth(0)).toHaveAttribute("aria-pressed","true");
    await expect(page.locator("html")).toHaveClass(/\blight\b/);
    await verifyWidth("appearance");
    await page.goto(base+"/settings?section=ai");
    await expect(page.locator('select[name="preferredModel"]')).toBeVisible();
    await expect(page.locator('select[name="chatResponseStyle"]')).toBeVisible();
    await verifyWidth("ai");
    await page.goto(base+"/settings?section=account");
    await expect(page.locator('a[href="/profile?tab=about"]')).toBeVisible();
    await verifyWidth("account");
    await page.goto(base+"/settings?section=general");
    await verifyWidth("general");
    const audit=async label=>{
      const a=await new AxeBuilder({page}).include("[data-settings-2]").withTags(["wcag2a","wcag2aa","wcag21a","wcag21aa","wcag22aa"]).analyze();
      expect(a.violations.map(v=>({id:v.id,targets:v.nodes.map(n=>n.target)})),label).toEqual([]);
    };
    await page.setViewportSize({width:390,height:844});
    await page.emulateMedia({colorScheme:"light"});
    await expect(page.locator("html")).toHaveClass(/\blight\b/);
    await audit("general light mobile");
    await page.goto(base+"/settings?section=appearance");
    await expect(themes.nth(0)).toHaveAttribute("aria-pressed","true");
    await themes.nth(1).click();
    await expect(themes.nth(1)).toHaveAttribute("aria-pressed","true");
    await expect(page.locator("html")).toHaveClass(/\bdark\b/);
    await page.goto(base+"/settings?section=notifications");
    await verifyWidth("notifications");
    await expect(page.locator("html")).toHaveClass(/\bdark\b/);
    await audit("notifications dark desktop");
    expect((await patch("general",{locale:"en"})).status()).toBe(200);
    await page.goto(base+"/settings");
    await page.setViewportSize({width:390,height:844});
    await expect(page.locator("[data-settings-navigation]")).toBeVisible();
    await page.locator("[data-settings-navigation] input").fill("security");
    await expect(page.locator("[data-settings-navigation] a")).toHaveCount(1);
    await expect(page.locator('[data-settings-navigation] a[href="/settings?section=security"]')).toBeVisible();
    await page.locator("[data-settings-navigation] input").fill("");
    await expect(page.locator("[data-settings-navigation] a")).toHaveCount(7);
    await audit("settings directory English mobile");
  }finally{
    // Restore the disposable DB even when Playwright has already closed its context.
    try{
      if(owner){const {id,email,...data}=owner;await db.user.update({where:{id},data});}
    }finally{
      try{await db.$disconnect();}finally{await ctx.close().catch(()=>{});}
    }
  }
});
