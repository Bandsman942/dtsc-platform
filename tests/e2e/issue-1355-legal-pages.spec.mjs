import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./support/test.mjs";

const base = process.env.E2E_BASE_URL || "http://127.0.0.1:3000";
const paths = ["/conditions-utilisation", "/politique-confidentialite", "/politique-cookies"];
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test.use({ serviceWorkers: "block", locale: "fr-FR" });

for (const path of paths) {
  test(`${path} is readable on every width, in both themes`, async ({ page }) => {
    test.setTimeout(120000);
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    for (const [width, colorScheme] of [[320, "light"], [390, "dark"], [768, "light"], [1024, "light"], [1440, "dark"]]) {
      await page.setViewportSize({ width, height: 850 });
      await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
      await page.goto(base + path, { waitUntil: "load" });
      expect(await overflow(page), `${width} px`).toBeLessThanOrEqual(1);
      const cut = await page.locator("main article").evaluateAll((nodes) => nodes.filter((node) => node.scrollWidth > node.clientWidth + 1).map((node) => node.id));
      expect(cut, `${width} px`).toEqual([]);
      const small = await page.locator("main article a, main aside a, main nav a").evaluateAll((links) => links.filter((link) => link.offsetParent && link.getBoundingClientRect().height < 43.5).map((link) => link.textContent));
      expect(small, `${width} px: touch targets`).toEqual([]);
      if (width !== 390 && width !== 1024) continue;
      const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
      expect(axe.violations.map((violation) => ({ id: violation.id, nodes: violation.nodes.map((node) => node.target) }))).toEqual([]);
    }
    expect(errors).toEqual([]);
  });
}

test("the contents lead to the articles, and each article quotes its laws", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(base + "/politique-confidentialite", { waitUntil: "load" });
  await page.getByText("Sommaire", { exact: true }).first().click();
  await page.getByRole("link", { name: /Vos droits/ }).first().click();
  await expect(page).toHaveURL(/#droits$/);
  const rights = page.locator("#droits");
  await expect(rights.getByRole("heading", { name: "Vos droits" })).toBeInViewport();
  // On a phone the table is a list of cards, still announced as a table.
  await expect(rights.getByRole("table", { name: "Droits et délais" }).getByRole("row")).toHaveCount(9);
  await expect(rights.getByRole("rowheader", { name: "Effacement" })).toBeVisible();
  await expect(rights.getByRole("link", { name: /Code du numérique, art\. 208 à 216/ })).toHaveAttribute("href", /refworld\.org/);

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(base + "/conditions-utilisation", { waitUntil: "load" });
  const contents = page.getByRole("navigation", { name: "Sommaire" });
  await contents.getByRole("link", { name: /Réclamation et droit applicable/ }).click();
  await expect(page.locator("#reclamation").getByRole("heading")).toBeInViewport();
  await expect(contents).toBeInViewport();
  await expect(page.getByRole("navigation", { name: "Pages légales" }).getByRole("link", { name: "Conditions d’utilisation" })).toHaveAttribute("aria-current", "page");
});

test("version, identity and laws are displayed, without any empty line", async ({ page }) => {
  await page.goto(base + "/politique-cookies", { waitUntil: "load" });
  await expect(page.getByText("En vigueur le 24 décembre 2026")).toBeVisible();
  const identity = page.locator("#contact-legal");
  await expect(identity.getByText("DTSC — Data and Tech Solutions Consulting")).toBeVisible();
  await expect(identity.getByRole("link", { name: /@/ })).toHaveAttribute("href", /^mailto:/);
  for (const value of await identity.locator("dd").allTextContents()) expect(value.trim()).not.toMatch(/^$|null|compléter/i);
  await expect(page.getByRole("link", { name: /Ordonnance-loi n° 23\/010/ })).toBeVisible();
  await expect(page.getByRole("rowheader", { name: "dtsc_session" })).toBeVisible();
});
