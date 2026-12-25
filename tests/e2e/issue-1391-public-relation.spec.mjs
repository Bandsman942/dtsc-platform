import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./support/test.mjs";
import { PrismaClient } from "@prisma/client";

// No sign-in here: hours, reply time and identity are covered by issue-1365-dtsc-identity.
const base = process.env.E2E_BASE_URL || "http://127.0.0.1:3000";
const prefix = `qa-1391-${Date.now()}`;
const noOverflow = (page, label) => expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), label).toBeLessThanOrEqual(1);
let db;

test.use({ serviceWorkers: "block", locale: "fr-FR" });

test.beforeAll(async () => {
  if (!/^http:\/\/(?:127\.0\.0\.1|localhost):\d+/.test(base)) throw new Error("Never seed Production");
  db = new PrismaClient();
  const content = "<h2>Le cahier</h2><p>Une vente se note une fois.</p><blockquote>« Je recompte chaque samedi. »</blockquote><h2>La suite</h2><table><tr><th>Article</th><th>Reste</th></tr><tr><td>Riz</td><td>12</td></tr></table>";
  for (const [slug, category] of [["article", "GUIDE"], ["suite", "GUIDE"]]) await db.publicPublication.create({ data: { slug: `${prefix}-${slug}`, title: `Tenir sa caisse, ${slug}`, excerpt: "Compter le soir, sans refaire le travail.", category, locale: "fr", published: true, publishedAt: new Date(), content } });
});
test.afterAll(async () => {
  await db.publicPublication.deleteMany({ where: { slug: { startsWith: prefix } } });
  await db.contactMessage.deleteMany({ where: { companyName: prefix } });
  await db.$disconnect();
});

test("a phone number is enough to write to DTSC, and nothing is asked twice", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(base + "/contact?service=formations#contact", { waitUntil: "load" });
  await expect(page.getByRole("radio", { name: /L’équipe n’utilise pas nos outils/ })).toBeChecked();
  await expect(page.getByRole("radio")).toHaveCount(8);
  await page.getByRole("radio", { name: /Je perds de l’argent/ }).check();
  await page.getByLabel(/^Ce que je veux ajouter/).fill("Le stock ne tombe jamais juste.");
  // WhatsApp opens with the same words.
  const words = new URL(await page.getByRole("link", { name: "Écrire sur WhatsApp" }).first().getAttribute("href")).searchParams.get("text");
  expect(words).toMatch(/^Bonjour DTSC\.\n«\u00a0Je perds de l’argent.*»\n\nLe stock ne tombe jamais juste\.$/);

  const send = page.getByRole("button", { name: "Demander un rappel" });
  await send.click();
  await expect(page.getByLabel("Je m’appelle")).toBeFocused();
  await expect(page.getByText("Écrivez votre nom, pour que nous sachions qui rappeler.")).toBeVisible();
  await page.getByLabel("Je m’appelle").fill("Grâce <b>");
  await page.getByLabel(/^Je dirige/).fill(prefix);
  await page.getByLabel("Répondez-moi au").fill("12");
  await send.click();
  await expect(page.getByLabel("Répondez-moi au")).toBeFocused();
  await expect(page.getByLabel("Répondez-moi au")).toHaveAccessibleDescription(/numéro de téléphone/);
  await page.getByLabel("Répondez-moi au").fill("+243 900 000 000");
  await send.click();
  await expect(page.getByRole("heading", { name: "C’est noté, Grâce <b>." })).toBeFocused();
  await expect(page.getByText("Nous vous répondons au +243 900 000 000.")).toBeVisible();
  const saved = await db.contactMessage.findMany({ where: { companyName: prefix } });
  expect(saved).toHaveLength(1);
  expect(saved[0]).toMatchObject({ email: null, phone: "+243 900 000 000", subject: "Audit et organisation" });
  expect(saved[0].message).toContain("Le stock ne tombe jamais juste.");
  const refused = await page.request.post(base + "/api/public/contact", { data: { name: "QA", subject: "Sans réponse possible", message: "Ni téléphone ni e-mail." } });
  expect(refused.status(), "no way to answer").toBe(400);
});

