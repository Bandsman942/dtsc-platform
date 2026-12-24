import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const base = process.env.E2E_BASE_URL || "http://127.0.0.1:3000";
const pages = [
  { path: "/", en: "Your notebook records. DTSC warns you.", fr: "Votre cahier note. DTSC vous prévient.", title: "From paper and Excel to up-to-date figures" },
  { path: "/services", en: "Seven services. One starting point: what is holding you back.", fr: "Sept services. Un seul point de départ : ce qui vous bloque.", title: "Services: data, AI, applications, audit, training, marketing, printing | DTSC" },
  { path: "/services/donnees-et-tableaux-de-bord", en: "Data and dashboards", fr: "Données et tableaux de bord", title: "Data and dashboards | DTSC" },
  { path: "/services/intelligence-artificielle", en: "Artificial intelligence", fr: "Intelligence artificielle", title: "Artificial intelligence | DTSC" },
  { path: "/dtsc-platform", en: "Five fewer notebooks. One application.", fr: "Cinq cahiers en moins. Une seule application.", title: "DTSC Platform: sales, stock, invoices and team in one application | DTSC" },
  { path: "/tarifs", en: "The price is written down before you start.", fr: "Le prix est écrit, avant de commencer.", title: "DTSC Platform pricing: monthly prices and limits | DTSC" },
  { path: "/secteurs", en: "The 7 DTSC services, adapted to each industry.", fr: "Les 7 leviers DTSC adaptés à chaque réalité métier.", title: "Industries — healthcare, insurance, SMEs, NGOs, education, finance and government | DTSC" },
  { path: "/projets", en: "Applications of the 7 DTSC digital services.", fr: "Des cas d'application des 7 leviers numériques DTSC.", title: "DTSC projects — demonstrations and digital projects ready to scope | DTSC" },
  { path: "/a-propos", en: "DTSC, a digital performance firm based in Kinshasa.", fr: "DTSC, un cabinet de performance numérique basé à Kinshasa.", title: "About DTSC — measurable digital performance from Kinshasa | DTSC" },
  { path: "/contact", en: "Let’s turn your need into a measurable result.", fr: "Transformons votre besoin en résultat mesurable.", title: "Contact DTSC — turn a need into a measurable result | DTSC" },
  { path: "/data-afrique", en: "Data in Africa", fr: "Data en Afrique", title: "Data in Africa — structure your data to decide better | DTSC" },
  { path: "/conditions-utilisation", en: "Terms of use", fr: "Conditions d’utilisation", title: "DTSC Platform terms of use | DTSC" },
  { path: "/politique-confidentialite", en: "Privacy policy", fr: "Politique de confidentialité", title: "DTSC privacy policy | DTSC" },
  { path: "/politique-cookies", en: "Cookie policy", fr: "Politique des cookies", title: "DTSC cookie policy | DTSC" },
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
  return texts.map((text) => text.replace(/\bLA\b/g, "")).filter(Boolean);
});
/** The English version of a page has its own address (#1349). */
const english = (path) => base + (path === "/" ? "/en" : `/en${path}`);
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
      await page.goto(english(entry.path), { waitUntil: "load" });
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(entry.en);
      await expect(page).toHaveTitle(entry.title);
      await expect(page.locator("html")).toHaveAttribute("lang", "en");
      await expect(page.locator("main")).toHaveAttribute("lang", "en");
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", entry.path === "/" ? /\/en$/ : new RegExp(`/en${entry.path}$`));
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
    await page.goto(english("/tarifs"), { waitUntil: "load" });
    const main = page.locator("main");
    await expect(main).toContainText("Free");
    await expect(main.locator('[lang="fr"]')).toHaveCount(0);
    await expect(main.locator('[data-offers="ORGANIZATION"]').first()).toContainText(/Storage\d+ GB/);
    const personal = main.locator('[data-offers="PERSONAL"]');
    await expect(async () => { await main.getByRole("button", { name: "Just for me" }).click(); await expect(personal).toBeVisible({ timeout: 1000 }); }).toPass();
    await expect(personal).toContainText("15,000 tokens per day");
    await expect(personal).toContainText("Documents read by the assistant1");
    await expect(main).not.toContainText(/Révision|résolveurs|par mois/);
  });

  test("homepage links reach the matching service", async ({ page }) => {
    for (const width of [390, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      for (const [name, id] of [["Audit and organization", "audit-et-organisation"], ["Digital printing", "imprimerie-numerique"]]) {
        const quote = id === "audit-et-organisation" ? /I am losing money/ : /printed materials/;
        await page.goto(english("/"), { waitUntil: "load" });
        const need = page.getByRole("button", { name: quote });
        await expect(async () => { await need.click(); await expect(need).toHaveAttribute("aria-expanded", "true", { timeout: 1000 }); }).toPass();
        await page.locator(`#${await need.getAttribute("aria-controls")}`).getByRole("link", { name: /^See this service/ }).click();
        await expect(page).toHaveURL(new RegExp(`/en/services/${id}$`));
        await expect(page.getByRole("heading", { level: 1, name, exact: true })).toBeInViewport();
      }
    }
  });

  test("forms and assistant answer in English", async ({ page }) => {
    await page.route("**/api/public/contact", (route) => route.fulfill({ status: 503, json: {} }));
    for (const [path, message] of [["/contact", "A test message from the contact page."]]) {
      await page.goto(english(path), { waitUntil: "load" });
      await page.getByPlaceholder("Full name").first().fill("Test Visitor");
      await page.getByPlaceholder("Work email").first().fill("visitor@example.test");
      await page.getByPlaceholder("Subject").fill("Question");
      await page.getByPlaceholder(/^Describe your context/).fill(message);
      await page.getByRole("button", { name: "Send to DTSC" }).click();
      await expect(page.getByRole("dialog", { name: "Contact DTSC" })).toContainText(/could not be sent right now.*@/);
      await page.keyboard.press("Escape");
    }

    // The home page leads to that form.
    await page.goto(english("/"), { waitUntil: "load" });
    await expect(page.locator("main").getByRole("link", { name: "Talk to an expert" }).first()).toHaveAttribute("href", "/en/contact");
    await page.getByRole("button", { name: "Open the DTSC AI assistant" }).click();
    const assistant = page.getByRole("region", { name: "DTSC AI assistant" });
    await expect(assistant).toContainText("I am the DTSC AI assistant");
    await assistant.getByPlaceholder("Ask your question about DTSC...").fill("football");
    await assistant.getByRole("button", { name: "Send message" }).click();
    await expect(assistant).toContainText(/I can only answer questions about DTSC|assistant is currently turned off/);
  });

  test("the legal pages say that they are translations and lead to the French text", async ({ page }) => {
    for (const path of ["/conditions-utilisation", "/politique-confidentialite", "/politique-cookies"]) {
      await page.goto(english(path), { waitUntil: "load" });
      await expect(page.getByText(/^This page is a translation\./)).toBeVisible();
      await page.getByRole("link", { name: "Read the French version" }).click();
      await expect(page).toHaveURL(base + path);
      await expect(page.locator("main")).toHaveAttribute("lang", "fr");
      await expect(page.getByText(/This page is a translation/)).toHaveCount(0);
    }
  });
});

test.describe("French visitor", () => {
  test.use({ locale: "fr-FR" });

  test("keeps the French pages, without any notice", async ({ page }) => {
    test.setTimeout(120000);
    for (const entry of pages) {
      await page.goto(base + entry.path, { waitUntil: "load" });
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(entry.fr);
      await expect(page.locator("main")).toHaveAttribute("lang", "fr");
    }
    await page.goto(base + "/tarifs", { waitUntil: "load" });
    await expect(page.locator("main")).toContainText("Gratuit");
    await page.getByRole("button", { name: "Pour moi seul" }).click();
    await expect(page.locator('[data-offers="PERSONAL"]')).toContainText(/15\s000 jetons par jour/);
    await page.goto(base + "/politique-cookies", { waitUntil: "load" });
    await expect(page.getByText(/This page is a translation/)).toHaveCount(0);
  });
});
