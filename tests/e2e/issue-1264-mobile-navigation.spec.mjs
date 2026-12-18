import { expect, test } from "@playwright/test";

const baseUrl = process.env.E2E_BASE_URL || "http://127.0.0.1:3000";
const organizationId = process.env.E2E_ORGANIZATION_ID || "e2e-erp-professional-org";
const email = process.env.E2E_ADMIN_EMAIL;
const password = process.env.E2E_ADMIN_PASSWORD;
let storageState;

async function assertFloatingBack(page) {
  const back = page.locator("[data-contextual-module-back]:visible");
  await expect(back).toHaveCount(1);
  await expect(page.locator("[data-compact-header-actions] [data-contextual-module-back]")).toHaveCount(0);
  await expect.poll(() => back.evaluate(el => {
    const wrapper = el.parentElement, rect = el.getBoundingClientRect();
    const nav = document.querySelector("[data-mobile-bottom-nav]");
    const sidebar = document.querySelector(".dtsc-desktop-sidebar");
    const visible = node => node && getComputedStyle(node).visibility !== "hidden" && getComputedStyle(node).display !== "none" && node.getBoundingClientRect().height > 0;
    const dockTop = visible(nav) ? nav.getBoundingClientRect().top : innerHeight;
    const left = visible(sidebar) ? sidebar.getBoundingClientRect().right : 0;
    return getComputedStyle(wrapper).position === "fixed" &&
      rect.width >= 44 && rect.height >= 44 &&
      rect.left >= left && rect.left <= left + 32 && rect.right <= innerWidth &&
      rect.bottom <= dockTop - 4 && dockTop - rect.bottom < 80 &&
      el.contains(document.elementFromPoint(rect.x + rect.width/2, rect.y + rect.height/2));
  })).toBe(true);
  return back;
}

async function assertWholeWords(launcher) {
  const failures = await launcher.locator("[data-module-launcher-label]").evaluateAll(labels =>
    labels.flatMap(label => {
      const tile = label.closest("[data-module-navigation-card]");
      const bounds = tile.getBoundingClientRect();
      const text = label.textContent.trim().replace(/\s+/g, " ");
      const words = [...label.querySelectorAll("[data-module-launcher-word]")];
      const problems = [];
      if (words.map(w => w.textContent).join(" ") !== text || !tile.getAttribute("aria-label").endsWith(" " + text)) problems.push("label changed: " + text);
      for (const word of words) {
        const range = document.createRange();
        range.selectNodeContents(word);
        const rects = [...range.getClientRects()];
        const style = getComputedStyle(word);
        if (rects.length !== 1 || style.whiteSpace !== "nowrap" ||
            rects.some(r => r.left < bounds.left - 1 || r.right > bounds.right + 1)) {
          problems.push(text + ": " + word.textContent);
        }
      }
      return problems;
    })
  );
  expect(failures, "Words must remain whole and inside their tiles").toEqual([]);
}

