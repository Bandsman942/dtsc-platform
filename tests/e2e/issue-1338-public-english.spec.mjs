import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const base = process.env.E2E_BASE_URL || "http://127.0.0.1:3000";
const pages = [
  { path: "/", en: "Turn your data and processes into concrete results.", fr: "Transformez vos données et vos processus en résultats concrets.", title: "Consulting, data, AI and digital transformation" },
  { path: "/services", en: "7 digital services to improve business performance.", fr: "7 leviers numériques pour booster la performance des entreprises.", title: "DTSC services — 7 digital services to grow your business | DTSC" },
  { path: "/solutions", en: "Concrete examples attached to the 7 DTSC digital services.", fr: "Des exemples concrets rattachés aux 7 leviers numériques DTSC.", title: "DTSC solutions — AI, Data & BI and digital use cases | DTSC" },
  { path: "/tarifs", en: "Clear plans, with the same prices and limits everywhere.", fr: "Une offre lisible, avec les mêmes prix et limites partout.", title: "DTSC Platform pricing — personal and organization plans | DTSC" },
];
const FRENCH = /[éèêàçùôî]|\b(?:le|la|les|des|du|une|et|ou|pour|avec|vos|votre|nos|notre|est|sont|leviers?|données|mois)\b/i;

/** Visible texts, labels and placeholders of the content, without the parts declared in another language. */
const contentTexts = (page) => page.evaluate(() => {
  const main = document.querySelector("main");
  const own = (node) => node.closest("[lang]") === main;
  const texts = [];
  const walker = document.createTreeWalker(main, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) if (own(walker.currentNode.parentElement) && !walker.currentNode.parentElement.closest("script,style")) texts.push(walker.currentNode.textContent.trim());
  for (const node of main.querySelectorAll("[aria-label],[placeholder],[alt]")) if (own(node)) texts.push(node.getAttribute("aria-label") || "", node.getAttribute("placeholder") || "", node.getAttribute("alt") || "");
  return texts.filter(Boolean);
});
const noOverflow = (page) => expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);

test.use({ serviceWorkers: "block" });

test.describe("English visitor", () => {
  test.use({ locale: "en-US" });

  for (const entry of pages) {
    test(`${entry.path} is entirely in English`, async ({ page }) => {
      test.setTimeout(120000);
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(base + entry.path, { waitUntil: "load" });
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(entry.en);
      await expect(page).toHaveTitle(entry.title);
      await expect(page.locator("html")).toHaveAttribute("lang", "en");
      await expect(page.locator("main")).toHaveAttribute("lang", "en");
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", entry.path === "/" ? /^https?:\/\/[^/]+\/?$/ : new RegExp(`${entry.path}$`));
      if (entry.path === "/") await expect(page.getByRole("button", { name: "Open the DTSC AI assistant" })).toBeVisible();
      expect((await contentTexts(page)).filter((text) => FRENCH.test(text))).toEqual([]);

      for (const colorScheme of ["light", "dark"]) {
        await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
        await page.reload({ waitUntil: "load" });
        const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
        expect(axe.violations.map((violation) => ({ id: violation.id, nodes: violation.nodes.map((node) => node.target) })), colorScheme).toEqual([]);
      }
      for (const width of [320, 390, 768, 1024]) {
        await page.setViewportSize({ width, height: 850 });
        await noOverflow(page);
      }
      expect(errors).toEqual([]);
    });
  }

  test("prices and limits use English formats", async ({ page }) => {
    await page.goto(base + "/tarifs", { waitUntil: "load" });
    const main = page.locator("main");
    await expect(main).toContainText("Free");
    await expect(main.locator('[lang="fr"]')).toHaveCount(0);
    await expect(main).toContainText("15,000 tokens/day");
    await expect(main).toContainText("1 AI knowledge source");
    await expect(main).toContainText(/\d GB of storage/);
    await expect(main).not.toContainText(/Révision|résolveurs|\/ mois/);
  });

  test("homepage links reach the matching section", async ({ page }) => {
    for (const width of [390, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      for (const [name, id] of [["Audit & optimization", "audit-optimisation"], ["Digital printing", "imprimerie-numerique"]]) {
        await page.goto(base + "/", { waitUntil: "load" });
        await page.getByRole("link", { name: new RegExp(name) }).click();
        await expect(page).toHaveURL(new RegExp(`/services#${id}$`));
        await expect(page.locator(`#${id}`).getByRole("heading", { name, exact: true })).toBeInViewport();
      }
    }
  });

  test("forms and assistant answer in English", async ({ page }) => {
    await page.route("**/api/public/contact", (route) => route.fulfill({ status: 503, json: {} }));
    await page.goto(base + "/", { waitUntil: "load" });
    await page.getByPlaceholder("Full name").first().fill("Test Visitor");
    await page.getByPlaceholder("Work email").first().fill("visitor@example.test");
    await page.getByPlaceholder("Subject").fill("Question");
    await page.getByPlaceholder(/^Describe your context/).fill("A test message.");
    await page.getByRole("button", { name: "Send to DTSC" }).click();
    await expect(page.getByRole("dialog", { name: "Contact DTSC" })).toContainText(/could not be sent right now.*@/);
    await page.keyboard.press("Escape");

    await page.getByRole("button", { name: "Open the DTSC AI assistant" }).click();
    const assistant = page.getByRole("region", { name: "DTSC AI assistant" });
    await expect(assistant).toContainText("I am the DTSC AI assistant");
    await assistant.getByPlaceholder("Ask your question about DTSC...").fill("football");
    await assistant.getByRole("button", { name: "Send message" }).click();
    await expect(assistant).toContainText(/I can only answer questions about DTSC|assistant is currently turned off/);
  });

  test("a page without an English version says so and declares French", async ({ page }) => {
    for (const path of ["/secteurs", "/bi-kpi", "/contact", "/politique-cookies"]) {
      await page.goto(base + path, { waitUntil: "load" });
      const notice = page.getByText("This page is not available in English yet. The French version is shown below.");
      await expect(notice).toBeVisible();
      await expect(notice).toHaveAttribute("lang", "en");
      await expect(page.locator("main")).toHaveAttribute("lang", "fr");
      await expect(page.locator("header.dtsc-public-header")).toHaveAttribute("lang", "en");
    }
  });
});

test.describe("French visitor", () => {
  test.use({ locale: "fr-FR" });

  test("keeps the French pages, without any notice", async ({ page }) => {
    for (const entry of pages) {
      await page.goto(base + entry.path, { waitUntil: "load" });
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(entry.fr);
      await expect(page.locator("main")).toHaveAttribute("lang", "fr");
    }
    await expect(page.locator("main")).toContainText("Gratuit");
    await expect(page.locator("main")).toContainText(/15\s000 tokens\/jour/);
    await page.goto(base + "/secteurs", { waitUntil: "load" });
    await expect(page.getByText(/not available in English/)).toHaveCount(0);
  });
});
