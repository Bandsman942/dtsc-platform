import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import ts from "typescript";

const nativeRequire = createRequire(import.meta.url);
const read = (path) => readFileSync(path, "utf8");
function load(path, dependencies = {}) {
  const { outputText } = ts.transpileModule(read(path), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } });
  const instance = { exports: {} };
  new Function("require", "module", "exports", outputText)((name) => dependencies[name] ?? nativeRequire(name), instance, instance.exports);
  return instance.exports;
}

// 1. Address rules.
const urls = load("lib/public-urls.ts");
for (const [href, locale, expected] of [
  ["/", "en", "/en"], ["/en", "fr", "/"], ["/services", "en", "/en/services"], ["/en/services", "fr", "/services"], ["/en/services", "en", "/en/services"],
  ["/services#audit-optimisation", "en", "/en/services#audit-optimisation"], ["/en/ressources?q=kpi&page=2#catalogue", "fr", "/ressources?q=kpi&page=2#catalogue"],
  ["/ressources/mon-article", "en", "/en/ressources/mon-article"], ["/politique-cookies", "en", "/en/politique-cookies"],
  ["/documentation", "en", "/documentation?lang=en"], ["/documentation?audience=users", "fr", "/documentation?lang=fr&audience=users"], ["/documentation?lang=fr", "en", "/documentation?lang=fr"],
  ["#contact-form", "en", "#contact-form"], ["/dashboard", "en", "/dashboard"], ["https://example.org/services", "en", "https://example.org/services"], ["mailto:a@b.c", "en", "mailto:a@b.c"],
]) assert.equal(urls.publicHref(href, locale), expected, `${href} → ${locale}`);
for (const path of ["/enterprise-admin", "/english", "/en-us", "/api/public/search", "/admin", "/ressources-privees"]) assert.equal(urls.isPublicPath(urls.splitPublicPath(path).path), false, path);
const pageFile = (path) => (path === "/" ? "app/page.tsx" : `app${path.replace(/^\/services\/.+/, "/services/[slug]")}/page.tsx`);
for (const path of [...urls.translatedPublicPaths, ...urls.partlyTranslatedPublicPaths]) assert.ok(existsSync(pageFile(path)), `Missing page: ${path}`);
assert.equal(existsSync("app/en"), false, "The English addresses reuse the French pages: no duplicated file, no extra route.");

// 2. Middleware decisions, with the real rules and host names.
const hosts = { public: "dtsc-platform.com", app: "app.dtsc-platform.com", console: "console.dtsc-platform.com", account: "account.dtsc-platform.com", support: "support.dtsc-platform.com", docs: "docs.dtsc-platform.com", local: "127.0.0.1" };
let sessionChecks = 0;
const { middleware, config } = load("middleware.ts", {
  "next/server": { NextResponse: {
    next: (init) => ({ kind: "next", headers: init?.request?.headers, cookies: { set() {} } }),
    rewrite: (url, init) => ({ kind: "rewrite", url: String(url), headers: init?.request?.headers }),
    redirect: (url, init) => ({ kind: "redirect", url: String(url), status: init?.status ?? init, headers: new Headers() }),
    json: (body, options) => ({ kind: "json", status: options?.status }),
  } },
  "@/lib/maintenance": { maintenanceRefuses: async () => false, maintenanceMessage: () => "" },
  "@/lib/domains": {
    buildUrlForHostType: (host, path) => `https://${hosts[host]}${path}`, getAuthCookieDomain: () => undefined,
    getCurrentHostType: (host) => Object.keys(hosts).find((name) => hosts[name] === host) ?? "unknown",
    getDashboardUrl: () => `https://${hosts.app}/dashboard`, getSignInUrl: (next) => `https://${hosts.account}/auth/sign-in?next=${encodeURIComponent(next)}`,
  },
  "@/lib/public-urls": urls,
  "@/lib/request-security": { isSameOriginRequest: () => false },
  "@/lib/session-config": { SESSION_HEARTBEAT_THROTTLE_MS: 60_000 },
  "@/lib/session-cookie-security": { shouldUseSecureSessionCookie: () => true },
  "@/lib/session-policy": { sessionCookieMaxAgeSeconds: () => 1 },
  "@/lib/session": { SESSION_COOKIE: "dtsc_session", verifySessionToken: async () => { sessionChecks += 1; return null; }, createSessionToken: async () => null },
});
process.env.AUTH_SECRET ||= "route-check";
const visit = (host, path, { cookie, ...headers } = {}) => {
  const url = `https://${hosts[host]}${path}`;
  return middleware({ url, nextUrl: new URL(url), method: "GET", headers: new Headers({ host: hosts[host], ...headers }), cookies: { get: (name) => (name === "dtsc_locale" && cookie ? { value: cookie } : undefined) } });
};
const language = (response) => response.headers?.get(urls.PUBLIC_LOCALE_HEADER);
const english = { "accept-language": "en-US,en;q=0.9" };

