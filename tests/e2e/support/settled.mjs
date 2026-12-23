import { expect } from "@playwright/test";

/**
 * Waits for the end of the entrance animations before a contrast audit. A text measured halfway through its
 * fade has the colour of its background. The final state is still audited in full: nothing is excluded.
 */
export async function settled(page) {
  const header = page.locator("[data-mobile-top-nav]");
  if (await header.count()) await expect(header.first()).toHaveCSS("opacity", "1", { timeout: 20_000 });
  await page.waitForFunction(() => document.getAnimations().every((animation) =>
    animation.playState !== "running" || animation.effect?.getComputedTiming().endTime === Infinity), null, { timeout: 20_000 });
}
