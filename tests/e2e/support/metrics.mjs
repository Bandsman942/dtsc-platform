import { expect } from "@playwright/test";

/** A rail of indicators wider than the screen is walked with the keyboard, from one end to the other and back. */
export async function expectMetricRailKeyboard(page, rail) {
  const atEnd = () => rail.evaluate((element) => element.scrollLeft + element.clientWidth >= element.scrollWidth - 2);
  const atStart = () => rail.evaluate((element) => element.scrollLeft <= 2);
  expect(await rail.evaluate((element) => element.scrollWidth > element.clientWidth)).toBe(true);
  await rail.focus();
  await page.keyboard.press("Home");
  await expect.poll(atStart).toBe(true);
  for (let i = 0; i < 14; i++) await page.keyboard.press("ArrowRight");
  await expect.poll(atEnd).toBe(true);
  for (let i = 0; i < 14; i++) await page.keyboard.press("ArrowLeft");
  await expect.poll(atStart).toBe(true);
  await page.keyboard.press("End");
  await expect.poll(atEnd).toBe(true);
  await page.keyboard.press("Home");
  await expect.poll(atStart).toBe(true);
}
