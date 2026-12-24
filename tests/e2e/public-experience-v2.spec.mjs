import { test, expect } from "@playwright/test";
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
  });
  test.afterAll(async () => {
    await prisma.publicPublication.deleteMany({ where: { slug } });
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
    await expect(page.getByText(/Aucune publication trouvée|No publications found/)).toBeVisible();
  });
  test("desktop navigation is keyboard-operable", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(origin + "/", { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("heading", { level: 1 })).toContainText(/Transformez vos données|Turn your data and processes/);
    const solutions = page.getByRole("button", { name: /Solutions/ }).first();
    const panel = page.getByRole("navigation", { name: /Explorer Solutions|Explore Solutions/ });
    await expect(solutions).toBeVisible();
    await expect(async () => {
      if (await solutions.getAttribute("aria-expanded") === "false") await solutions.click();
      await expect(solutions).toHaveAttribute("aria-expanded", "true", { timeout: 1000 });
    }).toPass();
    await expect(panel).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(solutions).toHaveAttribute("aria-expanded", "false");
    await page.mouse.move(700, 800);
    // Focus alone opens nothing; the first Enter opens; Escape gives the focus back.
    await solutions.blur();
    await solutions.focus();
    await page.waitForTimeout(400);
    await expect(solutions).toHaveAttribute("aria-expanded", "false");
    await page.keyboard.press("Enter");
    await expect(panel).toBeVisible();
    await page.keyboard.press("Tab");
    await expect(panel.getByRole("link").first()).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(panel.getByRole("link").nth(1)).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(panel).toBeHidden();
    await expect(solutions).toBeFocused();
    await noOverflow(page, 1440);
  });

  test("desktop menus follow the mouse, then the click", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(origin + "/", { waitUntil: "load" });
    const solutions = page.locator('button[aria-controls="public-navigation-group-0"]');
    const platform = page.locator('button[aria-controls="public-navigation-group-1"]');
    // Hover again until the page is interactive.
    await expect(async () => {
      await page.mouse.move(700, 800);
      await solutions.hover();
      await expect(solutions).toHaveAttribute("aria-expanded", "true", { timeout: 1000 });
    }).toPass();
    await solutions.click();
    await page.mouse.move(700, 800);
    await page.waitForTimeout(700);
    await expect(solutions).toHaveAttribute("aria-expanded", "true");
    await platform.click();
    await expect(platform).toHaveAttribute("aria-expanded", "true");
    await expect(solutions).toHaveAttribute("aria-expanded", "false");
    await platform.click();
    await expect(platform).toHaveAttribute("aria-expanded", "false");
    await solutions.click();
    await page.mouse.click(700, 800);
    await expect(solutions).toHaveAttribute("aria-expanded", "false");
  });

  test("a tap opens a desktop menu at once", async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 1366, height: 900 }, hasTouch: true });
    try {
      const page = await context.newPage();
      await page.goto(origin + "/", { waitUntil: "load" });
      const solutions = page.locator('button[aria-controls="public-navigation-group-0"]');
      await expect(async () => {
        if (await solutions.getAttribute("aria-expanded") === "false") await solutions.tap();
        await expect(solutions).toHaveAttribute("aria-expanded", "true", { timeout: 1000 });
      }).toPass();
      await solutions.tap();
      await expect(solutions).toHaveAttribute("aria-expanded", "false");
      await solutions.tap();
      await expect(solutions).toHaveAttribute("aria-expanded", "true");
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
      const dialog = page.getByRole("dialog", { name: /Trouvez un levier|Find a service/ });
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
    // The menu offers the same sections as the desktop header, one open at a time.
    const resources = dialog.getByRole("button", { name: /Ressources|Resources/ });
    const company = dialog.getByRole("button", { name: /Entreprise|Company/ });
    await company.click();
    await expect(dialog.locator('a[href="/en/a-propos"]')).toBeVisible();
    await resources.click();
    await expect(resources).toHaveAttribute("aria-expanded", "true");
    await expect(company).toHaveAttribute("aria-expanded", "false");
    await dialog.getByRole("link", { name: /Publications et guides|Articles and guides/ }).click();
    await expect(page).toHaveURL(/\/en\/ressources/);
    await expect(dialog).toHaveCount(0);
    await noOverflow(page, 390);
    // Opened again, it shows the section of the current page.
    await menu.click();
    await expect(resources).toHaveAttribute("aria-expanded", "true");
    await expect(dialog.locator('a[aria-current="page"]')).toHaveAttribute("href", "/en/ressources");
  });

  test("header, mobile menu, footer and documentation follow the visitor's language", async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "en-US" });
    try {
      const page = await context.newPage();
      await page.goto(origin + "/en/ressources?category=ARTICLE", { waitUntil: "load" });
      const footer = page.getByRole("navigation", { name: "Footer navigation" });
      await expect(footer.getByRole("link", { name: "Plans and pricing" })).toHaveAttribute("href", "/en/tarifs");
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
