import { readFileSync } from "node:fs";
import { hrDialogs } from "./hr-screens.mjs";

const PRO = "components/enterprise/professional/";
const SHARED = ["hr-register", "project-parts", "project-acts", "project-forms", "project-record", "record-sections"];
/** #1440: projects and deliverables share their list, their forms, their decisions and their records. A rule about one of these screens bears on all its files. */
const screens = (names) => names.map((name) => `${PRO}${name}.tsx`);
export const PROJECT_SCREENS = screens(["enterprise-projects-services-workspace", ...SHARED]);
export const DELIVERABLE_SCREENS = screens(["enterprise-time-deliverables-workspace", ...SHARED]);
const joined = (paths) => paths.map((path) => readFileSync(path, "utf8")).join("\n");
export const projectScreens = () => joined(PROJECT_SCREENS);
export const deliverableScreens = () => joined(DELIVERABLE_SCREENS);
/** The full-height form, its footer always in sight and its error said in place come from the common dialogs. */
export const projectDialogs = hrDialogs;
const PROJECT = "app/api/enterprise/[organizationId]/projects/[projectId]/";
/** One address file serves every operation of a project (ROUTES-01); each operation keeps its own checks beside it. */
export const projectHandler = (operation) => `${PROJECT}${operation}/handler.ts`;
export const projectAddresses = () => readFileSync(`${PROJECT}[...operation]/route.ts`, "utf8");
