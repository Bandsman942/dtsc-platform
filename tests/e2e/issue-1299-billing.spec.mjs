import { chromium } from "@playwright/test";
import { expect, test, prepareContext } from "./support/test.mjs";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PrismaClient } from "@prisma/client";
import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";

test("Abonnement 2.0: financial scopes, filters, comparison and responsive acceptance", async ({ browser }, testInfo) => {
  test.setTimeout(240000);
  const base = process.env.E2E_BASE_URL || "";
  const url = new URL(process.env.DATABASE_URL || "postgresql://invalid/invalid");
  const org = process.env.E2E_ORGANIZATION_ID;
  if (process.env.CI !== "true" || !["localhost", "127.0.0.1"].includes(url.hostname) || url.pathname !== "/dtsc_browser_acceptance" || !["localhost", "127.0.0.1"].includes(new URL(base).hostname) || org !== "e2e-erp-professional-org") throw Error("Disposable CI fixture required");
  const db = new PrismaClient();
  const owner = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const member = await browser.newContext();
  const marker = "QA1299-" + randomUUID();
  const invoiceIds = [], paymentIds = [];
  let ownerId, otherId, oldLocale, oldMember, createdMember = false, secondOrgId;
  try {
    const admin = await db.user.findUniqueOrThrow({ where: { email: process.env.E2E_ADMIN_EMAIL } });
    const other = await db.user.findUniqueOrThrow({ where: { email: process.env.E2E_USER_EMAIL } });
    if (!admin.email.endsWith("@example.test") || !other.email.endsWith("@example.test") || admin.id === other.id) throw Error("Synthetic accounts only");
    ownerId = admin.id; otherId = other.id; oldLocale = admin.locale;
    await db.user.update({ where: { id: ownerId }, data: { locale: "fr" } });
    oldMember = await db.organizationMember.findUnique({ where: { organizationId_userId: { organizationId: org, userId: otherId } } });
    await db.organizationMember.upsert({ where: { organizationId_userId: { organizationId: org, userId: otherId } }, update: { role: "MEMBER", status: "ACTIVE", removedAt: null }, create: { organizationId: org, userId: otherId, role: "MEMBER", status: "ACTIVE", joinedAt: new Date() } });
    createdMember = !oldMember;
    for (const [ctx, user, password] of [[owner, admin, process.env.E2E_ADMIN_PASSWORD], [member, other, process.env.E2E_USER_PASSWORD]]) {
      const login = await ctx.request.post(base + "/api/auth/sign-in", { headers: { origin: base, referer: base + "/auth/sign-in" }, data: { email: user.email, password, organizationId: org, next: "/billing" } });
      expect(login.status(), await login.text()).toBe(200);
    }
    const issuedAt = new Date();
    const secondOrg = await db.organization.create({data:{name:marker+" separate tenant",slug:marker.toLowerCase(),organizationType:"CLIENT",status:"ACTIVE",ownerUserId:otherId}});
    secondOrgId=secondOrg.id;
    await db.organizationMember.create({data:{organizationId:secondOrgId,userId:otherId,role:"OWNER",status:"ACTIVE",joinedAt:issuedAt}});
    const foreignInvoice=await db.invoice.create({data:{number:marker+"-foreign",userId:otherId,organizationId:secondOrgId,category:"ORGANIZATION_SUBSCRIPTION",planName:"Synthetic foreign tenant",amount:999,currency:"USD",status:"PAID",issuedAt}});
    invoiceIds.push(foreignInvoice.id);
    const foreignPayment=await db.payment.create({data:{userId:otherId,organizationId:secondOrgId,reference:marker+"-foreign-payment",amount:999,currency:"USD",status:"PAID",paidAt:issuedAt}});
    paymentIds.push(foreignPayment.id);
    let organizationInvoiceId;
    for (let i = 0; i < 12; i++) {
      const row = await db.invoice.create({ data: { number: marker + "-org-" + String(i).padStart(2,"0"), userId: ownerId, organizationId: org, category: "ORGANIZATION_SUBSCRIPTION", planName: "Synthetic QA", amount: i === 0 ? 2000 : 10, currency: i === 0 ? "CDF" : "USD", status: "PAID", issuedAt } });
      invoiceIds.push(row.id);
      if (i === 0) organizationInvoiceId = row.id;
    }
    expect(organizationInvoiceId).toBeTruthy();
    const personal = await db.invoice.create({ data: { number: marker + "-personal", userId: ownerId, category: "PERSONAL_SUBSCRIPTION", planName: "Synthetic QA", amount: 5, currency: "USD", status: "ISSUED", issuedAt } });
    invoiceIds.push(personal.id);
    const owned = await db.invoice.create({ data: { number: marker + "-member", userId: otherId, organizationId: org, category: "ORGANIZATION_SUBSCRIPTION", planName: "Synthetic QA", amount: 10, currency: "USD", status: "PAID", issuedAt } });
    invoiceIds.push(owned.id);
    for (const currency of ["USD","CDF"]) {
      const payment = await db.payment.create({data:{userId:ownerId,organizationId:org,reference:marker+"-payment-"+currency,amount:currency==="USD"?12:12000,currency,status:"PAID",paidAt:issuedAt}});
      paymentIds.push(payment.id);
    }
    const query = new URLSearchParams({ historyScope:"organization", historyKind:"invoice", historySearch:marker, historyStatus:"PAID" });
    const page = await owner.newPage();
    // #1326: showing the history requests no invoice, opening one requests it once.
    const invoiceRequests = [];
    owner.on("request", request => { if (/\/api\/invoices\/[^/]+\/pdf/.test(request.url())) invoiceRequests.push(request.url()); });
    await page.goto(base + "/billing?" + query);
    const history = page.locator("#billing-history");
    await expect(history).toBeVisible();
    await expect(history.getByText("Résultats filtrés : 13",{exact:true})).toBeVisible();
    await expect(history.getByRole("link",{name:"Suivant",exact:true})).toBeVisible();
    const invoiceLinks = history.locator('a[href^="/api/invoices/"]');
    await expect(invoiceLinks).toHaveCount(10);
    await invoiceLinks.last().scrollIntoViewIfNeeded();
    // Next.js prefetches while the browser is idle: leave it the time to do so.
    await page.waitForTimeout(2000);
    expect(invoiceRequests).toEqual([]);
    const [invoicePage] = await Promise.all([owner.waitForEvent("page"), invoiceLinks.first().click()]);
    await expect(invoicePage.getByRole("heading", { level: 1 })).toContainText(marker);
    expect(invoiceRequests).toHaveLength(1);
    await invoicePage.close();
    await expect(history).not.toContainText(personal.number);
    await expect(history).not.toContainText(foreignInvoice.number);
    expect((await owner.request.get(base+"/api/invoices/"+foreignInvoice.id+"/pdf")).status()).toBe(404);
    await history.getByRole("link",{name:"Suivant",exact:true}).click();
    await expect(history).toContainText("2 / 2");
    await expect(history.getByText("Résultats filtrés : 13",{exact:true})).toBeVisible();
    await expect(history).toContainText("CDF");
    await expect(history).toContainText("USD");
    const otherPage = await member.newPage();
    await otherPage.goto(base + "/billing?" + query);
    await expect(otherPage.locator("#billing-history")).toContainText(owned.number);
    await expect(otherPage.locator("#billing-history")).not.toContainText(marker+"-org-");
    expect((await member.request.get(base+"/api/invoices/"+organizationInvoiceId+"/pdf")).status()).toBe(404);
    expect((await owner.request.get(base+"/api/invoices/"+organizationInvoiceId+"/pdf")).status()).toBe(200);
    expect((await member.request.get(base+"/api/invoices/"+owned.id+"/pdf")).status()).toBe(200);
    // Exercise date filtering and personal context separately from organization results.
    const personalQuery = new URLSearchParams({historyScope:"personal",historyKind:"invoice",historySearch:marker,historyStatus:"ISSUED",historyFrom:issuedAt.toISOString().slice(0,10),historyTo:issuedAt.toISOString().slice(0,10)});
    await page.goto(base+"/billing?"+personalQuery);
    await expect(history.getByText("Résultats filtrés : 1",{exact:true})).toBeVisible();
    await expect(history).toContainText(personal.number);
    await expect(history).not.toContainText(marker+"-org-");
    personalQuery.set("historyFrom","2026-02-30");
    await page.goto(base+"/billing?"+personalQuery);
    await expect(history.getByRole("alert")).toBeVisible();
    await expect(history).not.toContainText(personal.number);
    query.set("historyKind","payment");
    await otherPage.goto(base + "/billing?" + query);
    await expect(otherPage.locator("#billing-history")).not.toContainText(marker+"-payment-");
    await page.goto(base + "/billing?" + query);
    await expect(page.locator("#billing-history")).toContainText(marker+"-payment-USD");
    await expect(page.locator("#billing-history")).not.toContainText(foreignPayment.reference);
    await expect(page.locator("#billing-payment-trend")).toContainText("CDF");
    await expect(page.locator("#billing-payment-trend")).toContainText("USD");
    const comparison = page.locator("#billing-comparison");
    await comparison.getByRole("button",{name:"Compte personnel",exact:true}).focus();
    await comparison.getByRole("button",{name:"Compte personnel",exact:true}).press("Enter");
    await expect(comparison.getByRole("button",{name:"Compte personnel",exact:true})).toHaveAttribute("aria-pressed","true");
    for (const width of [320,360,375,390,414,768,1024,1440]) {
      await page.setViewportSize({width,height:844});
      await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(2);
    }
    for (const [theme,locale] of [["light","fr"],["dark","en"]]) {
      const localeChange=await owner.request.patch(base+"/api/account/preferences?section=general",{headers:{origin:base,referer:base+"/settings"},data:{locale}});
      expect(localeChange.status(),await localeChange.text()).toBe(200);
      await page.evaluate(value=>localStorage.setItem("theme",value),theme);
      await page.setViewportSize({width:390,height:844});
      await page.goto(base+"/billing?"+query);
      await expect(page.locator("html")).toHaveClass(new RegExp("\\b"+theme+"\\b"));
      await expect(comparison.getByRole("button",{name:locale==="fr"?"Compte personnel":"Personal account",exact:true})).toBeVisible();
      const tabs = comparison.getByRole("group").getByRole("button");
      await expect(tabs).toHaveCount(2);
      for (let index = 0; index < 2; index++) {
        await tabs.nth(index).focus();
        await tabs.nth(index).press("Enter");
        await expect(tabs.nth(index)).toHaveAttribute("aria-pressed","true");
        await expect(tabs.nth(1-index)).toHaveAttribute("aria-pressed","false");
        const result = await new AxeBuilder({page}).include("#billing-comparison").include("#billing-history").withTags(["wcag2a","wcag2aa","wcag21a","wcag21aa"]).analyze();
        expect(result.violations.map(v=>({id:v.id,targets:v.nodes.map(n=>({target:n.target,summary:n.failureSummary}))})), theme + "/" + locale + "/audience " + index).toEqual([]);
      }
      await testInfo.attach("billing-"+theme+"-"+locale,{body:await page.screenshot({fullPage:true}),contentType:"image/png"});
    }
    await verifyNativeZoom(owner,base,query,testInfo);
  } finally {
    await db.invoice.deleteMany({where:{id:{in:invoiceIds}}});
    await db.payment.deleteMany({where:{id:{in:paymentIds}}});
    if(secondOrgId) await db.organization.delete({where:{id:secondOrgId}});
    if (ownerId && oldLocale) await db.user.update({where:{id:ownerId},data:{locale:oldLocale}});
    if (otherId && oldMember) await db.organizationMember.update({where:{id:oldMember.id},data:{role:oldMember.role,status:oldMember.status,removedAt:oldMember.removedAt}});
    else if (otherId && createdMember) await db.organizationMember.deleteMany({where:{organizationId:org,userId:otherId}});
    await owner.close(); await member.close(); await db.$disconnect();
  }
});

