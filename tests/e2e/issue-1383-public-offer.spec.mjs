import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./support/test.mjs";

// No sign-in here: the facts entered in the Console are covered by issue-1379-public-site-content.
const base = process.env.E2E_BASE_URL || "http://127.0.0.1:3000";
const services = ["donnees-et-tableaux-de-bord", "intelligence-artificielle", "applications-sur-mesure", "audit-et-organisation", "formations", "marketing-digital", "imprimerie-numerique"].map((slug) => `/services/${slug}`);
const noOverflow = (page, label) => expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), label).toBeLessThanOrEqual(1);

test.use({ serviceWorkers: "block", locale: "fr-FR" });

test("the old addresses lead for good to the page that took over, in the same language", async ({ page, request }) => {
  for (const [from, to] of [["/solutions", "/dtsc-platform"], ["/bi-kpi", services[0]], ["/ia-entreprise", services[1]]]) {
    for (const language of ["", "/en"]) {
      const response = await request.get(`${base}${language}${from}?source=mail`, { maxRedirects: 0 });
      expect([response.status(), new URL(response.headers().location, base).pathname + new URL(response.headers().location, base).search], language + from).toEqual([308, `${language}${to}?source=mail`]);
      expect((await request.get(base + language + to)).status(), language + to).toBe(200);
    }
  }
  for (const path of ["/services/inconnu", "/en/services/inconnu"]) expect((await request.get(base + path)).status(), path).toBe(404);
  // A link shared toward a section of the old Services page.
  await page.goto(base + "/services#audit-optimisation", { waitUntil: "load" });
  await expect(page.locator("#audit-optimisation").getByRole("heading", { name: "Audit et organisation" })).toBeInViewport();
});

test("from a sentence to a proposal, without typing the subject again", async ({ page }) => {
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(base + "/services", { waitUntil: "load" });
    const list = page.getByRole("list", { name: "Les sept services" });
    await expect(list.getByRole("link")).toHaveCount(7);
    await list.getByRole("link", { name: /Je perds de l’argent sans savoir où/ }).click();
    await expect(page).toHaveURL(base + services[3]);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Audit et organisation");
    await expect(page.locator("[data-service-sample]")).toContainText("Exemple, données fictives");
    await expect(page.locator("[data-service-facts]"), "no usual time, price or example is invented").toHaveCount(0);
    const question = page.locator("summary", { hasText: "Combien ça coûte" });
    await question.press("Enter");
    await expect(page.getByText(/rien ne commence avant votre accord/)).toBeVisible();
    await page.getByRole("navigation", { name: "Service suivant" }).getByRole("link").click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Formations");
    await page.getByRole("link", { name: "Demander une proposition" }).first().click();
    await expect(page).toHaveURL(/\/contact\?service=formations#contact$/);
    await expect(page.getByRole("radio", { name: /L’équipe n’utilise pas nos outils/ })).toBeChecked();
  }
  await page.goto(base + "/en/contact?service=%3Cscript%3E", { waitUntil: "load" });
  await expect(page.getByRole("radio", { name: /I do not know where to start/ }), "an unknown service is ignored").toBeChecked();
});

test("DTSC Platform shows its real screens and opens an account or a demonstration", async ({ page }) => {
  for (const [language, start, demo, sentence] of [["", "Créer un compte gratuit", "Demander une démonstration", /Je voudrais voir DTSC Platform/], ["/en", "Create a free account", "Ask for a demonstration", /I would like to see DTSC Platform/]]) {
    await page.goto(base + language + "/dtsc-platform", { waitUntil: "load" });
    for (const image of await page.locator("figure img").all()) {
      await image.scrollIntoViewIfNeeded();
      await expect.poll(() => image.evaluate((node) => node.naturalWidth)).toBeGreaterThan(300);
    }
    await expect(page.getByRole("link", { name: start })).toHaveAttribute("href", /\/auth\/sign-up/);
    await page.getByRole("link", { name: demo }).click();
    await expect(page).toHaveURL(new RegExp(`${language}/contact\\?service=dtsc-platform#contact$`));
    await expect(page.getByRole("radio", { name: sentence })).toBeChecked();
  }
});

test("prices: two tabs, the same lines at the same height, nothing hidden from search engines", async ({ page, request }) => {
  const html = await (await request.get(base + "/tarifs")).text();
  for (const audience of ["ORGANIZATION", "PERSONAL"]) expect(html).toContain(`data-offers="${audience}"`);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(base + "/tarifs", { waitUntil: "load" });
  const [company, personal] = ["ORGANIZATION", "PERSONAL"].map((audience) => page.locator(`[data-offers="${audience}"]`));
  const mine = page.getByRole("button", { name: "Pour moi seul" });
  for (const [offers, count] of [[company, 3], [personal, 4]]) {
    if (offers === personal) await expect(async () => { await mine.press("Enter"); await expect(mine).toHaveAttribute("aria-pressed", "true", { timeout: 1000 }); }).toPass();
    await expect(offers).toBeVisible();
    await expect(offers.getByRole("article")).toHaveCount(count);
    for (const part of ["dl", "a[href]"]) {
      const tops = await offers.locator(part).evaluateAll((nodes) => nodes.map((node) => Math.round(node.getBoundingClientRect().top)));
      expect(new Set(tops).size, `${part}: ${tops}`).toBe(1);
    }
  }
  await expect(company).toBeHidden();
  await expect(personal.getByRole("link", { name: /^Créer un compte/ })).toHaveAttribute("href", /\/auth\/sign-up/);
  await page.locator("summary", { hasText: "Que se passe-t-il si j’arrête de payer" }).click();
  await expect(page.getByText(/^Rien n’est prélevé\./)).toBeVisible();
});

for (const colorScheme of ["light", "dark"]) {
  test(`every page of the offer is accessible and fits every screen, ${colorScheme}`, async ({ browser }) => {
    test.setTimeout(240_000);
    const context = await browser.newContext({ locale: "fr-FR", colorScheme, reducedMotion: "reduce", serviceWorkers: "block" });
    try {
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      for (const path of ["/services", ...services, "/dtsc-platform", "/tarifs"]) {
        const address = colorScheme === "dark" ? `/en${path}` : path;
        for (const width of [320, 768, 1440]) {
          await page.setViewportSize({ width, height: 900 });
          await page.goto(base + address, { waitUntil: "load" });
          await noOverflow(page, `${address} ${width} px`);
          if (width === 768) continue;
          const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
          expect(violations.map((violation) => ({ id: violation.id, nodes: violation.nodes.map((node) => node.target) })), `${address} ${width} px`).toEqual([]);
        }
      }
      expect(errors).toEqual([]);
    } finally {
      await context.close();
    }
  });
}
