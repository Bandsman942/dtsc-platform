import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { workflowTestLoader } from "./lib/workflow-test-loader.mjs";

const read = (path) => readFileSync(path, "utf8");
const load = workflowTestLoader({ "@/lib/prisma": { prisma: {} } });
const P = "@/lib/enterprise/procurement/", V2 = "@/lib/enterprise/core-v2/", API = "app/api/enterprise/[organizationId]/";

// 1. Who does what with a document. The list, the record and each route read these rules.
{
  const { documentActions, documentExpiry, DOCUMENT_EXPIRY_DAYS } = load(`${P}document-rules`);
  const MEMBER = { submit: true, manage: false }, MANAGER = { submit: true, manage: true }, READER = { submit: false, manage: false };
  const document = (extra = {}) => ({ createdByUserId: "author", ownerUserId: null, visibility: "RESTRICTED", departmentId: null, currentVersion: 1, archivedAt: null, ...extra });
  const may = (extra, userId, grant, rights = MEMBER, departmentId = null) => documentActions(document(extra), { userId, grant, departmentId }, rights).join(" ");
  // An ordinary member brings the file of what they wrote: they could create a document and never add anything to it.
  assert.equal(may({ currentVersion: 0 }, "author", null), "UPLOAD SHARE EDIT LINK");
  assert.equal(may({ ownerUserId: "holder" }, "holder", null), "OPEN UPLOAD SHARE EDIT LINK");
  // What is shared is what was said: read, or change. Never to whom it goes next.
  assert.equal(may({}, "guest", "READ"), "");
  assert.equal(may({}, "guest", "DOWNLOAD"), "OPEN");
  assert.equal(may({}, "guest", "EDIT"), "OPEN UPLOAD EDIT");
  assert.equal(may({}, "guest", "EDIT", READER), "OPEN", "a right on a document gives no right in the module");
  assert.equal(may({}, "stranger", null), "");
  assert.equal(may({ visibility: "ORGANIZATION" }, "stranger", null), "OPEN");
  assert.equal(may({ visibility: "DEPARTMENT", departmentId: "d" }, "stranger", null, MEMBER, "d"), "OPEN");
  assert.equal(may({ visibility: "DEPARTMENT", departmentId: "d" }, "stranger", null, MEMBER, "e"), "");
  assert.equal(may({ visibility: "DEPARTMENT" }, "stranger", null), "", "no department is not everyone's department");
  assert.equal(may({}, "boss", null, MANAGER), "OPEN UPLOAD SHARE EDIT LINK ARCHIVE");
  assert.equal(may({ archivedAt: new Date() }, "boss", null, MANAGER), "RESTORE");
  assert.equal(may({ archivedAt: new Date() }, "author", null), "");
  assert.equal(documentExpiry(null, "2027-01-01"), null);
  assert.deepEqual(["2026-12-29", "2027-01-01", "2027-01-31", "2027-02-01"].map((day) => { const said = documentExpiry(day, "2027-01-01"); return [said.days, said.state]; }), [[-3, "EXPIRED"], [0, "SOON"], [DOCUMENT_EXPIRY_DAYS, "SOON"], [31, "LATER"]]);
}

