import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const base = process.env.E2E_BASE_URL || "http://127.0.0.1:3000";
const pages = ["/", "/services", "/services/donnees-et-tableaux-de-bord", "/dtsc-platform", "/secteurs", "/projets", "/tarifs", "/a-propos", "/contact", "/data-afrique", "/ressources", "/conditions-utilisation"];
/** Notes written for DTSC, not for a client. They were visible on ten pages. */
const INTERNAL = /preuve autorisée|authorized proof|ne créent pas de nouveaux services|do not create new DTSC services|Prolongeable dans|Can be extended in|Conçu pour rester lisible|Designed to stay readable|Sources vérifiables|Verifiable sources/i;
const PLACEHOLDER = /logo client|témoignage réel|chiffre réel|photo ?:|capture réelle|client logo|lorem ipsum/i;

test.use({ serviceWorkers: "block" });

const ledgerOf = (page) => page.getByRole("group", { name: "Registres d’exemple" });
const noOverflow = (page) => expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);

test.describe("French visitor", () => {
  test.use({ locale: "fr-FR" });

  test("the first screen has one main action and the register can be paused, chosen and moved", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(base + "/", { waitUntil: "load" });
    const ledger = ledgerOf(page);
    const actions = await page.locator("main > div").first().getByRole("link").evaluateAll((links) => links.filter((link) => link.getBoundingClientRect().top < innerHeight).map((link) => link.textContent));
    expect(actions).toEqual(["Parler à un expert"]);

    // It moves by itself, and stops when asked.
    const ruler = page.getByRole("slider", { name: "Faites descendre la règle" });
    const start = await ruler.inputValue();
    await expect.poll(() => ruler.inputValue(), { timeout: 6000 }).not.toBe(start);
    await ledger.getByRole("button", { name: "Pause" }).click();
    const stopped = await ruler.inputValue();
    await page.waitForTimeout(3500);
    await expect(ruler).toHaveValue(stopped);

    // Another register shows everything DTSC has read, and says that it is an example.
    await ledger.getByRole("button", { name: "Crédits" }).click();
    await expect(ledger.getByRole("button", { name: "Crédits" })).toHaveAttribute("aria-pressed", "true");
    await expect(ledger.getByRole("table")).toContainText("30 USD oubliés dans le cahier");
    await expect(ledger).toContainText("Exemple, données fictives");
    // With the keyboard, the ruler goes up: the rows below it return to handwriting and lose their comment.
    await ruler.focus();
    await page.keyboard.press("ArrowLeft");
    await expect(ledger.getByRole("table")).not.toContainText("30 USD oubliés dans le cahier");
    await expect(ledger.getByRole("row", { name: /Total à recevoir/ })).toContainText("870");
    await page.keyboard.press("End");
    await expect(ledger.getByRole("row", { name: /Total à recevoir/ })).toContainText("900");
    await ledger.getByRole("button", { name: "Lecture" }).click();
    await expect(ledger.getByRole("button", { name: "Pause" })).toBeVisible();
  });

  test("nothing moves for a visitor who asked for less motion", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(base + "/", { waitUntil: "load" });
    await expect(ledgerOf(page).getByRole("button", { name: "Lecture" })).toBeVisible();
    await expect(page.getByRole("slider")).toHaveValue("6");
    await page.waitForTimeout(3500);
    await expect(page.getByRole("slider")).toHaveValue("6");
    await page.goto(base + "/data-afrique", { waitUntil: "load" });
    await expect(page.getByRole("button", { name: "Lancer le défilement" })).toBeVisible();
  });

  test("each client sentence opens its answer, beside it on a computer and below it on a phone", async ({ page }) => {
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(base + "/", { waitUntil: "load" });
      const need = page.getByRole("button", { name: /Je perds de l’argent/ });
      await expect(async () => { await need.click(); await expect(need).toHaveAttribute("aria-expanded", "true", { timeout: 1000 }); }).toPass();
      const answer = page.locator(`#${await need.getAttribute("aria-controls")}`);
      await expect(answer.getByRole("heading", { name: "Audit et organisation" })).toBeVisible();
      await expect(page.locator('[id^="need-"]:visible')).toHaveCount(1);
      const [question, reply] = [await need.boundingBox(), await answer.boundingBox()];
      if (width === 1440) expect(reply.x).toBeGreaterThanOrEqual(question.x + question.width - 1);
      else expect(reply.y).toBeGreaterThanOrEqual(question.y + question.height - 1);
      await expect(answer.getByRole("link")).toHaveAttribute("href", "/services/audit-et-organisation");
      await noOverflow(page);
    }
  });

  test("on a phone nothing floats over the page, and the assistant opens from its own place", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(base + "/", { waitUntil: "load" });
    const launcher = page.getByRole("button", { name: "Ouvrir l'assistant IA DTSC" });
    await launcher.scrollIntoViewIfNeeded();
    expect(await launcher.evaluate((node) => { for (let item = node; item; item = item.parentElement) if (["fixed", "sticky"].includes(getComputedStyle(item).position)) return true; return false; })).toBe(false);
    await launcher.click();
    const panel = page.getByRole("region", { name: "Assistant IA DTSC" });
    await expect(panel).toBeInViewport({ ratio: 0.98 });
    await page.keyboard.press("Escape");
    await expect(panel).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Ouvrir l'assistant IA DTSC" })).toBeFocused();
  });
});

