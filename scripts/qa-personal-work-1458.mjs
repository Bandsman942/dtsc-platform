import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { calendarFile, localTime, proposedSlots, resolveLocal, suggestWeek } from "../lib/ai/personal-agenda.ts";
import { personalToolPolicy, personalTurnSources } from "../lib/company-context.ts";

const zone = "Africa/Kinshasa";
const date = new Date("2026-12-28T07:00Z");
assert.equal(localTime(date, zone), "2026-12-28T08:00");
assert.equal(resolveLocal("2026-12-28T08:00", zone).getTime(), date.getTime());
assert.equal(resolveLocal("2026-12-28T12:45", "Asia/Kathmandu").getTime(), date.getTime());
for (const invalid of ["2026-03-08T02:30", "2026-11-01T01:30", "2026-02-30T12:00", "invalid"]) {
  assert.equal(resolveLocal(invalid, "America/New_York"), null);
}
// It is already Monday for the account while the UTC date is still Sunday.
assert.equal(suggestWeek(new Date("2026-12-27T23:45:00Z"), zone, [], ["Monday"])[0].local, "2026-12-28T09:00");
assert.equal(suggestWeek(new Date("2026-03-06T23:30:00Z"), "America/New_York", [], ["After DST"])[0].local, "2026-03-09T09:00");
const entries = [{ id: "demo", title: "Réunion, client;\\\nEND:VEVENT" + "é".repeat(60),
  startsAt: "2026-12-28T08:00Z", endsAt: "2026-12-28T09:30Z" }];
const results = suggestWeek(date, zone, entries, ["Audit", "Devis"]);
assert.deepEqual(results.map(r => r.local), ["2026-12-28T10:30", "2026-12-29T09:00"]);
assert.deepEqual(proposedSlots("- [2026-12-28 10:30 | 60] Audit\n- [2026-12-29 09:00 | 60] Devis"), results);
assert.equal(proposedSlots("- [2026-12-28 10:30 | 9999] Other").length, 0);
const file = calendarFile(entries, date);
assert.match(file, /DTSTART:20261228T080000Z/);
assert.equal(file.split("\r\n").filter(l => l === "END:VEVENT").length, 1);
assert.ok(file.split("\r\n").every(l => Buffer.byteLength(l) <= 75));
const session = { activeContext: "GLOBAL_CLIENT", activeOrganizationId: null, userId: "owner" };
const owner = { userId: "owner", organizationId: null };
let note = { content: "My voluntary note" }, calls = 0;
const db = {
  user: { findUnique: () => ({ timezone: zone }) },
  assistantMemoryNote: { findFirst: ({ where }) => {
    calls++;
    assert.deepEqual(where, { ...owner, scope: "personal", contextKey: "personal:global" });
    return note;
  } },
  personalAgendaEntry: { findMany: ({ where, take }) => {
    calls++;
    assert.equal(where.userId, "owner");
    assert.equal(where.cancelledAt, null);
    assert.ok(where.endsAt.gt < where.startsAt.lt && take === 40);
    return [{ title: "Monday" }];
  } },
};
const read = async (choice, s = session) => (await personalTurnSources(db, s, { ...owner, ...choice }, [])).messages[0]?.content || "";
const memory = { usePersonalMemory: true }, agenda = { usePersonalAgenda: true };
assert.equal(await read({}), "");
assert.equal(await read({ ...memory, userId: "other" }), "");
assert.equal(await read(agenda, { ...session, activeOrganizationId: "team" }), "");
assert.equal(calls, 0);
assert.match(await read(memory), /voluntary/);
assert.doesNotMatch(await read(memory), /Monday/);
assert.match(await read(agenda), /Monday/);
assert.doesNotMatch(await read(agenda), /voluntary/);
note = null;
assert.doesNotMatch(await read(memory), /voluntary/);
for (const choice of [memory, agenda, { focusDocumentId: "doc" }]) assert.equal(personalToolPolicy(choice), "private");
for (const path of ["app/api/chat/route.ts", "app/api/chat/v2/route.ts", "app/api/chat/agent/route.ts", "lib/ai/agent/resume.ts"]) {
  assert.match(readFileSync(path,"utf8"), /null, preference.focusDocumentId\)/);
}
const rag = readFileSync("lib/rag.ts","utf8");
for (const predicate of ['kd."userId" = $2', 'kc."organizationId" IS NOT DISTINCT FROM $3', 'kd."id" = $6', 'kd."status" = \'READY\'']) assert.ok(rag.includes(predicate));
console.log("PASS #1458 consent, source boundaries, weekly planning, time zones, ICS and proposed slots");
