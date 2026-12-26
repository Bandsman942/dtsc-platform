import { expect, test } from "./support/test.mjs";

const required = ["E2E_BASE_URL", "E2E_ORGANIZATION_ID", "E2E_ORGANIZATION_CODE", "E2E_ADMIN_EMAIL", "E2E_ADMIN_PASSWORD", "E2E_USER_EMAIL", "E2E_USER_PASSWORD"];
const configured = required.every((name) => Boolean(process.env[name]));
const organizationId = process.env.E2E_ORGANIZATION_ID || "";
let invitedPartyName = "";
let invitedLinkId = "";
let approvedLinkId = "";

async function relationshipDecision(page, expectedStatus, linkId) {
  const endpoint = `/api/account/enterprise-relationships/${organizationId}${linkId ? `?linkId=${encodeURIComponent(linkId)}` : ""}`;
  const response = await page.request.get(endpoint);
  const decision = await response.json();
  expect(response.status(), `Unexpected relationship decision: ${decision.code}`).toBe(expectedStatus);
  expect(decision.allowed).toBe(expectedStatus === 200);
  expect(decision.code).toBe(expectedStatus === 200 ? "ACTIVE_RELATIONSHIP" : expectedStatus === 404 ? "RELATIONSHIP_NOT_FOUND" : "RELATIONSHIP_NOT_ACTIVE");
  if (expectedStatus !== 200) expect(decision.capabilities).toEqual([]);
  return decision;
}
const invitationPurpose = "Recette navigateur authentifiée du consentement ERP";
const customerRequestPurpose = "Accéder aux services client autorisés";

// Design 2.0 sections mount their contents only after an explicit open.
async function openSection(page, title, scope = page) {
  const region = scope.getByRole("region", { name: title, exact: true });
  await expect(region).toBeVisible();
  if (new URL(page.url()).pathname === "/enterprise-links" || (new URL(page.url()).pathname === "/enterprise-identity-admin" && title === "Invitations, demandes et relations")) {
    await expect(region.and(page.locator("[data-workspace-section-inline]"))).toBeVisible();
    await expect(region.locator("[data-workspace-section-body]")).toBeVisible();
    return region;
  }
  await region.locator("[data-workspace-section-header]").click();
  const workspace = page.getByRole("dialog", { name: title, exact: true }).and(page.locator('[data-workspace-section-open="true"]'));
  await expect(workspace).toBeVisible();
  return workspace;
}

function relationshipDetail(page) {
  return page.getByRole("dialog").filter({ has: page.locator("[data-dtsc-fullscreen-detail]") });
}

async function chooseRelationshipAction(page, detail, label) {
  const trigger = detail.getByRole("button", { name: "Actions de la relation", exact: true });
  await expect(trigger).toBeVisible();
  await trigger.click();
  // ActionMenu portals its menu outside the detail dialog.
  const item = page.getByRole("menu").getByRole("menuitem", { name: label, exact: true });
  await expect(item).toBeVisible();
  // A real viewport resize while a portalled menu is open must not consume the
  // pending user action. This exercises the shared component, not a forced click.
  const viewport = page.viewportSize();
  if (viewport) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height - 24 });
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await expect(trigger).toHaveAttribute("aria-expanded", "true");
    await expect(item).toBeVisible();
    await page.setViewportSize(viewport);
  }
  await item.click();
}

function waitForDecision(page, path) {
  return page.waitForResponse(response => new URL(response.url()).pathname === path && response.request().method() === "POST");
}

