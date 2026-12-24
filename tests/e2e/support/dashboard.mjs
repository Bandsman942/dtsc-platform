import { expect } from "@playwright/test";

/** The dashboard starts with six indicators. Tests that look for another one, or for its absence, unfold the list first. */
export async function showAllIndicators(page) {
  await expect(page.locator("[data-dashboard-cards]")).toBeVisible();
  const unfold = page.locator('[data-dashboard-zone="performance"] [data-dashboard-unfold]');
  if (await unfold.count() && await unfold.getAttribute("aria-expanded") === "false") {
    await unfold.click();
    await expect(unfold).toHaveAttribute("aria-expanded", "true");
  }
}