async function verifyNativeZoom(owner,base,query,testInfo) {
  const work=await mkdtemp(join(tmpdir(),"dtsc-billing-zoom-"));
  let context;
  try {
    const extension=join(work,"extension");
    await mkdir(extension);
    await writeFile(join(extension,"manifest.json"),JSON.stringify({manifest_version:3,name:"Disposable billing zoom test",version:"1.0.0",permissions:["tabs"],background:{service_worker:"worker.js"}}));
    await writeFile(join(extension,"worker.js"),"chrome.runtime.onInstalled.addListener(() => {});");
    context=prepareContext(await chromium.launchPersistentContext(join(work,"browser"),{channel:"chromium",headless:true,viewport:null,args:["--window-size=1440,1000","--disable-extensions-except="+extension,"--load-extension="+extension]}));
    await context.addCookies(await owner.cookies(base));
    const page=context.pages()[0]||await context.newPage();
    await page.goto(base+"/billing?"+query);
    const comparison=page.locator("#billing-comparison");
    await expect(comparison).toBeVisible();
    const worker=context.serviceWorkers()[0]||await context.waitForEvent("serviceworker",{timeout:15000});
    const width=await page.evaluate(()=>innerWidth);
    const actual=await worker.evaluate(async url=>{
      const tabs=await chrome.tabs.query({url:url+"*"});
      const tab=tabs.find(item=>item.active)||tabs[0];
      if(tab?.id===undefined)throw Error("Missing billing tab");
      await chrome.tabs.setZoomSettings(tab.id,{mode:"automatic",scope:"per-tab"});
      await chrome.tabs.setZoom(tab.id,2);
      return chrome.tabs.getZoom(tab.id);
    },base+"/billing");
    expect(actual).toBe(2);
    await expect.poll(()=>page.evaluate(()=>innerWidth)).toBeLessThanOrEqual(Math.ceil(width*0.55));
    await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(2);
    await expect(comparison.getByRole("button",{name:"Personal account",exact:true})).toBeVisible();
    await comparison.getByRole("button",{name:"Personal account",exact:true}).click();
    await expect(comparison.getByRole("button",{name:"Personal account",exact:true})).toHaveAttribute("aria-pressed","true");
    await expect(page.locator("#billing-history")).toBeVisible();
    await testInfo.attach("billing-native-zoom-200",{body:await page.screenshot(),contentType:"image/png"});
  } finally {
    try{await context?.close();}finally{await rm(work,{recursive:true,force:true});}
  }
}
