import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import ts from "typescript";
import { scanConsoleCopy } from "./lib/console-copy-scan.mjs";
import { readConsolePages } from "./lib/console-pages.mjs";

const read = (path) => readFileSync(path, "utf8");
const json = (path) => JSON.parse(read(path));

/** Loads the pure catalogue modules without a bundler; Prisma is never called here. */
const modules = new Map();
function load(path) {
  const known = modules.get(path);
  if (known) return known.exports;
  const target = { exports: {} };
  modules.set(path, target);
  const code = ts.transpileModule(read(path), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
  new Function("module", "exports", "require", code)(target, target.exports, (id) => {
    if (!id.startsWith("@/") || id === "@/lib/prisma") return {};
    const file = id.slice(2);
    if (file.endsWith(".json")) return json(file);
    return load(existsSync(`${file}.ts`) ? `${file}.ts` : `${file}.tsx`);
  });
  return target.exports;
}

// 1. Every French sentence has an English one, with the same values in it.
const english = json("locales/console-admin-copy.en.json");
const placeholders = (text) => (text.match(/\{\d+\}/g) || []).sort().join();
for (const [source, target] of Object.entries(english)) {
  assert.ok(target.trim(), source);
  assert.equal(placeholders(target), placeholders(source), source);
}
const components = readdirSync("components/admin", { recursive: true }).filter((file) => file.endsWith(".tsx")).map((file) => `components/admin/${file}`);
const used = new Set();
/** Names, codes and paths that read the same in both languages, or that the caller translates at render. */
const SAME_IN_BOTH = {
  "admin-audit-tables.tsx": ["Webhook"],
  "admin-data-tables.tsx": ["Nom", "Email", "Rôle", "Statut", "Limites / jour", "Conversations", "Créé le"],
  "admin-settings-panel.tsx": ["{user}"],
  "billing-plan-manager.tsx": ["Audience :", "Version", "FR", "EN"],
  "client-organization-actions.tsx": ["error", "success"],
  "client-organizations-panel.tsx": ["error", "warning", "success"],
  "console-ai-configuration-panel.tsx": [": getAiModelCatalog() ·", "Tokens", ": SERVER_LIMITS / resolveAiAgentBudget() ·", ": BillingPlan ·"],
  "console-ai-overview.tsx": [": AiModelCall.providerCode ·", ": AiAgentRun.status ·", "AiToolExecution ·"],
  "console-ai-policy-manager.tsx": ["READ_ERROR"],
  "console-mfa-policy-panel.tsx": ["Unavailable"],
  "console-search.tsx": ["Ctrl K"],
  "console-server-pagination.tsx": ["· page"],
  "cto-scalability-dashboard.tsx": ["VU"],
  "dtsc-identity-panel.tsx": ["Facebook", "Instagram", "LinkedIn"],
  "erp-commercial-readiness-dashboard.tsx": ["STANDARD-05", "SHA", "PR #", "PR —", "SHA —"],
  "feature-flag-manager.tsx": ["FEATURE_CODE"],
  "internal-finance-controls.tsx": ["Paiements confirmés", "Revenus abonnements comptabilisés", "Soldes des comptes sans anomalie", "Paiements manuels en attente", "Factures payées sans écriture", "Comptes à rapprocher"],
  "promotional-banner-manager.tsx": ["/billing"],
  "public-publications-manager.tsx": ["Titre SEO", "Description SEO", "History unavailable"],
  "site-image-field.tsx": ["IMAGE_UPLOAD"],
  "retail-sector-packs-panel.tsx": ["RETAIL CORE", "SHOP", "RETAIL", "RETAIL_CORE"],
};
for (const file of components) {
  const { untranslated, keys } = scanConsoleCopy(file);
  const allowed = SAME_IN_BOTH[file.split("/").pop()] || [];
  assert.deepEqual([...new Set(untranslated)].filter((text) => !allowed.includes(text)), [], `${file}: visible text without an English version`);
  keys.forEach((key) => used.add(key));
}
for (const file of ["lib/console/console-overview.ts", "lib/console/console-audit.ts"]) scanConsoleCopy(file).keys.forEach((key) => used.add(key));

// 2. Catalogues translated at render are covered too.
const { adminBlocks } = load("lib/admin-access.ts");
const { DTSC_INDIVIDUAL_PERMISSION_CATALOG } = load("lib/dtsc-individual-permissions.ts");
const { promotionalBannerSurfaces } = load("lib/promotional-banner-shared.ts");
for (const item of [...adminBlocks, ...DTSC_INDIVIDUAL_PERMISSION_CATALOG, ...promotionalBannerSurfaces]) {
  for (const field of ["label", "description", "category"]) if (item[field]) used.add(item[field]);
}
SAME_IN_BOTH["admin-data-tables.tsx"].forEach((label) => used.add(label));
const publications = read("components/admin/public-publications-manager.tsx");
for (const name of ["versionCopy", "seoLabels"]) {
  const block = publications.match(new RegExp(`const ${name} = \\{([\\s\\S]*?)\\} as const`))[1];
  for (const [, text] of block.matchAll(/: "([^"]+)"/g)) used.add(text);
}
const lifecycle = read("components/admin/client-subscription-actions.tsx").match(/const LIFECYCLE_LABELS[^{]*\{([\s\S]*?)\};/)[1];
for (const [, text] of lifecycle.matchAll(/: "([^"]+)"/g)) used.add(text);
const identityPanel = read("components/admin/dtsc-identity-panel.tsx");
for (const [, text] of [...identityPanel.match(/const ERRORS[^{]*\{([\s\S]*?)\};/)[1].matchAll(/: "([^"]+)"/g), ...identityPanel.matchAll(/\?\? "([^"]+)"\)/g)]) used.add(text);
const site = load("components/admin/site-content/site-wording.ts");
for (const text of [...Object.values(site.siteErrors), ...Object.values(site.tooManyVisible)]) used.add(text);
for (const { add, edit, empty, groups } of Object.values(site.siteWording)) for (const text of [add, edit, empty, ...groups.map(({ title }) => title)]) if (text) used.add(text);
assert.deepEqual([...used].filter((source) => !(source in english)), [], "French sources without English");
assert.deepEqual(Object.keys(english).filter((source) => !used.has(source)), [], "English entries no longer used");

// 3. No raw code in the filters and cards, in either language.
const { formatEnumLabelForLocale } = load("lib/labels-i18n.ts");
const codes = {
  ADMIN: ["Administrateur", "Administrator"], SUSPENDED: ["Suspendu", "Suspended"], PENDING_PAYMENT: ["Paiement en attente", "Payment pending"],
  ATTENTION: ["À traiter", "Needs attention"], EXPIRING: ["Expire bientôt", "Expiring soon"], NONE: ["Aucun", "None"], TRIAL: ["Essai", "Trial"],
  ALLOW: ["Autorisé", "Allowed"], DENY: ["Refusé", "Denied"], DEGRADED: ["Dégradé", "Degraded"], UNKNOWN: ["Inconnu", "Unknown"],
  TO_QUALIFY: ["À qualifier", "To qualify"], INVESTIGATING: ["En investigation", "Investigating"], CAS_PRATIQUE: ["Cas pratique", "Case study"],
};
for (const [code, [fr, en]] of Object.entries(codes)) {
  assert.equal(formatEnumLabelForLocale(code, "fr"), fr);
  assert.equal(formatEnumLabelForLocale(code, "en"), en);
}
const page = readConsolePages();
assert.doesNotMatch(page, /label: value\b/);
assert.match(page, /enumOptions = [^;]*label: formatEnumLabelForLocale\(value, locale\)/);
assert.equal(page.match(/options: enumOptions\(/g)?.length, 5);
for (const file of ["client-organizations-panel", "client-organization-actions", "client-organization-record"]) assert.doesNotMatch(read(`components/admin/${file}.tsx`), /\{(transition\?|organization)\.(organization\.)?status\}/);
assert.doesNotMatch(read("components/admin/operations-admin-panel.tsx"), /· \$\{record\.id\}/);
const { translateConsoleAdmin } = load("lib/i18n.ts");
assert.equal(translateConsoleAdmin("en", "{0} jours", [30]), "30 days");
assert.equal(translateConsoleAdmin("fr", "{0} jours", [30]), "30 jours");
assert.equal(translateConsoleAdmin("en", "Bonjour {user}"), "Bonjour {user}", "message variables stay untouched");

// 4. The main action stays readable and visible in both themes.
const luminance = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => { const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
const design = read("app/design-system.css");
const token = (selector, name) => design.match(new RegExp(`${selector} \\{[^}]*?${name}: (#[0-9a-f]{6});`))[1];
for (const theme of [":root", "\\.dark"]) {
  const [action, hover, text, surface] = ["--dtsc-action", "--dtsc-action-hover", "--dtsc-action-text", "--dtsc-surface"].map((name) => token(theme, name));
  assert.ok(contrast(action, surface) >= 3 && contrast(hover, surface) >= 3, `${theme} action against surface`);
  assert.ok(contrast(action, text) >= 4.5 && contrast(hover, text) >= 4.5, `${theme} action text`);
}
for (const name of ["action", "action-hover", "action-text"]) assert.ok(read("app/globals.css").includes(`--color-dtsc-${name}: var(--dtsc-${name});`));
for (const file of components) assert.doesNotMatch(read(file), /bg-\[#(002b5b|0057b8)\]/, file);

// 5. Back button, mobile accounts and the permission form.
const history = read("components/admin/use-surface-history.ts");
assert.ok(history.includes("isTopmostModal(top.element.current)"), "a dialog on top keeps its input");
assert.doesNotMatch(history, /\.\.\.window\.history\.state/);
assert.match(read("components/admin/internal-full-screen-surface.tsx"), /useSurfaceHistory\(open && ownsHistory, surfaceRef, onClose\)/);
assert.match(read("components/admin/internal-department-workspace-client.tsx"), /ownsHistory=\{false\}/);
const mobile = read("components/admin/admin-users-mobile-list.tsx");
for (const control of ["UserRoleSelect", "UserStatusSelect", "UserLimitsForm", "InternalFullScreenSurface", "md:hidden"]) assert.ok(mobile.includes(control), control);
const permissions = read("components/admin/dtsc-individual-permissions-panel.tsx");
assert.doesNotMatch(permissions, /window\.prompt|event\.currentTarget\.reset/);
const chatbot = read("tests/e2e/issue-1306-chatbot-ai.spec.mjs");
assert.ok(chatbot.includes("getAnimations({ subtree: true })"));
assert.doesNotMatch(chatbot, /disableRules/);
console.log(`QA1320 · ${Object.keys(english).length} sentences in two languages, labels, themes, Back button and mobile accounts passed`);
