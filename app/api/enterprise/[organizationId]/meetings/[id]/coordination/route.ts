import { handleMeetingMinutesReview } from "@/lib/enterprise/core-v2/meeting-minutes-review-http";
import { canOfferMeetingAssistant } from "@/lib/enterprise/meeting-assistant-context";
import { handleMeetingStudio } from "@/lib/enterprise/core-v2/meeting-studio-http";
import { handlePrivateMeetingNote } from "@/lib/enterprise/core-v2/meeting-private-note-http";
import { NextResponse } from "next/server";
import { artifactDocxEntries } from "@/lib/ai/assistant-artifact-contract";
import { zipStore } from "@/lib/reporting/professional-export";
import { renderArtifactPdfBytes } from "@/lib/reporting/professional-pdf-v2";
import { getSession } from "@/lib/auth";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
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
  const surface = new URL(req.url).searchParams;
  if (surface.has("minutesReview")) return handleMeetingMinutesReview(req,{params},false);
  if (surface.has("studio")) return handleMeetingStudio(req,{params},false);
  if (surface.has("privateNote")) {
    if (surface.get("privateNote") !== "1" || surface.has("export")) return NextResponse.json({ error: "INVALID_NOTE" }, { status: 400, headers: { "Cache-Control": "private, no-store" } });
    return handlePrivateMeetingNote(req, { params }, false);
  }
  const startedAt = Date.now();
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  const { organizationId, id } = await params;
  const context = await getMeetingCoordinationContext({ session, organizationId, meetingId: id, action: "read" });
  if (!context) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  if (!(await authorizedGroupSurface(req, session, organizationId, context.meeting.collaborationGroupId))) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  const query = new URL(req.url).searchParams;
  const exportFormat = query.get("export");
  if (exportFormat !== null) {
    const rawVersion = query.get("version") || "";
    if (!["pdf", "docx"].includes(exportFormat) || !/^[1-9]\d{0,8}$/.test(rawVersion)) return NextResponse.json({ error: "INVALID_MINUTES_EXPORT" }, { status: 400 });
    const limited = await rateLimit(getRateLimitKey(req, `meeting-minutes-export:${session.userId}`), 30, 60 * 60 * 1000);
    if (!limited.ok) return NextResponse.json({ error: "RATE_LIMITED" }, { status: 429 });
    // Only the requested immutable, published version is exportable. Never
    // export a draft, the compatibility field or arbitrary client-supplied text.
    const version = await prisma.enterpriseMeetingMinutesVersion.findFirst({ where: { organizationId, meetingId: id, versionNumber: Number(rawVersion), status: "PUBLISHED", publishedAt: { not: null } } });
    if (!version?.publishedAt) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
    const organization = await prisma.organization.findUnique({ where: { id: organizationId }, select: { name: true } });
    const english = query.get("locale") === "en";
    const heading = english ? "Published meeting minutes" : "Compte rendu publié";
    const title = heading + " — " + context.meeting.title;
    const content = [organization?.name || "DTSC Platform", (english ? "Published: " : "Publication : ") + version.publishedAt.toISOString(), "", version.content].join("\n");
    try {
      const document = { id: version.id, revision: version.versionNumber, title, content, createdAt: version.publishedAt.toISOString() };
      const header = english ? "DTSC Platform · Meetings" : "DTSC Platform · Réunions";
      const bytes = exportFormat === "pdf" ? renderArtifactPdfBytes({ ...document, header, structuredText:version.contentFormat==="FORMATTED" }) : zipStore(artifactDocxEntries(document, { literalText: version.contentFormat!=="FORMATTED", header }));
      await writeAuditLog({ userId: session.userId, action: "ENTERPRISE_MEETING_MINUTES_EXPORTED", entity: "EnterpriseMeeting", entityId: id, request: req, metadata: { organizationId, version: version.versionNumber, format: exportFormat } });
      await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, meetingId: id, domain: "meeting-minutes-export", version: version.versionNumber, format: exportFormat } });
      return new NextResponse(new Uint8Array(bytes).buffer, { headers: { "Content-Type": exportFormat === "pdf" ? "application/pdf" : "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "Content-Disposition": `attachment; filename="meeting-minutes-v${version.versionNumber}.${exportFormat}"`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
    } catch {
      return NextResponse.json({ error: "MINUTES_EXPORT_UNSUPPORTED" }, { status: 422 });
    }
  }
  const taskAccess = await getEnterpriseCoreV2Access({ session, organizationId, moduleCode: "TASKS_OPERATIONS", action: "read" });
  const viewer = { userId: session.userId, canSeeAll: context.access.canSeeAll, includeDrafts: context.canDraft };
  const meetingUserIds=[...new Set([context.meeting.organizerUserId,...context.meeting.participants.map(p=>p.userId)])];
  const [coordination, tasks,meetingMembers,canUseMeetingAssistant] = await Promise.all([
    loadMeetingCoordination(organizationId, id, viewer),
    taskAccess ? prisma.enterpriseTask.findMany({ where: { ...enterpriseTaskVisibilityWhere({ organizationId, userId: session.userId, canSeeAll: taskAccess.canSeeAll }), status: { in: ["TODO", "IN_PROGRESS", "BLOCKED"] } }, select: { id: true, title: true, status: true, assignedToUserId: true }, orderBy: { updatedAt: "desc" }, take: 300 }) : Promise.resolve([]),
    prisma.organizationMember.findMany({where:{organizationId,userId:{in:meetingUserIds},status:"ACTIVE",removedAt:null,user:{status:"ACTIVE"}},select:{userId:true,user:{select:{name:true}}},take:101}),
    canOfferMeetingAssistant(session,organizationId).catch(()=>false),
  ]);
  const capabilities = { ...meetingCoordinationCapabilities(context.meeting.status, context.canMutate, context.canDraft), canLinkTasks: Boolean(taskAccess && context.canMutate && ["IN_PROGRESS", "COMPLETED"].includes(context.meeting.status)), canUseMeetingAssistant };
  await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, meetingId: id, domain: "meeting-coordination" } });
  const [publishedMeeting] = await withPublishedMeetingMinutes(organizationId, [context.meeting]);
  return NextResponse.json({ meeting: publishedMeeting, coordination, tasks, capabilities,meetingMembers:meetingMembers.map(member=>({id:member.userId,label:member.user.name})) },{headers:{"Cache-Control":"private, no-store"}});
}

