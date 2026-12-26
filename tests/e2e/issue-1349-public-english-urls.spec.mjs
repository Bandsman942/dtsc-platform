import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./support/test.mjs";
import { PrismaClient } from "@prisma/client";

const base = process.env.E2E_BASE_URL || "http://127.0.0.1:3000";
const services = ["donnees-et-tableaux-de-bord", "intelligence-artificielle", "applications-sur-mesure", "audit-et-organisation", "formations", "marketing-digital", "imprimerie-numerique"].map((slug) => `/services/${slug}`);
const translated = ["/", "/services", ...services, "/dtsc-platform", "/secteurs", "/projets", "/tarifs", "/a-propos", "/contact", "/data-afrique", "/conditions-utilisation", "/politique-confidentialite", "/politique-cookies"];
const englishPath = (path) => (path === "/" ? "/en" : `/en${path}`);
const pathOf = (page) => new URL(page.url()).pathname;
const offer = "This page is also available in English.";

test.use({ serviceWorkers: "block" });

function watchErrors(page) {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => { if (message.type() === "error" && /hydrat|did not match|Minified React/i.test(message.text())) errors.push(message.text()); });
  return errors;
}

test("a crawler without a language gets one language per address, linked to the other one", async ({ request }) => {
  for (const path of translated) {
    const versions = {};
    for (const [locale, address] of [["fr", path], ["en", englishPath(path)]]) {
      const response = await request.get(base + address, { maxRedirects: 0, headers: { "accept-language": "" } });
      expect(response.status(), address).toBe(200);
      const html = await response.text();
      const link = (attributes) => html.match(new RegExp(`<link[^>]*${attributes}[^>]*href="([^"]+)"`, "i"))?.[1];
      expect(html.match(/<html lang="(\w+)"/)?.[1], address).toBe(locale);
      expect(html.match(/<main lang="(\w+)"/)?.[1], address).toBe(locale);
      versions[locale] = { canonical: link('rel="canonical"'), fr: link('hrefLang="fr"'), en: link('hrefLang="en"'), fallback: link('hrefLang="x-default"') };
      const title = html.match(/<title>([^<]*)<\/title>/)?.[1];
      const preview = html.match(/<meta property="og:title" content="([^"]*)"/)?.[1];
      expect(title.startsWith(preview), `${address}: the link preview carries the title of the page`).toBe(true);
      expect(html.match(/<meta property="og:url" content="([^"]*)"/)?.[1].replace(/\/$/, "")).toBe(versions[locale].canonical.replace(/\/$/, ""));
    }
    expect(new URL(versions.fr.canonical).pathname).toBe(path);
    expect(new URL(versions.en.canonical).pathname).toBe(englishPath(path));
    for (const version of [versions.fr, versions.en]) {
      expect(version.fr.replace(/\/$/, "")).toBe(versions.fr.canonical.replace(/\/$/, ""));
      expect(version.en).toBe(versions.en.canonical);
      expect(version.fallback).toBe(version.fr);
    }
  }
  // Articles keep one address, in their own language.
  const resources = await (await request.get(base + "/en/ressources")).text();
  expect(new URL(resources.match(/rel="canonical" href="([^"]+)"/)[1]).pathname).toBe("/ressources");
  expect(resources).not.toMatch(/hreflang="en"/i);
  const sitemap = await (await request.get(base + "/sitemap.xml")).text();
  for (const path of translated) expect(sitemap, path).toMatch(new RegExp(`<loc>https?://[^<]*${englishPath(path)}</loc>`));
  expect(sitemap).toMatch(/hreflang="x-default"/);
  expect((await request.get(base + "/en/dashboard", { maxRedirects: 0 })).status()).toBe(404);
});

