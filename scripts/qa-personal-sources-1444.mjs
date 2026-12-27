import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { personalHistory, personalToolPolicy, personalTurnSources } from "../lib/company-context.ts";

const session = { userId: "owner", activeContext: "GLOBAL_CLIENT", activeOrganizationId: null };
const owner = { userId: session.userId, organizationId: null };
const all = { ...owner, useAccountProfile: true, useProfessionalProfile: true, usePersonalActivities: true };
const calls = [];
let profile = { sector: "Conseil", goals: "A".repeat(8000), customers: null };
const db = {
  user: { findUnique({ where, select }) {
    calls.push("account");
    assert.deepEqual(where, { id: session.userId });
    assert.deepEqual(Object.keys(select).sort(), ["bio", "companyName", "jobTitle", "location", "name", "website"]);
    return { name: "Essai" };
  } },
  companyProfile: { findFirst({ where, select }) {
    calls.push("professional");
    assert.deepEqual(where, owner);
    assert.ok(select.userPosition && !select.organization && !select.user);
    return profile;
  } },
  companyActivity: { findMany({ where, take, select }) {
    calls.push("activities");
    assert.deepEqual(where, owner);
    assert.equal(take, 12);
    assert.ok(select.painPoints && !select.user);
    return [{ title: "Préparer une offre" }];
  } },
};
const turn = (choices, workspace = session) => personalTurnSources(db, workspace, choices, ["INTERNAL"]);
for (const choice of [null, owner, { ...owner, useCompanyContext: true }, { ...all, userId: "someone" }, { ...all, organizationId: "team" }]) {
  assert.deepEqual((await turn(choice)).messages, []);
}
for (const activeContext of ["COMMUNITY", "DTSC_INTERNAL", "ORGANIZATION", undefined]) {
  assert.deepEqual((await turn(all, { ...session, activeContext })).messages, []);
}
assert.deepEqual((await turn(all, { ...session, activeOrganizationId: "team" })).messages, []);
assert.deepEqual(calls, []);
for (const [flag, source] of [["useAccountProfile", "account"], ["useProfessionalProfile", "professional"], ["usePersonalActivities", "activities"]]) {
  const result = await turn({ ...owner, [flag]: true });
  assert.deepEqual(calls.splice(0), [source]);
  assert.deepEqual(result.classifications, ["INTERNAL", "CONFIDENTIAL"]);
  assert.equal(result.messages[0].role, "user");
  assert.ok(result.messages[0].content.length < 1000);
}
const text = async choices => (await turn(choices)).messages[0]?.content || "";
assert.match(await text(all), /Conseil/);
profile = { sector: "Design" };
assert.match(await text(all), /Design/);
profile = null;
assert.doesNotMatch(await text(all), /Design|Conseil/);
assert.equal(await text(owner), "");
assert.equal(personalToolPolicy(all), "private");
assert.equal(personalToolPolicy({ useConnectedApps: false }), "no-apps");
assert.equal(personalToolPolicy(null), "standard");
const messages = [{ id: "old" }, { id: "prompt" }, { id: "new" }];
assert.deepEqual(personalHistory(messages, "prompt", false), [messages[1]]);
assert.deepEqual(personalHistory(messages, "prompt"), messages);
for (const route of ["app/api/chat/v2/route.ts", "app/api/chat/agent/route.ts", "lib/ai/agent/resume.ts"]) {
  const code = readFileSync(route, "utf8");
  assert.match(code, /personalTurnSources\(prisma,/);
  assert.match(code, /\.\.\.personal\.messages/);
  assert.match(code, /personal\.classifications/);
  assert.match(code, /personalHistory\(/);
}
assert.doesNotMatch(readFileSync("app/api/chat/route.ts", "utf8"), /getCompanyContextForUser/);
console.log("PASS #1444 personal sources, consent, freshness, tool isolation, history and routing");
