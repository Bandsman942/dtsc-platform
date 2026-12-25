import { expect, test } from "./support/test.mjs";
import { PrismaClient } from "@prisma/client";
import { randomUUID } from "node:crypto";

const base = process.env.E2E_BASE_URL || "http://127.0.0.1:3000";
const organizationId = process.env.E2E_ORGANIZATION_ID;
const headers = { origin: base, referer: base + "/announcements" };

test("Annonces 2.0: publication, isolation, idempotence, engagement and mobile editor", async ({ browser, browserName }, testInfo) => {
  test.setTimeout(180_000);
  const dbUrl = new URL(process.env.DATABASE_URL || "postgresql://invalid.invalid/invalid");
  if (process.env.CI !== "true" || !["localhost", "127.0.0.1"].includes(dbUrl.hostname) ||
      dbUrl.pathname !== "/dtsc_browser_acceptance" || !["localhost", "127.0.0.1"].includes(new URL(base).hostname) ||
      organizationId !== "e2e-erp-professional-org") throw Error("Disposable browser CI fixture required");
  const db = new PrismaClient();
  const owner = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const outside = await browser.newContext();
  const anon = await browser.newContext();
  const suffix = randomUUID().slice(0, 8);
  const title = "QA Annonces 1283 " + suffix;
  const ids = [];
  let previousSettings;
  const login = async (context, email, password, org = "") => {
    if (!email?.endsWith("@example.test") || !password) throw Error("Synthetic credentials required");
    const r = await context.request.post(base + "/api/auth/sign-in", { headers: { origin: base, referer: base + "/auth/sign-in" }, data: { email, password, organizationId: org, next: "/announcements" } });
    expect(r.status()).toBe(200); expect((await r.json()).ok).toBe(true);
  };
  try {
    previousSettings = await db.appSetting.findUnique({ where: { id: "global" } });
    await db.appSetting.upsert({ where: { id: "global" }, update: { allowClientAnnouncements: true }, create: { id: "global", allowClientAnnouncements: true } });
    await login(owner, process.env.E2E_ADMIN_EMAIL, process.env.E2E_ADMIN_PASSWORD, organizationId);
    await login(outside, process.env.E2E_USER_EMAIL, process.env.E2E_USER_PASSWORD);
    const actor = await db.user.findUniqueOrThrow({ where: { email: process.env.E2E_ADMIN_EMAIL } });
    const outsider = await db.user.findUniqueOrThrow({ where: { email: process.env.E2E_USER_EMAIL } });
    const payload = { title, content: "Publication clinique de test", contentHtml: "<h2>Publication clinique</h2><p>Texte de test</p>", scope: "ORGANIZATION_ONLY", publicationMode: "DRAFT" };
    const legacySrc = "/api/public/publication-images/publications/fixture/11111111-1111-1111-1111-111111111111.webp";
    expect((await owner.request.post(base + "/api/announcements", { headers, data: { ...payload, contentHtml: `<img src="${legacySrc}">` } })).status()).toBe(400);
    const key = randomUUID();
    const draft = await owner.request.post(base + "/api/announcements", { headers: { ...headers, "Idempotency-Key": key }, data: payload });
    expect(draft.status()).toBe(201);
    const id = (await draft.json()).announcement.id; ids.push(id);
    const route = base + "/api/announcements/" + id;
    expect((await owner.request.get(route + "/unknown-action")).status()).toBe(404);
    const wrongVerb = await owner.request.get(route + "/bookmark");
    expect(wrongVerb.status()).toBe(405);
    expect(wrongVerb.headers().allow).toContain("PUT");
    const retry = await owner.request.post(base + "/api/announcements", { headers: { ...headers, "Idempotency-Key": key }, data: payload });
    expect(retry.status()).toBe(200); expect((await retry.json()).announcement.id).toBe(id);
    expect((await owner.request.post(base + "/api/announcements", { headers: { ...headers, "Idempotency-Key": key }, data: { ...payload, title: title + " altered" } })).status()).toBe(409);
    expect(await db.announcement.count({ where: { id, status: "DRAFT" } })).toBe(1);
    expect((await outside.request.get(route + "/comments")).status()).toBe(404);
    expect((await owner.request.post(route + "/read", { headers })).status()).toBe(404);
    expect((await owner.request.patch(route, { headers, data: { ...payload, expectedVersion: 999 } })).status()).toBe(409);
    const finalMarker = "FIN-PUBLICATION-" + suffix;
    const mediaBase = "https://announcement-fixture.example.test/";
    const mediaHtml = '<figure><img src="' + mediaBase + 'image-1.png" alt="Graphique QA"></figure>' +
      '<video src="' + mediaBase + 'video.webm" controls></video>' +
      [2,3,4].map(n => '<img src="' + mediaBase + 'image-' + n + '.png" alt="Image QA ' + n + '">').join("");
    const longContent = "<p>Version modifiée QA " + "Un article détaillé. ".repeat(80) + "</p><table><tbody><tr><td>Tableau complet QA</td></tr></tbody></table><p>" + finalMarker + "</p>" + mediaHtml;
    const edited = await owner.request.patch(route, { headers, data: { ...payload, contentHtml: longContent, expectedVersion: 1 } });
    expect(edited.status()).toBe(200);
    const history = await owner.request.get(route + "/history");
    expect(history.status()).toBe(200);
    expect((await history.json()).versions[0].content).toContain("Publication clinique");
    expect((await outside.request.get(route + "/history")).status()).toBe(404);
    expect((await outside.request.get(route + "/moderation")).status()).toBe(404);
    const published = await owner.request.patch(route + "/status", { headers, data: { action: "PUBLISH" } });
    expect(published.status()).toBe(200);
    expect((await owner.request.patch(route + "/status", { headers, data: { action: "PUBLISH" } })).status()).toBe(200);
    expect((await db.announcement.findUniqueOrThrow({ where: { id } })).status).toBe("PUBLISHED");
    expect((await outside.request.get(route + "/comments")).status()).toBe(404);
    expect((await outside.request.put(route + "/bookmark", { headers, data: { saved: true } })).status()).toBe(404);
    expect((await outside.request.post(route + "/read", { headers })).status()).toBe(404);
    expect((await anon.request.post(route + "/read", { headers })).status()).toBe(401);
    expect(await db.notification.count({ where: { userId: outsider.id, targetUrl: { contains: id }, organizationId } })).toBe(0);
    for (let n = 0; n < 2; n++) {
      expect((await owner.request.put(route + "/bookmark", { headers, data: { saved: true } })).status()).toBe(200);
      expect((await owner.request.post(route + "/reactions", { headers, data: { value: 1, desiredValue: 1 } })).status()).toBe(200);
    }
    expect(await db.announcementBookmark.count({ where: { announcementId: id, userId: actor.id } })).toBe(1);
    expect(await db.announcementReaction.count({ where: { announcementId: id, userId: actor.id, value: 1 } })).toBe(1);
    // Render real browser images without network/storage dependencies; production
    // media authorization is independently enforced by the existing image routes.
    const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j4ioAAAAASUVORK5CYII=", "base64");
    // Original synthetic VP8 clip: 64x48, 1.5 seconds, silent blue frame.
    const videoBytes = Buffer.from("GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQJChYECGFOAZwEAAAAAAANUEU2bdLpNu4tTq4QVSalmU6yBoU27i1OrhBZUrmtTrIHWTbuMU6uEElTDZ1OsggEjTbuMU6uEHFO7a1OsggM+7AEAAAAAAABZAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAVSalmsCrXsYMPQkBNgIxMYXZmNjEuNy4xMDNXQYxMYXZmNjEuNy4xMDNEiYhAl3AAAAAAABZUrmvIrgEAAAAAAAA/14EBc8WISzhTKoQpKTCcgQAitZyDdW5kiIEAhoVWX1ZQOIOBASPjg4QF9eEA4JCwgUC6gTCagQJVsIRVuYEBElTDZ/tzc59jwIBnyJlFo4dFTkNPREVSRIeMTGF2ZjYxLjcuMTAzc3PWY8CLY8WISzhTKoQpKTBnyKFFo4dFTkNPREVSRIeUTGF2YzYxLjE5LjEwMSBsaWJ2cHhnyKFFo4hEVVJBVElPTkSHkzAwOjAwOjAxLjUwMDAwMDAwMAAfQ7Z1QZXngQCjwYEAAIBQAwCdASpAADAAAEcIhYWIhYSIAgICdaoD+AIHCNVnmY830gD+/00S//xYV/FhX8WFf/FhX/z8zu3F/OYAo5aBAGQA0QEAARAQABgAGFgv9AAIjAAAo5aBAMgA0QEAARAQABgAGFgv9AAIjAAAo5aBASwA0QEAARAQABgAGFgv9AAIjAAAo5aBAZAA0QEAARAQABgAGFgv9AAIjAAAo5aBAfQA0QEAARAQABgAGFgv9AAIjAAAo5aBAlgA0QEAARAQABgAGFgv9AAIjAAAo5WBArwAsQEAARAQFGAAYWC/0AAiMACjloEDIADRAQABEBAAGAAYWC/0AAiMAACjloEDhADRAQABEBAAGAAYWC/0AAiMAACjloED6ADRAQABEBAAGAAYWC/0AAiMAACjloEETADRAQABEBAAGAAYWC/0AAiMAACjloEEsADRAQABEBAAGAAYWC/0AAiMAACjloEFFADRAQABEBAAGAAYWC/0AAiMAACjloEFeADRAQABEBAAGAAYWC/0AAiMAAAcU7trkbuPs4EAt4r3gQHxggGj8IED", "base64");
    expect(videoBytes.length).toBe(900);
    await owner.route(mediaBase + "**", async route => {
      if (route.request().url().endsWith("image-1.png")) return route.fulfill({
        status: 200, contentType: "image/svg+xml",
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="1600"><rect width="1200" height="1600" fill="#113355"/><circle cx="600" cy="600" r="250" fill="white"/></svg>',
      });
      if (route.request().url().endsWith(".png")) return route.fulfill({ status: 200, contentType: "image/png", body: png });
      const match = /^bytes=(\d+)-(\d*)$/.exec(route.request().headers().range || "");
      if (match) {
        const start = Number(match[1]);
        const end = Math.min(match[2] ? Number(match[2]) : videoBytes.length - 1, videoBytes.length - 1);
        if (start > end) return route.fulfill({ status: 416, headers: { "Content-Range": "bytes */" + videoBytes.length } });
        return route.fulfill({ status: 206, contentType: "video/webm", headers: { "Accept-Ranges": "bytes", "Content-Range": `bytes ${start}-${end}/${videoBytes.length}` }, body: videoBytes.subarray(start, end + 1) });
      }
      return route.fulfill({ status: 200, contentType: "video/webm", headers: { "Accept-Ranges": "bytes" }, body: videoBytes });
    });
    const page = await owner.newPage();
    const policyViolations = [];
    await page.exposeFunction("recordAnnouncementMediaViolation", directive => policyViolations.push(directive));
    await page.addInitScript(() => {
      document.addEventListener("securitypolicyviolation", event => {
        if (event.effectiveDirective === "media-src") void window.recordAnnouncementMediaViolation(event.effectiveDirective);
      });
    });
    const feedResponse = await page.goto(base + "/announcements?view=saved&q=" + encodeURIComponent(title));
    expect(feedResponse?.ok()).toBe(true);
    const csp = feedResponse.headers()["content-security-policy"] || "";
    expect(csp.split(";").map(value => value.trim())).toContain("media-src 'self' https:");
    expect(csp.split(";").map(value => value.trim())).toContain("default-src 'self'");
    expect(csp.split(";").map(value => value.trim())).toContain("object-src 'none'");
    expect(csp.split(";").map(value => value.trim())).toContain("frame-ancestors 'none'");
    const card = page.locator('[data-announcement-id="' + id + '"]');
    await expect(card).toBeVisible();
    const excerpt = card.locator("[data-announcement-excerpt]");
    await expect(excerpt).toBeVisible();
    await expect(excerpt).not.toContainText(finalMarker);
    await expect(excerpt.locator("p")).toHaveCSS("-webkit-line-clamp", "4");
    const gallery = card.locator("[data-announcement-media-preview]");
    await expect(gallery).toBeVisible();
    await expect(gallery.locator("img")).toHaveCount(3);
    await expect(gallery.locator("img").first()).toBeVisible();
    await expect.poll(() => gallery.locator("img").first().evaluate(img => img.complete && img.naturalWidth > 0)).toBe(true);
    await expect(gallery.locator("img").first()).toHaveAttribute("loading", "lazy");
    await expect(gallery.locator("video")).toHaveAttribute("preload", "none");
    await expect(gallery.locator("video")).toBeVisible();
    expect(await gallery.locator("video").evaluate(video => video.controls && !video.autoplay && video.paused)).toBe(true);
    const player = gallery.locator("video");
    await player.evaluate(async video => { video.muted = true; await video.play(); });
    await expect.poll(() => player.evaluate(video => video.currentTime)).toBeGreaterThan(0.1);
    expect(await player.evaluate(video => ({ width: video.videoWidth, height: video.videoHeight }))).toEqual({ width: 64, height: 48 });
    await player.evaluate(video => video.pause());
    expect(policyViolations).toEqual([]);
    await expect(gallery.locator("[data-announcement-more-media]")).toContainText("+1");
    await expect(gallery.locator("[data-announcement-more-media]")).toHaveAttribute("href", "/announcements/" + id);
    await expect(card.locator("table")).toHaveCount(0);
    await expect(card.locator("[data-announcement-full-content]")).toHaveCount(0);
    await expect(card.locator("[data-announcement-read-more]")).toHaveAttribute("href", "/announcements/" + id);
    await expect.poll(async () => (await card.boundingBox())?.y ?? 9999).toBeLessThan(600);
    for (const width of [320, 360, 375, 390, 414, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(2);
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: testInfo.outputPath("annonces-feed-mobile.png") });
    await card.locator("[data-announcement-read-more]").click();
    await expect(page).toHaveURL(base + "/announcements/" + id);
    const fullContent = page.locator("[data-announcement-full-content]");
    await expect(fullContent).toContainText(finalMarker);
    await expect(fullContent.locator("table")).toBeVisible();
    await expect(fullContent.locator("img")).toHaveCount(4);
    await expect(fullContent.locator("video")).toHaveCount(1);
    await expect(page.locator("[data-announcement-media-preview]")).toHaveCount(0);
    await expect(page.locator("[data-announcement-read-more]")).toHaveCount(0);
    // Verify zoom in the existing viewer, on a media large enough to exercise real overflow.
    const source = fullContent.getByRole("img", { name: "Graphique QA" });
    await expect.poll(() => source.evaluate(image => image.naturalWidth)).toBe(1200);
    await source.click();
    const viewer = page.locator("[data-announcement-image-viewer]");
    const zoomToggle = viewer.locator("[data-announcement-zoom-toggle]");
    const viewport = viewer.locator("[data-announcement-image-viewport]");
    const viewingImage = viewer.getByRole("img", { name: "Graphique QA" });
    await expect(viewer).toBeVisible();
    await expect(zoomToggle).toHaveText("100%");
    const widthAtOne = (await viewingImage.boundingBox()).width;
    await expect(viewingImage).toHaveAttribute("src", mediaBase + "image-1.png");
    await zoomToggle.click();
    await expect(zoomToggle).toHaveText("200%");
    await expect.poll(async () => Math.abs((await viewingImage.boundingBox()).width - 2 * widthAtOne)).toBeLessThan(2);
    await expect.poll(() => viewport.evaluate(el => el.scrollWidth - el.clientWidth)).toBeGreaterThan(100);
    await expect.poll(() => viewport.evaluate(el => el.scrollHeight - el.clientHeight)).toBeGreaterThan(20);
    // Overflow exists on both axes and can be traversed to the actual corners, not just painted by a transform.
    const edges = await viewport.evaluate(el => {
      el.scrollTo({ left: 0, top: 0 }); const near = [el.scrollLeft, el.scrollTop];
      el.scrollTo({ left: el.scrollWidth, top: el.scrollHeight }); return { near, far: [el.scrollLeft, el.scrollTop] };
    });
    expect(edges.near).toEqual([0, 0]);
    expect(edges.far[0]).toBeGreaterThan(100);
    expect(edges.far[1]).toBeGreaterThan(20);
    await zoomToggle.click();
    await expect(zoomToggle).toHaveText("100%");
    if (browserName === "chromium") {
      const touch = await owner.newCDPSession(page);
      const bounds = await viewport.boundingBox();
      const x = bounds.x + bounds.width / 2, y = bounds.y + bounds.height / 2;
      const points = spread => [-1, 1].map((side, id) => ({ x: x + side * spread, y, id }));
      const pageScale = await page.evaluate(() => visualViewport.scale);
      try {
        await touch.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 2 });
        await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: points(30) });
        await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: points(60) });
        await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
        await expect(zoomToggle).toHaveText("200%");
        expect(await page.evaluate(() => visualViewport.scale)).toBe(pageScale);
      } finally {
        await touch.send("Emulation.setTouchEmulationEnabled", { enabled: false });
        await touch.detach();
      }
    } else {
      await zoomToggle.click();
    }
    await expect(zoomToggle).toHaveText("200%");
    await page.screenshot({ path: testInfo.outputPath("annonces-image-zoom-200.png") });
    await page.keyboard.press("Escape");
    await expect(viewer).toHaveCount(0);
    await source.click();
    await expect(zoomToggle).toHaveText("100%");
    await viewer.getByRole("button", { name: /^(Fermer|Close)$/ }).click();
    await expect(viewer).toHaveCount(0);

    await expect.poll(() => db.announcementReader.count({ where: { announcementId: id, userId: actor.id } })).toBe(1);
    await page.reload();
    await expect.poll(() => db.announcementReader.count({ where: { announcementId: id, userId: actor.id } })).toBe(1);
    expect((await owner.request.post(route + "/read", { headers })).status()).toBe(200);
    expect(await db.announcementReader.count({ where: { announcementId: id, userId: actor.id } })).toBe(1);
    const comment = await owner.request.post(route + "/comments", { headers, data: { content: "Commentaire QA 1283" } });
    expect(comment.status()).toBe(201);
    await page.goto(base + "/announcements?q=" + encodeURIComponent(title));
    await expect(page.getByText("Commentaire QA 1283", { exact: true })).toHaveCount(0);
    await page.locator('[data-announcement-id="' + id + '"] [data-announcement-comments-toggle]').click();
    await expect(page.getByText("Commentaire QA 1283", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: /Créer une nouvelle annonce|Create a new announcement/i }).first().click();
    const composer = page.locator("[data-announcement-composer]");
    await expect(composer).toBeVisible();
    await composer.getByRole("button", { name: /Article structuré|Structured article/i }).click();
    const body = composer.locator('[contenteditable="true"][role="textbox"]');
    await expect(body).toBeVisible();
    await composer.locator('input[name="title"]').fill(title + " Tiptap");
    await body.fill("Article structuré de recette");
    await expect.poll(() => db.announcement.count({ where: { authorId: actor.id, title: title + " Tiptap", status: "DRAFT" } }), { timeout: 25_000 }).toBe(1);
    await composer.getByRole("button", { name: /Gras|Bold/, exact: true }).click();
    await composer.getByRole("button", { name: /Insérer un tableau|Insert table/, exact: true }).click();
    await expect(composer.locator("table")).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath("annonces-composer-mobile.png") });
    await composer.getByRole("button", { name: /Publier|Publish/, exact: true }).click();
    await expect.poll(async () => db.announcement.count({ where: { authorId: actor.id, title: title + " Tiptap", status: "PUBLISHED" } })).toBe(1);
    const tiptap = await db.announcement.findFirstOrThrow({ where: { authorId: actor.id, title: title + " Tiptap" } }); ids.push(tiptap.id);
    expect(tiptap.content).toContain("Article structuré de recette");
    expect(tiptap.content).toContain("<table");
    const scheduledResponse = await owner.request.post(base + "/api/announcements", { headers, data: { ...payload, title: title + " Scheduled" } });
    expect(scheduledResponse.status()).toBe(201);
    const scheduledId = (await scheduledResponse.json()).announcement.id; ids.push(scheduledId);
    const scheduledRoute = base + "/api/announcements/" + scheduledId;
    expect((await owner.request.patch(scheduledRoute + "/status", { headers, data: { action: "SCHEDULE", scheduledAt: new Date(Date.now() + 120_000).toISOString() } })).status()).toBe(200);
    expect((await owner.request.get(scheduledRoute + "/comments")).status()).toBe(404);
    expect((await owner.request.patch(scheduledRoute + "/status", { headers, data: { action: "CANCEL_SCHEDULE" } })).status()).toBe(200);
    expect((await owner.request.patch(scheduledRoute + "/status", { headers, data: { action: "SCHEDULE", scheduledAt: new Date(Date.now() + 120_000).toISOString() } })).status()).toBe(200);
    await db.announcement.update({ where: { id: scheduledId }, data: { scheduledAt: new Date(Date.now() - 1000) } });
    const worker = base + "/api/internal/workflows/process?announcements=1";
    expect((await anon.request.get(worker)).status()).toBe(401);
    const cronHeaders = { authorization: "Bearer " + process.env.E2E_CRON_SECRET };
    const results = await Promise.all([owner.request.get(worker, { headers: cronHeaders }), owner.request.get(worker, { headers: cronHeaders })]);
    for (const result of results) expect(result.status()).toBe(200);
    expect((await db.announcement.findUniqueOrThrow({ where: { id: scheduledId } })).status).toBe("PUBLISHED");
    expect((await owner.request.patch(route + "/status", { headers, data: { action: "ARCHIVE" } })).status()).toBe(200);
    expect((await owner.request.get(route + "/comments")).status()).toBe(404);
    expect((await owner.request.patch(route + "/status", { headers, data: { action: "RESTORE" } })).status()).toBe(200);
    expect((await owner.request.put(route + "/bookmark", { headers, data: { saved: false } })).status()).toBe(200);
    expect(await db.announcementBookmark.count({ where: { announcementId: id, userId: actor.id } })).toBe(0);
  } finally {
    if (ids.length) await db.announcement.deleteMany({ where: { id: { in: ids } } });
    if (previousSettings) await db.appSetting.update({ where: { id: "global" }, data: { allowClientAnnouncements: previousSettings.allowClientAnnouncements } });
    else await db.appSetting.deleteMany({ where: { id: "global" } });
    await Promise.all([owner.close(), outside.close(), anon.close()]);
    await db.$disconnect();
  }
});
