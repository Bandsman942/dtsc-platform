import fs from "node:fs";

/**
 * #1392: each Comptabilité & conformité screen is one entry file and the parts it renders.
 * A contract reads the whole screen, so that moving a part to its own file neither hides nor drops a check.
 */
const professional = (names) => names.map((name) => `components/enterprise/professional/${name}`);

/** Lists, dates, exports, full-screen forms and decisions are shared by every register. */
export const FINANCE_REGISTER = professional(["finance-register.tsx"]);
export const ACCOUNTING_SCREEN = professional([
  "enterprise-finance-accounting-workspace.tsx",
  "accounting-registers.tsx",
  "accounting-entry-record.tsx",
  "accounting-config-form.tsx",
  "accounting-shared.ts",
]);
export const DOWNSTREAM_SCREENS = professional([
  "enterprise-finance-advanced-workspace.tsx",
  "enterprise-finance-tax-workspace.tsx",
  "enterprise-finance-close-workspace.tsx",
  "enterprise-finance-statements-workspace.tsx",
  "enterprise-finance-assets-workspace.tsx",
]);

export const readScreen = (files) => files.map((file) => fs.readFileSync(file, "utf8")).join("\n");
export const accountingScreen = () => readScreen([...ACCOUNTING_SCREEN, ...FINANCE_REGISTER]);
export const downstreamScreens = () => readScreen([...DOWNSTREAM_SCREENS, ...FINANCE_REGISTER]);
