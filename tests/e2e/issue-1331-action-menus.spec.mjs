import { expect, test } from "./support/test.mjs";
import { PrismaClient } from "@prisma/client";

const base = process.env.E2E_BASE_URL;

/** Every button, menu item and option stays inside the screen. */
async function insideScreen(page, locator) {
  await expect.poll(async () => {
    const box = await locator.boundingBox();
    const size = page.viewportSize();
    return Boolean(box && box.x >= 0 && box.y >= 0 && box.x + box.width <= size.width && box.y + box.height <= size.height);
  }).toBe(true);
}

test("Action menus close, move and stay on screen like the shared one", async ({ browser }) => {
  const url = new URL(process.env.DATABASE_URL);
  if (process.env.CI !== "true" || base !== "http://127.0.0.1:3000" || !["127.0.0.1", "localhost"].includes(url.hostname) ||
      url.pathname !== "/dtsc_browser_acceptance" || !process.env.E2E_ADMIN_EMAIL?.endsWith("@example.test")) throw new Error("Requires the isolated browser fixture");
  test.setTimeout(180000);
  const db = new PrismaClient();
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block" });
  const owner = await db.user.findUniqueOrThrow({ where: { email: process.env.E2E_ADMIN_EMAIL }, select: { id: true, locale: true } });
  try {
    await db.user.update({ where: { id: owner.id }, data: { locale: "fr" } });
    const login = await context.request.post(base + "/api/auth/sign-in", {
      headers: { origin: base, referer: base + "/auth/sign-in" },
      data: { email: process.env.E2E_ADMIN_EMAIL, password: process.env.E2E_ADMIN_PASSWORD, organizationId: process.env.E2E_ORGANIZATION_ID, next: "/enterprise-admin" },
    });
    expect(login.status()).toBe(200);
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const menu = page.getByRole("menu");

    for (const width of [320, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto(base + "/enterprise-admin?section=modules", { waitUntil: "load" });
      const actions = page.getByRole("button", { name: /^Actions pour / });
      // The section still moves the focus to its title while it opens: start once it is settled.
      await expect(async () => {
        if (await menu.count()) await page.mouse.click(5, 5);
        await actions.first().click({ timeout: 2000 });
        await expect(menu.getByRole("menuitem").first()).toBeFocused({ timeout: 1000 });
      }).toPass();
      await insideScreen(page, menu);
      // Opening another menu closes the first one.
      if (width >= 768) {
        await actions.nth(1).click();
        await expect(menu).toHaveCount(1);
        await expect(actions.nth(1)).toHaveAttribute("aria-expanded", "true");
        await expect(actions.first()).toHaveAttribute("aria-expanded", "false");
        await expect(menu.getByRole("menuitem").first()).toBeFocused();
      }
      await page.keyboard.press("End");
      await expect(menu.getByRole("menuitem").last()).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(menu).toHaveCount(0);
      await expect(actions.nth(width >= 768 ? 1 : 0)).toBeFocused();

      const exporter = page.getByRole("button", { name: "Exporter", exact: true }).first();
      await exporter.click();
      await expect(menu.getByRole("menuitem")).toHaveText(["Excel", "CSV", "PDF"]);
      await insideScreen(page, menu);
      await page.mouse.click(5, 5);
      await expect(menu).toHaveCount(0);
      const download = page.waitForEvent("download");
      await exporter.click();
      await menu.getByRole("menuitem", { name: "CSV" }).click();
      await download;
      await expect(menu).toHaveCount(0);
    }

    // The quick actions follow the same rules.
    const hub = page.getByRole("button", { name: "Ouvrir les actions rapides" });
    await hub.click();
    await expect(menu.getByRole("menuitem").first()).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
    await expect(hub).toBeFocused();
    await hub.click();
    await expect(menu).toBeVisible();
    await page.mouse.click(400, 5);
    await expect(menu).toHaveCount(0);

    // Time zone: Escape closes the list alone, typing never erases the saved zone.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(base + "/enterprise-modules/SITES_WAREHOUSES", { waitUntil: "load" });
    const dialog = page.getByRole("dialog", { name: "Nouveau site" });
    await expect(async () => {
      if (!(await dialog.count())) await page.getByRole("button", { name: "Ajouter", exact: true }).first().click({ timeout: 2000 });
      await expect(dialog).toBeVisible({ timeout: 1000 });
    }).toPass();
    await dialog.locator('input[name="name"]').fill("Site QA");
    const zone = dialog.getByRole("combobox", { name: "Rechercher un fuseau horaire" });
    const saved = dialog.locator('[data-dtsc-timezone-combobox] input[type="hidden"]');
    const list = dialog.getByRole("listbox");
    const initial = await saved.inputValue();
    expect(initial).not.toBe("");
    await zone.click();
    await expect(list.getByRole("option", { selected: true })).toBeInViewport();
    await page.keyboard.press("Escape");
    await expect(list).toHaveCount(0);
    await expect(dialog).toBeVisible();
    await expect(dialog.locator('input[name="name"]')).toHaveValue("Site QA");
    await zone.fill("eur");
    await page.keyboard.press("Tab");
    await expect(saved).toHaveValue(initial);
    await expect(zone).toHaveValue(initial);
    await zone.fill("africa/lub");
    await page.keyboard.press("Enter");
    await expect(saved).toHaveValue("Africa/Lubumbashi");
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    expect(errors).toEqual([]);
  } finally {
    await db.user.update({ where: { id: owner.id }, data: { locale: owner.locale } });
    await context.close();
    await db.$disconnect();
  }
});
