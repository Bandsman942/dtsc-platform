import { expect } from "@playwright/test";

/** Gives the session a fresh identity check, as the person does before a sensitive Console action. */
export async function confirmIdentity(context) {
  const base = process.env.E2E_BASE_URL;
  const response = await context.request.post(base + "/api/auth/step-up", {
    headers: { origin: base, referer: base + "/admin" }, data: { password: process.env.E2E_ADMIN_PASSWORD },
  });
  expect(response.status(), "identity check").toBe(200);
}

/** The same check, answered in the dialog of the Console. */
export async function answerIdentityDialog(page, password = process.env.E2E_ADMIN_PASSWORD) {
  const dialog = page.getByRole("dialog", { name: "Confirmez votre identité" });
  await expect(dialog).toBeVisible();
  await dialog.locator("input").first().fill(password);
  await dialog.getByRole("button", { name: "Confirmer", exact: true }).click();
  return dialog;
}
