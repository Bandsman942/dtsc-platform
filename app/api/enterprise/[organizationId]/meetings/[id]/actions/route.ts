import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { enterpriseMeetingVisibilityWhere, getEnterpriseCoreV2Access } from "@/lib/enterprise/core-v2/access";
import { normalizeEnterpriseCoreV2Error } from "@/lib/enterprise/core-v2/errors";
import { respondToEnterpriseMeeting, transitionEnterpriseMeeting } from "@/lib/enterprise/core-v2/service";
import { enterpriseMeetingActionSchema, enterpriseMeetingResponseSchema } from "@/lib/enterprise/core-v2/validators";
import { prisma } from "@/lib/prisma";
import { meetingLobbyCommandSchema, operateMeetingLobby } from "@/lib/enterprise/core-v2/meeting-lobby";
import { meetingMediaAvailable, prepareNativeMeetingMedia, checkNativeMeetingMedia } from "@/lib/enterprise/core-v2/meeting-media-grants";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";

type Params = { params: Promise<{ organizationId: string; id: string }> };

export async function POST(req: Request, { params }: Params) {
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { organizationId, id } = await params;
  const body = await req.json().catch(() => null);
  if(body?.action==="MEDIA_JOIN"||body?.action==="MEDIA_CHECK"){
    const headers={"Cache-Control":"private, no-store"};
    const join=body.action==="MEDIA_JOIN";
    const limited=await rateLimit(getRateLimitKey(req,`enterprise-meeting-media-${join?"join":"check"}:${session.userId}`),join?30:360,60*60*1000);
    if(!limited.ok)return NextResponse.json({error:"RATE_LIMITED"},{status:429,headers});
    if(Object.keys(body).length!==1)return NextResponse.json({error:"ENTERPRISE_INPUT_INVALID"},{status:400,headers});
    if(session.activeContext!=="ORGANIZATION"||session.activeOrganizationId!==organizationId)return NextResponse.json({error:"FORBIDDEN"},{status:403,headers});
    const mediaAccess=await getEnterpriseCoreV2Access({session,organizationId,moduleCode:"MEETINGS",action:"read"});
    if(!mediaAccess)return NextResponse.json({error:"FORBIDDEN"},{status:403,headers});
    if(!meetingMediaAvailable(organizationId))return NextResponse.json({error:"MEETING_MEDIA_DISABLED"},{status:503,headers});
    try{
      const scope={organizationId,meetingId:id,session};
      const result=join?await prepareNativeMeetingMedia(scope):await checkNativeMeetingMedia(scope);
      if(join)await writeAuditLog({userId:session.userId,action:"ENTERPRISE_MEETING_MEDIA_GRANT",entity:"EnterpriseMeeting",entityId:id,request:req,metadata:{organizationId}});
      return NextResponse.json(result,{headers});
    }catch(error){const normalized=normalizeEnterpriseCoreV2Error(error);return NextResponse.json({error:normalized.code,message:normalized.message},{status:normalized.status,headers});}
  }
  const limited = await rateLimit(getRateLimitKey(req, `enterprise-meeting-action:${session.userId}`), 120, 60 * 60 * 1000);
  if (!limited.ok) return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  if (body?.action === "LOBBY") {
    const command = meetingLobbyCommandSchema.safeParse(body.command);
    if (!command.success) return NextResponse.json({ error: "ENTERPRISE_INPUT_INVALID" }, { status: 400 });
    try {
      const lobby = await operateMeetingLobby({ organizationId, meetingId: id, session }, command.data);
      if (command.data.action !== "STATUS") await writeAuditLog({ userId: session.userId, action: "ENTERPRISE_MEETING_LOBBY_" + command.data.action, entity: "EnterpriseMeeting", entityId: id, request: req, metadata: { organizationId, ...("targetUserId" in command.data ? { targetUserId: command.data.targetUserId } : {}) } });
      await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, meetingId: id, action: "LOBBY" } });
      return NextResponse.json({ lobby }, { headers: { "Cache-Control": "no-store" } });
    } catch (error) {
      const normalized = normalizeEnterpriseCoreV2Error(error);
      return NextResponse.json({ error: normalized.code, message: normalized.message }, { status: normalized.status });
    }
  }
  const rsvp = enterpriseMeetingResponseSchema.safeParse(body);
  if (rsvp.success) {
    const readAccess = await getEnterpriseCoreV2Access({ session, organizationId, moduleCode: "MEETINGS", action: "read" });
    if (!readAccess) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    try {
      const result = await respondToEnterpriseMeeting({ organizationId, meetingId: id, actorUserId: session.userId, revision: rsvp.data.revision, responseStatus: rsvp.data.responseStatus });
      await writeAuditLog({ userId: session.userId, action: "ENTERPRISE_MEETING_RESPONSE", entity: "EnterpriseMeeting", entityId: id, request: req, metadata: { organizationId, responseStatus: result.responseStatus } });
      await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, meetingId: id, action: "RESPOND" } });
      return NextResponse.json({ ok: true, ...result });
    } catch (error) {
      const normalized = normalizeEnterpriseCoreV2Error(error);
      await writeApiLog({ request: req, statusCode: normalized.status, userId: session.userId, startedAt, metadata: { organizationId, meetingId: id, action: "RESPOND", error: normalized.code } });
      return NextResponse.json({ error: normalized.code, message: normalized.message }, { status: normalized.status });
    }
  }
  const access = await getEnterpriseCoreV2Access({ session, organizationId, moduleCode: "MEETINGS", action: "submit" });
  if (!access) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const parsed = enterpriseMeetingActionSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "ENTERPRISE_INPUT_INVALID", message: "L’action demandée est invalide." }, { status: 400 });
  const meeting = await prisma.enterpriseMeeting.findFirst({ where: { id, ...enterpriseMeetingVisibilityWhere({ organizationId, userId: session.userId, canSeeAll: access.canSeeAll }) }, include: { participants: true } });
  if (!meeting) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if ((meeting.collaborationGroupId || !access.canManage) && meeting.organizerUserId !== session.userId) return NextResponse.json({ error: "Forbidden", message: "Seul l’organisateur ou un responsable peut changer l’état de la réunion." }, { status: 403 });
  const data = parsed.data;
  const comment = (data.comment || "").trim();
  if (["CANCEL", "ARCHIVE"].includes(data.action) && comment.length < 3) {
    return NextResponse.json({ error: "MEETING_ACTION_REASON_REQUIRED", message: "Un motif professionnel d’au moins 3 caractères est obligatoire pour cette action." }, { status: 400 });
  }
  try {
    const updated = await transitionEnterpriseMeeting({ organizationId, meetingId: id, actorUserId: session.userId, action: data.action, revision: data.revision, comment: comment || undefined });
    await writeAuditLog({ userId: session.userId, action: `ENTERPRISE_MEETING_${data.action}`, entity: "EnterpriseMeeting", entityId: id, request: req, metadata: { organizationId, fromStatus: meeting.status, toStatus: updated?.status, reason: comment || null } });
    await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, domain: "meetings", meetingId: id, action: data.action } });
    return NextResponse.json({ ok: true, meeting: updated });
  } catch (error) {
    const normalized = normalizeEnterpriseCoreV2Error(error);
    await writeApiLog({ request: req, statusCode: normalized.status, userId: session.userId, startedAt, metadata: { organizationId, domain: "meetings", meetingId: id, action: data.action, error: normalized.code } });
    return NextResponse.json({ error: normalized.code, message: normalized.message }, { status: normalized.status });
  }
}