for (const host of ["public", "local"]) {
  for (const path of urls.translatedPublicPaths.slice(1)) {
    const french = await visit(host, path, { ...english, cookie: "en", [urls.PUBLIC_LOCALE_HEADER]: "en" });
    assert.deepEqual([french.kind, language(french)], ["next", "fr"], `${path} stays French for everyone, without a redirect.`);
    const translated = await visit(host, `/en${path}?a=1`, { "accept-language": "fr", cookie: "fr" });
    assert.deepEqual([translated.kind, new URL(translated.url).pathname + new URL(translated.url).search, language(translated)], ["rewrite", `${path}?a=1`, "en"], `/en${path}`);
    assert.equal(translated.headers.get(urls.PUBLIC_PATH_HEADER), path);
  }
  const home = await visit(host, "/en");
  assert.deepEqual([home.kind, new URL(home.url).pathname, language(home)], ["rewrite", "/", "en"]);
  for (const path of ["/", "/tarifs"]) {
    const again = await visit(host, path, { ...english, [urls.PUBLIC_LOCALE_HEADER]: "en", [urls.PUBLIC_PATH_HEADER]: path });
    assert.deepEqual([again.kind, language(again)], ["next", undefined], `${path}: a rewrite seen a second time keeps English and never loops.`);
  }
  assert.equal((await visit(host, "/")).kind, "next", "A crawler without a language gets the French home page.");
  assert.equal(new URL((await visit(host, "/", english)).url).pathname, "/en", "Arriving on the home page follows the browser.");
  assert.equal(new URL((await visit(host, "/", { cookie: "en" })).url).pathname, "/en");
  assert.equal((await visit(host, "/", { ...english, cookie: "fr" })).kind, "next", "The saved choice wins over the browser.");
  assert.equal((await visit(host, "/", { ...english, "sec-fetch-site": "same-origin" })).kind, "next", "A link inside the French pages keeps French.");
}
// Pages that no longer exist lead for good to the page that took over, in the same language (#1383).
const retired = { "/solutions": "/dtsc-platform", "/bi-kpi": "/services/donnees-et-tableaux-de-bord", "/ia-entreprise": "/services/intelligence-artificielle" };
for (const [from, to] of Object.entries(retired)) {
  assert.equal(existsSync(`app${from}`), false, `${from}: the old page must not come back next to the new one.`);
  for (const [path, expected] of [[from, to], [`/en${from}`, `/en${to}`], [`${from}?a=1`, `${to}?a=1`]]) {
    for (const host of ["public", "local"]) {
      const response = await visit(host, path, english);
      assert.deepEqual([response.kind, response.status, new URL(response.url).pathname + new URL(response.url).search], ["redirect", 308, expected], path);
    }
  }
  assert.equal((await visit("app", `/en${from}`)).url, `https://dtsc-platform.com/en${to}`, "Other products send old addresses to the public website.");
}
for (const path of ["/services/inconnu", "/en/services/inconnu"]) assert.equal(new URL((await visit("public", path)).url).pathname, "/page-introuvable", `${path}: a real 404, not an empty page.`);
assert.equal(existsSync("app/page-introuvable"), false);
assert.equal(sessionChecks, 0, "Public pages need no session check.");

