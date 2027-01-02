import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { workflowTestLoader } from "./lib/workflow-test-loader.mjs";

// Runs ONLY against the isolated local PostgreSQL service supplied by Quality. The mail provider is replaced: nothing leaves.
const database = new URL(process.env.DATABASE_URL || "postgresql://invalid");
assert.ok(["localhost", "127.0.0.1", "::1"].includes(database.hostname) && /test/i.test(database.pathname), "Requires a local PostgreSQL *test* database");
const prisma = new PrismaClient();
const mails = [];
let refuse = () => false;
const load = workflowTestLoader({
  "@/lib/prisma": { prisma },
  "@/lib/zoho-mail": {
    sendZohoOutboundMail: async (mail) => { if (refuse(mail)) return { sent: false }; mails.push(mail); return { sent: true }; },
    sendZohoMailWebhook: async () => ({ sent: false }),
  },
});
const { enqueueAdminBroadcast, enqueueNewsletter } = load("@/lib/mail/admin-broadcast-queue");
const { processPendingAdminBroadcastEmailJobs, startBroadcastDelivery } = load("@/lib/mail/admin-broadcast-worker");
const { listRecentBroadcasts, retryFailedBroadcast } = load("@/lib/mail/broadcast-summary");
const { eraseUsedMailContent } = load("@/lib/mail/sent-content");
const { DTSC_INTERNAL_ORGANIZATION_ID: organizationId } = load("@/lib/organizations");
const prefix = `qa1428-${randomUUID()}`;
const people = Array.from({ length: 3 }, (_, i) => ({ id: `${prefix}-${i}`, email: `${prefix}-${i}@example.test`, name: `QA Personne ${i}`, notifyBroadcastEnabled: true }));
const daysAgo = (days) => new Date(Date.now() - days * 86_400_000);
const broadcasts = [];
let createdOrganization = false;
const rows = (id) => prisma.enterpriseDomainEvent.findMany({ where: { organizationId, entityId: { startsWith: id } }, orderBy: { entityId: "asc" } });
const master = async (id) => (await rows(id)).find((row) => row.entityId === id);
const deliveries = async (id) => (await rows(id)).filter((row) => row.entityId !== id);
const summary = async (id) => (await listRecentBroadcasts(20)).find((item) => item.id === id);
const send = async (title, body) => { const { broadcastId } = await enqueueAdminBroadcast({ recipients: people, title, body, type: "BROADCAST" }); broadcasts.push(broadcastId); return broadcastId; };
const leaks = (value) => people.some(({ email, name }) => JSON.stringify(value).includes(email) || JSON.stringify(value).includes(name));

