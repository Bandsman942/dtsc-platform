import { expect } from "@playwright/test";

const words = {
  fr: { menu: "Exporter et autres actions", export: "Exporter…", exportTitle: "Exporter la liste", totals: "Totaux par unité", amounts: "Montants par statut", filters: "Filtres" },
  en: { menu: "Export and other actions", export: "Export…", exportTitle: "Export the list", totals: "Totals by unit", amounts: "Amounts by status", filters: "Filters" },
};

async function closeDialog(page, dialog) {
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
}

/** #1366: exports and totals are behind the "…" of the list. */
async function openFromMenu(page, locale, item, title) {
  await page.locator("[data-list-tools]").getByRole("button", { name: words[locale].menu, exact: true }).click();
  await page.getByRole("menuitem", { name: words[locale][item], exact: true }).click();
  const dialog = page.getByRole("dialog", { name: words[locale][title], exact: true });
  await expect(dialog).toBeVisible();
  return dialog;
}

export async function withStockExport(page, locale, run) {
  const dialog = await openFromMenu(page, locale, "export", "exportTitle");
  const result = await run(dialog);
  await closeDialog(page, dialog);
  return result;
}

export async function withStockTotals(page, locale, run) {
  const dialog = await openFromMenu(page, locale, "totals", "totals");
  await run(dialog);
  await closeDialog(page, dialog);
}

/** #1368: the amounts of the quotes and of the orders open in the same way. */
export async function withSalesAmounts(page, locale, run) {
  const dialog = await openFromMenu(page, locale, "amounts", "amounts");
  await run(dialog);
  await closeDialog(page, dialog);
}

export async function withStockFilters(page, locale, run) {
  await page.locator("[data-list-filters]").click();
  const dialog = page.getByRole("dialog", { name: words[locale].filters, exact: true });
  await expect(dialog).toBeVisible();
  const result = await run(dialog);
  await closeDialog(page, dialog);
  return result;
}

/** Every total is readable without scrolling sideways, and the list of totals answers to the keyboard. */
export async function expectTotalsFit(dialog) {
  await expect.poll(() => dialog.evaluate((root) => {
    const box = root.querySelector("[data-dtsc-dialog-scroll]");
    const edge = root.getBoundingClientRect();
    const cut = [...root.querySelectorAll("[data-inventory-quantity-totals] li > span")].filter((node) => {
      const rect = node.getBoundingClientRect();
      return rect.left < edge.left - 1 || rect.right > edge.right + 1 || node.scrollWidth > node.clientWidth + 1 && getComputedStyle(node).overflowX !== "visible";
    });
    return { sideways: box.scrollWidth - box.clientWidth > 2, cut: cut.length, page: document.documentElement.scrollWidth - innerWidth > 2 };
  })).toEqual({ sideways: false, cut: 0, page: false });
  const list = dialog.locator("[data-inventory-quantity-totals]");
  await list.focus();
  await expect(list).toBeFocused();
}
