import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { DESIGN, cssRules, hasClasses } from "./lib/design-contract.mjs";

const read = (path) => readFileSync(path, "utf8");
const list = (extension) => ["app", "components"].flatMap((root) => readdirSync(root, { recursive: true }).map((file) => `${root}/${file}`)).filter((file) => file.endsWith(extension)).sort();
const files = list(".tsx");
const using = (pattern) => files.filter((file) => pattern.test(read(file)));

// 1. One route return, in the header of each shell. The conversation list is full screen: it owns its return.
assert.deepEqual(using(/<ContextualBackButton/), [
  "components/collaborators/collaborators-conversation-workspace.tsx",
  "components/dtsc/mobile-shell.tsx",
  "components/layout/app-shell.tsx",
  "components/support/support-product-shell.tsx",
], "the route return belongs to the application headers");
for (const file of ["components/dtsc/mobile-shell.tsx", "components/layout/app-shell.tsx", "components/support/support-product-shell.tsx"]) {
  const source = read(file);
  const back = source.indexOf("<ContextualBackButton");
  assert.equal(source.split("<ContextualBackButton").length, 2, `${file}: a single return`);
  assert.ok(source.lastIndexOf("data-app-header-back", back) > source.lastIndexOf("<header", back) && source.lastIndexOf("<header", back) > source.lastIndexOf("</header>", back), `${file}: the return sits inside the header`);
}

// 2. A screen without it is a root screen, a full-screen conversation or the point of sale. Nothing else.
assert.deepEqual(using(/<AppShell[^>]*hideContextualBack/), [
  "app/chat/page.tsx",
  "app/collaborators/page.tsx",
  "app/dashboard/page.tsx",
  "app/enterprise-modules/RETAIL_POS/commercial/page.tsx",
  "app/enterprise-modules/[moduleCode]/page.tsx",
  "app/enterprise-modules/retail-page.tsx",
  "app/modules/page.tsx",
], "a new screen without a return needs a decision in docs/DTSC_FRONTEND_DESIGN_SYSTEM.md (D2-09)");
assert.equal(read("app/enterprise-modules/[moduleCode]/page.tsx").match(/hideContextualBack/g).length, 1, "only the enterprise assistant hides it");
assert.match(read("app/enterprise-modules/retail-page.tsx"), /hideContextualBack=\{moduleCode === "RETAIL_POS"\}/);

// A root screen shows no return, yet the next screen must come back to it: the history does not depend on the button.
for (const file of ["components/layout/app-shell.tsx", "components/support/support-product-shell.tsx"]) assert.equal(read(file).split("<ContextualNavigationHistory />").length, 2, `${file}: one navigation history`);
assert.doesNotMatch(read("components/layout/app-shell.tsx"), /hideContextualBack[^\n]*<ContextualNavigationHistory/);
const back = read("components/workspace/contextual-back-button.tsx");
const [history, button] = back.slice(back.indexOf("export function ContextualNavigationHistory")).split("export function ContextualBackButton");
assert.ok(history.includes("recordRoute();") && history.includes("saveScroll();") && history.includes("RESTORE_KEY"), "the history keeps routes and scroll positions");
assert.ok(button.includes("confirmSensitiveAction") && button.includes("editedForms"), "the return protects unsaved input");

// 3. No style may float, move or hide it, except behind a full-screen surface which owns its return.
const ALLOWED = [/data-workspace-section-open="true"/, /data-dtsc-conversation-immersive="active"/, /data-enterprise-ai-page/];
let guarded = 0;
for (const sheet of list(".css")) for (const { selector, body } of cssRules(read(sheet))) {
  if (!/data-(?:app-header-back|contextual-module-back|mobile-top-nav|app-desktop-header|support-header)/.test(selector)) continue;
  guarded += 1;
  assert.doesNotMatch(body, /position:|(?<![\w-])(?:top|bottom|left|right|inset[\w-]*):/, `${sheet}: ${selector} moves the return`);
  if (/display: none|visibility: hidden|opacity: 0|pointer-events: none/.test(body)) assert.ok(ALLOWED.some((owner) => owner.test(selector)), `${sheet}: ${selector} hides the return`);
}
assert.ok(guarded >= 6, "the header rules are found");

// 4. The headers stay on screen and clear of the notch. No entrance animation: the return works before hydration.
const shell = read("components/dtsc/mobile-shell.tsx");
const [mobileHeader, mobileDock] = shell.split("export function MobileBottomNavigation(");
assert.match(mobileHeader, /<header data-mobile-top-nav className="sticky top-0 z-40 /);
assert.doesNotMatch(shell, /framer-motion|data-horizontal-rail|overflow-x-auto/, "one still row, nothing to scroll sideways");
assert.ok(hasClasses(mobileHeader, DESIGN.mobileHeaderControl), "header targets are 44 px");
assert.ok(hasClasses(mobileDock, "fixed inset-x-0 bottom-0"), "the dock rests on the edge of the screen");
assert.ok(hasClasses(mobileDock, "min-h-14 text-caption"), "dock labels are 12 px at least");
const rules = cssRules(read("app/mobile-stability.css"));
const insets = (attribute) => rules.filter((rule) => !rule.parents.length && rule.selector.split(/,\s*/).some((part) => part.startsWith(`[${attribute}]`))).map((rule) => rule.body).join("");
for (const [attribute, sides] of [["data-mobile-top-nav", "top left right"], ["data-support-header", "top left right"], ["data-app-desktop-header", "top"], ["data-mobile-bottom-nav", "bottom left right"]]) {
  for (const side of sides.split(" ")) assert.ok(insets(attribute).includes(`env(safe-area-inset-${side}`), `${attribute}: ${side} safe area`);
}

// 5. What sticks or scrolls to an anchor starts below the header.
const offsets = rules.filter((rule) => rule.selector === "html:has([data-mobile-top-nav])").map((rule) => rule.body).join("");
assert.match(offsets, /--dtsc-app-header-height: calc\(3\.5rem/);
assert.match(offsets, /--dtsc-app-header-height: calc\(4rem/);
assert.match(offsets, /scroll-padding-top: calc\(var\(--dtsc-app-header-height\)/);
for (const file of ["components/enterprise/enterprise-administration-module.tsx", "components/enterprise/enterprise-sector-module-workspace.tsx", "components/enterprise/healthcare-admin-workspace.tsx"]) {
  assert.match(read(file), /sticky top-\[var\(--dtsc-app-header-height,0px\)\]/, `${file}: tabs stay below the header`);
}

// 6. The quick actions rest above the dock, and above the writing area of the chatbot.
const actions = rules.filter((rule) => rule.selector.endsWith("[data-floating-action-hub]")).map((rule) => rule.body).join("");
assert.ok(actions.includes("var(--dtsc-mobile-nav-height") && actions.includes("var(--dtsc-composer-reach"), "quick actions clear the dock and the composer");
assert.ok(read("components/chat/chat-workspace-v2.tsx").includes("useComposerClearance(writingAreaRef)"));

// 7. One sign-out for phone and computer: it releases the push subscription and warns the other tabs.
assert.deepEqual(using(/fetch\("\/api\/auth\/sign-out"/), ["components/sign-out-button.tsx"]);
assert.ok(mobileHeader.includes("<SignOutButton") && read("components/layout/app-shell.tsx").includes("<SignOutButton"));

console.log(`QA1347 · one return in 3 headers, ${guarded} header rules, safe areas, one sign-out`);
