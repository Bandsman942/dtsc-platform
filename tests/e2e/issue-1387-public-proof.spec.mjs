import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./support/test.mjs";

// No sign-in here: what the Console publishes is covered by issue-1379-public-site-content.
const base = process.env.E2E_BASE_URL || "http://127.0.0.1:3000";
const noOverflow = (page, label) => expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), label).toBeLessThanOrEqual(1);

test.use({ serviceWorkers: "block", locale: "fr-FR" });

test("one industry at a time, with its own address, from the home page to the form", async ({ page }) => {
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(base + "/", { waitUntil: "load" });
    await page.getByRole("link", { name: "Assurances", exact: true }).click();
    await expect(page).toHaveURL(/\/secteurs#assurances$/);
    const choice = page.getByRole("group", { name: "Choisir un secteur" });
    const open = choice.getByRole("button", { expanded: true });
    await expect(open).toHaveText(/^Assurances/);
    await expect(choice.getByRole("button")).toHaveCount(7);
    await expect(choice.getByRole("heading", { level: 2 })).toHaveText("Assurances");
    await choice.getByRole("button", { name: "Éducation" }).press("Enter");
    await expect(open).toHaveText(/^Éducation/);
    await expect(open).toBeInViewport();
    await expect(page).toHaveURL(/#education$/);
    const [button, sheet] = [await open.boundingBox(), await page.locator("#sector-education").boundingBox()];
    expect(sheet.y).toBeGreaterThanOrEqual(button.y + button.height - 8);
    await page.locator("#sector-education").getByRole("link", { name: "Parler de mon secteur" }).click();
    await expect(page.getByRole("radio", { name: /Je travaille dans ce secteur\s: Éducation/ })).toBeChecked();
  }
});

test("our work shows what is delivered, then what is only suggested", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(base + "/projets", { waitUntil: "load" });
  await expect(page.getByRole("heading", { name: "Avec nos clients" }), "no client is invented").toHaveCount(0);
  const own = page.locator("[data-project]");
  await expect(own).toHaveCount(1);
  await expect.poll(() => own.locator("img").evaluate((image) => image.naturalWidth)).toBe(1280);
  await expect(own.getByRole("link", { name: /^Voir ce projet/ })).toHaveAttribute("href", "/dtsc-platform");
  await expect(page.getByText(/^Ce sont des propositions/)).toBeVisible();
  const ideas = page.locator("[data-project-ideas] tbody tr");
  await expect(ideas).toHaveCount(10);
  await ideas.first().getByRole("link").click();
  await expect(page).toHaveURL(base + "/services/donnees-et-tableaux-de-bord");
  await page.goto(base + "/en/projets", { waitUntil: "load" });
  await expect(own.locator("img")).toHaveAttribute("src", /-en\.webp/);
});

test("about: why DTSC exists, its rules and its functions, without a name nobody approved", async ({ page }) => {
  await page.goto(base + "/a-propos", { waitUntil: "load" });
  await expect(page.locator("#team").getByRole("listitem")).toHaveCount(7);
  await expect(page.locator("[data-page-photo], [data-team]")).toHaveCount(0);
  await expect(page.locator("main")).not.toContainText(/CEO|COO|leviers|\{city\}/);
  expect(JSON.parse(await page.locator('script[type="application/ld+json"]').last().textContent())["@type"]).toBe("Organization");
});

for (const colorScheme of ["light", "dark"]) {
  test(`the three pages are accessible and fit every screen, ${colorScheme}`, async ({ browser }) => {
    test.setTimeout(180_000);
    const context = await browser.newContext({ locale: "fr-FR", colorScheme, reducedMotion: "reduce", serviceWorkers: "block" });
    try {
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      for (const path of ["/secteurs", "/projets", "/a-propos"]) {
        const address = colorScheme === "dark" ? `/en${path}` : path;
        for (const width of [320, 390, 768, 1024, 1440]) {
          await page.setViewportSize({ width, height: 900 });
          await page.goto(base + address, { waitUntil: "load" });
          await noOverflow(page, `${address} ${width} px`);
          if (width !== 320 && width !== 1440) continue;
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
