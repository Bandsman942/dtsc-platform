import { readFileSync } from "node:fs";

const PRO = "components/enterprise/professional/";
/** #1416: one workspace, with each view, form and record in its own file. A rule about "the HR screen" bears on all of them. */
export const HR_SCREENS = [
  "enterprise-human-resources-workspace", "enterprise-employees-identity-workspace", "enterprise-employee-dossier-dialog",
  "hr-contracts-view", "hr-contract-form", "hr-contract-record", "hr-organization-view", "hr-parts",
].map((name) => `${PRO}${name}.tsx`);
export const hrScreens = () => HR_SCREENS.map((path) => readFileSync(path, "utf8")).join("\n");
/** The dialogs these screens open: their full-height form, their footer always in sight, their error said in place. */
export const hrDialogs = () => readFileSync(`${PRO}finance-register.tsx`, "utf8");
export const hrTexts = (locale) => JSON.parse(readFileSync(`locales/professional-erp-people.${locale}.json`, "utf8"));
