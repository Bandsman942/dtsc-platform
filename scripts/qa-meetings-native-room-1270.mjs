import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { workflowTestLoader } from "./lib/workflow-test-loader.mjs";

const url = new URL(process.env.DATABASE_URL || "postgresql://invalid/invalid");
if (process.env.CI !== "true" || !["localhost", "127.0.0.1"].includes(url.hostname) || url.pathname !== "/dtsc_quality_test") throw Error("Disposable Quality PostgreSQL only");
const prisma = new PrismaClient();
const load = workflowTestLoader({ "@/lib/prisma": { prisma } });
const { createEnterpriseMeeting } = load("@/lib/enterprise/core-v2/service");
const { reserveNativeMeetingRoom: reserve } = load("@/lib/enterprise/core-v2/meeting-native-room");
const { applyMeetingCoordinationAction, loadMeetingCoordination } = load("@/lib/standard-work-coordination/meeting-coordination");
const { nativeMeetingWindowOpen, nativeMeetingCallType, isSafeExternalMeetingLink } = load("@/lib/enterprise/core-v2/meeting-conference");
const tag = randomUUID();
const users = [];
let org, group, meeting, replayMeetingId, replayGroupId;
try {
  const now = new Date();
  const interval = { startAt: new Date(now.getTime() - 1000), endAt: new Date(now.getTime() + 600000), status: "SCHEDULED", archivedAt: null };
  assert.equal(nativeMeetingWindowOpen(interval, interval.startAt), true);
  assert.equal(nativeMeetingWindowOpen(interval, interval.endAt), false);
  assert.equal(nativeMeetingWindowOpen({ ...interval, status: "CANCELLED" }, now), false);
  assert.equal(nativeMeetingCallType("DTSC_AUDIO"), "AUDIO");
  assert.equal(nativeMeetingCallType("DTSC_VIDEO"), "VIDEO");
  assert.equal(nativeMeetingCallType("EXTERNAL"), null);
  assert.equal(isSafeExternalMeetingLink("javascript:alert(1)"), false);
  assert.equal(isSafeExternalMeetingLink("https://example.test/meeting"), true);
  org = await prisma.organization.create({ data: { name: "QA 1270", slug: "qa-1270-" + tag, status: "ACTIVE" } });
  const plan = await prisma.billingPlan.findUniqueOrThrow({ where: { slug: "org-premium" } });
  await prisma.organizationSubscription.create({ data: { organizationId: org.id, planId: plan.id, status: "ACTIVE", startedAt: new Date(now.getTime()-60000), expiresAt: new Date(now.getTime()+86400000) } });
  await prisma.enterpriseModule.create({ data: { organizationId: org.id, moduleCode: "MEETINGS", labelFr: "Réunions", labelEn: "Meetings", moduleCategory: "QA", isEnabled: true, requiresPlanLevel: "BUSINESS" } });
  for (let i = 0; i < 3; i++) {
    const user = await prisma.user.create({ data: { name: "QA 1270 " + i, email: "qa-1270-" + tag + "-" + i + "@example.test", passwordHash: "disabled-test-fixture" } });
    users.push(user);
    await prisma.organizationMember.create({ data: { organizationId: org.id, userId: user.id, role: "OWNER", status: "ACTIVE" } });
  }
  const [host, guest, outsider] = users;
  const creationInput = { title: "QA creation replay", startAt: interval.startAt, endAt: interval.endAt, locationMode: "PHYSICAL", physicalLocation: "QA room", newGroupName: "QA replay group", participants: [] };
  const creationKey = randomUUID();
  const created = await Promise.all([createEnterpriseMeeting(org.id, host.id, creationInput, creationKey), createEnterpriseMeeting(org.id, host.id, creationInput, creationKey)]);
  replayMeetingId = created[0].meeting.id; replayGroupId = created[0].meeting.collaborationGroupId;
  assert.equal(created[0].meeting.id, created[1].meeting.id);
  assert.equal(created.filter((row) => row.replayed).length, 1);
  assert.equal(await prisma.collaborationGroup.count({ where: { organizationId: org.id, name: creationInput.newGroupName } }), 1);
  await assert.rejects(createEnterpriseMeeting(org.id, host.id, { ...creationInput, title: "Changed input" }, creationKey), (error) => error?.code === "MEETING_REQUEST_CONFLICT");
  group = await prisma.collaborationGroup.create({ data: { name: "QA room", ownerId: host.id, organizationId: org.id, contextType: "ORGANIZATION", groupType: "PROJECT", members: { create: users.map((user, i) => ({ userId: user.id, role: i === 0 ? "OWNER" : "MEMBER", status: "ACTIVE" })) } } });
  meeting = await prisma.enterpriseMeeting.create({ data: { organizationId: org.id, title: "QA native room", organizerUserId: host.id, collaborationGroupId: group.id, conferenceMode: "DTSC_VIDEO", locationMode: "ONLINE", ...interval, participants: { create: { organizationId: org.id, userId: guest.id, responseStatus: "ACCEPTED" } } } });
  const args = (userId) => ({ organizationId: org.id, meetingId: meeting.id, session: { activeContext: "ORGANIZATION", activeOrganizationId: org.id, userId } });
  const code = (expected) => (error) => error?.code === expected;
  await assert.rejects(reserve(args(outsider.id)), code("MEETING_ROOM_FORBIDDEN"));
  await assert.rejects(reserve(args(guest.id)), code("MEETING_HOST_REQUIRED"));
  await assert.rejects(reserve({ ...args(host.id), session: { ...args(host.id).session, activeOrganizationId: "other-tenant" } }), code("MEETING_ROOM_FORBIDDEN"));
  const rooms = await Promise.all([reserve(args(host.id)), reserve(args(host.id))]);
  assert.equal(rooms[0].callId, rooms[1].callId);
  assert.equal(rooms.filter((room) => room.created).length, 1);
  assert.equal((await reserve(args(guest.id))).callId, rooms[0].callId);
  assert.equal(await prisma.collaborationGroupCall.count({ where: { enterpriseMeetingId: meeting.id } }), 1);
  assert.equal(await prisma.collaborationGroupCallParticipant.count({ where: { callId: rooms[0].callId } }), 0);
  await prisma.enterpriseMeetingParticipant.updateMany({ where: { meetingId: meeting.id, userId: guest.id }, data: { responseStatus: "DECLINED" } });
  await assert.rejects(reserve(args(guest.id)), code("MEETING_ROOM_FORBIDDEN"));
  await prisma.enterpriseMeeting.update({ where: { id: meeting.id }, data: { status: "CANCELLED" } });
  await assert.rejects(reserve(args(host.id)), code("MEETING_NOT_OPEN"));
  await prisma.enterpriseMeeting.update({ where: { id: meeting.id }, data: { status: "COMPLETED" } });
  const publish = { organizationId: org.id, meetingId: meeting.id, actorUserId: host.id, payload: { action: "SAVE_MINUTES", content: "Published QA meeting report", attendeeUserIds: [host.id], absentUserIds: [], publish: true } };
  const publications = await Promise.all([applyMeetingCoordinationAction(publish), applyMeetingCoordinationAction(publish)]);
  assert.equal(publications[0].version.id, publications[1].version.id);
  assert.equal(publications.filter((result) => result.replayed).length, 1);
  await applyMeetingCoordinationAction({ ...publish, payload: { ...publish.payload, content: "Unpublished QA revision", publish: false } });
  const participantView = await loadMeetingCoordination(org.id, meeting.id, { userId: guest.id, canSeeAll: false, includeDrafts: false });
  assert.equal(participantView.minutesVersions.length, 1);
  assert.equal(participantView.minutesVersions[0].content, publish.payload.content);
  assert.equal((await prisma.enterpriseMeeting.findUniqueOrThrow({ where: { id: meeting.id } })).minutes, publish.payload.content);
  console.log("QA #1270: native room scheduling, tenant/invite gates, host, concurrency, no synthetic attendance and publication replay passed.");
} finally {
  if (group) await prisma.collaborationGroup.deleteMany({ where: { id: group.id } });
  if (meeting) { await prisma.enterpriseMeetingMinutesVersion.deleteMany({ where: { meetingId: meeting.id } }); await prisma.enterpriseOperationalEvent.deleteMany({ where: { organizationId: org.id, entityId: meeting.id } }); await prisma.enterpriseMeeting.deleteMany({ where: { id: meeting.id } }); }
  if (replayMeetingId) { await prisma.enterpriseOperationalEvent.deleteMany({ where: { organizationId: org.id, entityId: replayMeetingId } }); await prisma.enterpriseMeeting.deleteMany({ where: { id: replayMeetingId } }); }
  if (replayGroupId) await prisma.collaborationGroup.deleteMany({ where: { id: replayGroupId } });
  if (org) await prisma.organization.deleteMany({ where: { id: org.id } });
  if (users.length) await prisma.user.deleteMany({ where: { id: { in: users.map((user) => user.id) } } });
  await prisma.$disconnect();
}