test("resources: only the categories that hold something, and an article read in the language of the site", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(base + "/ressources", { waitUntil: "load" });
  await expect(page.locator("[data-horizontal-rail] a").filter({ hasText: /\s0$/ })).toHaveCount(0);
  await expect(page.getByRole("link", { name: /Vos données sont déjà là/ })).toHaveAttribute("href", "/data-afrique");
  await page.getByRole("link", { name: /Tenir sa caisse, article/ }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Tenir sa caisse, article");
  await expect(page.getByRole("link", { name: /Tenir sa caisse, suite/ })).toBeVisible();

  await page.goto(`${base}/en/ressources/${prefix}-article`, { waitUntil: "load" });
  await expect(page.locator("h1")).toHaveAttribute("lang", "fr");
  await expect(page.getByText(/^DTSC, \d+ \w+ \d{4}$/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Reactions and comments" })).toBeVisible();
  await page.getByRole("button", { name: "Comments (0)" }).click();
  await expect(page.getByText("No comments yet.")).toBeVisible();
  await expect(page.getByRole("region", { name: "Reactions and comments" }).getByRole("link", { name: "Sign in" })).toHaveAttribute("href", /\/auth\/sign-in\?next=.*%2Fen%2Fressources%2F/);
});

test("the next publications: a name, an address, an agreement", async ({ page }) => {
  let sent;
  await page.route("**/api/public/newsletter", (route) => { sent = route.request().postDataJSON(); return route.fulfill({ json: { ok: true } }); });
  await page.goto(base + "/ressources#newsletter", { waitUntil: "load" });
  await page.getByLabel("Votre nom").fill("Grâce");
  await page.getByLabel("Votre e-mail").fill("grace@example.test");
  await page.getByRole("button", { name: "M’inscrire" }).click();
  expect(sent, "nothing leaves without the agreement").toBeUndefined();
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "M’inscrire" }).click();
  await expect(page.getByRole("status").filter({ hasText: "C’est noté" })).toBeVisible();
  expect(sent).toEqual({ name: "Grâce", email: "grace@example.test", consent: true });
});

test("data in Africa: every figure leads to its source", async ({ page }) => {
  await page.goto(base + "/data-afrique", { waitUntil: "load" });
  for (const [source, host] of [[/^IFC, Groupe/, "www.ifc.org"], [/^Banque mondiale, 2024/, "www.worldbank.org"]]) {
    const id = await page.getByRole("link", { name: source }).getAttribute("href");
    expect(new URL(await page.locator(`${id} a`).getAttribute("href")).hostname).toBe(host);
  }
  await expect(page.locator("main img")).toHaveCount(await page.locator("header.dtsc-public-header img, footer img").count());
});

test("a lost visitor goes back to the site, not to a dashboard", async ({ page }) => {
  const response = await page.goto(base + "/une-page-disparue", { waitUntil: "load" });
  expect(response.status()).toBe(404);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Cette page n’existe pas.");
  await expect(page.locator("main")).not.toContainText(/dashboard|tableau de bord/i);
  await page.locator("main").getByRole("link", { name: "Contact", exact: true }).first().click();
  await expect(page).toHaveURL(base + "/contact");
});

test("one vocabulary on the whole site", async ({ page }) => {
  test.setTimeout(180_000);
  const services = ["donnees-et-tableaux-de-bord", "intelligence-artificielle", "applications-sur-mesure", "audit-et-organisation", "formations", "marketing-digital", "imprimerie-numerique"].map((slug) => `/services/${slug}`);
  for (const path of ["/", "/services", ...services, "/dtsc-platform", "/secteurs", "/projets", "/tarifs", "/a-propos", "/contact", "/data-afrique", "/ressources", "/documentation", "/offline"]) {
    await page.goto(base + path, { waitUntil: "load" });
    expect(await page.locator("main").innerText(), path).not.toMatch(/\bleviers?\b|Data & BI|\bKPIs?\b|\bworkflows?\b|digitalis|cas d['’]application|\{\d\}|undefined/i);
    expect(await page.title(), path).not.toMatch(/Site public|levier/i);
    await expect(page.getByRole("heading", { level: 1 }), path).toHaveCount(1);
  }
});

for (const colorScheme of ["light", "dark"]) {
  test(`the pages of this lot are accessible and fit every screen, ${colorScheme}`, async ({ browser }) => {
    test.setTimeout(300_000);
    const context = await browser.newContext({ locale: colorScheme === "dark" ? "en-US" : "fr-FR", colorScheme, reducedMotion: "reduce", serviceWorkers: "block" });
    try {
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      const [language, lang] = colorScheme === "dark" ? ["/en", "en"] : ["", "fr"];
      for (const path of [`${language}/contact`, `${language}/ressources`, `${language}/ressources/${prefix}-article`, `${language}/data-afrique`, `${language}/conditions-utilisation`, `/documentation?lang=${lang}`, `/documentation?lang=${lang}&guide=bien-demarrer`, "/offline", "/une-page-disparue"]) {
        for (const width of [320, 390, 768, 1024, 1440]) {
          await page.setViewportSize({ width, height: 900 });
          await page.goto(base + path, { waitUntil: "load" });
          await noOverflow(page, `${path} ${width} px`);
          if (width !== 320 && width !== 1440) continue;
          if (path.includes("/ressources/")) await page.locator("[data-publication-comments-toggle]").click();
          const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
          expect(violations.map((violation) => ({ id: violation.id, nodes: violation.nodes.map((node) => node.target) })), `${path} ${width} px`).toEqual([]);
        }
      }
      expect(errors).toEqual([]);
    } finally {
      await context.close();
    }
  });
}