try {
  if (!(await prisma.organization.findUnique({ where: { id: organizationId }, select: { id: true } }))) {
    await prisma.organization.create({ data: { id: organizationId, name: "DTSC QA internal tenant", organizationType: "DTSC_INTERNAL" } });
    createdOrganization = true;
  }
  await prisma.user.createMany({ data: people.map((person) => ({ ...person, passwordHash: "qa-only-no-login" })) });

  // 1. One hidden-copy e-mail for everybody: once sent, neither address nor text is left. The key stays.
  const grouped = await send("Objet groupé", "Texte confidentiel");
  assert.deepEqual({ ...(await summary(grouped)), sentAt: null }, { id: grouped, kind: "BROADCAST", subject: "Objet groupé", sentAt: null, author: null, recipients: 3, state: "SENDING", sent: 0, failed: 0, retryable: false });
  await processPendingAdminBroadcastEmailJobs();
  const [groupRow] = await deliveries(grouped);
  assert.deepEqual([groupRow.processingStatus, groupRow.payloadJson], ["PROCESSED", null]);
  assert.equal(groupRow.idempotencyKey, `platform:admin-broadcast-email:${grouped}:group:0:3`);
  assert.deepEqual((await master(grouped)).payloadJson, { subject: "Objet groupé", recipients: 3 });
  assert.deepEqual([mails.length, mails[0].to.length, mails[0].message], [1, 3, "Texte confidentiel"]);
  assert.deepEqual([(await summary(grouped)).state, (await summary(grouped)).sent], ["SENT", 3]);

  // Sent before #1508: the key did not hold the number of people, the message did.
  await prisma.$executeRaw`UPDATE "EnterpriseDomainEvent" SET "entityId" = ${`${grouped}:group`} WHERE "id" = ${groupRow.id}`;
  assert.deepEqual([(await summary(grouped)).state, (await summary(grouped)).sent], ["SENT", 3]);

  // #1508. A newsletter leaves in groups, at once, without waking what already waits; one refused group is counted alone.
  mails.length = 0;
  const earlier = await send("Déjà en attente", "Texte en file");
  const readers = Array.from({ length: 200 }, (_, i) => ({ id: `${prefix}-reader-${i}`, email: `${prefix}-reader-${i}@example.test`, name: `QA Lecteur ${i}` }));
  const { broadcastId: letter } = await enqueueNewsletter({ recipients: readers, subject: "Nouveautés", content: "Bonjour à tous" });
  broadcasts.push(letter);
  refuse = (mail) => mail.to.includes(readers[199].email);
  assert.equal(await startBroadcastDelivery(letter), 2);
  assert.deepEqual(mails.map(({ to }) => to.length).sort(), [90, 90]);
  assert.ok(mails.every(({ message }) => message.startsWith("Bonjour à tous") && message.includes("STOP")));
  assert.deepEqual([(await summary(letter)).kind, (await summary(letter)).recipients, (await summary(letter)).sent, (await summary(letter)).state], ["NEWSLETTER", 200, 180, "SENDING"]);
  assert.equal((await deliveries(earlier))[0].processingStatus, "PENDING");
  refuse = () => false;
  await prisma.$executeRaw`UPDATE "EnterpriseDomainEvent" SET "availableAt" = NOW() WHERE "entityId" LIKE ${`${letter}:%`}`;
  assert.equal(await startBroadcastDelivery(letter), 1);
  assert.deepEqual([(await summary(letter)).sent, (await summary(letter)).state], [200, "SENT"]);
  assert.deepEqual((await master(letter)).payloadJson, { subject: "Nouveautés", recipients: 200, kind: "NEWSLETTER" });
  await processPendingAdminBroadcastEmailJobs();

  // 2. One e-mail each, the name in the subject too. A failure keeps what it needs, and the message with it.
  mails.length = 0;
  refuse = (mail) => mail.to[0] === people[1].email;
  const personal = await send("Bonjour {user}", "Pour {user}");
  await processPendingAdminBroadcastEmailJobs();
  assert.deepEqual(mails.map((mail) => [mail.to[0], mail.subject, mail.message]).sort(), [0, 2].map((i) => [people[i].email, `Bonjour ${people[i].name}`, `Pour ${people[i].name}`]));
  assert.deepEqual((await deliveries(personal)).map((row) => [row.processingStatus, row.payloadJson !== null]).sort(), [["FAILED", true], ["PROCESSED", false], ["PROCESSED", false]]);
  assert.equal((await master(personal)).payloadJson.message, "Pour {user}");
  assert.equal((await summary(personal)).state, "SENDING");
  assert.equal(await retryFailedBroadcast(personal), 0, "an e-mail still being tried is left alone");
  for (let attempt = 0; attempt < 4; attempt += 1) {
    await prisma.enterpriseDomainEvent.updateMany({ where: { organizationId, entityId: { startsWith: personal }, processingStatus: "FAILED" }, data: { availableAt: daysAgo(1) } });
    await processPendingAdminBroadcastEmailJobs();
  }
  const failed = await summary(personal);
  assert.deepEqual([failed.state, failed.sent, failed.failed, failed.retryable], ["FAILED", 2, 1, true]);

  // 3. Sent again: only the person who received nothing gets it, then everything is erased.
  mails.length = 0;
  refuse = () => false;
  assert.equal(await retryFailedBroadcast(personal), 1);
  await processPendingAdminBroadcastEmailJobs();
  assert.deepEqual(mails.map((mail) => mail.to), [[people[1].email]]);
  assert.equal(leaks(await rows(personal)), false);
  assert.deepEqual((await master(personal)).payloadJson, { subject: "Bonjour {user}", recipients: 3 });
  assert.equal(await retryFailedBroadcast(personal), 0);
  await processPendingAdminBroadcastEmailJobs();
  assert.equal(mails.length, 1, "nothing leaves twice");

  // 4. The night: broadcasts sent before #1428, failures older than seven days and abandoned sign-ups.
  refuse = () => true;
  const old = await send("Ancienne", "Texte ancien");
  const recent = await send("Récente", "Texte récent");
  const waiting = await send("En attente", "Texte en attente");
  const [oldRow] = await deliveries(old);
  await prisma.enterpriseDomainEvent.update({ where: { id: oldRow.id }, data: { processingStatus: "PROCESSED" } });
  const age = async (id, days) => prisma.$executeRaw`UPDATE "EnterpriseDomainEvent" SET "processingStatus" = 'DEAD', "updatedAt" = ${daysAgo(days)}::timestamp WHERE "entityId" LIKE ${`${id}:group%`}`;
  await age(recent, 6);
  await prisma.pendingRegistration.createMany({ data: [["gone", 2], ["today", 0]].map(([key, days]) => ({ email: `${prefix}-${key}@example.test`, name: "QA", passwordHash: "x", otpHash: "x", expiresAt: daysAgo(days) })) });
  const since = new Date();
  const first = await eraseUsedMailContent();
  assert.ok(first.deliveries >= 1 && first.broadcasts >= 1 && first.signUps >= 1);
  assert.deepEqual((await master(old)).payloadJson, { subject: "Ancienne", recipients: 3 });
  assert.equal(leaks(await rows(old)), false);
  assert.equal((await summary(recent)).retryable, true);
  assert.equal((await master(waiting)).payloadJson.message, "Texte en attente");
  assert.deepEqual((await prisma.pendingRegistration.findMany({ where: { email: { startsWith: prefix } } })).map(({ email }) => email), [`${prefix}-today@example.test`]);
  const proofs = await prisma.auditLog.findMany({ where: { action: "MAIL_CONTENT_ERASED", createdAt: { gte: since } } });
  assert.deepEqual(proofs.map(({ metadata }) => metadata), [first]);
  await age(recent, 8);
  assert.deepEqual(await eraseUsedMailContent(), { deliveries: 1, broadcasts: 1, signUps: 0 });
  assert.deepEqual([(await summary(recent)).state, (await summary(recent)).retryable], ["FAILED", false]);
  assert.equal(await retryFailedBroadcast(recent), 0);
  assert.deepEqual(await eraseUsedMailContent(), { deliveries: 0, broadcasts: 0, signUps: 0 });
  assert.equal(leaks(await listRecentBroadcasts(20)), false);

  console.log("Broadcast content PostgreSQL #1428: erased once sent, kept to send again, never sent twice.");
} finally {
  const notifications = await prisma.notification.findMany({ where: { userId: { startsWith: prefix } }, select: { id: true } });
  await prisma.enterpriseDomainEvent.deleteMany({ where: { OR: [{ entityId: { in: notifications.map(({ id }) => id) } }, ...broadcasts.map((id) => ({ entityId: { startsWith: id } }))] } });
  await prisma.pendingRegistration.deleteMany({ where: { email: { startsWith: prefix } } });
  await prisma.user.deleteMany({ where: { id: { startsWith: prefix } } });
  if (createdOrganization) await prisma.organization.deleteMany({ where: { id: organizationId } });
  await prisma.$disconnect();
}
