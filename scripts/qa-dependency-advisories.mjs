import { readFileSync } from "node:fs";

// Blocks a merge that would ship a locked package with a known critical or
// high advisory. Advisories come from the npm registry's bulk advisory API,
// the same source as `npm audit`, read from pnpm-lock.yaml without installing.
// Network unavailability only fails the job when explicitly made strict.
const STRICT = process.env.DTSC_ADVISORY_AUDIT_STRICT === "true";
const BLOCKING = new Set(["critical", "high"]);

// Each accepted exception names its advisory, why it cannot be fixed yet and
// what removes it. Review them whenever this list is touched.
const ACCEPTED = new Map([
  ["https://github.com/advisories/GHSA-ggr8-5vv4-36mx", "deepmerge-ts 7 is pulled by the Prisma CLI configuration loader only (dev/build time, no user input). Fixed in 8.x, which Prisma 6 does not accept yet."],
  ["https://github.com/advisories/GHSA-2756-j7rr-9464", "unzipper 0.10 is pulled by exceljs. The flaw is in extracting an archive to a directory, which DTSC never does: workbooks are read in memory through JSZip. unzipper 0.12 cannot be forced because it requires @aws-sdk/client-s3 and breaks the build. Removed when exceljs ships a fixed unzipper."],
  ["https://github.com/advisories/GHSA-wp8c-jm64-5g84", "parse5 7 is still pulled by the markdown renderer (hast-util-raw) in the browser. The server sanitizer uses parse5 8.1.1. Removed when streamdown moves to parse5 8."],
]);

const lock = readFileSync(new URL("../pnpm-lock.yaml", import.meta.url), "utf8");
const section = lock.split("\npackages:\n")[1]?.split("\nsnapshots:\n")[0] || "";
const packages = new Map();
for (const match of section.matchAll(/^ {2}'?((?:@[^/@\s]+\/)?[^@\s']+)@(\d[^:'(\s]*)'?:/gm)) {
  const [, name, version] = match;
  if (!packages.has(name)) packages.set(name, new Set());
  packages.get(name).add(version);
}
if (!packages.size) {
  console.error("No package found in pnpm-lock.yaml: the lockfile format changed.");
  process.exit(1);
}

let advisories;
try {
  const body = Object.fromEntries([...packages].map(([name, versions]) => [name, [...versions]]));
  const response = await fetch("https://registry.npmjs.org/-/npm/v1/security/advisories/bulk", {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(60_000),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  advisories = await response.json();
} catch (error) {
  const message = `Dependency advisories unavailable (${error instanceof Error ? error.message : String(error)}).`;
  if (STRICT) {
    console.error(message);
    process.exit(1);
  }
  console.warn(`${message} Set DTSC_ADVISORY_AUDIT_STRICT=true to make this blocking.`);
  process.exit(0);
}

const blocking = [];
const accepted = [];
const counts = {};
for (const [name, list] of Object.entries(advisories)) {
  for (const advisory of list) {
    counts[advisory.severity] = (counts[advisory.severity] || 0) + 1;
    if (!BLOCKING.has(advisory.severity)) continue;
    const line = `${advisory.severity} ${name} [${[...packages.get(name) || []].join(", ")}] ${advisory.vulnerable_versions} ${advisory.title} ${advisory.url}`;
    (ACCEPTED.has(advisory.url) ? accepted : blocking).push(line);
  }
}

for (const line of accepted) console.log(`accepted: ${line}`);
console.log(`Advisories by severity: ${JSON.stringify(counts)}`);
if (blocking.length) {
  console.error(`Blocking dependency advisories (${blocking.length}):\n${blocking.join("\n")}`);
  console.error("Upgrade the package or add a pnpm override; document any exception in ACCEPTED.");
  process.exit(1);
}
console.log("No unaccepted critical or high dependency advisory in pnpm-lock.yaml");
