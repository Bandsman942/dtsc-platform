import { expect } from "@playwright/test";

/**
 * D2-09 (#1347): the route return sits in the header of the application. It is the only one, a 44 px target at the
 * start of the header, and nothing covers it: not the content, the dock, the quick actions or the notch.
 */
export async function expectHeaderBack(page, { left = 0, top = 0 } = {}) {
  const back = page.locator("[data-contextual-module-back]:visible");
  await expect(back).toHaveCount(1);
  await expect(page.locator("[data-app-header-back] > [data-contextual-module-back]:visible")).toHaveCount(1);
  await expect(page.locator("main [data-contextual-module-back]")).toHaveCount(0);
  await expect.poll(() => back.evaluate((button, inset) => {
    const box = button.getBoundingClientRect();
    const header = button.closest("header").getBoundingClientRect();
    const sidebar = [...document.querySelectorAll(".dtsc-desktop-sidebar")].map((node) => node.getBoundingClientRect()).find((side) => side.height > 0);
    const start = Math.max(sidebar?.right ?? 0, inset.left);
    return {
      target: box.width >= 44 && box.height >= 44,
      start: box.left >= start && box.left <= start + 32,
      inHeader: Math.abs(header.top) <= 1 && box.top >= inset.top && box.bottom <= header.bottom,
      // The four corners of the 44 px target, not only its centre.
      reachable: [box.left + 6, box.right - 6].every((x) => [box.top + 6, box.bottom - 6].every((y) => button.contains(document.elementFromPoint(x, y)))),
    };
  }, { left, top })).toEqual({ target: true, start: true, inHeader: true, reachable: true });
  return back;
}
