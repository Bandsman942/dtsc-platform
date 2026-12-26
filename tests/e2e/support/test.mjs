import { expect, test as base } from "@playwright/test";

/**
 * Since Next 15.5 a page sent after its loading screen arrives in a hidden block and is shown up to 300 ms later.
 * Until then the page may hold its content twice, or have no visible content: a measure taken then says nothing.
 * Its controls answer later still: a key pressed before React holds them is lost.
 * Each opening therefore ends once the page is shown and its controls answer. When they never do, the test goes on
 * and judges what it finds: nothing is excused here.
 */
const HIDDEN_BLOCK = 'div[hidden][id^="S:"]';
const controlsAnswer = () => [...document.querySelectorAll("button, input, select, textarea")]
  .every((control) => !control.getClientRects().length || Object.keys(control).some((key) => key.startsWith("__reactProps$")));

async function shown(page) {
  await page.locator(HIDDEN_BLOCK).first().waitFor({ state: "detached", timeout: 5_000 }).catch(() => {});
  await page.waitForFunction(controlsAnswer, null, { timeout: 5_000 }).catch(() => {});
}

const prepared = new WeakSet();
let noticeShown = false;

function preparePage(page) {
  if (prepared.has(page)) return page;
  prepared.add(page);
  for (const name of ["goto", "reload", "goBack", "goForward", "waitForURL"]) {
    const open = page[name].bind(page);
    page[name] = async (...args) => {
      const result = await open(...args);
      if (args.at(-1)?.waitUntil !== "commit") await shown(page);
      return result;
    };
  }
  return page;
}

/** For a context opened without the `browser` of the test, such as a persistent one. */
export function prepareContext(context) {
  if (prepared.has(context)) return context;
  prepared.add(context);
  // The notice about the legal texts (#1411) opens on the first page of an account without an agreement, as every fixture is.
  if (!noticeShown) void context.addInitScript(() => { try { sessionStorage.setItem("dtsc_legal_update", "seen"); } catch { /* No storage on this page. */ } });
  context.on("page", preparePage);
  context.pages().forEach(preparePage);
  return context;
}

/**
 * A page just opened renews the session. Since #1401 a late answer no longer brings the former space back
 * (issue-1401-workspace-switch.spec.mjs proves it). A switch sent around the page still waits for that exchange:
 * otherwise the page asks, as it must, which space to go on in.
 */
export async function exchangesDone(context) {
  for (const page of context.pages()) await page.waitForLoadState("networkidle", { timeout: 5_000 }).catch(() => {});
}

export const test = base.extend({
  browser: [async ({ browser }, run) => {
    const open = browser.newContext.bind(browser);
    browser.newContext = async (...args) => prepareContext(await open(...args));
    await run(browser);
  }, { scope: "worker" }],
  /** `test.use({ legalNotice: true })`: the pages of the test show the notice about the legal texts. */
  legalNotice: [false, { option: true }],
  noticeChoice: [async ({ legalNotice }, run) => { noticeShown = legalNotice; await run(); noticeShown = false; }, { auto: true }],
  context: async ({ context }, run) => { await run(prepareContext(context)); },
  page: async ({ page }, run) => { await run(preparePage(page)); },
});

export { expect };
