import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { workflowTestLoader } from "./lib/workflow-test-loader.mjs";

// Runs ONLY against an isolated local PostgreSQL *test* database.
const database = new URL(process.env.DATABASE_URL || "postgresql://invalid");
assert.ok(["localhost", "127.0.0.1", "::1"].includes(database.hostname) && /test/i.test(database.pathname), "Requires a local PostgreSQL *test* database");
const prisma = new PrismaClient();
const org = `qa1530-${randomUUID()}`;
const id = (name) => `${org}-${name}`;
const MEMBER = { canRead: true, canSubmit: true, canCreate: true, canWrite: false, canApprove: false, canManage: false };
/** Someone whose module of documents, or of tasks, is closed. */
const closed = new Set();
const load = workflowTestLoader({
  "@/lib/prisma": { prisma },
  "@/lib/enterprise/module-access": { resolveEnterpriseModuleCapabilities: async ({ userId, moduleCode }) => closed.has(`${userId}:${moduleCode}`) ? { ...MEMBER, canRead: false, canSubmit: false } : userId === id("boss") ? { ...MEMBER, canWrite: true, canApprove: true, canManage: true } : MEMBER },
});
const access = load("@/lib/enterprise/procurement/access"), service = load("@/lib/enterprise/procurement/document-service"), record = load("@/lib/enterprise/procurement/document-record"), links = load("@/lib/enterprise/procurement/document-links");
const { meetingViews, presentMeetings } = load("@/lib/enterprise/core-v2/meeting-record");
const { REMINDER_SOURCES } = load("@/lib/enterprise/reminders/sources");
const { companyClock } = load("@/lib/enterprise/core-v2/work-record");
const refused = (promise, code) => assert.rejects(promise, (error) => { assert.equal(error.code, code, error.stack); return true; });
const RIGHTS = { submit: true, manage: false };
/** What a list holds for someone: the same rule as the record, title by title. */
const seen = async (name, manage = false) => (await prisma.enterpriseDocument.findMany({ where: await access.enterpriseDocumentVisibilityWhere({ organizationId: org, userId: id(name), canSeeAll: manage }), orderBy: { title: "asc" } })).map((row) => row.title);