// 2. Where a meeting stands, and what its people may do.
{
  const { meetingMoment, meetingSteps } = load(`${V2}meeting-rules`);
  const now = new Date("2027-01-04T10:00:00Z"); const at = (hours) => new Date(now.getTime() + hours * 3_600_000);
  const meeting = (from, to, status = "SCHEDULED", extra = {}) => ({ startAt: at(from), endAt: at(to), status, organizerUserId: "host", collaborationGroupId: "group", participants: [{ userId: "host" }, { userId: "guest" }], ...extra });
  const moment = (...given) => meetingMoment(meeting(...given), now);
  // Begun half an hour ago and started by nobody: it was in none of the lists.
  assert.deepEqual([moment(-0.5, 0.5), moment(0, 1), moment(1, 2), moment(-2, -1)], ["NOW", "NOW", "AHEAD", "PAST"]);
  assert.deepEqual([moment(-3, -1, "IN_PROGRESS"), moment(-20, -13, "IN_PROGRESS"), moment(1, 2, "IN_PROGRESS")], ["NOW", "PAST", "NOW"], "it overruns, then it was forgotten");
  assert.deepEqual([moment(1, 2, "CANCELLED"), moment(-0.5, 0.5, "COMPLETED")], ["CANCELLED", "PAST"]);
  const MEMBER = { submit: true, create: true, manage: false }, MANAGER = { ...MEMBER, manage: true };
  const steps = (given, userId, rights = MEMBER) => meetingSteps(given, userId, rights, now).join(" ");
  assert.equal(steps(meeting(1, 2), "host"), "START EDIT DUPLICATE CANCEL", "whoever calls a meeting does not answer it");
  assert.equal(steps(meeting(1, 2), "guest"), "RESPOND");
  assert.equal(steps(meeting(-2, -1), "guest"), "", "no answer is asked once it is over");
  assert.equal(steps(meeting(1, 2), "boss", MANAGER), "", "a meeting of a group is led by its organizer alone");
  assert.equal(steps(meeting(1, 2, "SCHEDULED", { collaborationGroupId: null }), "boss", MANAGER), "START EDIT DECISION CANCEL");
  assert.equal(steps(meeting(-0.5, 0.5, "IN_PROGRESS"), "host"), "COMPLETE EDIT DUPLICATE DECISION CANCEL");
  assert.equal(steps(meeting(-2, -1, "COMPLETED"), "host"), "DUPLICATE DECISION ARCHIVE");
  assert.equal(steps(meeting(-2, -1), "host"), "START EDIT DUPLICATE ARCHIVE", "held without anyone pressing anything: it can still be closed");
  assert.equal(steps(meeting(1, 2), "host", { submit: false, create: false, manage: false }), "");
}

// 3. Each route asks the same rule, before it writes.
{
  const guards = {
    "documents/[id]/access/route.ts": 'held?.may("SHARE")', "documents/[id]/versions/route.ts": 'held?.may("UPLOAD")', "documents/[id]/links/route.ts": 'held?.may("LINK")', "documents/[id]/route.ts": 'held?.may("EDIT")',
  };
  for (const [path, guard] of Object.entries(guards)) {
    const source = read(API + path);
    assert.ok(source.includes(guard) && source.includes("isSameOriginRequest(req)") && source.includes("rateLimit("), path);
    assert.doesNotMatch(source, /action: "write"/, `${path}: taking part is enough for one's own`);
  }
  assert.match(read(API + "documents/[id]/route.ts"), /!held\.may\("SHARE"\) && \["visibility", "ownerUserId", "departmentId"\]/, "whoever only changes a document does not decide who reads it");
  const list = read(API + "documents/route.ts");
  assert.ok(list.includes("canSeeAll: access.canManage"), "the list holds what opens: whoever approves saw titles that led to a refusal");
  assert.match(list, /ownerUserId: null \}, \{ ownerUserId: \{ not: session\.userId \} \}/, "a document without a person in charge is shared like any other");
  const record = read("lib/enterprise/procurement/document-record.ts");
  assert.doesNotMatch(record, /storagePath|storageBucket/, "where a file is kept never leaves the server");
  assert.doesNotMatch(read(API + "documents/[id]/versions/route.ts"), /json\(\{ ok: true, version \}/);
  const targets = read("lib/enterprise/procurement/document-links.ts");
  assert.ok(targets.indexOf("if (!capabilities?.canRead) return null;") < targets.indexOf("return READ[type]("), "what a document can be attached to is read with the rights of its own module");
  for (const rule of ["enterpriseTaskVisibilityWhere", "enterpriseRequestVisibilityWhere", "enterpriseApprovalVisibilityWhere", "enterpriseMeetingVisibilityWhere", "enterprisePurchaseVisibilityWhere"]) assert.ok(targets.includes(`${rule}(viewer)`), rule);
  const coordination = read("lib/standard-work-coordination/meeting-coordination.ts");
  assert.ok(coordination.includes("if (!access.canSubmit) return { full: false, draft: false };"), "whoever may call a meeting writes its minutes");
  const followUp = read(API + "meetings/[id]/decisions/[decisionId]/task/route.ts");
  assert.equal(followUp.match(/await dueOf\(data\)/g)?.length, 2, "the day that was written is kept, for a task as for a request");
  assert.doesNotMatch(followUp, /name: task\.title|notifyUser\(/, "what a meeting decides is not written on a locked phone");
}

// 4. What leaves the platform says that something happened, never what.
{
  const notices = [];
  const tx = { organizationMember: { findMany: async () => [{ userId: "a", user: { locale: "fr" } }, { userId: "b", user: { locale: "en-GB" } }] }, notification: { createMany: async ({ data }) => notices.push(...data) }, enterpriseDomainEvent: { createMany: async () => {} } };
  const { tellWork } = workflowTestLoader({ "@/lib/prisma": { prisma: tx }, "@/lib/push/queue": { buildWebPushDomainEventData: (event) => event }, "@/lib/notifications": { deterministicNotificationId: (key) => key }, "@/lib/enterprise/module-access": {} })(`${V2}work-notices`);
  await tellWork(tx, { organizationId: "org", actorUserId: "author", notice: "document.shared", people: ["a", "b", "author"], id: "doc", revision: 1 });
  assert.deepEqual(notices.map(({ title, body, type }) => [title, body, type]), [["Un document est partagé avec vous", "Ouvrez la fiche pour la consulter.", "ENTERPRISE_DOCUMENT"], ["A document was shared with you", "Open it to read it.", "ENTERPRISE_DOCUMENT"]]);
  assert.match(notices[0].targetUrl, /^\/enterprise-modules\/DOCUMENTS\?document=doc$/);
  assert.match(read("lib/enterprise/reminders/sources.ts"), /clock, "EnterpriseDocument", \(row\) => row\.expiresAt, [^\n]*link\("DOCUMENTS", "document", row\.id\)\),/, "the reminder of a document names nothing");
}

