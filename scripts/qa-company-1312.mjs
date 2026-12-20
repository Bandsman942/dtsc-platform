import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { RELATIONSHIP_ACCOUNT_STATUSES as views, normalizeRelationshipAccountView, canTransitionEnterpriseIdentityLink } from "../lib/enterprise/identity-links/contracts.ts";

const read = path => readFileSync(path, "utf8");
const groups = Object.values(views).flat();
assert.equal(new Set(groups).size, groups.length);
assert.equal(groups.includes("DRAFT"), false);
assert.equal(views.HISTORY.includes("REFUSED"), true);
assert.deepEqual(views.ACTION, ["INVITATION_PENDING", "USER_CONSENT_REQUIRED"]);
assert.equal(normalizeRelationshipAccountView("history"), "HISTORY");
assert.equal(canTransitionEnterpriseIdentityLink("REFUSED", "ACTIVE"), false);
for (const state of views.ACTION) {
  assert.ok(canTransitionEnterpriseIdentityLink(state, "REFUSED"));
  assert.ok(canTransitionEnterpriseIdentityLink(state, "ACTIVE"));
}
const service = read("lib/enterprise/identity-links/service.ts");
assert.ok(service.includes('link.status !== "INVITATION_PENDING" && link.status !== "USER_CONSENT_REQUIRED"'));
const directory = read("lib/account/company-directory.ts");
for (const guard of ['m."userId"', 'link."userId"', 'm."removedAt" IS NULL', 'accountLinkView("ACTION"', 'accountLinkStatus(now)', "LIMIT 12", "RepeatableRead"]) assert.ok(directory.includes(guard), guard);
assert.ok(!directory.includes("$queryRawUnsafe"));
const page = read("app/company/page.tsx");
assert.doesNotMatch(page, /take:\s*(30|100|200)\b|DECLINED|Memberships actifs/);
assert.match(page, /item\.access\s*===\s*"ACTIVE"/);
assert.match(page, /companyActivity.count/);
assert.match(page, /knowledgeDocument.groupBy/);
assert.doesNotMatch(page, /extractedText|storagePath/);
assert.match(read("components/documents/document-manager.tsx"), /statuses\.READY\s*:\s*statuses\.PROCESSING/);
assert.match(read("components/company/company-record.tsx"), /identityLinkId=\{current.id\}/);
assert.match(read("components/company/company-manager.tsx"), /lock.current/);
assert.match(read("lib/account/personal-workspace.ts"), /actionCount/);
assert.match(read("lib/enterprise/identity-links/account-status.ts"), /expiresAt/);
console.log("QA1312 passed: relationship states, scope, counts, paging, document progress and mutation guards.");
