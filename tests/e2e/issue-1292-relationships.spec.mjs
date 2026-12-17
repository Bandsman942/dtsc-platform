import { chromium, expect, test } from "@playwright/test";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { PrismaClient } from "@prisma/client";
import { createHash, randomUUID } from "node:crypto";

const base=process.env.E2E_BASE_URL||"http://127.0.0.1:3000";
const org=process.env.E2E_ORGANIZATION_ID;
const hash=value=>createHash("sha256").update(value).digest("hex");

test("Relations 2.0: exact account totals, literal search, stable pages and private invitations",async({browser},testInfo)=>{
  test.setTimeout(240000);
  const dbUrl=new URL(process.env.DATABASE_URL||"postgresql://invalid.invalid/invalid");
  if(process.env.CI!=="true"||!["localhost","127.0.0.1"].includes(dbUrl.hostname)||dbUrl.pathname!=="/dtsc_browser_acceptance"||!["localhost","127.0.0.1"].includes(new URL(base).hostname)||org!=="e2e-erp-professional-org")throw Error("Disposable CI fixture required");
  const db=new PrismaClient();
  const ctx=await browser.newContext({viewport:{width:390,height:844}});
  const marker="relations-1292-"+randomUUID();
  const token=randomUUID()+randomUUID();
  const emailDigestHolder={value:""};
  const people=[];
  const links=[];
  let originalLocale;
  let ownerId;
  try{
    const [owner,other]=await Promise.all([
      db.user.findUniqueOrThrow({where:{email:process.env.E2E_ADMIN_EMAIL},select:{id:true,email:true,locale:true}}),
      db.user.findUniqueOrThrow({where:{email:process.env.E2E_USER_EMAIL},select:{id:true,email:true}})
    ]);
    if(!owner.email.endsWith("@example.test")||!other.email.endsWith("@example.test")||owner.id===other.id||!process.env.E2E_ADMIN_PASSWORD)throw Error("Synthetic accounts required");
    ownerId=owner.id; originalLocale=owner.locale;
    await db.user.update({where:{id:owner.id},data:{locale:"fr"}});
    const login=await ctx.request.post(base+"/api/auth/sign-in",{headers:{origin:base,referer:base+"/auth/sign-in"},data:{email:owner.email,password:process.env.E2E_ADMIN_PASSWORD,organizationId:"",next:"/enterprise-links"}});
    expect(login.status()).toBe(200);
    const stamp=new Date();
    for(let index=0;index<45;index++){
      const key=String(index).padStart(2,"0");
      const personId=marker+"-person-"+key;
      const linkId=marker+"-link-"+key;
      people.push({id:personId,organizationId:org,displayName:"QA identity "+key,createdByUserId:owner.id});
      links.push({id:linkId,organizationId:org,personIdentityId:personId,userId:index===41?other.id:owner.id,origin:"USER",requestedRelationType:"CUSTOMER",status:"REFUSED",initiatedByUserId:owner.id,purpose:index===42?marker+"AB":marker+"%_",consentTextVersion:"2026-08-01.v1",createdAt:stamp});
    }
    Object.assign(links[44], { status:"ACTIVE", purpose:marker+"-active-only", activatedAt:stamp });
    const invitation=links[43];
    emailDigestHolder.value=hash(owner.email.trim().toLowerCase());
    Object.assign(invitation,{origin:"ENTERPRISE",status:"INVITATION_PENDING",initiatedByUserId:other.id,invitationEmailDigest:emailDigestHolder.value,invitationTokenDigest:hash(token),expiresAt:new Date(Date.now()+3600000)});
    await db.enterprisePersonIdentity.createMany({data:people});
    const secondToken = randomUUID()+randomUUID();
    const secondInvitation = links[42];
    Object.assign(secondInvitation,{origin:"ENTERPRISE",status:"INVITATION_PENDING",initiatedByUserId:other.id,invitationEmailDigest:emailDigestHolder.value,invitationTokenDigest:hash(secondToken),expiresAt:new Date(Date.now()-60000)});
    await db.enterpriseIdentityLink.createMany({data:links});
    const listResponse = await ctx.request.get(base+"/api/account/identity-links",{headers:{origin:base}});
    expect(listResponse.status()).toBe(200);
    const listed = (await listResponse.json()).links.find(row=>row.id===invitation.id);
    expect(listed).toBeTruthy();
    expect(listed).not.toHaveProperty("invitationEmailDigest");
    expect(listed).not.toHaveProperty("invitationTokenDigest");
    const decide = data => ctx.request.post(base+"/api/account/identity-links/decision",{headers:{origin:base,referer:base+"/enterprise-links"},data});
    expect((await decide({action:"ACCEPT",token,linkId:invitation.id,revision:1})).status()).toBe(400);
    expect((await decide({action:"REFUSE",token:secondToken})).status()).toBe(410);
    expect(await db.enterpriseIdentityLinkEvent.count({where:{identityLinkId:secondInvitation.id,eventType:"INVITATION_EXPIRED"}})).toBe(1);
    expect((await db.enterpriseIdentityLink.findUnique({where:{id:secondInvitation.id}})).status).toBe("EXPIRED");
    await db.enterpriseIdentityLinkEvent.createMany({data:Array.from({length:21},(_,i)=>({id:marker+"-event-"+String(i).padStart(2,"0"),organizationId:org,identityLinkId:links[40].id,eventType:"USER_CONSENT_REFUSED",fromStatus:"INVITATION_PENDING",toStatus:"REFUSED",actorUserId:other.id,reason:"PRIVATE-INTERNAL-REASON",metadataJson:{secret:"PRIVATE-INTERNAL-METADATA"},createdAt:stamp}))});
    const page=await ctx.newPage();
    const listing=base+"/enterprise-links?"+new URLSearchParams({view:"history",q:marker+"%_"});
    const detail=page.getByRole("dialog").filter({has:page.locator("[data-dtsc-fullscreen-detail]")});
    const total=page.locator("[data-relationship-total]");
    await page.goto(listing);
    await expect(total).toHaveText(/41 (résultats|results) · Page 1\/3/);
    const openHistory=async()=>{
      const region=page.getByRole("region",{name:"Historique",exact:true});
      await expect(region).toBeVisible();
      await expect(region.and(page.locator("[data-workspace-section-inline]"))).toBeVisible();
      await expect(region.locator("[data-workspace-section-body]")).toBeVisible();
      await expect(page.locator('[role="dialog"][data-workspace-section]')).toHaveCount(0);
      return region;
    };
    let workspace=await openHistory();
    const rowIds=()=>workspace.locator('[id^="company-relationship-"]').evaluateAll(rows=>rows.map(row=>row.id.replace("company-relationship-","")));
    expect(await rowIds()).toEqual(links.slice(21,41).map(row=>row.id).reverse());
    await workspace.locator('[id="company-relationship-'+links[40].id+'"]').getByRole("button").click();
    await expect(detail).toBeVisible();
    await expect(detail).toContainText("QA identity 40");
    await expect(detail).toContainText(/Refusée|Refused/i);
    const historyToggle=detail.locator("[data-relationship-detail-nav]").getByRole("button",{name:"Historique",exact:true});
    await historyToggle.focus();
    await expect(historyToggle).toBeFocused();
    await historyToggle.press("Enter");
    await expect(historyToggle).toHaveAttribute("aria-pressed","true");
    const history = detail.locator("[data-identity-link-history]");
    await expect(history.locator("[data-identity-history-total]")).toHaveText(/21 (événements|events) · Page 1\/2/);
    await expect(history.locator("li")).toHaveCount(20);
    await history.getByRole("button",{name:/Suivant|Next/}).click();
    await expect(history.locator("[data-identity-history-total]")).toHaveText(/21 (événements|events) · Page 2\/2/);
    await expect(history.locator("li")).toHaveCount(1);
    const historyUrl=base+"/api/account/identity-links?view=history&linkId=";
    const historyResponse=await ctx.request.get(historyUrl+encodeURIComponent(links[40].id),{headers:{origin:base}});
    expect(historyResponse.status()).toBe(200);
    const eventBody=await historyResponse.json();
    expect(eventBody.events[0].id).toBe(marker+"-event-20");
    expect(JSON.stringify(eventBody)).not.toContain("PRIVATE-INTERNAL");
    expect(eventBody.events[0]).not.toHaveProperty("actorUserId");
    expect((await ctx.request.get(historyUrl+encodeURIComponent(links[41].id),{headers:{origin:base}})).status()).toBe(404);
    // Keep a real opening assertion; the independent deep-link tests follow.

    await page.goto(listing+"&page=2");
    await expect(total).toHaveText(/41 (résultats|results) · Page 2\/3/);
    workspace=await openHistory();
    expect(await rowIds()).toEqual(links.slice(1,21).map(row=>row.id).reverse());
    await page.goto(listing+"&page=999");
    await expect(total).toHaveText(/41 (résultats|results) · Page 3\/3/);
    workspace=await openHistory();
    expect(await rowIds()).toEqual([links[0].id]);
    await page.goto(listing+"&page=3&link="+encodeURIComponent(links[40].id));
    await expect(detail).toBeVisible();
    await expect(detail).toContainText("QA identity 40");
    await page.goto(listing+"&link="+encodeURIComponent(links[41].id));
    await expect(total).toHaveText(/41 (résultats|results)/);
    await expect(detail).toHaveCount(0);
    const privateUrl=base+"/enterprise-links?token="+encodeURIComponent(token);
    const response=await ctx.request.get(privateUrl);
    expect(response.status()).toBe(200);
    const html=await response.text();
    expect(html).not.toContain(emailDigestHolder.value);
    expect(html).not.toContain(hash(token));
    await page.goto(privateUrl);
    await expect(detail).toBeVisible();
    await expect(detail).toContainText("QA identity 43");
    await expect(detail.locator("[data-relationship-consent]")).toBeVisible();
    await expect(detail.locator("[data-relationship-consent]")).toContainText("2026-08-01.v1");
    // An account-bound expired invitation must not offer consent actions.
    await db.enterpriseIdentityLink.update({where:{id:invitation.id},data:{expiresAt:new Date(Date.now()-60000)}});
    await page.goto(base+"/enterprise-links?view=action&link="+encodeURIComponent(invitation.id));
    await expect(detail.locator("[data-relationship-expired]")).toBeVisible();
    await expect(detail.locator("[data-relationship-consent]")).toHaveCount(0);
    expect((await decide({action:"ACCEPT",linkId:invitation.id,revision:1})).status()).toBe(410);
    const expired = await db.enterpriseIdentityLink.findUniqueOrThrow({where:{id:invitation.id}});
    expect(expired.status).toBe("EXPIRED");
    expect(expired.invitationTokenDigest).toBeNull();
    expect(await db.enterpriseIdentityLinkEvent.count({where:{identityLinkId:invitation.id,eventType:"INVITATION_EXPIRED"}})).toBe(1);
    // An active relationship must not request benefits before its dedicated section is opened.
    let benefitReads=0;
    const countBenefits=request=>{if(request.method()==="GET"&&new URL(request.url()).pathname.endsWith("/benefits"))benefitReads++;};
    page.on("request",countBenefits);
    await page.goto(base+"/enterprise-links?view=active&link="+encodeURIComponent(links[44].id));
    await expect(detail.locator("[data-relationship-summary]")).toBeVisible();
    await expect(detail.locator("[data-relationship-benefits]")).toHaveCount(0);
    expect(benefitReads).toBe(0);
    const benefitResponse=page.waitForResponse(response=>new URL(response.url()).pathname.endsWith("/benefits")&&response.request().method()==="GET");
    await detail.locator("[data-relationship-detail-nav]").getByRole("button",{name:"Avantages",exact:true}).click();
    expect((await benefitResponse).ok()).toBe(true);
    await expect(detail.locator("[data-relationship-benefits]")).toBeVisible();
    await expect(detail.locator("[data-relationship-detail-nav]").getByRole("button",{name:"Avantages",exact:true})).toHaveAttribute("aria-pressed","true");
    await detail.locator("[data-relationship-detail-nav]").getByRole("button",{name:"Résumé",exact:true}).click();
    await expect(detail.locator("[data-relationship-summary]")).toBeVisible();
    await expect(detail.locator("[data-relationship-benefits]")).toBeHidden();
    expect(benefitReads).toBe(1);
    page.off("request",countBenefits);
    // Scope the accessibility gate to the new decision-history surface, without
    // suppressing any WCAG rules. Verify actual hydrated themes and English labels.
    const auditHistory=async (scheme, width, english)=>{
      await page.setViewportSize({width,height:844});
      await page.evaluate(value=>localStorage.setItem("theme",value),scheme);
      await page.goto(listing+"&link="+encodeURIComponent(links[40].id));
      await expect(page.locator("html")).toHaveClass(new RegExp("\\b"+scheme+"\\b"));
      await detail.locator("[data-relationship-detail-nav]").getByRole("button",{name:english?"History":"Historique",exact:true}).click();
      const section=detail.locator("[data-identity-link-history]");
      await expect(section.locator("[data-identity-history-total]")).toHaveText(english?/21 events · Page 1\/2/:/21 événements · Page 1\/2/);
      const result=await new AxeBuilder({page}).include("[data-identity-link-history]").withTags(["wcag2a","wcag2aa","wcag21a","wcag21aa","wcag22aa"]).analyze();
      expect(result.violations.map(v=>({id:v.id,targets:v.nodes.map(n=>n.target)})),scheme+" decision history").toEqual([]);
      await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(2);
    };
    await auditHistory("light",390,false);
    const localeResponse=await ctx.request.patch(base+"/api/account/preferences?section=general",{headers:{origin:base,referer:base+"/settings"},data:{locale:"en"}});
    expect(localeResponse.status()).toBe(200);
    await auditHistory("dark",1280,true);
    await page.goto(listing);
    const root=page.locator(".relationship-account-workspace");
    const header=root.locator("[data-workspace-module-header]");
    await expect(header.locator("[data-compact-header-actions]")).toBeVisible();
    await expect(header.locator("[data-workspace-back-action] > button")).toBeVisible();
    await expect(header.locator("[data-compact-header-actions] [data-contextual-module-back]")).toHaveCount(0);
    await expect(root.locator("[data-relationship-metric]")).toHaveCount(4);
    const activeMetric=root.locator('[data-relationship-metric="ACTIVE"]');
    await activeMetric.focus();
    await activeMetric.press("Enter");
    await expect(page).toHaveURL(url=>url.searchParams.get("view")==="active"&&url.searchParams.get("q")===marker+"%_");
    await expect(activeMetric).toHaveAttribute("aria-current","page");
    await expect(root.getByRole("region",{name:"Active relationships",exact:true}).and(root.locator("[data-workspace-section-inline]"))).toBeVisible();
    await root.locator('[data-relationship-metric="HISTORY"]').click();
    await expect(page).toHaveURL(url=>url.searchParams.get("view")==="history");
    // The previously matching invitation #43 has now expired: 41 refused + 1 expired.
    // #42 has a different literal purpose; #41 belongs to another user.
    await expect(total).toHaveText(/42 results · Page 1\/3/);
    const historyList=root.getByRole("region",{name:"History",exact:true});
    await expect(historyList.locator('[id="company-relationship-'+invitation.id+'"]')).toBeVisible();
    await expect(historyList.locator('[id="company-relationship-'+links[41].id+'"]')).toHaveCount(0);
    await expect(historyList.locator('[id="company-relationship-'+secondInvitation.id+'"]')).toHaveCount(0);
    // Prove exact membership across all three pages, not merely the first page.
    const afterExpiryIds=[];
    for(const number of [1,2,3]){
      await page.goto(listing+"&page="+number);
      await expect(total).toHaveText(new RegExp("42 results · Page "+number+"/3"));
      afterExpiryIds.push(...await historyList.locator('[id^="company-relationship-"]').evaluateAll(rows=>rows.map(row=>row.id.replace("company-relationship-",""))));
    }
    expect(afterExpiryIds).toEqual([invitation.id,...links.slice(0,41).map(row=>row.id).reverse()]);
    await page.goto(listing);
    await expect(root.locator("[data-relationship-associations] [data-workspace-section-inline]")).toHaveCount(2);
    expect(await root.evaluate(el=>Boolean(el.querySelector("[data-relationship-total]").compareDocumentPosition(el.querySelector("[data-relationship-associations]")) & Node.DOCUMENT_POSITION_FOLLOWING))).toBe(true);
    for(const width of [320,360,375,390,414,768,1024,1440]){
      await page.setViewportSize({width,height:844});
      await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(2);
      await expect.poll(()=>header.locator("[data-workspace-back-action]").evaluate(el=>getComputedStyle(el).position)).toBe("fixed");
      await expect.poll(()=>header.locator("[data-workspace-back-action] button").evaluate(el=>{const rect=el.getBoundingClientRect();const dock=document.querySelector("[data-mobile-bottom-nav]");const top=dock&&getComputedStyle(dock).visibility!=="hidden"&&getComputedStyle(dock).display!=="none"?dock.getBoundingClientRect().top:innerHeight;return rect.width>=44&&rect.height>=44&&rect.left>=0&&rect.right<=innerWidth+2&&rect.bottom<=top-4;})).toBe(true);
      await page.screenshot({path:testInfo.outputPath("relations-layout-"+width+".png"),fullPage:true});
    }
    // Audit the rendered account workspace in both themes and languages.
    for(const language of ["fr","en"]){
      const change=await ctx.request.patch(base+"/api/account/preferences?section=general",{headers:{origin:base,referer:base+"/settings"},data:{locale:language}});
      expect(change.status()).toBe(200);
      for(const scheme of ["light","dark"]){
        await page.setViewportSize({width:390,height:844});
        await page.evaluate(value=>localStorage.setItem("theme",value),scheme);
        await page.goto(listing);
        await expect(page.locator("html")).toHaveClass(new RegExp("\\b"+scheme+"\\b"));
        await expect(root.getByRole("heading",{level:1,name:language==="fr"?"Relations avec les entreprises":"Company relationships",exact:true})).toBeVisible();
        const audit=await new AxeBuilder({page}).include(".relationship-account-workspace").withTags(["wcag2a","wcag2aa","wcag21a","wcag21aa"]).analyze();
        expect(audit.violations.map(v=>({id:v.id,targets:v.nodes.map(n=>n.target)})),language+"/"+scheme+" account workspace").toEqual([]);
        await page.screenshot({path:testInfo.outputPath("relationships-"+language+"-"+scheme+".png"),fullPage:true});
      }
    }
    // Association and admission views are read only here: a single disclosure
    // opens each real account endpoint, without initiating an application/payment.
    const associations=root.locator("[data-relationship-associations]");
    const affiliation=associations.locator("[data-ngo-affiliation-toggle]");
    const admissions=associations.locator("[data-ngo-admission-toggle]");
    await expect(affiliation).toHaveAccessibleName("My association records");
    await expect(admissions).toHaveAccessibleName("Open admissions");
    await expect(affiliation).toHaveAttribute("aria-expanded","false");
    await expect(admissions).toHaveAttribute("aria-expanded","false");
    const affiliationRead=page.waitForResponse(res=>new URL(res.url()).pathname==="/api/account/identity-links"&&res.request().method()==="GET");
    await affiliation.click();
    expect((await affiliationRead).ok()).toBe(true);
    await expect(affiliation).toHaveAttribute("aria-expanded","true");
    await expect(associations.getByText("Ask the administrator to correct the record.",{exact:false})).toBeVisible();
    await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(2);
    await expect(affiliation).toHaveAccessibleName("Close");
    await affiliation.click();
    await expect(affiliation).toHaveAttribute("aria-expanded","false");
    const admissionRead=page.waitForResponse(res=>{const u=new URL(res.url());return u.pathname==="/api/account/identity-link-requests"&&u.searchParams.get("ngoOperation")==="admissions"&&u.searchParams.get("view")==="mine"&&res.request().method()==="GET";});
    await admissions.click();
    expect((await admissionRead).ok()).toBe(true);
    await expect(admissions).toHaveAttribute("aria-expanded","true");
    await expect(associations.getByRole("heading",{name:"My NGO applications",exact:true})).toBeVisible();
    await expect(associations.getByLabel("Organization code (required)",{exact:true})).toBeVisible();
    await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(2);
    await page.screenshot({path:testInfo.outputPath("relations-ngo-disclosure.png"),fullPage:true});
    await expect(admissions).toHaveAccessibleName("Close");
    await admissions.click();
    await expect(admissions).toHaveAttribute("aria-expanded","false");
    // Separate session for the organization administration. Keep the account
    // session untouched and use only the synthetic data created above.
    const adminContext=await browser.newContext({viewport:{width:390,height:844}});
    try {
      const adminLogin=await adminContext.request.post(base+"/api/auth/sign-in",{headers:{origin:base,referer:base+"/auth/sign-in"},data:{email:owner.email,password:process.env.E2E_ADMIN_PASSWORD,organizationId:org,next:"/enterprise-identity-admin"}});
      expect(adminLogin.status()).toBe(200);
      const admin=await adminContext.newPage();
      await admin.goto(base+"/enterprise-identity-admin?"+new URLSearchParams({q:marker+"%_",status:"REFUSED"}));
      const adminRoot=admin.locator(".relationship-admin-workspace");
      const adminList=adminRoot.locator("#identity-relations[data-workspace-section-inline]");
      await expect(adminList).toBeVisible();
      await expect(adminList.locator("[data-admin-relationship-pagination]")).toBeVisible();
      await expect(adminRoot.locator("#identity-invite [data-workspace-section-header]")).toBeVisible();
      expect(await adminRoot.evaluate(el=>Boolean(el.querySelector("#identity-relations").compareDocumentPosition(el.querySelector("#identity-invite"))&Node.DOCUMENT_POSITION_FOLLOWING))).toBe(true);
      await expect.poll(()=>admin.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(2);
      await admin.screenshot({path:testInfo.outputPath("relations-admin-390.png"),fullPage:true});
      await adminRoot.getByRole("link",{name:"Invite a person",exact:true}).click();
      const invite=admin.getByRole("dialog",{name:"Invite a person",exact:true}).and(admin.locator('[data-workspace-section-open="true"]'));
      await expect(invite).toBeVisible();
      await expect(invite.getByLabel("Exact email address",{exact:true})).toBeVisible();
      await admin.keyboard.press("Escape");
      await expect(invite).toHaveCount(0);
      await expect(adminList).toBeVisible();
    }finally{await adminContext.close();}
    await verifyRelationshipZoom(ctx, listing, links[40].id, testInfo);
  }finally{
    try{
      if(ownerId && originalLocale !== undefined) await db.user.update({where:{id:ownerId},data:{locale:originalLocale}});
      await db.enterpriseIdentityLinkEvent.deleteMany({where:{organizationId:org,identityLinkId:{in:links.map(row=>row.id)}}});
      await db.enterpriseIdentityLink.deleteMany({where:{organizationId:org,id:{in:links.map(row=>row.id)}}});
      await db.enterprisePersonIdentity.deleteMany({where:{organizationId:org,id:{in:people.map(row=>row.id)}}});
    }finally{try{await db.$disconnect();}finally{await ctx.close().catch(()=>{});}}
  }
});

// Actual browser zoom, not CSS zoom or a simulated device pixel ratio.
async function verifyRelationshipZoom(owner, listing, linkId, testInfo) {
  const work = await mkdtemp(join(tmpdir(), "dtsc-relations-zoom-"));
  let context;
  try {
    const extension = join(work, "extension");
    await mkdir(extension);
    await writeFile(join(extension, "manifest.json"), JSON.stringify({manifest_version:3,name:"Disposable relationship zoom test",version:"1.0.0",permissions:["tabs"],background:{service_worker:"worker.js"}}));
    await writeFile(join(extension, "worker.js"), "chrome.runtime.onInstalled.addListener(() => {});");
    context = await chromium.launchPersistentContext(join(work,"browser"),{channel:"chromium",headless:true,viewport:null,args:["--window-size=1440,1000","--disable-extensions-except="+extension,"--load-extension="+extension]});
    await context.addCookies(await owner.cookies(base));
    const page = context.pages()[0] || await context.newPage();
    await page.goto(listing);
    await expect(page.locator("[data-relationship-total]")).toBeVisible();
    const worker = context.serviceWorkers()[0] || await context.waitForEvent("serviceworker",{timeout:15000});
    const width = await page.evaluate(()=>innerWidth);
    const actual = await worker.evaluate(async url=>{
      const tabs = await chrome.tabs.query({url:url+"*"});
      const tab = tabs.find(t=>t.active)||tabs[0];
      if(tab?.id===undefined)throw Error("Missing relationship tab");
      await chrome.tabs.setZoomSettings(tab.id,{mode:"automatic",scope:"per-tab"});
      await chrome.tabs.setZoom(tab.id,2);
      return chrome.tabs.getZoom(tab.id);
    },base+"/enterprise-links");
    expect(actual).toBe(2);
    await expect.poll(()=>page.evaluate(()=>innerWidth)).toBeLessThanOrEqual(Math.ceil(width*0.55));
    await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(2);
    await page.screenshot({path:testInfo.outputPath("relations-native-zoom-200.png")});
    await page.goto(listing+"&link="+encodeURIComponent(linkId));
    const detail=page.getByRole("dialog").filter({has:page.locator("[data-dtsc-fullscreen-detail]")});
    await expect(detail).toBeVisible();
    await expect(detail).toContainText("QA identity 40");
    await expect.poll(()=>detail.locator("[data-dtsc-fullscreen-detail]").evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(2);
    await page.screenshot({path:testInfo.outputPath("relations-detail-native-zoom-200.png")});
  } finally { await context?.close(); await rm(work,{recursive:true,force:true}); }
}