// Private areas, accounts and other products keep their own rules.
for (const path of ["/dashboard", "/admin", "/enterprise-admin", "/billing"]) {
  const response = await visit("public", path);
  assert.equal(response.kind, "redirect", path);
  assert.doesNotMatch(new URL(response.url).pathname, /^\/en(?:\/|$)/);
}
for (const path of ["/en/dashboard", "/en/admin", "/en/api/admin", "/en/en/services"]) {
  const response = await visit("public", path);
  assert.deepEqual([response.kind, language(response)], ["next", undefined], `${path} is not a public page: Next.js answers 404.`);
}
assert.equal((await visit("app", "/en/tarifs")).url, "https://dtsc-platform.com/en/tarifs", "Other products send English addresses to the public website.");
assert.deepEqual([(await visit("app", "/tarifs")).kind, language(await visit("app", "/tarifs"))], ["next", undefined]);
assert.equal((await visit("app", "/", english)).url.startsWith("https://account."), true);
assert.equal((await visit("docs", "/", english)).url, "https://docs.dtsc-platform.com/documentation");

// 3. One matcher covers exactly the public pages.
const rule = config.matcher.find((item) => typeof item === "string" && item.startsWith("/:page("));
const covered = rule.match(/\(([^)]+)\)/)[1].split("|");
assert.deepEqual([...covered].sort(), [...new Set(["en", ...[...urls.translatedPublicPaths, ...urls.partlyTranslatedPublicPaths, ...Object.keys(retired)].filter((path) => path !== "/").map((path) => path.split("/")[1])])].sort());

// 4. Search engines: canonical, other language and link preview on every page, both languages in the sitemap.
for (const path of [...urls.translatedPublicPaths, ...urls.partlyTranslatedPublicPaths]) {
  assert.ok(read(pageFile(path)).includes(path.startsWith("/services/") ? "publicPageMetadata(servicePath(id)" : `publicPageMetadata("${path}"`), `${path}: address and preview must come from publicPageMetadata.`);
}
assert.doesNotMatch(read("app/layout.tsx"), /canonical/, "A canonical address in the root layout would be inherited by every page.");
assert.match(read("app/sitemap.ts"), /isTranslatedPublicPath\(route\.path\)[\s\S]*publicLanguageAlternates\(route\.path\)/);

// 5. Links inside the public website keep the language.
for (const file of ["app/page.tsx", "app/services/page.tsx", "app/services/[slug]/page.tsx", "app/dtsc-platform/page.tsx", "app/tarifs/page.tsx", "app/contact/page.tsx", "app/ressources/page.tsx", "app/ressources/[slug]/page.tsx", "app/secteurs/page.tsx", "app/projets/page.tsx", "app/a-propos/page.tsx", "components/public/site/sector-finder.tsx", "app/data-afrique/page.tsx", "app/not-found.tsx", "components/public/site/reading-header.tsx", "components/public/public-nav.tsx", "components/public/public-shell.tsx", "components/public/public-site-search.tsx"]) {
  assert.doesNotMatch(read(file), /<Link\s[^>]*?href=(?:"\/|\{link\.href\}|\{result\.href\}|\{"\/)|<DtscLogo href="|action="\//, `${file}: use PublicLink or publicHref.`);
}
assert.match(read("components/public/public-nav.tsx"), /splitPublicPath\(usePathname\(\)\)/);
assert.equal((read("components/public/public-nav.tsx").match(/<ProductPreferencesControls [^>]*publicSite/g) || []).length, 2);
console.log("PASS public English addresses #1349 — address rules, middleware on 7 hosts, matcher, search engines and links.");
