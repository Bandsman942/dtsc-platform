import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { notifyUsers } from "@/lib/notifications";
import { prisma } from "@/lib/prisma";
import { assertGroupMemberForSession } from "@/lib/collaboration";
import type { SessionPayload } from "@/lib/session";
import { enterpriseTaskVisibilityWhere, getEnterpriseCoreV2Access } from "@/lib/enterprise/core-v2/access";
import { withPublishedMeetingMinutes } from "@/lib/enterprise/core-v2/meeting-publication";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";
import {
  applyMeetingCoordinationAction,
  getMeetingCoordinationContext,
  loadMeetingCoordination,
  meetingCoordinationActionSchema,
  meetingCoordinationCapabilities,
  MeetingCoordinationError,
} from "@/lib/standard-work-coordination/meeting-coordination";

type Params = { params: Promise<{ organizationId: string; id: string }> };

async function authorizedGroupSurface(req: Request, session: SessionPayload, organizationId: string, linkedGroupId: string | null) {
  const groupId = new URL(req.url).searchParams.get("groupId");
  if (!groupId) return true;
  if (groupId !== linkedGroupId) return false;
  const member = await assertGroupMemberForSession(groupId, session);
  return Boolean(member && !member.leftAt && member.group.organizationId === organizationId && member.group.contextType === "ORGANIZATION" && ["GROUP", "ORGANIZATION", "COMPANY", "PROJECT", "INTERNAL", "CLIENT", "OTHER"].includes(member.group.groupType) && !member.group.meetingId && !member.group.archived && !member.group.archivedAt && !member.group.closedAt);
}

export async function GET(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  const { organizationId, id } = await params;
  const context = await getMeetingCoordinationContext({ session, organizationId, meetingId: id, action: "read" });
  if (!context) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  if (!(await authorizedGroupSurface(req, session, organizationId, context.meeting.collaborationGroupId))) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  const taskAccess = await getEnterpriseCoreV2Access({ session, organizationId, moduleCode: "TASKS_OPERATIONS", action: "read" });
  const viewer = { userId: session.userId, canSeeAll: context.access.canSeeAll, includeDrafts: context.canDraft };
  const [coordination, tasks] = await Promise.all([
    loadMeetingCoordination(organizationId, id, viewer),
    taskAccess ? prisma.enterpriseTask.findMany({ where: { ...enterpriseTaskVisibilityWhere({ organizationId, userId: session.userId, canSeeAll: taskAccess.canSeeAll }), status: { in: ["TODO", "IN_PROGRESS", "BLOCKED"] } }, select: { id: true, title: true, status: true, assignedToUserId: true }, orderBy: { updatedAt: "desc" }, take: 300 }) : Promise.resolve([]),
  ]);
  const capabilities = { ...meetingCoordinationCapabilities(context.meeting.status, context.canMutate, context.canDraft), canLinkTasks: Boolean(taskAccess && context.canMutate && ["IN_PROGRESS", "COMPLETED"].includes(context.meeting.status)) };
  await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, meetingId: id, domain: "meeting-coordination" } });
  const [publishedMeeting] = await withPublishedMeetingMinutes(organizationId, [context.meeting]);
  return NextResponse.json({ meeting: publishedMeeting, coordination, tasks, capabilities });
}

export async function POST(req: Request, { params }: Params) {
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  const limited = await rateLimit(getRateLimitKey(req, `meeting-coordination:${session.userId}`), 180, 60 * 60 * 1000);
  if (!limited.ok) return NextResponse.json({ error: "RATE_LIMITED" }, { status: 429 });
  const { organizationId, id } = await params;
  const context = await getMeetingCoordinationContext({ session, organizationId, meetingId: id, action: "write" });
  if (!context) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  if (!(await authorizedGroupSurface(req, session, organizationId, context.meeting.collaborationGroupId))) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  if (!context.canMutate && !context.canDraft) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  const parsed = meetingCoordinationActionSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "VALIDATION_ERROR", message: parsed.error.issues[0]?.message || "Action réunion invalide." }, { status: 400 });
  if (!context.canMutate && !(parsed.data.action === "SAVE_MINUTES" && !parsed.data.publish)) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  try {
    const taskAccess = parsed.data.action === "LINK_TASK" ? await getEnterpriseCoreV2Access({ session, organizationId, moduleCode: "TASKS_OPERATIONS", action: "read" }) : null;
    const result = await applyMeetingCoordinationAction({ organizationId, meetingId: id, actorUserId: session.userId, payload: parsed.data, allowTaskLink: Boolean(taskAccess), taskCanSeeAll: taskAccess?.canSeeAll });
    const coordination = await loadMeetingCoordination(organizationId, id, { userId: session.userId, canSeeAll: context.access.canSeeAll, includeDrafts: context.canDraft });
    if (parsed.data.action === "SAVE_MINUTES" && parsed.data.publish && !("replayed" in result && result.replayed)) {
      const recipientIds = [...new Set(context.meeting.participants.map((participant) => participant.userId).filter((userId) => userId !== session.userId))];
      if (recipientIds.length) await notifyUsers({ userIds: recipientIds, organizationId, type: "ENTERPRISE_MEETING", title: "Compte rendu publié", body: context.meeting.title, targetUrl: `/enterprise-modules/MEETINGS?meeting=${encodeURIComponent(id)}` });
    }
    await writeAuditLog({ userId: session.userId, action: `ENTERPRISE_MEETING_${parsed.data.action}`, entity: "EnterpriseMeeting", entityId: id, request: req, metadata: { organizationId, meetingStatus: context.meeting.status } });
    await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, meetingId: id, action: parsed.data.action, domain: "meeting-coordination" } });
    return NextResponse.json({ ok: true, result, coordination });
  } catch (error) {
    const known = error instanceof MeetingCoordinationError ? error : null;
    const status = known?.status || 500;
    const code = known?.code || "INTERNAL_ERROR";
    await writeApiLog({ request: req, statusCode: status, userId: session.userId, startedAt, metadata: { organizationId, meetingId: id, action: parsed.data.action, code } });
    return NextResponse.json({ error: code, message: known?.message || "L’action sur la réunion a échoué." }, { status });
  }
}
