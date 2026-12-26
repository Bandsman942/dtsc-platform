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

/** #1431: time, payroll and the personal space follow the same split. A rule about one of these screens bears on all its files. */
const screens = (names) => names.map((name) => `${PRO}${name}.tsx`);
export const TIME_SCREENS = screens(["enterprise-time-attendance-workspace", "hr-register", "time-parts", "time-views", "time-forms"]);
export const PAYROLL_SCREENS = screens(["enterprise-payroll-operations-workspace", "hr-register", "payroll-parts", "payroll-forms", "payroll-record"]);
const joined = (paths) => paths.map((path) => readFileSync(path, "utf8")).join("\n");
export const timeScreens = () => joined(TIME_SCREENS);
export const payrollScreens = () => joined(PAYROLL_SCREENS);
