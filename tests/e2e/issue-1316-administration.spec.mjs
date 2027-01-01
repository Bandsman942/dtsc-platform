import { expect, test } from "./support/test.mjs";
import { confirmIdentity } from "./support/identity.mjs";
import { Prisma, PrismaClient } from "@prisma/client";
import { designRgb } from "../../scripts/lib/design-contract.mjs";

test("Administration 2.0 · internal workflows, filtered totals and navigation", async ({ browser }, testInfo) => {
  const base = process.env.E2E_BASE_URL;
  const url = new URL(process.env.DATABASE_URL);
  if (process.env.CI !== "true" || base !== "http://127.0.0.1:3000" ||
      !["127.0.0.1","localhost"].includes(url.hostname) || url.pathname !== "/dtsc_browser_acceptance" ||
      !process.env.E2E_ADMIN_EMAIL?.endsWith("@example.test")) throw new Error("Requires the isolated browser fixture");
  test.setTimeout(420000);
  const db = new PrismaClient();
  const prefix = "qa1316-" + Date.now();
  const email = prefix + "@example.test";
  const org = "dtsc-internal";
  const ctx = await browser.newContext();
  const headers = { origin: base, referer: base + "/admin" };
  const admin = await db.user.findUniqueOrThrow({ where: { email: process.env.E2E_ADMIN_EMAIL } });
  const planId = prefix + "-plan";
  const employeeId = prefix + "-coo";
  try {
    await db.organization.upsert({ where:{id:org}, update:{}, create:{ id:org, name:"DTSC",slug:org,organizationType:"DTSC_INTERNAL",status:"ACTIVE" } });
    await db.user.create({ data:{ id:prefix,email,name:"QA Console",passwordHash:admin.passwordHash,role:"ADMIN",status:"ACTIVE",locale:"fr" } });
    await db.organizationMember.create({ data:{ organizationId:org,userId:prefix,role:"MEMBER",status:"ACTIVE",joinedAt:new Date() } });
    await db.hrcfoEmployee.create({data:{id:prefix,userId:prefix,fullName:"QA Console",department:"QA",jobTitle:"CEO",positionCode:"CEO"}});
    await db.billingPlan.create({data:{id:planId,name:"QA Console",slug:planId,description:"QA",priceUsd:10,dailyMessageLimit:10,dailyTokenLimit:100}});
    const rows = Array.from({length:21},(_,i)=>({id:prefix+i,name:prefix+" client "+i,organizationType:"CLIENT",status:"ACTIVE"}));
    await db.organization.createMany({data:rows});
    await db.organizationSubscription.createMany({data:rows.map(row=>({organizationId:row.id,planId,status:"ACTIVE"}))});
    await db.organizationSubscription.createMany({ data: Array.from({ length: 21 }, (_, i) => ({
      organizationId: rows[0].id, planId, status: "EXPIRED", updatedAt: new Date(Date.UTC(2020, 0, i + 1)),
    })) });
    await db.invoice.createMany({ data: Array.from({ length: 103 }, (_, i) => ({
      id: prefix + "-inv-" + i, number: prefix + "-inv-" + i, userId: prefix, planName: "Test",
      category: "HR_CFO_TRANSACTION", amount: 12.75, issuedAt: new Date(Date.UTC(2023, 0, i + 1)),
    })) });
    await db.hrcfoEmployee.create({ data: { id: employeeId, fullName: prefix, department: "QA", jobTitle: "COO", positionCode: "COO" } });
    const periods = Array.from({ length: 14 }, (_, i) => ({ employeeId,
      periodStart: new Date(Date.UTC(2024, 0, i + 1)), periodEnd: new Date(Date.UTC(2024, 0, i + 1)),
      submittedAt: new Date(Date.UTC(2024, 0, i + 1)), status: i ? "SUBMITTED" : "APPROVED", createdById: prefix,
    }));
    await db.dtscWorkSubmission.createMany({ data: periods.map(period => ({ ...period, validatedMinutes: period.status === "APPROVED" ? 60 : null })) });
    await db.hrcfoPayroll.createMany({ data: periods.map(period => ({ ...period, status: period.status === "SUBMITTED" ? "PENDING_APPROVAL" : "VALIDATED", workflowVersion: 1, requiredApproverCode: "CEO", grossAmount: 30, netAmount: 30 })) });
    await db.hrcfoExpense.createMany({ data: ["USD","CDF"].map((currency,i) => ({
      id: prefix + currency, title: "QA", category: "QA", requesterName: "QA", status: "VALIDATED",
      transactionDate: new Date("2024-03-01T10:00:00Z"), currency, amount: i ? 23456.78 : 1234.56,
      transactionCategory: "IN", transactionType: "SUBSCRIPTION", sourceType: "PAYMENT", sourceId: prefix + currency,
    })) });
    // #1318: more rows than any preloaded page, dated outside the executive period checked below.
    await db.hrcfoExpense.createMany({ data: Array.from({ length: 70 }, (_, i) => ({
      id: prefix + "-eur-" + i, title: "QA total", category: "QA", requesterName: "QA", status: "VALIDATED",
      transactionDate: new Date("2024-04-01T10:00:00Z"), currency: "EUR", amount: 1.1,
      transactionCategory: "IN", transactionType: "MANUAL",
    })) });
    const signed = await ctx.request.post(base + "/api/auth/sign-in",{headers,timeout:100000,
      data:{email,password:process.env.E2E_ADMIN_PASSWORD,organizationId:org,next:"/admin"}});
    expect(signed.ok(), "sign-in HTTP " + signed.status()).toBeTruthy();
    const session = await signed.json();
    expect(session.ok).toBe(true);
    expect(Boolean(session.mfaRequired || session.mfaEnrollmentRequired)).toBe(false);
    const page = await ctx.newPage();
    page.setDefaultNavigationTimeout(120000);
    page.setDefaultTimeout(20000);
    const visit = async (path, inConsole = true) => {
      const response = await page.goto(base+path,{waitUntil:"domcontentloaded"});
      expect(response?.ok(),path+" · HTTP "+response?.status()).toBeTruthy();
      if (inConsole) await expect(page.locator("[data-console-breadcrumb]")).toBeVisible();
    };
    await visit("/admin");
    await expect(page.locator("[data-console-decisions]")).toBeVisible();
    for (const width of [320,360,375,390,414,768,1024,1440]) {
      await page.setViewportSize({width,height:900});
      await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(2);
      if ([390,1440].includes(width)) {
        if (width === 390) await expect(page.locator("[data-mobile-top-nav]")).toHaveCSS("opacity", "1", { timeout: 20000 });
        await page.evaluate(async () => { await document.fonts.ready; await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))); });
        await page.screenshot({ path: testInfo.outputPath("console-"+width+".png") });
      }
    }
    const payroll = page.locator('[data-console-decisions] a[href*="decide-payroll"]');
    await expect(payroll).toBeVisible();
    for (const link of [payroll, page.locator('[data-console-decisions] a[href*="decide-work"]')]) {
      expect(Number(await link.locator("span").first().innerText())).toBeGreaterThanOrEqual(13);
    }
    await page.emulateMedia({ colorScheme: "dark" });
    await expect(page.locator("html")).toHaveClass(/\bdark\b/);
    await expect(payroll).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath("console-dark.png") });
    await page.emulateMedia({ colorScheme: "light" });
    await expect(page.locator("html")).toHaveClass(/\blight\b/);
    await expect(payroll.locator("span").first()).toHaveCSS("background-color", designRgb("warning-soft"));
    await payroll.focus();
    await expect(payroll).toBeFocused();
    // #1434: the decision opens on the same page, and its list holds what the line counts.
    const waiting = Number(await payroll.locator("span").first().innerText());
    await payroll.click();
    await expect(page.locator('[data-console-decision-view="decide-payroll"]').getByRole("button", { name: new RegExp("À approuver|En attente|Pending", "i") }).first()).toContainText(String(waiting));
    await page.getByRole("link", { name: /Retour à « À traiter »/ }).click();
    await expect(payroll).toBeVisible();
    // #1426: the menu leads to each space and back; an old group address opens the space.
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.locator('[data-console-spaces] [data-console-space="clients"]').click();
    await expect(page.locator('[data-console-section-tab="organizations"]')).toHaveAttribute("aria-current", "page");
    await visit("/admin?group=governance");
    await expect(page.locator("[data-console-decisions]")).toBeVisible();
    for (const n of [1,2]) {
      await visit("/admin/subscriptions?search="+prefix+"&pageSize=20&page="+n);
      await expect(page.locator("#billing-subscriptions")).toContainText("210.00 USD");
      await expect(page.locator('input[name="pageSize"]')).toHaveCount(0);
    }
    const missing = await ctx.request.get(base + "/api/admin/internal-registers/console/unknown");
    expect(missing.status()).toBe(404);
    const history = await ctx.request.get(base + "/api/admin/internal-registers/console/subscription-history?organizationId=" + rows[0].id + "&page=2");
    expect(history.ok()).toBeTruthy();
    const older = await history.json();
    expect(older.pagination.total).toBe(22);
    expect(older.items).toHaveLength(2);
    expect(older.items[0].priceUsd).toBeNull();
    await visit("/admin/organizations?search="+prefix+"&pageSize=20");
    const exportResult = await ctx.request.get(base+"/api/admin/exports/organizations?version=2&search="+prefix);
    expect(exportResult.ok()).toBeTruthy();
    expect((await exportResult.text()).trim().split("\n")).toHaveLength(22);
    const target = base+"/api/admin/client-organizations/"+rows[0].id;
    const transition = { action:"set_status",status:"SUSPENDED",expectedStatus:"ACTIVE" };
    expect((await ctx.request.patch(target,{headers,data:transition})).status()).toBe(400);
    expect((await ctx.request.patch(target,{headers,data:{...transition,reason:"Sans confirmation"}})).status()).toBe(428);
    await confirmIdentity(ctx);
    expect((await ctx.request.patch(target,{headers,data:{...transition,reason:"Recette locale"}})).status()).toBe(200);
    expect((await ctx.request.patch(target,{headers,data:{...transition,reason:"Double envoi"}})).status()).toBe(409);
    await visit("/admin/visits?period=200");
    await visit("/admin/ceo?panel=executive&ceoStart=2024-03-01&ceoEnd=2024-03-01");
    await expect(page.locator("[data-console-views] [aria-current]")).toHaveText("Synthèse");
    await expect(page.getByText("23456.78 CDF · 1234.56 USD", { exact:true }).first()).toBeVisible();
    for (const [route, key, pending, approvedStatus] of [["work-submissions","submissions","SUBMITTED","APPROVED"], ["payroll-approvals","payrolls","PENDING_APPROVAL","VALIDATED"]]) {
      const endpoint = base+"/api/admin/ceo/"+route+"?search="+prefix;
      const response = await ctx.request.get(endpoint + "&status=" + pending + "&page=2");
      expect(response.status(), route).toBe(200);
      const result = await response.json();
      expect(result.pagination.total).toBe(13);
      expect(result.counts[approvedStatus]).toBe(1);
      expect(result[key]).toHaveLength(1);
      const approved = await ctx.request.get(endpoint+"&status="+approvedStatus);
      expect((await approved.json())[key][0].status).toBe(approvedStatus);
      expect((await ctx.request.get(endpoint.replace("/ceo/", "/coo/"))).status()).toBe(403);
    }
    await visit("/admin/hr-cfo?panel=invoices");
    await page.locator("[data-dtsc-hrcfo-invoices] input[type=search]").fill(prefix+"-inv-0");
    await expect(page.getByText(prefix+"-inv-0", {exact:true}).first()).toBeVisible();
    const paid = { status: { in: ["VALIDATED", "PAID"] } };
    const [expenseCount, eur, payrollSum] = await Promise.all([
      db.hrcfoExpense.count(),
      db.hrcfoExpense.aggregate({ where: { ...paid, currency: "EUR", transactionCategory: "IN" }, _sum: { amount: true } }),
      db.hrcfoPayroll.aggregate({ where: paid, _sum: { netAmount: true } }),
    ]);
    expect(expenseCount).toBeGreaterThanOrEqual(72);
    // #1512: the total of a register counts every row, and the money has its own view.
    await visit("/admin/hr-cfo?focus=transactions");
    await expect(page.locator("[data-console-server-pagination] p")).toContainText(new RegExp("^\\s*" + expenseCount.toLocaleString("fr-FR") + " élément"));
    await visit("/admin/hr-cfo?panel=treasury");
    const finance = page.locator("[data-dtsc-treasury-workspace]");
    await expect(finance).toContainText(eur._sum.amount.toFixed(2) + " EUR");
    await expect(finance).toContainText(payrollSum._sum.netAmount.toFixed(2) + " USD");
    await visit("/admin/subscriptions?paymentStatus=FAILED&from=2026-12-01T00:00:00.000Z&until=2026-12-20T22:59:59.999Z");
    const period = page.locator("[data-console-active-period]");
    await expect(period).toContainText("Période des paiements");
    await period.getByRole("link", { name: "Retirer la période" }).click();
    await expect(period).toHaveCount(0);
    expect(new URL(page.url()).searchParams.get("paymentStatus")).toBe("FAILED");
    expect(new URL(page.url()).searchParams.has("from")).toBe(false);
    const newsletter = { subject: "QA " + prefix, content: "Contenu de recette " + prefix };
    const mailing = base + "/api/admin/newsletter-broadcast";
    expect((await ctx.request.post(mailing, { headers: { origin: "https://example.test" }, data: newsletter })).status()).toBe(403);
    await confirmIdentity(ctx);
    // Queued, not sent yet: 202 since #1508. Without any subscriber there is nothing to queue.
    expect([202, 409]).toContain((await ctx.request.post(mailing, { headers, data: newsletter })).status());
    const repeated = await ctx.request.post(mailing, { headers, data: newsletter });
    expect(repeated.status()).toBe(409);
    expect((await repeated.json()).reasonCode).toBe("NEWSLETTER_REPEAT_BLOCKED");
    await visit("/admin/users?focus=users-newsletter");
    const newsletters = await ctx.request.get(base + "/api/admin/newsletter-subscribers");
    expect((await newsletters.json()).pagination.pageSize).toBe(8);
    const candidates = await ctx.request.get(base+"/api/admin/internal-registers/console/admin-candidates?search="+email);
    expect((await candidates.json()).users[0].id).toBe(prefix);
    await db.organizationMember.create({ data: {
      organizationId: rows[1].id, userId: prefix, role: "ADMIN_ENTREPRISE", status: "INVITED",
    } });
    const filtered = await ctx.request.get(base + "/api/admin/internal-registers/console/admin-candidates?" +
      new URLSearchParams({ organizationId: rows[1].id, search: email }));
    expect(filtered.ok()).toBeTruthy();
    expect((await filtered.json()).pagination.total).toBe(0);
    await visit("/admin/platform-settings?focus=platform-history");
    await visit("/admin/legal");
    await visit("/admin/security-audit?source=API&result=ERROR");
    await visit("/admin/content?published=archived");
    await visit("/admin/access");
    for (const role of ["MANAGER", "SUPPORT"]) {
      await expect(page.locator('input[name="' + role + '"][type="checkbox"]')).toHaveCount(17);
    }
    await page.route("**/api/admin/access", route => route.abort());
    await page.locator('input[name="SUPPORT"][value="visits"]').click();
    const saveAccess = page.locator("[data-role-access-changes]").getByRole("button", { name: "Enregistrer", exact: true });
    await saveAccess.click();
    await expect(page.getByText("Connexion interrompue. Votre choix est conservé", { exact: false }).first()).toBeVisible();
    await expect(saveAccess).toBeEnabled();
    await page.unroute("**/api/admin/access");
    const snapshot = await db.appSetting.findUnique({ where: { id: "global" } });
    const accessBlocks = await page.locator('input[name="MANAGER"]').evaluateAll(inputs => inputs.map(input => input.value));
    await confirmIdentity(ctx);
    try {
      const updated = await ctx.request.patch(base + "/api/admin/access", { headers, data: { MANAGER: accessBlocks, SUPPORT: [] } });
      expect(updated.ok()).toBeTruthy();
      const stored = await db.appSetting.findUniqueOrThrow({ where: { id: "global" } });
      expect(stored.adminRoleAccess.MANAGER).toEqual(accessBlocks);
    } finally {
      if (snapshot) {
        await db.appSetting.update({ where: { id: "global" }, data: { adminRoleAccess: snapshot.adminRoleAccess ?? Prisma.JsonNull } });
      } else {
        await db.appSetting.deleteMany({ where: { id: "global" } });
      }
    }
    const refs = await ctx.request.get(base + "/api/admin/internal-registers/console/operation-references?field=linkedEntityId&search=" + prefix);
    expect(refs.ok()).toBeTruthy();
    expect((await refs.json()).options).toEqual([]);
    await page.goto(base + "/admin/module-maturity?validation=pending");
    await expect(page.locator("a[href='/admin/module-maturity']").filter({hasText:"Preuves en attente"})).toBeVisible();
    const profile=await ctx.request.get(base+"/api/admin/exports/audit?version=2&source=API&result=ERROR");
    expect(profile.ok()).toBeTruthy();
    expect(await profile.text()).toContain('"Événement"');
    // #1320: business labels, mobile accounts, browser Back and the main action in dark mode.
    await visit("/admin/users?search=" + email);
    await page.locator("[data-list-filters]").click();
    const panel1426 = page.locator("[data-list-filter-panel]");
    for (const label of ["Administrateur", "Suspendu"]) await expect(panel1426.getByText(label, { exact: true })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(panel1426).toHaveCount(0);
    await page.setViewportSize({ width: 390, height: 844 });
    // #1533: one sheet for every width. It has its own address, so Back closes it.
    const accounts = page.locator("[data-account-list]");
    const account = page.locator("[data-console-record]");
    await accounts.locator("a").first().click();
    await expect(account).toBeVisible();
    await account.getByRole("button", { name: "Limites de l’assistant" }).click();
    const limits = page.getByRole("dialog", { name: /Limites/ });
    await limits.getByLabel("Messages par jour").fill("77");
    await limits.getByRole("button", { name: "Enregistrer", exact: true }).click();
    await expect.poll(async () => (await db.user.findUniqueOrThrow({ where: { id: prefix } })).dailyMessageLimit).toBe(77);
    // The save refreshes the page: the detail stays open and Back still closes it, on the same address.
    await expect(account).toBeVisible();
    await page.goBack();
    await expect(account).toHaveCount(0);
    expect(new URL(page.url()).pathname).toBe("/admin/users");
    await accounts.locator("a").first().click();
    await expect(account).toBeVisible();
    await account.getByRole("link", { name: "Retour à la liste" }).click();
    await expect(account).toHaveCount(0);
    await page.setViewportSize({ width: 1440, height: 900 });
    // #1512: the list of a register, its form in one step, and Back that never loses what was typed.
    await visit("/admin/hr-cfo?focus=transactions");
    await page.getByRole("button", { name: "Ajouter", exact: true }).first().click();
    const form = page.getByRole("dialog", { name: /Transactions/ });
    const field = form.getByLabel(/Libellé/);
    await field.fill("Saisie en cours " + prefix);
    await page.goBack();
    const leaving = page.getByRole("dialog", { name: "Quitter le formulaire ?" });
    await leaving.getByRole("button", { name: "Continuer la saisie" }).click();
    await expect(field).toHaveValue("Saisie en cours " + prefix);
    await page.goBack();
    await leaving.getByRole("button", { name: "Quitter sans enregistrer" }).click();
    await expect(form).toHaveCount(0);
    expect(new URL(page.url()).pathname + new URL(page.url()).search).toBe("/admin/hr-cfo?focus=transactions");
    await visit("/admin/users?search=" + email);
    const apply = page.getByRole("button", { name: "Créer un compte", exact: true });
    for (const colorScheme of ["dark", "light"]) {
      await page.emulateMedia({ colorScheme });
      await expect(page.locator("html")).toHaveClass(new RegExp("\\b" + colorScheme + "\\b"));
      await expect(apply).toHaveCSS("background-color", designRgb("action", colorScheme));
      await expect(apply).toHaveCSS("color", designRgb("action-text", colorScheme));
    }
    // #1322: registered colours produce their hover and opacity forms, and Console controls reach 44 px.
    const chip = page.locator("[data-list-tools]").getByRole("button", { name: "Manager", exact: true });
    await expect(chip).toHaveCSS("background-color", designRgb("surface"));
    await chip.hover();
    await expect(chip).toHaveCSS("background-color", designRgb("soft"));
    await page.setViewportSize({ width: 390, height: 844 });
    for (const path of ["/admin/users", "/admin/subscriptions?search=" + prefix, "/admin/platform-settings", "/admin/security-audit", "/admin/security-audit?focus=security-access"]) {
      await visit(path);
      const small = await page.locator("main").first().evaluate(main => [...main.querySelectorAll("button, select, summary, input:not([type=checkbox]):not([type=radio]):not([type=hidden]):not([type=file])")]
        .map(element => ({ box: element.getBoundingClientRect(), name: element.getAttribute("aria-label") || element.textContent?.trim() || element.getAttribute("name") }))
        .filter(({ box }) => box.width > 1 && box.height > 1 && box.height < 43.5).map(({ box, name }) => name + " · " + Math.round(box.height)));
      expect(small, path).toEqual([]);
    }
    await visit("/ressources", false);
    await expect(page.locator('main form button[type="submit"]').first()).toHaveCSS("background-color", designRgb("action"));
    await page.setViewportSize({ width: 1440, height: 900 });
    await db.user.update({ where: { id: prefix }, data: { locale: "en" } });
    await visit("/admin");
    await expect(page.locator("[data-console-decisions]")).toBeVisible();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("To do");
    for (const [path, texts] of [
      ["/admin/overview", ["Active client organizations", "Platform health"]],
      ["/admin/users?search=" + email, ["Accounts", "Administrator"]],
      ["/admin/subscriptions?search=" + prefix, ["Active"]],
      ["/admin/access", ["Access", "Security and log"]],
      ["/admin/platform-settings?focus=platform-preferences", ["Maintenance mode"]],
    ]) {
      await visit(path);
      const main = page.locator("main").first();
      for (const text of texts) await expect(main).toContainText(text);
      await expect(main).not.toContainText(/Enregistrer|Aucun |Utilisateurs|Entreprises|Droits d’administration|Vue générale/);
    }
  } finally {
    await ctx.close();
    await db.organizationSubscription.deleteMany({where:{planId}});
    await db.organizationMember.deleteMany({where:{userId:prefix,organizationId:{startsWith:prefix}}});
    await db.organization.deleteMany({where:{id:{startsWith:prefix}}});
    await db.billingPlan.deleteMany({where:{id:planId}});
    await db.hrcfoExpense.deleteMany({where:{id:{startsWith:prefix}}});
    await db.invoice.deleteMany({where:{userId:prefix}});
    await db.dtscWorkSubmission.deleteMany({where:{employeeId}});
    await db.hrcfoPayroll.deleteMany({where:{employeeId}});
    await db.hrcfoEmployee.deleteMany({where:{id:{in:[prefix,employeeId]}}});
    await db.organizationMember.deleteMany({where:{userId:prefix}});
    await db.user.deleteMany({where:{id:prefix}});
    await db.$disconnect();
  }
});