export async function POST(req: Request, { params }: Params) {
  const surface = new URL(req.url).searchParams;
  if (surface.has("minutesReview")) return handleMeetingMinutesReview(req,{params},true);
  if (surface.has("studio")) return handleMeetingStudio(req,{params},true);
  if (surface.has("privateNote")) {
    if (surface.get("privateNote") !== "1" || surface.has("export")) return NextResponse.json({ error: "INVALID_NOTE" }, { status: 400, headers: { "Cache-Control": "private, no-store" } });
    return handlePrivateMeetingNote(req, { params }, true);
  }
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
    const taskAccess = ["LINK_TASK", "UNLINK_TASK"].includes(parsed.data.action) ? await getEnterpriseCoreV2Access({ session, organizationId, moduleCode: "TASKS_OPERATIONS", action: "read" }) : null;
    const result = await applyMeetingCoordinationAction({ organizationId, meetingId: id, actorUserId: session.userId, payload: parsed.data, allowTaskLink: Boolean(taskAccess), taskCanSeeAll: taskAccess?.canSeeAll });
    const coordination = await loadMeetingCoordination(organizationId, id, { userId: session.userId, canSeeAll: context.access.canSeeAll, includeDrafts: context.canDraft });
    // Publication and its notification outbox are committed by the same service transaction.
    await writeAuditLog({ userId: session.userId, action: `ENTERPRISE_MEETING_${parsed.data.action}`, entity: "EnterpriseMeeting", entityId: id, request: req, metadata: { organizationId, meetingStatus: context.meeting.status } });
    await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, meetingId: id, action: parsed.data.action, domain: "meeting-coordination" } });
    return NextResponse.json({ ok: true, result, coordination },{headers:{"Cache-Control":"private, no-store"}});
  } catch (error) {
    const known = error instanceof MeetingCoordinationError ? error : null;
    const status = known?.status || 500;
    const code = known?.code || "INTERNAL_ERROR";
    await writeApiLog({ request: req, statusCode: status, userId: session.userId, startedAt, metadata: { organizationId, meetingId: id, action: parsed.data.action, code } });
    return NextResponse.json({ error: code, message: known?.message || "L’action sur la réunion a échoué." }, { status });
  }
}