async function signIn(page, email, password, next = "/dashboard") {
  await page.goto(`/auth/sign-in?next=${encodeURIComponent(next)}`);
  const emailInput = page.locator('input[name="email"]');
  await emailInput.fill(email);
  await page.locator('input[name="password"]').fill(password);
  const organization = page.locator('select[name="organizationId"]');
  // Workspace discovery is credential-authenticated and explicitly requested.
  // Blurring the email alone no longer performs an account-enumerating lookup.
  const discover = page.getByRole("button", { name: /^(Charger mes espaces|Find my spaces)$/i });
  await expect(discover).toBeEnabled();
  const lookupPromise = page.waitForResponse((response) => response.url().endsWith("/api/auth/organizations") && response.request().method() === "POST", { timeout: 15_000 });
  await discover.click();
  const lookupResponse = await lookupPromise;
  expect(lookupResponse.ok(), `Organisation lookup failed with ${lookupResponse.status()}`).toBeTruthy();
  const lookupBody = await lookupResponse.json();
  expect(Array.isArray(lookupBody.organizations)).toBeTruthy();

  if (email === process.env.E2E_ADMIN_EMAIL) {
    expect(lookupBody.organizations.some((item) => item.id === organizationId), `Organisation ${organizationId} is missing from authenticated login choices`).toBeTruthy();
    await expect(organization.locator(`option[value="${organizationId}"]`)).toHaveCount(1);
    await organization.selectOption(organizationId);
  } else {
    await organization.selectOption("");
  }

  const signInResponse = page.waitForResponse((response) => response.url().endsWith("/api/auth/sign-in") && response.request().method() === "POST", { timeout: 15_000 });
  await page.getByRole("button", { name: /^(Se connecter|Sign in)$/i }).click();
  const response = await signInResponse;
  expect(response.ok(), `Sign-in failed with ${response.status()}`).toBeTruthy();
  await page.waitForURL((url) => !url.pathname.startsWith("/auth/"), { timeout: 15_000 });
  // The browser may discard the fetch body as soon as the app navigates.
  // Verify the actual registered session instead: an MFA challenge alone must
  // neither navigate out of authentication nor grant this protected endpoint.
  const sessionResponse = await page.request.get("/api/account/security/sessions");
  expect(sessionResponse.ok(), `Session verification failed with ${sessionResponse.status()}`).toBeTruthy();
  const session = await sessionResponse.json();
  expect(session.currentSessionRegistered).toBe(true);
  expect(session.sessions.some((item) => item.current === true)).toBe(true);
}

async function api(page, method, path, data) {
  const response = await page.request.fetch(path, { method, data, headers: { "content-type": "application/json" } });
  const body = await response.json().catch(() => ({}));
  expect(response.ok(), `${method} ${path}: ${JSON.stringify(body)}`).toBeTruthy();
  return body;
}