test.describe("browser in English", () => {
  test.use({ locale: "en-US" });

  test("the home page opens in English and every link keeps the language", async ({ page }) => {
    test.setTimeout(120000);
    const errors = watchErrors(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(base + "/", { waitUntil: "load" });
    expect(pathOf(page)).toBe("/en");
    for (const address of ["/en", "/en/services", "/en/services/formations", "/en/dtsc-platform", "/en/secteurs", "/en/projets", "/en/a-propos", "/en/contact", "/en/tarifs", "/en/ressources"]) {
      await page.goto(base + address, { waitUntil: "load" });
      const french = await page.evaluate(() => [...document.querySelectorAll("a[href]")]
        .filter((link) => link.origin === location.origin && !/^\/(en(\/|$)|install|dashboard|auth\/|documentation)/.test(link.pathname) && link.getAttribute("href") !== "")
        .map((link) => link.getAttribute("href")));
      expect(french, address).toEqual([]);
      const guides = await page.evaluate(() => [...document.querySelectorAll('a[href*="/documentation"]')].map((link) => new URL(link.href).searchParams.get("lang")));
      expect(new Set(guides)).toEqual(new Set(["en"]));
    }
    // Soft navigation from the menu, with the current page marked.
    await page.goto(base + "/en", { waitUntil: "load" });
    const menu = page.getByRole("navigation", { name: "Main navigation" });
    await menu.getByRole("link", { name: "Our work" }).click();
    await expect(page).toHaveURL(base + "/en/projets");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("What we have built, and what we can build for you.");
    await expect(menu.getByRole("link", { name: "Our work" })).toHaveAttribute("aria-current", "page");
    await page.getByRole("button", { name: "Search the DTSC website" }).click();
    await page.getByRole("dialog").getByRole("textbox").fill("pricing");
    await page.getByRole("dialog").getByRole("link", { name: /Plans and pricing/ }).click();
    await expect(page).toHaveURL(base + "/en/tarifs");
    expect(errors).toEqual([]);
  });

  test("the language button opens the same page and remembers the choice", async ({ page }) => {
    const errors = watchErrors(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(base + "/en/services?source=mail#formations", { waitUntil: "load" });
    await page.getByRole("button", { name: "fr", exact: true }).click();
    await expect(page).toHaveURL(base + "/services?source=mail#formations");
    await expect(page.locator("html")).toHaveAttribute("lang", "fr");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Sept services. Un seul point de départ : ce qui vous bloque.");
    await expect(page.getByText(offer)).toHaveCount(0);
    await page.goto(base + "/", { waitUntil: "load" });
    expect(pathOf(page)).toBe("/");
    await page.getByRole("button", { name: "en", exact: true }).click();
    await expect(page).toHaveURL(base + "/en");
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    expect(errors).toEqual([]);
  });

  test("a French address stays French and offers the English one", async ({ page }) => {
    for (const width of [320, 390, 1440]) {
      await page.setViewportSize({ width, height: 850 });
      await page.goto(base + "/contact", { waitUntil: "load" });
      expect(pathOf(page)).toBe("/contact");
      await expect(page.locator("main")).toHaveAttribute("lang", "fr");
      await expect(page.getByText(offer)).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    }
    // Without motion every card is visible: none is skipped, and none is measured halfway through its fade.
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.reload({ waitUntil: "load" });
    const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
    expect(axe.violations.map((violation) => ({ id: violation.id, nodes: violation.nodes.map((node) => node.target) }))).toEqual([]);
    // A link inside the French pages never changes the language.
    await page.locator('header.dtsc-public-header a[href="/"]').first().click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Votre cahier note. DTSC vous prévient.");
    expect(pathOf(page)).toBe("/");
    await page.goto(base + "/contact", { waitUntil: "load" });
    await page.getByRole("link", { name: "Read it in English" }).click();
    await expect(page).toHaveURL(base + "/en/contact");
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(page.getByText(offer)).toHaveCount(0);
  });

  test("resources keep the language through filters and search", async ({ page }) => {
    if (!/^http:\/\/(?:127\.0\.0\.1|localhost):\d+/.test(base)) throw new Error("Never seed Production");
    const prisma = new PrismaClient();
    const slug = `qa-1349-guide-${Date.now()}`;
    await prisma.publicPublication.create({ data: { slug, title: "Guide QA", excerpt: "Un guide pour les filtres.", category: "GUIDE", published: true, publishedAt: new Date(0), content: "Un guide." } });
    try {
      await page.goto(base + "/en/ressources", { waitUntil: "load" });
      await page.getByRole("link", { name: /^Guides/ }).first().click();
      await expect(page).toHaveURL(/\/en\/ressources\?category=GUIDE$/);
      await page.getByRole("search").getByRole("searchbox").fill("kpi");
      await page.getByRole("search").getByRole("searchbox").press("Enter");
      await expect(page).toHaveURL(/\/en\/ressources\?.*q=kpi/);
      await expect(page.locator("html")).toHaveAttribute("lang", "en");
    } finally {
      await prisma.publicPublication.deleteMany({ where: { slug } });
      await prisma.$disconnect();
    }
  });
});

test.describe("browser in French", () => {
  test.use({ locale: "fr-FR" });

  test("the French website is unchanged and a shared English link stays English", async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto(base + "/", { waitUntil: "load" });
    expect(pathOf(page)).toBe("/");
    await expect(page.getByText(offer)).toHaveCount(0);
    const english = await page.evaluate(() => [...document.querySelectorAll("a[href]")].filter((link) => link.origin === location.origin && /^\/en(\/|$)/.test(link.pathname)).length);
    expect(english).toBe(0);
    await page.goto(base + "/en/tarifs", { waitUntil: "load" });
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("The price is written down before you start.");
    expect(errors).toEqual([]);
  });
});
