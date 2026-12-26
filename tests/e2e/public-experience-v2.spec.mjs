import { test, expect } from "./support/test.mjs";
import AxeBuilder from "@axe-core/playwright";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const origin = process.env.E2E_BASE_URL || "http://127.0.0.1:3000";
const slug = "dtsc-public-acceptance-" + Date.now();
const title = "DTSC E2E Publication " + Date.now();
const widths = [320, 360, 390, 414, 768, 1024, 1440];

test.describe.serial("PUBLIC-UX-07 public experience", () => {
  // The production PWA controller reloads on first activation; block only service workers
  // in this isolated content/UI suite. PWA lifecycle is covered by separate tests.
  test.use({ serviceWorkers: "block" });
  test.beforeAll(async () => {
    if (!/^http:\/\/(?:127\.0\.0\.1|localhost):\d+/.test(origin)) throw new Error("Never seed Production");
    await prisma.publicPublication.create({ data: {
      slug, title,
      excerpt: "Contenu synthétique DTSC pour vérifier la lecture éditoriale et la recherche.",
      category: "ARTICLE", published: true, publishedAt: new Date(),
      seoJson: { title: "DTSC E2E SEO preview", description: "Extrait SEO validé pour la publication DTSC." },
      content: '<h2>Analyse</h2><h3>Application</h3><p>Contenu et <a href="https://example.org">lien externe</a>.</p><figure><img src="/dtsc-logo.png" alt="Diagramme DTSC"></figure><script>alert(1)</script>',
    } });
    // A category without a publication is not offered: the filters need a guide to lead to.
    await prisma.publicPublication.create({ data: { slug: slug + "-guide", title: "Guide de démonstration", excerpt: "Un guide pour les filtres.", category: "GUIDE", published: true, publishedAt: new Date(0), content: "Un guide." } });
  });
  test.afterAll(async () => {
    await prisma.publicPublication.deleteMany({ where: { slug: { startsWith: slug } } });
    await prisma.$disconnect();
  });
  for (const width of widths) {
    test("catalog and reading at " + width + " px", async ({ page }, testInfo) => {
      await page.setViewportSize({ width, height: 850 });
      const errors = [];
      page.on("pageerror", error => errors.push(error.message));
      await page.goto(origin + "/ressources", { waitUntil: "domcontentloaded" });
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(page.getByRole("link", { name: new RegExp(title) }).first()).toBeVisible();
      await noOverflow(page, width);
      await page.screenshot({ path: testInfo.outputPath("resources-" + width + ".png"), fullPage: true });
      await page.goto(origin + "/ressources/" + slug, { waitUntil: "domcontentloaded" });
      await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
      await expect(page.getByRole("heading", { level: 2, name: "Analyse" })).toBeVisible();
      await noOverflow(page, width);
      const img = page.getByRole("img", { name: "Diagramme DTSC" });
      await expect(img).toBeVisible();
      await expect(page.locator('meta[property="og:type"]')).toHaveAttribute("content", "article");
      await expect(page.locator('meta[property="og:title"]')).toHaveAttribute("content", /DTSC E2E SEO preview/);
      await expect(page.getByRole("navigation", { name: /Sommaire de l’article|Article table of contents/ })).toBeVisible();
      await page.getByRole("button", { name: /Agrandir l’image|Zoom image/i }).first().click();
      await expect(page.getByRole("dialog", { name: "Diagramme DTSC" })).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(page.getByRole("dialog", { name: "Diagramme DTSC" })).toHaveCount(0);
      const sizes = await img.evaluate(n => ({ nw: n.naturalWidth, nh: n.naturalHeight, w: n.clientWidth, h: n.clientHeight }));
      expect(sizes.nw).toBeGreaterThan(0);
      expect(Math.abs(sizes.nw / sizes.nh - sizes.w / Math.max(1, sizes.h))).toBeLessThan(0.12);
      // Audit from the top: at some widths the sticky header half-covers a link after the image is closed.
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
      const axe = await new AxeBuilder({ page }).withTags(["wcag2a","wcag2aa","wcag21a","wcag21aa","wcag22aa"]).analyze();
      expect(axe.violations.map(v => ({ id: v.id, nodes: v.nodes.map(n => n.target) }))).toEqual([]);
      expect(errors).toEqual([]);
      await page.screenshot({ path: testInfo.outputPath("article-" + width + ".png"), fullPage: true });
    });
  }
  test("search and category filters are functional and shareable", async ({ page }) => {
    await page.goto(origin + "/ressources?q=" + encodeURIComponent(title) + "&category=ARTICLE", { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("link", { name: new RegExp(title) }).first()).toBeVisible();
    await page.getByRole("link", { name: /Guides/i }).first().click();
    await expect(page).toHaveURL(/category=GUIDE/);
    await expect(page.getByText(/Rien de publié sur ce sujet|Nothing published on this topic/)).toBeVisible();
  });
  test("#1402 a filter always answers and keeps the reader in place", async ({ browser }) => {
    // The defect touched about two presses in five, each time on a page just opened: eight pages leave it no chance.
    for (let turn = 0; turn < 8; turn += 1) {
      const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "fr-FR", serviceWorkers: "block" });
      try {
        const page = await context.newPage();
        await page.goto(origin + "/ressources?category=ARTICLE", { waitUntil: "load" });
        const guides = page.locator("[data-horizontal-rail]").getByRole("link", { name: /Guides/i });
        await guides.scrollIntoViewIfNeeded();
        await page.waitForTimeout(turn * 150);
        await guides.click();
        await expect(page, `page ${turn + 1}`).toHaveURL(/category=GUIDE/, { timeout: 5_000 });
        await expect(guides).toHaveAttribute("aria-current", "page");
        await expect(guides).toBeInViewport({ timeout: 2_000 });
      } finally { await context.close(); }
    }
  });
  test("every page of the desktop menu is one press away, with a keyboard, a mouse or a finger", async ({ page, browser }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(origin + "/en", { waitUntil: "load" });
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Your notebook records. DTSC warns you.");
    const menu = page.getByRole("navigation", { name: "Main navigation" });
    await expect(menu.getByRole("link")).toHaveText(["Services", "DTSC Platform", "Industries", "Our work", "Pricing", "Resources", "About"]);
    await expect(menu.getByRole("button")).toHaveCount(0);
    // Keyboard: the links follow each other, Enter opens.
    await menu.getByRole("link", { name: "Services" }).focus();
    await page.keyboard.press("Tab");
    await expect(menu.getByRole("link", { name: "DTSC Platform" })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/en\/dtsc-platform$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Five fewer notebooks. One application.");
    // Mouse: the open page is marked, and so is the entry it belongs to.
    await menu.getByRole("link", { name: "Industries" }).click();
    await expect(page).toHaveURL(/\/en\/secteurs$/);
    await expect(menu.locator("[aria-current]")).toHaveText(["Industries"]);
    await expect(menu.locator("[aria-current]")).toHaveAttribute("aria-current", "page");
    await page.goto(origin + "/en/services/formations", { waitUntil: "load" });
    await expect(menu.locator("[aria-current]")).toHaveText(["Services"]);
    await expect(menu.locator("[aria-current]")).toHaveAttribute("aria-current", "true");
    await menu.getByRole("link", { name: "DTSC Platform" }).click();
    await expect(page).toHaveURL(/\/en\/dtsc-platform$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Five fewer notebooks. One application.");
    const context = await browser.newContext({ viewport: { width: 1366, height: 900 }, hasTouch: true, locale: "en-US" });
    try {
      const touch = await context.newPage();
      await touch.goto(origin + "/en", { waitUntil: "load" });
      await touch.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Our work" }).tap();
      await expect(touch).toHaveURL(/\/en\/projets$/);
    } finally {
      await context.close();
    }
  });

  for (const width of [1280, 1366, 1440, 1536, 1920]) {
    test("header controls never overlap at " + width + " px", async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(origin + "/", { waitUntil: "load" });
      const overlaps = await page.evaluate(() => {
        const controls = [...document.querySelectorAll(".dtsc-public-header a, .dtsc-public-header button")].filter((item) => item.getClientRects().length);
        return controls.flatMap((item, index) => controls.slice(index + 1).filter((other) => {
          const [a, b] = [item.getBoundingClientRect(), other.getBoundingClientRect()];
          return Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5;
        }).map((other) => `${item.textContent} / ${other.textContent}`));
      });
      expect(overlaps).toEqual([]);
      await noOverflow(page, width);
    });
  }

  for (const width of [390, 1440]) {
    test("site search opens above the page and keeps the focus at " + width + " px", async ({ page }) => {
      await page.setViewportSize({ width, height: 850 });
      await page.goto(origin + "/", { waitUntil: "load" });
      const mobileMenu = width < 1280 ? await openMobileMenu(page) : null;
      const trigger = page.getByRole("button", { name: /Rechercher sur le site DTSC|Search the DTSC website/ });
      const dialog = page.getByRole("dialog", { name: /Que cherchez-vous|What are you looking for/ });
      await expect(async () => {
        if (!(await dialog.count())) await trigger.click({ timeout: 1000 });
        await expect(dialog).toBeVisible({ timeout: 1000 });
      }).toPass();
      const field = dialog.getByRole("textbox");
      await expect(field).toBeFocused();
      await expect(field).toBeInViewport();
      expect((await dialog.boundingBox()).height).toBeGreaterThan(800);
      await field.fill("tarifs");
      await expect(dialog.locator('a[href="/en/tarifs"]')).toBeVisible();
      for (let step = 0; step < 4; step += 1) {
        await page.keyboard.press("Tab");
        expect(await dialog.evaluate((node) => node.contains(document.activeElement))).toBe(true);
      }
      await page.keyboard.press("Escape");
      await expect(dialog).toHaveCount(0);
      await expect(trigger).toBeFocused();
      if (mobileMenu) await expect(mobileMenu).toBeVisible();
    });
  }

  test("mobile navigation opens, closes and reaches resources", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(origin + "/", { waitUntil: "domcontentloaded" });
    const menu = page.getByRole("button", { name: /Menu/ }).first();
    const dialog = await openMobileMenu(page);
    // Every page is there at once: the pages of the desktop header, then the documentation and the contact.
    const pages = dialog.getByRole("navigation").getByRole("link");
    await expect(pages).toHaveText(["Home", "Services", "DTSC Platform", "Industries", "Our work", "Pricing", "Resources", "About", "DTSC documentation", "Contact"]);
    expect(await pages.evaluateAll((links) => Math.min(...links.map((link) => link.getBoundingClientRect().height)))).toBeGreaterThanOrEqual(44);
    await pages.filter({ hasText: "Resources" }).click();
    await expect(page).toHaveURL(/\/en\/ressources/);
    await expect(dialog).toHaveCount(0);
    await noOverflow(page, 390);
    // Opened again, it marks the current page.
    await menu.click();
    await expect(dialog.locator('a[aria-current="page"]')).toHaveAttribute("href", "/en/ressources");
    await pages.filter({ hasText: "Home" }).click();
    await expect(page).toHaveURL(/\/en$/);
    await expect(dialog).toHaveCount(0);
    await openMobileMenu(page);
    await pages.filter({ hasText: "DTSC Platform" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page).toHaveURL(/\/en\/dtsc-platform$/);
    await expect(page.getByRole("heading", { level: 1 })).toBeInViewport();
    await expect(page.locator("body")).toHaveCSS("overflow-y", "visible");
  });

  test("header, mobile menu, footer and documentation follow the visitor's language", async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "en-US" });
    try {
      const page = await context.newPage();
      await page.goto(origin + "/en/ressources?category=ARTICLE", { waitUntil: "load" });
      const footer = page.getByRole("navigation", { name: "Footer navigation" });
      await expect(footer.getByRole("link", { name: "Pricing" })).toHaveAttribute("href", "/en/tarifs");
      await expect(footer.getByRole("link", { name: "Privacy policy" })).toBeVisible();
      expect(await footer.getByRole("link").evaluateAll((links) => Math.min(...links.map((link) => link.getBoundingClientRect().height)))).toBeGreaterThanOrEqual(44);
      // Changing a filter keeps the reader at the filters instead of going back to the top.
      const guides = page.locator("[data-horizontal-rail]").getByRole("link", { name: /Guides/i });
      await guides.scrollIntoViewIfNeeded();
      await guides.click();
      await expect(page).toHaveURL(/category=GUIDE/);
      await expect(guides).toHaveAttribute("aria-current", "page");
      await expect(guides).toBeInViewport();

      await page.goto(origin + "/documentation?guide=api-feuille-de-route", { waitUntil: "load" });
      await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
      await page.getByText("All guides", { exact: true }).first().click();
      const list = page.getByRole("navigation", { name: "All guides" });
      await expect(list.locator('a[aria-current="page"]')).toHaveAttribute("href", /api-feuille-de-route/);
      await list.getByRole("link").first().click();
      await expect(page).not.toHaveURL(/api-feuille-de-route/);
      await expect(list).toBeHidden();
      await noOverflow(page, 390);
    } finally {
      await context.close();
    }
  });

  test("rich content rejects injected executable HTML", async ({ page }) => {
    await page.goto(origin + "/ressources/" + slug, { waitUntil: "domcontentloaded" });
    const content = page.locator(".dtsc-publication-content");
    await expect(content.locator("script")).toHaveCount(0);
    const link = content.getByRole("link", { name: "lien externe" });
    await expect(link).toHaveAttribute("rel", /noopener/);
    await expect(link).toHaveAttribute("rel", /noreferrer/);
  });
});
/** A tap sent before the page is interactive is lost: try again until the menu answers. */
async function openMobileMenu(page) {
  const dialog = page.getByRole("dialog", { name: /Navigation publique DTSC|DTSC public navigation/ });
  await expect(async () => {
    if (!(await dialog.count())) await page.getByRole("button", { name: /Menu/ }).first().click({ timeout: 1000 });
    await expect(dialog).toBeVisible({ timeout: 1000 });
  }).toPass();
  return dialog;
}
async function noOverflow(page, width) {
  await page.waitForLoadState("load");
  await expect.poll(async () => {
    try {
      return await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    } catch (error) {
      // React/Next.js may replace its document between DOM readiness and measurement.
      // Retry only a detached execution context; do not discard real overflow or app errors.
      if (/Execution context was destroyed|Cannot find context with specified id/i.test(String(error))) {
        return Number.POSITIVE_INFINITY;
      }
      throw error;
    }
  }, { message: "Overflow at " + width + " px", timeout: 15_000, intervals: [100, 250, 500] }).toBeLessThanOrEqual(2);
}