test.describe("ERP professionnel et identité relationnelle", () => {
  test.describe.configure({ mode: "serial" });
  test.skip(!configured, "Secrets E2E authentifiés non configurés dans GitHub/Production.");

  test.beforeEach(async ({ request }) => {
    const token = process.env.CI_REDIS_REST_TOKEN;
    if (!token) return;
    const base = new URL(process.env.E2E_BASE_URL);
    const db = new URL(process.env.DATABASE_URL);
    const redis = process.env.UPSTASH_REDIS_REST_URL;
    if (process.env.CI !== "true" ||
        !["localhost", "127.0.0.1"].includes(base.hostname) ||
        !["localhost", "127.0.0.1"].includes(db.hostname) ||
        db.pathname !== "/dtsc_browser_acceptance" ||
        organizationId !== "e2e-erp-professional-org" ||
        redis !== "http://127.0.0.1:8079" ||
        token !== process.env.UPSTASH_REDIS_REST_TOKEN ||
        !/^dtsc-ci-\d+-\d+$/.test(token)) {
      throw new Error("Redis reset requires the canonical disposable CI fixture");
    }
    // Eleven UI logins share one runner IP. Each test gets a fresh disposable
    // Redis budget; the real eight-attempt policy and business DB stay intact.
    const response = await request.post(redis + "/", {
      headers: { authorization: "Bearer " + token },
      data: ["FLUSHDB"],
      maxRedirects: 0,
    });
    expect(response.ok(), "Disposable Redis reset must succeed").toBeTruthy();
    expect((await response.json()).result).toBe("OK");
  });

  test("administration entreprise #475 : configuration, départements, sécurité et mobile", async ({ browser }) => {
    // Explicit context supports multiple authenticated tabs sharing the same cookies.
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const admin = await context.newPage();
    await signIn(admin, process.env.E2E_ADMIN_EMAIL, process.env.E2E_ADMIN_PASSWORD, "/enterprise-admin");
    // Exercise concurrent authenticated administration loads on the same tenant.
    // Neither may crash during module reconciliation or hide a server exception.
    const peer = await context.newPage();
    try {
      const responses = await Promise.all([
        admin.goto("/enterprise-admin"),
        peer.goto("/enterprise-admin"),
      ]);
      for (const response of responses) expect(response?.ok()).toBe(true);
      await expect(peer.getByRole("combobox", { name: /choisir une section/i })).toHaveValue("overview");
      await expect(peer.getByText("Configuration globale de l’entreprise", { exact: true })).toBeVisible();
    } finally {
      await peer.close();
    }
    await admin.waitForLoadState("networkidle");

    const navigation = admin.getByRole("navigation", { name: /sections administration entreprise/i });
    const mobileNavigation = admin.getByRole("combobox", { name: /choisir une section/i });
    await expect(mobileNavigation).toBeVisible();
    await expect(mobileNavigation).toHaveValue("overview");
    await expect(navigation).toBeHidden();
    await expect(admin.getByText("Configuration globale de l’entreprise", { exact: true })).toBeVisible();
    await expect(admin.getByText("Modules sectoriels", { exact: true })).toHaveCount(0);

    const viewport = await admin.evaluate(() => ({
      clientWidth: document.documentElement.clientWidth,
      scrollWidth: document.documentElement.scrollWidth,
    }));
    expect(viewport.scrollWidth - viewport.clientWidth, `Débordement horizontal détecté à 390 px: ${JSON.stringify(viewport)}`).toBeLessThanOrEqual(2);

    await mobileNavigation.selectOption("departments");
    await expect(admin).toHaveURL(/\/enterprise-admin\?section=departments/);
    await expect(mobileNavigation).toHaveValue("departments");
    await admin.getByRole("button", { name: /nouveau département/i }).click();

    const departmentName = `Recette Administration ${Date.now()}`;
    const createDialog = admin.getByRole("dialog").last();
    await expect(createDialog).toBeVisible();
    await createDialog.getByLabel(/nom en français/i).fill(departmentName);
    await createDialog.getByLabel(/nom en anglais/i).fill(`E2E Department ${Date.now()}`);
    await createDialog.getByRole("combobox", { name: /^responsable\b/i }).selectOption({ index: 1 });
    await createDialog.getByRole("textbox", { name: /^description\b/i }).fill("Département éphémère utilisé uniquement pour la recette navigateur authentifiée du hotfix 475.");

    const createResponsePromise = admin.waitForResponse((response) =>
      response.url().includes(`/api/enterprise/${organizationId}/administration/departments`) &&
      response.request().method() === "POST",
    );
    await createDialog.getByRole("button", { name: /^enregistrer$/i }).click();
    const createResponse = await createResponsePromise;
    expect(createResponse.ok(), `Création département échouée avec ${createResponse.status()}`).toBeTruthy();
    await expect(admin.getByText(/département enregistré/i).first()).toBeVisible();

    // The current create flow opens the saved department's detail immediately.
    // Verify and close it before testing the separate list-to-detail path.
    const departmentsWorkspace = admin.locator("#enterprise-admin-departments").getByRole("dialog").and(admin.locator('[data-workspace-section-open="true"]'));
    const createdDetail = admin.getByRole("dialog", { name: departmentName, exact: true });
    await expect(departmentsWorkspace).toBeVisible();
    await expect(createdDetail.getByText(departmentName, { exact: true })).toBeVisible();
    await createdDetail.getByRole("button", { name: /^fermer$/i }).click();
    // The full-screen Design 2.0 section is itself a dialog. Only the detail
    // must close; the underlying department workspace must remain usable.
    await expect(createdDetail).toHaveCount(0);
    await expect(departmentsWorkspace).toBeVisible();
    await expect(admin.getByRole("dialog")).toHaveCount(1);

    const departmentCard = admin.getByRole("button", { name: new RegExp(departmentName, "i") }).first();
    await expect(departmentCard).toBeVisible();
    await departmentCard.click();
    const detailDialog = admin.getByRole("dialog").last();
    await expect(detailDialog.getByText(departmentName, { exact: true })).toBeVisible();
    await detailDialog.getByRole("button", { name: /^désactiver$/i }).click();

    const confirmationDialog = admin.getByRole("dialog").last();
    await expect(confirmationDialog.getByText(/son historique et ses anciens rattachements resteront conservés/i)).toBeVisible();
    const deactivateResponsePromise = admin.waitForResponse((response) =>
      response.url().includes(`/api/enterprise/${organizationId}/administration/departments/`) &&
      response.request().method() === "DELETE",
    );
    await confirmationDialog.getByRole("button", { name: /^désactiver$/i }).click();
    const deactivateResponse = await deactivateResponsePromise;
    expect(deactivateResponse.ok(), `Désactivation département échouée avec ${deactivateResponse.status()}`).toBeTruthy();
    await expect(admin.getByText(/département désactivé/i).first()).toBeVisible();

    await admin.evaluate(() => window.dispatchEvent(new CustomEvent("dtsc:toast", {
      detail: { description: "QA1246 non-blocking feedback", tone: "success", durationMs: 30_000 },
    })));
    const feedback = admin.locator('div[role="status"]').filter({ hasText: "QA1246 non-blocking feedback" });
    await expect(feedback).toBeVisible();
    await expect(feedback).toHaveCSS("pointer-events", "none");

    // Return from the modal section before interacting with navigation behind it.
    await departmentsWorkspace.getByRole("button", { name: /^retour au module$/i }).click();
    await expect(departmentsWorkspace).toHaveCount(0);
    await expect(admin.getByRole("dialog")).toHaveCount(0);
    await expect(feedback).toBeVisible();
    const dismissFeedback = feedback.getByRole("button", { name: /^fermer la notification$/i });
    await expect(dismissFeedback).toHaveCSS("pointer-events", "auto");
    await dismissFeedback.focus();
    await dismissFeedback.press("Enter");
    await expect(feedback).toHaveCount(0);
    await mobileNavigation.selectOption("security");
    await expect(admin).toHaveURL(/\/enterprise-admin\?section=security/);
    await expect(mobileNavigation).toHaveValue("security");
    const securityWorkspace = admin.locator("#enterprise-admin-security").getByRole("dialog").and(admin.locator('[data-workspace-section-open="true"]'));
    await expect(securityWorkspace).toBeVisible();
    await securityWorkspace.getByRole("button", { name: /configurer la sécurité de l’organisation/i }).click();
    // The workspace and its nested form share an accessible name. Select
    // only the nested form, never the full-screen workspace itself.
    const securityDialog = securityWorkspace.getByRole("dialog", { name: "Sécurité de l’organisation", exact: true }).filter({ has: admin.locator("form") });
    await expect(securityDialog).toBeVisible();
    await expect(admin.getByRole("dialog")).toHaveCount(2);
    await securityDialog.getByLabel(/durée de validité d’une invitation/i).selectOption("72");
    await securityDialog.getByLabel(/nombre maximal d’invitations en attente/i).selectOption("50");

    const securityResponsePromise = admin.waitForResponse((response) =>
      response.url().includes(`/api/enterprise/${organizationId}/administration/security`) &&
      response.request().method() === "PUT",
    );
    await securityDialog.getByRole("button", { name: /enregistrer la politique/i }).click();
    const securityResponse = await securityResponsePromise;
    expect(securityResponse.ok(), `Enregistrement sécurité échoué avec ${securityResponse.status()}`).toBeTruthy();
    await expect(admin.getByText(/politique de sécurité enregistrée/i).first()).toBeVisible();

    const finalViewport = await admin.evaluate(() => ({
      clientWidth: document.documentElement.clientWidth,
      scrollWidth: document.documentElement.scrollWidth,
    }));
    expect(finalViewport.scrollWidth - finalViewport.clientWidth, `Débordement horizontal après mutations: ${JSON.stringify(finalViewport)}`).toBeLessThanOrEqual(2);

    await expect(securityDialog).toHaveCount(0);
    await expect(securityWorkspace).toBeVisible();
    await expect(admin.getByRole("dialog")).toHaveCount(1);
    await securityWorkspace.getByRole("button", { name: /^retour au module$/i }).click();
    await expect(admin.getByRole("dialog")).toHaveCount(0);

    // The same signed-in session must expose the desktop rail at desktop width.
    await admin.setViewportSize({ width: 1440, height: 900 });
    await expect(mobileNavigation).toBeHidden();
    await expect(navigation).toBeVisible();
    await expect(navigation.getByRole("link", { name: "Sécurité", exact: true })).toHaveAttribute("aria-current", "page");
    await navigation.getByRole("link", { name: "Départements", exact: true }).click();
    await expect(admin).toHaveURL(/\/enterprise-admin\?section=departments/);
    await expect(navigation.getByRole("link", { name: "Départements", exact: true })).toHaveAttribute("aria-current", "page");
    await admin.context().close();
  });

  test("entreprise → utilisateur : fiche, invitation, consentement et relation ACTIVE", async ({ browser }) => {
    const admin = await browser.newPage();
    await signIn(admin, process.env.E2E_ADMIN_EMAIL, process.env.E2E_ADMIN_PASSWORD, "/enterprise-modules/CRM_CUSTOMERS");
    invitedPartyName = `Recette Invitation ${Date.now()}`;
    const party = await api(admin, "POST", `/api/enterprise/${organizationId}/business-parties`, { partyType: "PERSON", legalName: invitedPartyName, primaryEmail: process.env.E2E_USER_EMAIL, roles: ["PROSPECT"], contacts: [], addresses: [] });
    const searchPath = `/api/enterprise/${organizationId}/identity-link-targets`;
    const found = await api(admin, "POST", searchPath, { query: party.party.id, kind: "businessPartyId", page: 1 });
    expect(found.targets.map(item => item.value)).toEqual([party.party.id]);
    const foreign = await admin.request.post("/api/enterprise/not-this-tenant/identity-link-targets", { data: { query: party.party.id, kind: "businessPartyId", page: 1 } });
    expect(foreign.status()).toBe(403);
    const invite = await api(admin, "POST", `/api/enterprise/${organizationId}/identity-link-invitations`, { email: process.env.E2E_USER_EMAIL, displayName: party.party.legalName, businessPartyId: party.party.id, relationType: "PROSPECT", purpose: invitationPurpose });
    expect(invite.accepted).toBeTruthy();
    expect(invite).not.toHaveProperty("token");

    const user = await browser.newPage();
    await signIn(user, process.env.E2E_USER_EMAIL, process.env.E2E_USER_PASSWORD, "/notifications");
    await user.goto("/notifications");
    // An outstanding invitation (including an already expired fixture) never
    // grants capabilities before the user's explicit consent.
    await relationshipDecision(user, 403);
    // Notifications 2.0 renders the server-paginated feed inline, without
    // the former workspace dialog. Exercise the actual notification CTA.
    const notificationFeed = user.locator("[data-notification-feed]");
    await expect(notificationFeed).toBeVisible();
    const invitationNotification = notificationFeed.locator("[data-notification-id]").getByRole("button", { name: /invitation à relier votre compte dtsc/i }).first();
    await expect(invitationNotification).toBeVisible();
    await invitationNotification.click();
    await expect(user).toHaveURL(/\/enterprise-links\?token=/);
    const invitationDetail = relationshipDetail(user);
    await expect(invitationDetail.getByText(invitationPurpose, { exact: true })).toBeVisible();
    const consentResponse = waitForDecision(user, "/api/account/identity-links/decision");
    await chooseRelationshipAction(user, invitationDetail, "Accepter la relation");
    expect((await consentResponse).ok(), "Le consentement utilisateur doit être enregistré").toBeTruthy();
    await expect(user).toHaveURL(/\/enterprise-links\?view=active(?:&|$)/);
    await expect(invitationDetail).toHaveCount(0);

    const { links } = await api(user, "GET", "/api/account/identity-links");
    const invitedLink = links.find(link => link.organizationId === organizationId && link.purpose === invitationPurpose);
    expect(invitedLink?.status).toBe("ACTIVE");
    expect(invitedLink.userDecisionAt).toBeTruthy();
    expect(invitedLink.organizationDecisionAt).toBeTruthy();
    invitedLinkId = invitedLink.id;
    const inactiveFixture = links.find(link => link.organizationId === organizationId && link.purpose === "Vérifier automatiquement l’expiration périodique des invitations.");
    expect(inactiveFixture).toBeTruthy();
    expect(inactiveFixture.status).not.toBe("ACTIVE");
    const access = await relationshipDecision(user, 200);
    expect(access.identityLinkId).toBe(invitedLinkId);
    expect(access.relationType).toBe("PROSPECT");
    expect(access.capabilities).toContain("RELATIONSHIP_SUMMARY");
    const exact = await relationshipDecision(user, 200, invitedLinkId);
    expect(exact.identityLinkId).toBe(invitedLinkId);
    const inactive = await relationshipDecision(user, 403, inactiveFixture.id);
    expect(inactive.identityLinkId).toBe(inactiveFixture.id);
    await relationshipDecision(user, 404, "e2e-nonexistent-relationship");
    await relationshipDecision(admin, 404, invitedLinkId);

    await admin.goto(`/enterprise-modules/CRM_CUSTOMERS?listSearch=${encodeURIComponent(invitedPartyName)}`);
    // #1370: the records are in the page, and the totals of the views follow the search.
    const customerWorkspace = admin.locator("#customer-records");
    await expect(customerWorkspace.getByRole("listitem")).toHaveCount(1);
    await expect(admin.locator("[data-professional-tabs]").getByRole("button", { name: "Tous · 1", exact: true })).toBeVisible();
    await expect(admin.locator("[data-professional-tabs]").getByRole("button", { name: "Organisations · 0", exact: true })).toBeVisible();
    // The has locator is evaluated relative to each list item, not the workspace.
    const customerRow = customerWorkspace.getByRole("listitem").filter({ has: admin.getByRole("button", { name: `Ouvrir la fiche ${invitedPartyName}`, exact: true }) });
    await expect(customerRow.getByText("Relation DTSC active", { exact: true })).toBeVisible();
    await customerRow.getByRole("button", { name: `Ouvrir la fiche ${invitedPartyName}`, exact: true }).click();
    const customerDetail = admin.getByRole("dialog", { name: invitedPartyName, exact: true });
    await expect(customerDetail).toBeVisible();
    const relationWorkspace = await openSection(admin, "Relation DTSC", customerDetail);
    await expect(relationWorkspace.getByRole("tabpanel").getByText("Relation active", { exact: true })).toBeVisible();
    await admin.context().close();
    await user.context().close();
  });

  test("utilisateur → entreprise : demande, sélection ergonomique et approbation", async ({ browser }) => {
    const user = await browser.newPage();
    await signIn(user, process.env.E2E_USER_EMAIL, process.env.E2E_USER_PASSWORD, "/enterprise-links");
    const request = await api(user, "POST", "/api/account/identity-link-requests", { organizationCode: process.env.E2E_ORGANIZATION_CODE, relationType: "CUSTOMER", purpose: customerRequestPurpose });
    approvedLinkId = request.linkId;
    await relationshipDecision(user, 403, approvedLinkId);
    expect((await relationshipDecision(user, 200)).identityLinkId).toBe(invitedLinkId);

    const admin = await browser.newPage();
    await signIn(admin, process.env.E2E_ADMIN_EMAIL, process.env.E2E_ADMIN_PASSWORD, "/enterprise-identity-admin");
    // Sign-in can resolve to the enterprise dashboard even with a next hint.
    // Navigate as an authenticated admin and verify the protected route before
    // looking for its workspace; do not confuse the dashboard with this page.
    await admin.goto("/enterprise-identity-admin");
    await expect(admin).toHaveURL(url => url.pathname === "/enterprise-identity-admin");
    await expect(admin.getByRole("heading", { level: 1, name: "Identités et consentements", exact: true })).toBeVisible();
    // Design 2.0 mounts the list only when its workspace is opened.
    // First prove the filtered list is empty, then prove an authorized direct
    // detail is still resolved independently of that list.
    const filterQuery = "QA-NON-MATCH-" + request.linkId;
    const workspaceTitle = "Invitations, demandes et relations";
    const listWorkspace = await openSection(admin, workspaceTitle);
    await listWorkspace.getByLabel("Rechercher une relation", { exact: true }).fill(filterQuery);
    await listWorkspace.getByLabel("Statut", { exact: true }).selectOption("REFUSED");
    await listWorkspace.getByRole("button", { name: "Rechercher", exact: true }).click();
    await expect(admin).toHaveURL(url => url.searchParams.get("q") === filterQuery && url.searchParams.get("status") === "REFUSED" && url.hash === "#identity-relations");
    const filteredWorkspace = admin.getByRole("region", { name: workspaceTitle, exact: true }).and(admin.locator("[data-workspace-section-inline]"));
    await expect(filteredWorkspace).toBeVisible();
    await expect(filteredWorkspace.locator("[data-admin-relationship-pagination]")).toContainText(/0 résultats|0 results/);
    await expect(filteredWorkspace.getByText("Aucune relation ne correspond aux filtres.", { exact: true })).toBeVisible();
    await admin.goto(`/enterprise-identity-admin?link=${encodeURIComponent(request.linkId)}&q=${encodeURIComponent(filterQuery)}&status=REFUSED`);
    const identityRoute = `/api/enterprise/${organizationId}/identity-links/${request.linkId}`;
    expect((await admin.request.get(identityRoute + "/unknown-action")).status()).toBe(404);
    const wrongMethod = await admin.request.get(identityRoute + "/decision");
    expect(wrongMethod.status()).toBe(405);
    expect(wrongMethod.headers().allow).toContain("POST");
    expect((await admin.request.get(identityRoute + "/history")).status()).toBe(200);
    expect((await admin.request.get(identityRoute + "/overview")).status()).toBe(200);
    const approvalDetail = relationshipDetail(admin);
    await expect(approvalDetail).toBeVisible();
    await expect(approvalDetail.getByText("Approbation de l’entreprise requise", { exact: true }).first()).toBeVisible();
    await expect(approvalDetail.getByText(customerRequestPurpose, { exact: false }).first()).toBeVisible();
    const targetSelect = approvalDetail.getByLabel(/fiche métier à associer à la demande/i);
    await expect(targetSelect).toBeVisible();
    const approve = approvalDetail.getByRole("button", { name: "Approuver", exact: true });
    await expect(approve).toBeDisabled();
    await expect(targetSelect.locator("option").nth(1)).toBeAttached();
    const selectedValue = await targetSelect.locator("option").nth(1).getAttribute("value");
    expect(selectedValue).toBeTruthy();
    const searchBox = approvalDetail.locator("[data-identity-target-search]");
    await searchBox.getByLabel("Rechercher une fiche").fill(selectedValue.split(":").slice(1).join(":"));
    const searchResponse = waitForDecision(admin, `/api/enterprise/${organizationId}/identity-link-targets`);
    await searchBox.getByRole("button", { name: "Rechercher les fiches" }).click();
    expect((await searchResponse).ok()).toBeTruthy();
    await expect(targetSelect.locator(`option[value="${selectedValue}"]`)).toHaveCount(1);
    await targetSelect.selectOption(selectedValue);
    await expect(approve).toBeEnabled();
    const approvalResponse = waitForDecision(admin, `/api/enterprise/${organizationId}/identity-links/${request.linkId}/decision`);
    await approve.click();
    expect((await approvalResponse).ok(), "L’approbation doit être enregistrée").toBeTruthy();
    await expect(approvalDetail.getByText("Relation active", { exact: true }).first()).toBeVisible();

    await user.goto("/enterprise-links?view=active");
    const activeWorkspace = await openSection(user, "Relations actives");
    const approvedRow = activeWorkspace.getByRole("listitem").filter({ hasText: customerRequestPurpose });
    await expect(approvedRow.getByText("Relation active", { exact: true })).toBeVisible();
    const approved = await relationshipDecision(user, 200, approvedLinkId);
    expect(approved.identityLinkId).toBe(approvedLinkId);
    expect(approved.relationType).toBe("CUSTOMER");
    expect((await relationshipDecision(user, 200)).identityLinkId).toBe(approvedLinkId);
    await admin.context().close();
    await user.context().close();
  });

  test("utilisateur → entreprise : refus audité sans création automatique", async ({ browser }) => {
    const user = await browser.newPage();
    await signIn(user, process.env.E2E_USER_EMAIL, process.env.E2E_USER_PASSWORD, "/enterprise-links");
    const purpose = `Recette refus ${Date.now()}`;
    const request = await api(user, "POST", "/api/account/identity-link-requests", { organizationCode: process.env.E2E_ORGANIZATION_CODE, relationType: "OTHER", purpose });

    const admin = await browser.newPage();
    await signIn(admin, process.env.E2E_ADMIN_EMAIL, process.env.E2E_ADMIN_PASSWORD, "/enterprise-identity-admin");
    await admin.goto(`/enterprise-identity-admin?link=${encodeURIComponent(request.linkId)}&section=relations`);
    const refusalDetail = relationshipDetail(admin);
    await expect(refusalDetail).toBeVisible();
    await expect(refusalDetail.getByText(purpose, { exact: false }).first()).toBeVisible();
    await refusalDetail.getByRole("button", { name: "Refuser", exact: true }).click();
    const confirmation = admin.getByRole("dialog", { name: "Confirmer cette décision", exact: true });
    await expect(confirmation).toBeVisible();
    const refusalResponse = waitForDecision(admin, `/api/enterprise/${organizationId}/identity-links/${request.linkId}/decision`);
    await confirmation.getByRole("button", { name: "Confirmer", exact: true }).click();
    expect((await refusalResponse).ok(), "Le refus doit être enregistré").toBeTruthy();
    await expect(refusalDetail.getByText("Refusée", { exact: true }).first()).toBeVisible();
    await expect(refusalDetail.getByRole("button", { name: "Approuver", exact: true })).toHaveCount(0);

    await user.goto("/enterprise-links?view=history");
    const historyWorkspace = await openSection(user, "Historique");
    await expect(historyWorkspace.getByRole("listitem").filter({ hasText: purpose }).getByText("Refusée", { exact: true })).toBeVisible();
    await relationshipDecision(user, 403, request.linkId);
    expect((await relationshipDecision(user, 200)).identityLinkId).toBe(approvedLinkId);
    await admin.context().close();
    await user.context().close();
  });

  test("révocation : retrait des capacités et conservation de la fiche", async ({ browser }) => {
    const user = await browser.newPage();
    await signIn(user, process.env.E2E_USER_EMAIL, process.env.E2E_USER_PASSWORD, "/enterprise-links");
    // The serial tests above created these two relationships; missing rows are
    // a failure, not a reason to skip. Never revoke unrelated relationships.
    for (const [purpose, linkId] of [[customerRequestPurpose, approvedLinkId], [invitationPurpose, invitedLinkId]]) {
      await user.goto("/enterprise-links?view=active");
      const activeWorkspace = await openSection(user, "Relations actives");
      const row = activeWorkspace.getByRole("listitem").filter({ hasText: purpose });
      await expect(row.getByText("Relation active", { exact: true })).toBeVisible();
      await row.getByRole("button").click();
      const detail = relationshipDetail(user);
      await expect(detail.getByText(purpose, { exact: true })).toBeVisible();
      const revocationResponse = waitForDecision(user, "/api/account/identity-links/decision");
      await chooseRelationshipAction(user, detail, "Retirer l’autorisation");
      expect((await revocationResponse).ok(), "La révocation doit être enregistrée").toBeTruthy();
      await expect(user).toHaveURL(/\/enterprise-links\?view=history(?:&|$)/);
      await expect(detail).toHaveCount(0);
      const revoked = await relationshipDecision(user, 403, linkId);
      expect(revoked.identityLinkId).toBe(linkId);
      // Revoking the newer relation must leave the older valid one usable.
      if (linkId === approvedLinkId) {
        expect((await relationshipDecision(user, 200)).identityLinkId).toBe(invitedLinkId);
      }
    }
    await user.goto("/enterprise-links?view=history");
    const historyWorkspace = await openSection(user, "Historique");
    for (const purpose of [invitationPurpose, customerRequestPurpose]) {
      await expect(historyWorkspace.getByRole("listitem").filter({ hasText: purpose }).getByText("Révoquée", { exact: true })).toBeVisible();
    }
    await relationshipDecision(user, 403);

    const admin = await browser.newPage();
    await signIn(admin, process.env.E2E_ADMIN_EMAIL, process.env.E2E_ADMIN_PASSWORD, "/enterprise-modules/CRM_CUSTOMERS");
    const retained = await api(admin, "GET", `/api/enterprise/${organizationId}/business-parties?search=${encodeURIComponent(invitedPartyName)}&page=1&pageSize=20`);
    expect(retained.items.some((item) => item.legalName === invitedPartyName)).toBeTruthy();
    await admin.context().close();
    await user.context().close();
  });

  test("expiration : le worker rend le token inutilisable", async ({ browser }) => {
    test.skip(!process.env.E2E_CRON_SECRET || !process.env.E2E_EXPIRED_INVITATION_TOKEN, "Fixture expirée ou secret du worker non configuré.");
    const admin = await browser.newPage();
    await signIn(admin, process.env.E2E_ADMIN_EMAIL, process.env.E2E_ADMIN_PASSWORD, "/enterprise-identity-admin");
    const response = await admin.request.post("/api/internal/identity-links/expire?batch=50", { headers: { authorization: `Bearer ${process.env.E2E_CRON_SECRET}` } });
    expect(response.ok()).toBeTruthy();
    const result = await response.json();
    expect(result).toHaveProperty("expired");

    const user = await browser.newPage();
    await signIn(user, process.env.E2E_USER_EMAIL, process.env.E2E_USER_PASSWORD, "/enterprise-links");
    await user.goto(`/enterprise-links?token=${encodeURIComponent(process.env.E2E_EXPIRED_INVITATION_TOKEN)}`);
    // The worker erases the private token digest. The old token must not open
    // a consent dialog, and the account's retained historical record must
    // explicitly show EXPIRED with no acceptance action.
    await expect(user.getByRole("heading", { level: 1, name: "Relations avec les entreprises", exact: true })).toHaveCount(1);
    await expect(user.getByRole("heading", { level: 1, name: "Relations avec les entreprises", exact: true })).toBeVisible();
    await expect(user.locator("[data-workspace-module-header]").getByRole("link", { name: "Guide des Relations", exact: true })).toBeVisible();
    await expect(relationshipDetail(user)).toHaveCount(0);
    await expect(user.getByRole("button", { name: "Actions de la relation", exact: true })).toHaveCount(0);
    await expect(user.getByRole("menuitem", { name: "Accepter la relation", exact: true })).toHaveCount(0);
    const rejected = await user.request.post("/api/account/identity-links/decision", {
      data: { action: "ACCEPT", token: process.env.E2E_EXPIRED_INVITATION_TOKEN },
    });
    expect(rejected.ok(), "Le jeton expiré ne doit pas être accepté").toBeFalsy();

    // Expiry notifications belong to the global account, not to an enterprise membership.
    await user.goto("/notifications?q=" + encodeURIComponent("Invitation de liaison expirée"));
    const expiryFeed = user.locator("[data-notification-feed]");
    await expect(expiryFeed).toBeVisible();
    const expiryNotice = expiryFeed.locator("[data-notification-id]").getByRole("button", { name: /invitation de liaison expirée/i }).first();
    await expect(expiryNotice).toBeVisible();
    await expiryNotice.click();
    await expect(user).toHaveURL(/\/enterprise-links\?view=history&link=/);
    await expect(relationshipDetail(user)).toBeVisible();
    await expect(relationshipDetail(user).getByText("Expirée", { exact: true }).first()).toBeVisible();

    await user.goto("/enterprise-links?view=history");
    const historyWorkspace = await openSection(user, "Historique");
    const expiredRow = historyWorkspace.getByRole("listitem").filter({ hasText: "Vérifier automatiquement l’expiration périodique des invitations." });
    await expect(expiredRow.getByText("Expirée", { exact: true })).toBeVisible();
    await expiredRow.getByRole("button").click();
    const expiredDetail = relationshipDetail(user);
    await expect(expiredDetail.getByText("Expirée", { exact: true })).toBeVisible();
    await expiredDetail.getByRole("button", { name: "Actions de la relation", exact: true }).click();
    const menu = user.getByRole("menu");
    await expect(menu.getByRole("menuitem", { name: "Actualiser", exact: true })).toBeVisible();
    await expect(menu.getByRole("menuitem", { name: "Accepter la relation", exact: true })).toHaveCount(0);
    await expect(menu.getByRole("menuitem", { name: "Refuser", exact: true })).toHaveCount(0);
    await admin.context().close();
    await user.context().close();
  });
});
