import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { CLOSED_DISCLOSURE, HOVER_CLOSE_DELAY_MS, HOVER_OPEN_DELAY_MS, HOVER_SWITCH_DELAY_MS, nextDisclosureState } from "../lib/navigation-disclosure.ts";
import { publicNavigationCopy } from "../lib/public-navigation-i18n.ts";
import { publicSearchIndex, searchPublicPages } from "../lib/public-search.ts";

const play = (...events) => events.reduce(nextDisclosureState, CLOSED_DISCLOSURE);
const hover = (key) => ({ type: "hover", key });
const press = (key) => ({ type: "press", key });
const leave = { type: "leave" };
for (const [name, state, expected] of [
  ["a press opens", play(press("a")), { key: "a", pinned: true }],
  ["the first press after a hover keeps the menu open", play(hover("a"), press("a")), { key: "a", pinned: true }],
  ["the second press closes", play(hover("a"), press("a"), press("a")), CLOSED_DISCLOSURE],
  ["leaving ends a preview", play(hover("a"), leave), CLOSED_DISCLOSURE],
  ["leaving keeps a chosen menu", play(press("a"), leave), { key: "a", pinned: true }],
  ["a hover moves a preview", play(hover("a"), hover("b")), { key: "b", pinned: false }],
  ["a hover never replaces a chosen menu", play(press("a"), hover("b")), { key: "a", pinned: true }],
  ["a press moves to another menu", play(press("a"), press("b")), { key: "b", pinned: true }],
  ["dismiss closes", play(press("a"), { type: "dismiss" }), CLOSED_DISCLOSURE],
]) assert.deepEqual(state, expected, name);
assert.ok(HOVER_SWITCH_DELAY_MS > 0 && HOVER_SWITCH_DELAY_MS < HOVER_OPEN_DELAY_MS && HOVER_OPEN_DELAY_MS < HOVER_CLOSE_DELAY_MS);

const read = (path) => readFileSync(path, "utf8");
const nav = read("components/public/public-nav.tsx");
const hook = read("components/public/use-navigation-disclosure.ts");
assert.doesNotMatch(nav + hook, /onFocus(Capture)?=|"focusin"/, "Focus alone must never open a menu.");
assert.match(nav, /hidden=\{!expanded\}/, "aria-controls must point at a panel that exists.");
assert.match(read("components/public/public-search-dialog.tsx"), /createPortal\([\s\S]*document\.body/, "The blurred header clips a dialog that stays inside it.");

// Header and search wording comes from the shared catalogue, in both languages.
const keys = (value, prefix = "") => Object.entries(value).flatMap(([key, item]) => (typeof item === "object" ? keys(item, `${prefix}${key}.`) : [prefix + key]));
assert.deepEqual(keys(publicNavigationCopy.fr), keys(publicNavigationCopy.en));
for (const file of ["public-nav", "public-search-dialog", "public-site-search"]) {
  const code = read(`components/public/${file}.tsx`);
  assert.doesNotMatch(code, /locale === "en"|[éèêàçù]|Consultation\b(?!["}])|Rechercher/, `${file}: visible text must come from public-navigation-i18n.`);
}

assert.doesNotMatch(read("components/public/public-shell.tsx"), />[^<{}]*[éèêàçù]/, "public-shell: footer text must come from the shared catalogues.");

// One list of sections for the header, the mobile menu and the footer; every entry is a page with FR/EN wording.
const links = read("components/public/public-links.ts");
for (const file of ["public-nav", "public-shell"]) assert.doesNotMatch(read(`components/public/${file}.tsx`), /\{ key: "|title: "/, `${file}: sections must come from public-links.`);
const entries = [...links.matchAll(/\{ key: "(\w+)", href: "([^"]+)" \}/g)];
assert.equal(entries.length, 15);
for (const [, key, href] of entries) {
  assert.ok(publicNavigationCopy.fr.links[key] && publicNavigationCopy.en.links[key], `Missing wording: ${key}`);
  assert.ok(existsSync(`app${href}/page.tsx`), `Missing page: ${href}`);
}

assert.equal(searchPublicPages("tarif", "fr")[0]?.href, "/tarifs");
assert.equal(searchPublicPages("pricing", "en")[0]?.title, "Plans and pricing");
assert.equal(searchPublicPages("securite inexistante", "fr").length, 0);
for (const page of publicSearchIndex) {
  assert.ok(page.href === "/" || existsSync(`app${page.href}/page.tsx`), `Search result without a page: ${page.href}`);
  assert.ok(searchPublicPages(page.title, "en").some((item) => item.href === page.href && item.description !== page.description), `Search result without English wording: ${page.href}`);
}
console.log("PASS public navigation #1330 — menu states, search dialog, wording and search pages.");
