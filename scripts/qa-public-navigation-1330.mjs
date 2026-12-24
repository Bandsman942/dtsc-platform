import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { publicNavigationCopy } from "../lib/public-navigation-i18n.ts";

registerHooks({
  resolve: (specifier, context, next) => next(specifier.startsWith("@/") ? new URL(`../${specifier.slice(2)}.ts`, import.meta.url).href : specifier, context),
});
const { publicSearchIndex, searchPublicPages } = await import("../lib/public-search.ts");
const { currentPage, publicFooterLinks, publicNavigationLinks } = await import("../components/public/public-links.ts");
const { isTranslatedPublicPath, serviceIds, servicePath } = await import("../lib/public-urls.ts");

const read = (path) => readFileSync(path, "utf8");
const nav = read("components/public/public-nav.tsx");

// #1374: every page of the menu is a plain link, one press away. Nothing to open first, nothing that depends on a mouse.
assert.doesNotMatch(nav, /onPointerEnter|onMouseEnter|aria-controls=\{popup|<ChevronDown/, "The desktop menu has no panel to open.");
assert.match(nav, /<nav className="hidden xl:block" aria-label=\{copy\.mainNavigation\}>[\s\S]*publicNavigationLinks\.map/);
assert.equal((nav.match(/aria-current=\{current\}/g) || []).length, 2, "Desktop and mobile menus tell which page is open.");
assert.match(read("components/public/public-search-dialog.tsx"), /createPortal\([\s\S]*document\.body/, "The blurred header clips a dialog that stays inside it.");

// Header and search wording comes from the shared catalogue, in both languages.
const keys = (value, prefix = "") => Object.entries(value).flatMap(([key, item]) => (typeof item === "object" ? keys(item, `${prefix}${key}.`) : [prefix + key]));
assert.deepEqual(keys(publicNavigationCopy.fr), keys(publicNavigationCopy.en));
for (const file of ["public-nav", "public-search-dialog", "public-site-search"]) {
  const code = read(`components/public/${file}.tsx`);
  assert.doesNotMatch(code, /locale === "en"|[éèêàçù]|Consultation\b(?!["}])|Rechercher/, `${file}: visible text must come from public-navigation-i18n.`);
}

assert.doesNotMatch(read("components/public/public-shell.tsx"), />[^<{}]*[éèêàçù]/, "public-shell: footer text must come from the shared catalogues.");

// One list of pages for the header, the mobile menu and the footer; every entry is a page, or a section of one, with FR/EN wording.
for (const file of ["public-nav", "public-shell"]) assert.doesNotMatch(read(`components/public/${file}.tsx`), /\{ key: "(?!home")|title: "/, `${file}: pages must come from public-links.`);
assert.deepEqual([publicNavigationLinks.length, publicFooterLinks.length], [7, 5]);
const entries = [...publicNavigationLinks, ...publicFooterLinks];
assert.deepEqual(Object.keys(publicNavigationCopy.fr.links).sort(), entries.map((entry) => entry.key).sort());
for (const { key, href, within = [] } of entries) {
  const [path, id] = href.split("#");
  for (const page of [path, ...within]) assert.ok(existsSync(page === "/" ? "app/page.tsx" : `app${page}/page.tsx`), `Missing page: ${page}`);
  if (id) assert.ok(read(path === "/" ? "app/page.tsx" : `app${path}/page.tsx`).includes(`id="${id}"`), `${key}: missing section #${id}`);
}
// No page is lost: each one is in the menu, in the footer, or belongs to an entry and is linked from it. The hub lists the seven services.
const reachable = new Set(["/", ...entries.flatMap(({ href, within = [] }) => [href.split("#")[0], ...within]), ...serviceIds.map(servicePath)]);
for (const page of publicSearchIndex) assert.ok(reachable.has(page.href), `${page.href} belongs to no entry of the menu`);
assert.match(read("app/services/page.tsx"), /copy\.items\.map\([\s\S]*href=\{servicePath\(id\)\}/, "The hub leads to each service.");
assert.match(read("app/page.tsx"), /href="\/dtsc-platform"/, "The home page leads to DTSC Platform.");
assert.ok(read("app/ressources/page.tsx").includes('href="/data-afrique"') && read("app/ressources/page.tsx").includes('href="/documentation"'));
for (const [pathname, expected] of [["/services", { services: "page" }], ["/services/formations", { services: "true" }], ["/dtsc-platform", { platform: "page" }], ["/ressources/un-article", { resources: "true" }], ["/data-afrique", { resources: "true" }], ["/", {}], ["/servicesx", {}]]) {
  assert.deepEqual(Object.fromEntries(publicNavigationLinks.map((link) => [link.key, currentPage(link, pathname)]).filter(([, value]) => value)), expected, pathname);
}

assert.equal(searchPublicPages("tarif", "fr")[0]?.href, "/tarifs");
assert.equal(searchPublicPages("pricing", "en")[0]?.title, "Plans and pricing");
assert.equal(searchPublicPages("securite inexistante", "fr").length, 0);
for (const page of publicSearchIndex) {
  assert.ok(["/ressources", "/documentation"].includes(page.href) || isTranslatedPublicPath(page.href), `Search result without a page: ${page.href}`);
  assert.ok(searchPublicPages(page.title, "en").some((item) => item.href === page.href && item.description !== page.description), `Search result without English wording: ${page.href}`);
}
console.log("PASS public navigation #1330 — direct links, search dialog, wording and search pages.");