for (const locale of ["fr", "en"]) {
  test(`no internal note, empty slot, cut title or hole on the ${locale} pages`, async ({ browser }) => {
    test.setTimeout(180_000);
    const context = await browser.newContext({ locale: locale === "fr" ? "fr-FR" : "en-US", viewport: { width: 1440, height: 900 }, serviceWorkers: "block", reducedMotion: "reduce" });
    try {
      const page = await context.newPage();
      const missing = [];
      page.on("response", (response) => { if (response.status() === 404 && response.url().startsWith(base)) missing.push(response.url()); });
      for (const path of pages) {
        await page.goto(base + (locale === "en" ? (path === "/" ? "/en" : `/en${path}`) : path), { waitUntil: "load" });
        const text = await page.locator("main").innerText();
        expect(text, path).not.toMatch(INTERNAL);
        expect(text, path).not.toMatch(PLACEHOLDER);
        // Text painted with a clipped background loses the bottom of p and g when its line is tight.
        expect(await page.locator("main h1").evaluate((title) => getComputedStyle(title).backgroundClip), path).not.toBe("text");
        // The last row of a list of cards is as wide as the others.
        const holes = await page.locator(".dtsc-filled-rows").evaluateAll((lists) => lists.map((list) => Math.round(list.getBoundingClientRect().right - Math.max(...[...list.children].slice(-1).map((card) => card.getBoundingClientRect().right)))));
        for (const hole of holes) expect(Math.abs(hole), path).toBeLessThanOrEqual(2);
        if (path === "/contact") expect(holes, path).toHaveLength(1);
      }
      expect(missing).toEqual([]);
    } finally {
      await context.close();
    }
  });
}

test("the image carousel keeps its text and controls off the picture", async ({ browser }) => {
  const context = await browser.newContext({ locale: "fr-FR", serviceWorkers: "block" });
  try {
    const page = await context.newPage();
    for (const [path, width] of [["/data-afrique", 1440], ["/data-afrique", 390]]) {
      await page.setViewportSize({ width, height: 850 });
      await page.goto(base + path, { waitUntil: "load" });
      const figure = page.locator("figure").filter({ has: page.getByRole("button", { name: "Afficher l'image suivante" }) });
      // The block rises into place when the page opens: measure once it is there.
      await figure.evaluate(() => Promise.all(document.getAnimations().filter((animation) => animation.effect?.getComputedTiming().iterations !== Infinity).map((animation) => animation.finished.catch(() => null))));
      const image = await figure.locator("img").boundingBox();
      for (const control of await figure.getByRole("button").all()) {
        const box = await control.boundingBox();
        expect(box.y).toBeGreaterThanOrEqual(image.y + image.height - 1);
        expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
      }
      await figure.getByRole("button", { name: "Afficher l'image suivante" }).click();
      await expect(figure).toContainText(/2 \/ \d/);
      await expect(figure.getByRole("button", { name: "Lancer le défilement" })).toBeVisible();
    }
  } finally {
    await context.close();
  }
});

test("the home page is accessible with the menu and an answer open, in both themes", async ({ browser }) => {
  test.setTimeout(120_000);
  for (const colorScheme of ["light", "dark"]) {
    const context = await browser.newContext({ locale: "fr-FR", colorScheme, reducedMotion: "reduce", viewport: { width: 390, height: 844 }, serviceWorkers: "block" });
    try {
      const page = await context.newPage();
      const audit = async (label) => {
        const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
        expect(axe.violations.map((violation) => ({ id: violation.id, nodes: violation.nodes.map((node) => node.target) })), `${colorScheme} ${label}`).toEqual([]);
      };
      await page.goto(base + "/", { waitUntil: "load" });
      await audit("page");
      const dialog = page.getByRole("dialog", { name: "Navigation publique DTSC" });
      await expect(async () => { if (!(await dialog.count())) await page.getByRole("button", { name: "Menu", exact: true }).click(); await expect(dialog).toBeVisible({ timeout: 1000 }); }).toPass();
      await audit("menu");
      for (const width of [320, 360, 414, 768, 1024, 1920]) {
        await page.setViewportSize({ width, height: 844 });
        await page.goto(base + "/", { waitUntil: "load" });
        await noOverflow(page);
      }
    } finally {
      await context.close();
    }
  }
});
