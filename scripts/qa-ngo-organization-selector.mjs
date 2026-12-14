// Initial source regression contract; authenticated >20-member integration test remains required.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const shell = read("components/layout/app-shell.tsx");
const fallback = shell.slice(shell.indexOf("const organizationMembershipsPromise"), shell.indexOf("const [\n    unreadNotifications"));
assert.ok(fallback.includes('status: "ACTIVE"') && fallback.includes("removedAt: null") && fallback.includes("deletedAt: null"));
assert.ok(!/\btake\s*:\s*\d+/.test(fallback), "AppShell cannot silently truncate active memberships");
const workspace = read("lib/account/personal-workspace.ts");
assert.match(workspace, /const memberships = membershipRows\.filter\(\(membership\) => membership\.status === "ACTIVE"\);/);
const login = read("lib/organizations.ts").split("export async function getAccessibleOrganizationsForEmail")[1].split("export async function getPendingOrganizationInvitationsForEmail")[0];
assert.ok(login.includes("removedAt: null") && login.includes('status: "ACTIVE"') && login.includes("deletedAt: null"));
assert.ok(!/\btake\s*:\s*\d+/.test(login), "Login list cannot silently truncate active memberships");
console.log("PASS: organization selector source contract");
