import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { hrScreens, hrTexts } from "./lib/hr-screens.mjs";

const file = (path) => readFileSync(new URL("../" + path, import.meta.url), "utf8");
function expect(path, tokens) {
  const source = file(path);
  for (const token of tokens) assert.ok(source.includes(token), `${path} must include ${token}`);
}
expect("lib/enterprise/hr-payroll/contracts.ts", [
  "archiveEnterpriseEmploymentContract", "restoreEnterpriseEmploymentContract",
  'status === "ACTIVE"', "EnterpriseDomainConflictError",
  'targetEntityType: "EnterpriseEmploymentContract"', 'status: "SUPERSEDED"',
  "archivedAt: now", "archivedAt: null",
  "EMPLOYMENT_CONTRACT_ARCHIVED", "EMPLOYMENT_CONTRACT_RESTORED",
  'contract.status === "PENDING_APPROVAL" ? "DRAFT"',
]);
expect("app/api/enterprise/[organizationId]/employment-contracts/[contractId]/route.ts", [
  "export async function DELETE", "isSameOriginRequest", "rateLimit",
  'moduleCode: "HUMAN_RESOURCES", action: "manage"',
  "archiveSchema", "archiveEnterpriseEmploymentContract", "writeAuditLog",
]);
expect("app/api/enterprise/[organizationId]/employment-contracts/[contractId]/restore/route.ts", [
  "export async function POST", "isSameOriginRequest", "rateLimit",
  'moduleCode: "HUMAN_RESOURCES", action: "manage"',
  "restoreEnterpriseEmploymentContract", "writeAuditLog",
]);
expect("app/api/enterprise/[organizationId]/employment-contracts/route.ts", [
  'url.searchParams.get("archived") === "1"', "if (archived && !managerAccess)",
  "archivedAt: archived ? { not: null } : null", "canArchive:", "canRestore:",
]);
// #1416: the screen is split by view, its words are in the catalogue and its colours in the theme.
for (const token of [
  "archivedView", '"ARCHIVE" | "RESTORE"', 'kind === "ARCHIVE" ? "DELETE" : "POST"', "professionalMutation", 't("hr.archiveTitle")', 't("hr.restoreTitle")', "contract.canArchive ?", "contract.canRestore ?",
]) assert.ok(hrScreens().includes(token), `The HR screens must include ${token}`);
assert.equal(hrTexts("en")["hr.archiveTitle"], "Archive the contract");
assert.equal(hrTexts("fr")["hr.restoreTitle"], "Restaurer le contrat");
assert.doesNotMatch(hrScreens(), /(?:bg|text|border)-(?:amber|rose|slate|white|zinc)\b/, "Theme tokens carry both themes");
assert.ok(!file("lib/enterprise/hr-payroll/contracts.ts").includes("enterpriseEmploymentContract.delete("),
  "Contracts must be soft-archived, never physically deleted");
assert.ok(!file("lib/enterprise/hr-payroll/contracts.ts").includes("enterpriseEmploymentContract.deleteMany("),
  "Contract history must be preserved");
console.info("Hotfix #1028 contract archive/restore QA: OK");