// 5. The screens: the list first, every word in both languages, nothing decided by the screen alone.
{
  const C = "components/enterprise/core-v2/enterprise-";
  for (const name of ["meetings", "documents"]) {
    const source = read(`${C}${name}-workspace.tsx`);
    assert.ok(source.includes("<HrRegister<") && source.includes("useAddress()") && source.includes("<FinanceRecordDialog"), name);
    assert.doesNotMatch(source, /ModuleMetrics|window\.(confirm|prompt|alert)/, name);
    assert.match(source, /window\.open\([^\n]*"_blank", "noopener,noreferrer"\)/, `${name}: a phone blocks the windows that do not come from the tap`);
    assert.doesNotMatch(source, /await[^\n]*window\.open|\.then\([^\n]*window\.open/, name);
  }
  assert.ok(read(`${C}meetings-workspace.tsx`).includes("unsaved={unsaved}"), "the minutes being written survive a dialog");
  const fr = JSON.parse(read("locales/professional-erp-work.fr.json")), en = JSON.parse(read("locales/professional-erp-work.en.json"));
  const sources = ["components/enterprise/core-v2/enterprise-meetings-workspace.tsx", "components/enterprise/core-v2/enterprise-documents-workspace.tsx", "components/enterprise/core-v2/meeting-form.tsx", "components/enterprise/professional/meeting-parts.tsx", "components/enterprise/professional/document-parts.tsx", "components/enterprise/professional/document-forms.tsx"].map(read).join("\n");
  const unused = Object.keys(fr).filter((key) => /^wk\.(mt|dc)\./.test(key)).filter((key) => { const short = key.slice(3); return !sources.includes(`"${short}"`) && !sources.includes(`${short.slice(0, short.lastIndexOf("."))}.\${`) && !(/^(mt\.act|mt\.warn|dc\.(peopleTold|readers))\./.test(short)); });
  assert.deepEqual(unused, [], "words that no screen says");
  for (const key of Object.keys(fr)) assert.ok(en[key], key);
}
console.log("Meetings and documents #1530: rights, moments, lists, notices and screens are consistent.");