try {
  await prisma.organization.create({ data: { id: org, name: org, status: "ACTIVE", organizationType: "CLIENT", country: "CD", timezone: "Africa/Kinshasa" } });
  const department = await prisma.enterpriseDepartment.create({ data: { organizationId: org, departmentCode: "D", labelFr: "Caisse", labelEn: "Till" } });
  for (const name of ["boss", "author", "guest", "peer"]) {
    await prisma.user.create({ data: { id: id(name), email: `${id(name)}@example.test`, name, passwordHash: "not-a-login", locale: "fr" } });
    await prisma.organizationMember.create({ data: { organizationId: org, userId: id(name), role: name === "boss" ? "OWNER" : "MEMBER", status: "ACTIVE", joinedAt: new Date() } });
  }
  const document = (title, extra = {}) => service.createEnterpriseDocument(org, id("author"), { title, documentType: "GENERAL", visibility: "RESTRICTED", ...extra });

  // 1. A document of a department is shared with someone of another one. Before, the share said yes and showed nothing.
  const till = await document("Procédure de caisse", { visibility: "DEPARTMENT", departmentId: department.id });
  const lease = await document("Bail");
  assert.deepEqual([await seen("guest"), await seen("peer"), await seen("author"), await seen("boss", true)], [[], [], ["Bail", "Procédure de caisse"], ["Bail", "Procédure de caisse"]]);
  await service.grantEnterpriseDocumentAccess(org, till.id, id("author"), id("guest"), "DOWNLOAD");
  await service.grantEnterpriseDocumentAccess(org, lease.id, id("author"), id("guest"), "EDIT");
  assert.deepEqual([await seen("guest"), await seen("peer")], [["Bail", "Procédure de caisse"], []]);
  assert.ok(await access.canAccessEnterpriseDocument({ organizationId: org, userId: id("guest"), canManage: false, documentId: till.id, forDownload: true }));
  assert.equal(await access.canAccessEnterpriseDocument({ organizationId: org, userId: id("peer"), canManage: false, documentId: till.id }), null);

  // 2. Shared once, told once, without its title. A change of right says nothing new; someone who cannot open the module is refused.
  await service.grantEnterpriseDocumentAccess(org, lease.id, id("author"), id("guest"), "DOWNLOAD");
  await service.grantEnterpriseDocumentAccess(org, lease.id, id("author"), id("guest"), "EDIT");
  const notices = await prisma.notification.findMany({ where: { organizationId: org } });
  assert.deepEqual([notices.length, notices.every((notice) => notice.userId === id("guest") && !/Bail|caisse/i.test(`${notice.title}${notice.body}`))], [2, true]);
  closed.add(`${id("peer")}:DOCUMENTS`);
  await refused(service.grantEnterpriseDocumentAccess(org, lease.id, id("author"), id("peer"), "DOWNLOAD"), "DOCUMENT_READER_REQUIRED");
  closed.clear();

  // 3. What each one reads of it: the people it is shared with are for whoever decides, the place of the file is for nobody.
  const version = await prisma.enterpriseDocumentVersion.create({ data: { organizationId: org, documentId: lease.id, versionNumber: 1, fileName: "bail.pdf", mimeType: "application/pdf", sizeBytes: 10, storageBucket: "secret-bucket", storagePath: "secret/path", uploadedByUserId: id("author") } });
  const filed = await prisma.enterpriseDocument.update({ where: { id: lease.id }, data: { currentVersion: version.versionNumber, status: "ACTIVE" } });
  const [own] = await record.presentDocuments(org, [filed], id("author"), RIGHTS), [theirs] = await record.presentDocuments(org, [filed], id("guest"), RIGHTS);
  assert.deepEqual([own.sharedWith, own.actions, theirs.sharedWith, theirs.actions], [1, ["OPEN", "UPLOAD", "SHARE", "EDIT", "LINK"], null, ["OPEN", "UPLOAD", "EDIT"]]);
  const parts = [await record.readDocumentParts(filed, true), await record.readDocumentParts(filed, false)];
  assert.deepEqual([parts[0].people.map((person) => [person.name, person.level]), parts[1].people], [[["guest", "EDIT"]], null]);
  assert.doesNotMatch(JSON.stringify([own, theirs, parts]), /secret/);

  // 4. Attached to what this person can open: what they cannot is neither proposed, nor named.
  const task = await prisma.enterpriseTask.create({ data: { organizationId: org, title: "Compter la caisse", taskType: "TASK", status: "TODO", priority: "NORMAL", createdByUserId: id("author") } });
  await prisma.enterpriseEntityLink.create({ data: { organizationId: org, sourceModule: "DOCUMENTS", sourceEntityType: "EnterpriseDocument", sourceEntityId: lease.id, targetModule: "TASKS_OPERATIONS", targetEntityType: "EnterpriseTask", targetEntityId: task.id, linkType: "DOCUMENT", createdById: id("author") } });
  assert.deepEqual((await links.readDocumentLinks(org, id("author"), lease.id)).map((link) => [link.title, link.removable]), [["Compter la caisse", true]]);
  assert.deepEqual(await links.readDocumentLinks(org, id("guest"), lease.id), []);
  assert.deepEqual(await links.readLinkTargets(org, id("guest"), "EnterpriseTask"), []);
  closed.add(`${id("author")}:TASKS_OPERATIONS`);
  assert.equal(await links.readLinkTargets(org, id("author"), "EnterpriseTask"), null);

  // 5. Filed away, then brought back as it was, with what happened to it.
  const before = await prisma.enterpriseDocument.findUniqueOrThrow({ where: { id: lease.id } });
  await service.archiveEnterpriseDocument(org, lease.id, id("boss"), before.revision, "Remplacé par un avenant");
  assert.deepEqual(await seen("guest"), ["Procédure de caisse"]);
  await refused(service.restoreEnterpriseDocument(org, lease.id, id("boss"), before.revision), "REVISION_CONFLICT");
  await service.restoreEnterpriseDocument(org, lease.id, id("boss"), before.revision + 1);
  await refused(service.restoreEnterpriseDocument(org, lease.id, id("boss"), before.revision + 2), "DOCUMENT_NOT_FOUND");
  assert.deepEqual(await seen("guest"), ["Bail", "Procédure de caisse"]);
  const history = await record.readDocumentHistory(org, lease.id);
  assert.deepEqual(history.filter((event) => event.comment).map((event) => [event.type, event.comment]), [["ENTERPRISE_DOCUMENT_ARCHIVED", "Remplacé par un avenant"]]);

  // 6. Its last day is recalled to the person in charge, for the day that the company lives, and never twice past.
  const now = new Date("2027-01-04T07:00:00Z"); const clock = await companyClock(org, now);
  await prisma.enterpriseDocument.update({ where: { id: lease.id }, data: { expiresAt: new Date("2027-02-03T00:00:00Z"), ownerUserId: id("peer") } });
  await prisma.enterpriseDocument.update({ where: { id: till.id }, data: { expiresAt: new Date("2027-01-03T00:00:00Z") } });
  const recalled = await REMINDER_SOURCES.DOCUMENT(prisma, org, clock, 30);
  assert.deepEqual(recalled.map(({ userId, when, stage, url, reference }) => [userId, when, stage, url, reference]), [[id("peer"), "2027-02-03", "BEFORE", `/enterprise-modules/DOCUMENTS?document=${lease.id}`, undefined]]);

  // 7. Every meeting is in one list and in one only, whatever the clock says.
  const at = (hours) => new Date(now.getTime() + hours * 3_600_000);
  const meeting = (title, from, to, status = "SCHEDULED", answer = "INVITED") => prisma.enterpriseMeeting.create({ data: { organizationId: org, title, organizerUserId: id("author"), startAt: at(from), endAt: at(to), status, locationMode: "PHYSICAL", physicalLocation: "S", participants: { create: [{ organizationId: org, userId: id("author") }, { organizationId: org, userId: id("guest"), responseStatus: answer }] } } });
  for (const given of [["begun", -0.5, 0.5], ["later", 2, 3], ["answered", 2, 3, "SCHEDULED", "TENTATIVE"], ["overrun", -3, -1, "IN_PROGRESS"], ["forgotten", -30, -29, "IN_PROGRESS"], ["missed", -3, -2], ["ended", -3, -2, "COMPLETED"], ["cancelled", 5, 6, "CANCELLED"]]) await meeting(...given);
  const read = async (name, view) => (await prisma.enterpriseMeeting.findMany({ where: { AND: [{ organizationId: org }, meetingViews(org, id(name), now)[view]] }, orderBy: { title: "asc" } })).map((row) => row.title);
  assert.deepEqual(await read("guest", "upcoming"), ["answered", "begun", "later", "overrun"]);
  assert.deepEqual(await read("guest", "past"), ["cancelled", "ended", "forgotten", "missed"]);
  assert.deepEqual([await read("guest", "invitations"), await read("author", "invitations")], [["begun", "later"], []]);
  const [shown] = await presentMeetings(org, await prisma.enterpriseMeeting.findMany({ where: { organizationId: org, title: "answered" }, include: { participants: true } }), id("guest"), { submit: true, create: true, manage: false }, now);
  assert.deepEqual([shown.guests, shown.accepted, shown.ownResponse, shown.organizerName, shown.moment, shown.steps], [1, 0, "TENTATIVE", "author", "AHEAD", ["RESPOND"]]);
  console.log("Meetings and documents #1530 on PostgreSQL: rights, shares, links, archives, reminders and lists hold.");
} finally {
  await prisma.organization.deleteMany({ where: { id: org } }).catch(() => {});
  await prisma.user.deleteMany({ where: { id: { startsWith: org } } }).catch(() => {});
  await prisma.$disconnect();
}
