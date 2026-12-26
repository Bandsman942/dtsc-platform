import { readFileSync, readdirSync } from "node:fs";

const SECTIONS = "app/admin/sections";

/** The page of the Console and the file of each section, read as one source: one file per section since #1426. */
export function readConsolePages() {
  return ["app/admin/console-page.tsx", "lib/console/console-navigation.ts", ...readdirSync(SECTIONS).sort().map((file) => `${SECTIONS}/${file}`)]
    .map((file) => readFileSync(file, "utf8")).join("\n");
}