test.describe("#1264 module launcher and safe return", () => {
  test.beforeAll(async ({ browser }) => {
    if (!email || !password) throw new Error("#1264 requires the authorized isolated ERP owner fixture");
    const context = await browser.newContext();
    try {
      const response = await context.request.post(`${baseUrl}/api/auth/sign-in`, {
        data: { email, password, organizationId, next: "/dashboard" },
        headers: { origin: baseUrl, referer: `${baseUrl}/auth/sign-in` },
      });
      expect(response.status()).toBe(200);
      const signedIn = await response.json();
      expect(signedIn.ok).toBe(true);
      expect(Boolean(signedIn.mfaRequired || signedIn.mfaEnrollmentRequired)).toBe(false);
      const sessionResponse = await context.request.get(`${baseUrl}/api/account/security/sessions`);
      expect(sessionResponse.status()).toBe(200);
      expect((await sessionResponse.json()).currentSessionRegistered).toBe(true);
      storageState = await context.storageState();
    } finally {
      await context.close();
    }
  });

  test("#1304 mobile notification actions open without shifting the header", async ({ browser }, testInfo) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, storageState, hasTouch: true });
    try {
      const page = await context.newPage();
      await page.goto(baseUrl + "/notifications");
      const header = page.locator("[data-workspace-module-header]").first();
      const summary = header.locator("[data-module-overflow] > summary");
      const panel = header.locator("[data-module-overflow-panel]");
      const title = header.locator("h1");
      for (const width of [320, 360, 375, 390, 414, 639]) {
        await page.setViewportSize({ width, height: 844 });
        await expect(summary).toBeVisible();
        await expect(panel).toBeHidden();
        const before = await title.boundingBox();
        const headerBefore = await header.boundingBox();
        await summary.tap();
        await expect(panel).toBeVisible();
        const after = await title.boundingBox();
        const headerAfter = await header.boundingBox();
        const popup = await panel.boundingBox();
        expect(Math.abs(after.width - before.width)).toBeLessThanOrEqual(1);
        expect(Math.abs(headerAfter.height - headerBefore.height)).toBeLessThanOrEqual(1);
        expect(popup.x).toBeGreaterThanOrEqual(0);
        expect(popup.x + popup.width).toBeLessThanOrEqual(width);
        expect(popup.y).toBeGreaterThanOrEqual(headerAfter.y + headerAfter.height - 1);
        await expect(summary).toHaveCSS("border-top-width", "0px");
        await expect.poll(async () => (await summary.boundingBox()).height).toBeGreaterThanOrEqual(44);
        for (const href of ["/settings?section=notifications", "/help/standard?guide=notifications"]) {
          const action = panel.locator(`a[href="${href}"]`);
          await expect(action).toBeVisible();
          const hit = await action.evaluate(el => {
            const r = el.getBoundingClientRect();
            return el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
          });
          expect(hit, href).toBe(true);
        }
        if (width === 390) await page.screenshot({ path: testInfo.outputPath("overflow-1304-390.png") });
        await page.keyboard.press("Escape");
        await expect(panel).toBeHidden();
        await expect(summary).toBeFocused();
      }
      await page.setViewportSize({ width: 390, height: 844 });
      await summary.tap();
      await title.tap();
      await expect(panel).toBeHidden();
      await summary.tap();
      await panel.locator('a[href="/help/standard?guide=notifications"]').tap();
      await expect(page).toHaveURL(/\/help\/standard\?guide=notifications/);
      await page.setViewportSize({ width: 1024, height: 844 });
      await page.goto(baseUrl + "/notifications");
      await expect(summary).toBeHidden();
      await expect(header.locator('a[href="/settings?section=notifications"]:visible')).toHaveCount(1);
    } finally {
      await context.close();
    }
  });

  for (const width of [320, 360, 375, 390, 414, 768, 1024, 1440]) {
    test(`direct launcher links at ${width}px`, async ({ browser }, testInfo) => {
      const context = await browser.newContext({ viewport: { width, height: 844 }, storageState, hasTouch: width < 1024 });
      try {
        const page = await context.newPage();
        for (const group of ["PILOTAGE", "AI_COLLABORATION", "ORGANIZATION_ERP", "ACCOUNT_SUPPORT"]) {
          await page.goto(`${baseUrl}/modules?group=${group}`, { waitUntil: "domcontentloaded" });
          const launcher = page.locator("[data-module-launcher]");
          await expect(launcher).toBeVisible();
          const links = launcher.locator("[data-module-navigation-card]");
          expect(await links.count()).toBeGreaterThan(0);
          for (const link of await links.all()) {
            await expect(link).toBeVisible();
            await expect(link.locator("[data-module-launcher-icon]")).toBeVisible();
          }
          await expect(launcher.locator("details, [aria-expanded]")).toHaveCount(0);
          await assertWholeWords(launcher);
          expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(2);
          if (group === "ORGANIZATION_ERP") {
            const subscription = launcher.locator('[data-module-navigation-card="SUBSCRIPTION"] [data-module-launcher-word]');
            await expect(subscription).toHaveText("Abonnement");
            const administration = launcher.locator('[data-module-navigation-card="ENTERPRISE_ADMINISTRATION"] [data-module-launcher-word]');
            await expect(administration).toHaveText(["Administration", "entreprise"]);
            const benefits = launcher.locator('[data-module-navigation-card="RELATIONSHIP_BENEFITS"]');
            await expect(benefits).toHaveCount(1);
            await expect(benefits).toBeVisible();
            await expect(benefits).toHaveAttribute("href", /\/enterprise-relationship-benefits$/);
            if (width === 390) await page.screenshot({ path: testInfo.outputPath("enterprise-launcher.png"), fullPage: true });
          }
        }
        await page.goto(`${baseUrl}/enterprise-modules`, { waitUntil: "domcontentloaded" });
        const erp = page.locator("[data-erp-module-launcher]");
        await expect(erp).toBeVisible();
        await expect(erp.locator("details, [aria-expanded], [data-workspace-section]")).toHaveCount(0);
        const erpLinks = erp.locator("[data-module-navigation-card]");
        expect(await erpLinks.count()).toBeGreaterThan(0);
        const codes = await erpLinks.evaluateAll(links => links.map(link => link.getAttribute("data-module-navigation-card")));
        expect(new Set(codes).size).toBe(codes.length);
        for (const link of await erpLinks.all()) {
          await expect(link).toBeVisible();
          await expect(link.locator("[data-module-launcher-icon]")).toBeVisible();
          expect(await link.getAttribute("href")).toMatch(/^\/(?!\/)/);
        }
        await expect(erp.locator("[data-erp-launcher-group]")).not.toHaveCount(0);
        await assertWholeWords(erp);
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(2);
        if (width === 390) await page.screenshot({ path: testInfo.outputPath("erp-icon-catalog.png"), fullPage: true });
        await page.goto(`${baseUrl}/enterprise-links`, { waitUntil: "domcontentloaded" });
        const relationHeader = page.locator("[data-workspace-module-header]");
        await expect(relationHeader).toHaveCount(1);
        await expect(relationHeader.locator("[data-compact-header-actions]")).toBeVisible();
        await expect(relationHeader.locator("[data-workspace-back-action] > button")).toBeVisible();
        // Preserve the header layout contract used by Relations 2.0 at <=420px.
        await expect(relationHeader.locator(":scope > div:first-child h1")).toBeVisible();
        if (width <= 414) {
          await expect.poll(()=>relationHeader.locator(":scope > div:first-child").evaluate(el=>getComputedStyle(el).flexWrap)).toBe("wrap");
        }
        await assertFloatingBack(page);
        await expect(page.getByRole("heading", { level: 1, name: "Relations avec les entreprises", exact: true })).toHaveCount(1);
        await expect(relationHeader.getByRole("link", { name: "Guide des Relations", exact: true })).toHaveAttribute("href", "/help/standard?guide=company-relationships");
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(2);
        if (width === 390) await page.screenshot({ path: testInfo.outputPath("relationships-single-header.png"), fullPage: true });
        for (const route of ["/notifications", "/billing", "/announcements"]) {
          await page.goto(baseUrl + route, { waitUntil: "domcontentloaded" });
          const back = await assertFloatingBack(page);
          await expect(page.locator("[data-workspace-module-header] [data-workspace-back-action] > button")).toBeVisible();
          if (width === 390 || width === 1440) await page.screenshot({path:testInfo.outputPath("floating-back-"+route.slice(1)+"-"+width+".png")});
          if (route === "/notifications" && width === 390) {
            const input = page.locator("form input[name=q]").first();
            await input.focus();
            await expect(back).toBeHidden();
            await input.blur();
            await assertFloatingBack(page);
            // A taller dock must move the floating return, not cover it.
            // This synthetic geometry exercise complements the real viewports.
            await page.evaluate(()=>window.scrollTo(0,0));
            const dock=page.locator("[data-mobile-bottom-nav]");
            await expect(dock).toBeVisible();
            await assertFloatingBack(page);
            const before=await back.boundingBox();
            expect(before).not.toBeNull();
            const oldPadding=await dock.evaluate(el=>{const old=el.style.paddingTop;el.style.paddingTop="40px";return old;});
            try {
              await assertFloatingBack(page);
              await expect.poll(async()=> (await back.boundingBox()).y).toBeLessThan(before.y-16);
              await page.screenshot({path:testInfo.outputPath("floating-back-tall-dock.png")});
            } finally { await dock.evaluate((el,value)=>{el.style.paddingTop=value;},oldPadding); }
            await assertFloatingBack(page);
          }
        }
      } finally { await context.close(); }
    });
  }

  test("floating return follows the requested internal destination", async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, storageState, hasTouch: true });
    try {
      const page = await context.newPage();
      const destination="/modules?group=PILOTAGE";
      await page.goto(baseUrl+"/notifications?returnTo="+encodeURIComponent(destination));
      const back=await assertFloatingBack(page);
      await back.focus();
      await expect(back).toBeFocused();
      await back.press("Enter");
      await expect(page).toHaveURL(baseUrl+destination);
    } finally { await context.close(); }
  });

  test("inline renewal deep link and modal return remain reachable", async ({ browser }, testInfo) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, storageState, hasTouch: true });
    try {
      const page = await context.newPage();
      await page.goto(`${baseUrl}/billing#renouvellement-entreprise`, { waitUntil: "domcontentloaded" });
      const renewal = page.locator("#renouvellement-entreprise[data-workspace-section-inline]");
      await expect(renewal).toBeVisible();
      await expect(renewal).toHaveAttribute("id", "renouvellement-entreprise");
      await expect(renewal.locator("[data-workspace-section-body]")).toBeVisible();
      await expect(renewal.locator("[data-workspace-section-back]")).toHaveCount(0);
      await expect(page.locator('[role="dialog"][data-workspace-section]')).toHaveCount(0);
      const quickLink = page.locator('a[href="#renouvellement-entreprise"]');
      await expect(quickLink).toBeVisible();
      await quickLink.click();
      await expect(page).toHaveURL(/#renouvellement-entreprise$/);
      await expect.poll(() => renewal.evaluate(el => { const r = el.getBoundingClientRect(); return r.top < innerHeight && r.bottom > 0; })).toBe(true);
      await page.screenshot({ path: testInfo.outputPath("renewal-inline.png") });
      // Preserve the original generic modal return contract on a module still using workspace presentation.
      await page.goto(`${baseUrl}/support#new-ticket`, { waitUntil: "domcontentloaded" });
      const section = page.locator('[data-workspace-section-open="true"]#new-ticket');
      await expect(section).toBeVisible();
      const back = section.locator("[data-workspace-section-back]");
      await expect(back).toBeVisible();
      await expect(page.locator("[data-contextual-module-back]:visible")).toHaveCount(0);
      async function assertReachable() {
        const bounds = await back.boundingBox();
        expect(bounds).not.toBeNull();
        expect(bounds.y).toBeGreaterThan(500);
        expect(bounds.y + bounds.height).toBeLessThanOrEqual(844);
        expect(bounds.height).toBeGreaterThanOrEqual(44);
        expect(await back.evaluate(el => {
          const r = el.getBoundingClientRect();
          return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
        })).toBe(true);
      }
      await assertReachable();
      await page.screenshot({ path: testInfo.outputPath("support-workspace-return.png") });
      await section.evaluate(el => { el.scrollTop = el.scrollHeight; });
      await assertReachable();
      await back.click();
      await expect(section).toHaveCount(0);
      await expect(page.locator("#new-ticket")).toBeVisible();
      await assertFloatingBack(page);
    } finally { await context.close(); }
  });
});
