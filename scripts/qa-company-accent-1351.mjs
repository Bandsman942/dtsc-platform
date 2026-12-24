import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { z } from "zod";
import { ACCENT_CONTRAST, ACCENT_SURFACES, DTSC_ACCENT, accentFor, chosenAccent, companyAccent, companyAccentCss, normalizeAccent } from "../lib/company-accent.ts";
import { contrast, designColor } from "./lib/design-contract.mjs";

const read = (path) => readFileSync(path, "utf8");
const THEMES = ["light", "dark"];

// 1. The calculation starts from the delivered colours of the design system.
for (const theme of THEMES) {
  assert.equal(DTSC_ACCENT[theme], designColor("accent", theme), `${theme} accent`);
  for (const [role, value] of Object.entries(ACCENT_SURFACES[theme])) assert.equal(value, designColor(role, theme), `${theme} ${role}`);
}
assert.ok(ACCENT_CONTRAST >= 3);

// 2. Any company colour is visible on every background of both themes, and so is the text placed on it.
let lowest = Infinity;
let kept = 0;
let shown = 0;
for (let step = 0; step < 4096; step += 1) {
  const hex = `#${[step >> 8, (step >> 4) & 15, step & 15].map((digit) => digit.toString(16).repeat(2)).join("")}`;
  for (const theme of THEMES) {
    const { accent, text, adjusted } = accentFor(hex, theme);
    assert.match(accent, /^#[0-9a-f]{6}$/);
    const visible = (colour) => Math.min(...["page", "surface", "soft", "selected"].map((back) => contrast(colour, designColor(back, theme))));
    lowest = Math.min(lowest, visible(accent));
    assert.ok(visible(accent) >= 3, `${hex} in ${theme}: ${accent} reaches ${visible(accent).toFixed(2)}`);
    assert.ok(contrast(text, accent) >= 4.5, `${hex} in ${theme}: text on ${accent}`);
    // A visible colour is the exact colour of the brand. A shade goes no further than needed.
    assert.equal(adjusted, visible(hex) < 3, `${hex} in ${theme}: adjusted`);
    if (adjusted) assert.ok(visible(accent) < 3.2, `${hex} in ${theme}: ${accent} is further than needed`);
    else kept += 1;
    shown += 1;
  }
}

// 3. Only a hexadecimal colour enters, in the page as in the database.
for (const [value, expected] of [["#1A7F5A", "#1a7f5a"], [" 1a7f5a ", "#1a7f5a"], ["#abc", "#aabbcc"], ["", null], ["bleu", null], ["red;}", null], ["#12", null], ["#1a7f5a80", null], ["#fff}</style>", null], ["url(x)", null], [null, null], [12, null], [{}, null]]) assert.equal(normalizeAccent(value), expected, String(value));
assert.equal(chosenAccent("#0057B8"), null, "the former default of the form was never a choice");
for (const branding of [null, undefined, [], "x", {}, { primaryColor: null }, { primaryColor: "bleu" }, { primaryColor: "#0057B8" }]) assert.equal(companyAccent(branding), null);
assert.equal(companyAccent({ primaryColor: "#1A7F5A" }), "#1a7f5a");
assert.match(companyAccentCss("#ffd400"), /^:root\{--dtsc-accent:#[0-9a-f]{6};--dtsc-accent-text:#[0-9a-f]{6}\}:root\.dark\{--dtsc-accent:#[0-9a-f]{6};--dtsc-accent-text:#[0-9a-f]{6}\}$/, "the accent and its text, nothing else");
const field = read("lib/validators.ts").match(/primaryColor: (z\.string\(\).*),\n/)[1];
const schema = z.object({ primaryColor: new Function("z", "normalizeAccent", "chosenAccent", `return ${field}`)(z, normalizeAccent, chosenAccent) });
assert.deepEqual(schema.parse({}), {}, "absent keeps the stored colour");
for (const [value, expected] of [["", null], ["#0057b8", null], ["#1A7F5A", "#1a7f5a"]]) assert.equal(schema.parse({ primaryColor: value }).primaryColor, expected);
for (const value of ["bleu", "red;}", "#12", "#1a7f5a80", null, 5]) assert.equal(schema.safeParse({ primaryColor: value }).success, false, String(value));

// 4. One reader. The shell applies the colour of the active company only, on the document root: dialogs receive it.
const code = ["app", "components", "lib"].flatMap((root) => readdirSync(root, { recursive: true }).map((file) => `${root}/${file}`)).filter((file) => /\.tsx?$/.test(file));
assert.deepEqual(code.filter((file) => /companyAccentCss\(/.test(read(file))).sort(), ["components/layout/app-shell.tsx", "lib/company-accent.ts"]);
assert.deepEqual(code.filter((file) => /\.primaryColor|"--dtsc-accent"/.test(read(file))).sort(), ["app/api/enterprise/[organizationId]/administration/route.ts", "lib/company-accent.ts"]);
const shell = read("components/layout/app-shell.tsx");
assert.match(shell, /const accent = organizationContext && activeOrganization\?\.organizationType !== "DTSC_INTERNAL" \? companyAccent\(activeOrganization\?\.brandingJson\) : null;/);
assert.match(shell, /\{accent \? <style data-company-accent=\{accent\}>\{companyAccentCss\(accent\)\}<\/style> : null\}/);
const sheet = read("app/design-system.css");
for (const role of ["action", "action-hover", "action-text", "focus", "success", "warning", "danger", "info"]) assert.doesNotMatch(sheet.match(new RegExp(`--dtsc-${role}: ([^;]+);`))[1], /accent/, `${role} never follows a company`);

// 5. The route checks the right first, keeps what the form does not send, and records the change.
const route = read("app/api/enterprise/[organizationId]/administration/route.ts");
const post = route.slice(route.indexOf("export async function POST"));
assert.ok(post.indexOf("isSameOriginRequest(") > 0 && post.indexOf("canManageEnterpriseAdministration(session.userId, organizationId)") > 0 && post.indexOf("canManageEnterpriseAdministration(") < post.indexOf("prisma.organization.update("));
assert.ok(post.includes("...(data.logoUrl === undefined ? {} : { logoUrl: data.logoUrl || null })"), "saving a setting keeps the logo");
assert.ok(post.includes("accent: { from: previousAccent, to: accent }"), "the audit keeps both colours");
const panel = read("components/enterprise/enterprise-administration-panels-base.tsx");
assert.ok(panel.includes("let logoUrl: string | undefined;") && !panel.includes('let logoUrl = organization.logoUrl'), "the form sends a logo only when a new one was chosen");

// 6. The marks of the shell follow the accent.
for (const file of ["components/layout/nav-links.tsx", "components/dtsc/mobile-shell.tsx", "components/workspace/product-section-navigation.tsx", "components/enterprise/enterprise-administration-module.tsx"]) assert.match(read(file), /(?:bg|text|border)-dtsc-accent(?![\w-])/, file);
assert.doesNotMatch(read("components/layout/nav-links.tsx"), /cyan-|rgb\(34/);

console.log(`QA1351 · ${shown} shades (${kept} brand colours untouched, lowest contrast ${lowest.toFixed(2)}), one reader, one style, audited change`);
