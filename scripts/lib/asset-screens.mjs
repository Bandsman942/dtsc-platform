import { readFileSync } from "node:fs";
import { hrDialogs } from "./hr-screens.mjs";

const PRO = "components/enterprise/professional/";
/** #1501: the assets and their works share their list, their forms, their decisions and their records. A rule about this screen bears on all its files. */
export const ASSET_SCREENS = ["enterprise-assets-maintenance-workspace", "hr-register", "asset-parts", "asset-acts", "asset-forms", "asset-record", "record-sections"].map((name) => `${PRO}${name}.tsx`);
export const assetScreens = () => ASSET_SCREENS.map((path) => readFileSync(path, "utf8")).join("\n");
/** The full-height form, its footer always in sight and its error said in place come from the common dialogs. */
export const assetDialogs = hrDialogs;
const ASSET = "app/api/enterprise/[organizationId]/assets/[assetId]/";
/** One address file serves every operation of an asset (ROUTES-01); each operation keeps its own checks beside it. */
export const assetHandler = (operation) => `${ASSET}${operation}/handler.ts`;
export const assetAddresses = () => readFileSync(`${ASSET}[...operation]/route.ts`, "utf8");
