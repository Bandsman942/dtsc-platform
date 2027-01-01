import { operateMeetingDraft } from "@/lib/enterprise/core-v2/meeting-drafts";
import { meetingDraftCommandSchema } from "@/lib/enterprise/core-v2/meeting-draft-schema";
import { Prisma } from "@prisma/client";
import { financeBusinessDateRange } from "@/lib/enterprise/accounting/http";
import { MEETING_STATUSES } from "@/lib/enterprise/core-v2/constants";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { enterpriseMeetingVisibilityWhere, getEnterpriseCoreV2Access } from "@/lib/enterprise/core-v2/access";
import { normalizeEnterpriseCoreV2Error } from "@/lib/enterprise/core-v2/errors";
import { createEnterpriseMeeting, createRecurringEnterpriseMeetings } from "@/lib/enterprise/core-v2/service";
import { enterpriseMeetingCreateSchema } from "@/lib/enterprise/core-v2/validators";
import { meetingRights, meetingViews, MEETING_TABS, presentMeetings } from "@/lib/enterprise/core-v2/meeting-record";
import { companyClock, dayRange } from "@/lib/enterprise/core-v2/work-record";
import { isValidEnterpriseActivityCivilDate } from "@/lib/enterprise/enterprise-activity-civil-date";
import { prisma } from "@/lib/prisma";
import { checkVisibleCalendarConflicts } from "@/lib/enterprise/core-v2/meeting-calendar-planning";
import { checkMeetingSeriesPlanning, meetingPlanningSchema } from "@/lib/enterprise/core-v2/meeting-planning";
import { withPublishedMeetingMinutes } from "@/lib/enterprise/core-v2/meeting-publication";
import { assertGroupMemberForSession } from "@/lib/collaboration";
import { canUseFeature, getOrganizationEntitlements, resolveFeatureAccessFromEntitlements } from "@/lib/billing/entitlements";
import { eligibleMeetingGroupWhere } from "@/lib/enterprise/core-v2/meeting-group";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";
import { meetingMediaAvailable } from "@/lib/enterprise/core-v2/meeting-media-grants";

type Params = { params: Promise<{ organizationId: string }> };

export async function GET(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { organizationId } = await params;
  const access = await getEnterpriseCoreV2Access({ session, organizationId, moduleCode: "MEETINGS", action: "read" });
  if (!access) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const url = new URL(req.url);
  if (url.searchParams.get("conferenceAvailability") === "1") {
    const headers = {"Cache-Control":"private, no-store"};
    const limited = await rateLimit(getRateLimitKey(req, `meeting-conference-availability:${session.userId}`), 60, 60 * 1000);
    if (!limited.ok) return NextResponse.json({error:"RATE_LIMITED"}, {status:429,headers});
    const entitlements = await getOrganizationEntitlements(organizationId);
    const collaboration = resolveFeatureAccessFromEntitlements(entitlements, "collaborators").allowed;
    const calls = resolveFeatureAccessFromEntitlements(entitlements, "collaboration-calls").allowed;
    return NextResponse.json({available: collaboration && calls && meetingMediaAvailable(organizationId)}, {headers});
  }
  if(url.searchParams.get("draft")==="1"){
    const headers={"Cache-Control":"private, no-store"};
    try{return NextResponse.json(await operateMeetingDraft({organizationId,session}),{headers});}catch(error){const normalized=normalizeEnterpriseCoreV2Error(error);return NextResponse.json({error:normalized.code,message:normalized.message},{status:normalized.status,headers});}
  }
  if (url.searchParams.get("planning") === "1") {
    const submit = await getEnterpriseCoreV2Access({ session, organizationId, moduleCode: "MEETINGS", action: "submit" });
    if (!submit?.canCreate) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    const seriesKeys=["recurrenceFrequency","recurrenceInterval","recurrenceCount"];
    const series=seriesKeys.some(key=>url.searchParams.has(key));
    if(series&&seriesKeys.some(key=>url.searchParams.getAll(key).length!==1))return NextResponse.json({error:"MEETING_RECURRENCE_INVALID"},{status:400});
    const limited = await rateLimit(getRateLimitKey(req, `meeting-planning:${session.userId}`), 60, 60 * 1000);
    if (!limited.ok) return NextResponse.json({ error: "RATE_LIMITED" }, { status: 429 });
    if(series){const seriesLimit=await rateLimit(getRateLimitKey(req,`meeting-series-planning:${session.userId}`),8,60*1000);if(!seriesLimit.ok)return NextResponse.json({error:"RATE_LIMITED"},{status:429});}
    const input = meetingPlanningSchema.safeParse({ startAt: url.searchParams.get("startAt"), endAt: url.searchParams.get("endAt"), participantIds: url.searchParams.getAll("participantId"), ...(series?{recurrence:{frequency:url.searchParams.get("recurrenceFrequency"),interval:url.searchParams.get("recurrenceInterval"),count:url.searchParams.get("recurrenceCount")}}:{}) });
    if (!input.success) return NextResponse.json({ error: "INVALID_MEETING_RANGE" }, { status: 400 });
    try {
      const result = await checkMeetingSeriesPlanning({...input.data,organizationId,userId:session.userId,canSeeAll:access.canSeeAll},slot=>checkVisibleCalendarConflicts({session,organizationId,...slot}));
      await writeApiLog({request:req,statusCode:200,userId:session.userId,startedAt,metadata:{organizationId,domain:"meeting-planning",occurrenceCount:result.occurrences.length}});
      return NextResponse.json(result,{headers:{"Cache-Control":"no-store"}});
    } catch (error) {
      const normalized = normalizeEnterpriseCoreV2Error(error);
      return NextResponse.json({ error: normalized.code }, { status: normalized.status });
    }
  }
  if (url.searchParams.get("groupOptions") === "1") {
    const createAccess = await getEnterpriseCoreV2Access({ session, organizationId, moduleCode: "MEETINGS", action: "submit" });
    const feature = await canUseFeature(organizationId, "collaborators");
    if (!createAccess?.canCreate || !feature.allowed) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    const query = (url.searchParams.get("groupSearch") || "").trim().slice(0, 120);
    const selectedId = (url.searchParams.get("selectedGroupId") || "").trim().slice(0, 160);
    const groups = await prisma.collaborationGroup.findMany({ where: { ...eligibleMeetingGroupWhere(organizationId, session.userId), ...(selectedId ? { id: selectedId } : query ? { name: { contains: query, mode: "insensitive" } } : {}) }, select: { id: true, name: true }, orderBy: [{ name: "asc" }, { id: "asc" }], take: 50 });
    await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, domain: "meeting-group-options" } });
    return NextResponse.json({ groups });
  }
  const groupId = url.searchParams.get("groupMeetings")?.trim();
  if (groupId) {
    const member = await assertGroupMemberForSession(groupId, session);
    if (!member || member.group.organizationId !== organizationId || member.group.contextType !== "ORGANIZATION" || member.group.groupType === "DIRECT" || member.group.meetingId) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    if (member.leftAt || member.group.archived || member.group.archivedAt || member.group.closedAt || !["GROUP", "ORGANIZATION", "COMPANY", "PROJECT", "INTERNAL", "CLIENT", "OTHER"].includes(member.group.groupType)) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    const page = Math.max(1, Math.min(10000, Math.floor(Number(url.searchParams.get("page")) || 1)));
    const where = { ...enterpriseMeetingVisibilityWhere({ organizationId, userId: session.userId, canSeeAll: false }), collaborationGroupId: groupId };
    const minutesMeetingId = url.searchParams.get("publishedMinutesFor")?.trim();
    if (minutesMeetingId) {
      const meeting = await prisma.enterpriseMeeting.findFirst({ where: { ...where, id: minutesMeetingId }, select: { id: true } });
      if (!meeting) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
      const version = await prisma.enterpriseMeetingMinutesVersion.findFirst({
        where: { organizationId, meetingId: meeting.id, status: "PUBLISHED", publishedAt: { not: null } },
        select: { versionNumber: true, content: true, publishedAt: true }, orderBy: { versionNumber: "desc" },
      });
      await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, domain: "group-published-minutes", meetingId: meeting.id } });
      return NextResponse.json({ version });
    }
    const canSchedule = access.canCreate && ["OWNER", "ADMIN"].includes(member.role);
    const [meetings, total] = await Promise.all([
      prisma.enterpriseMeeting.findMany({ where, select: { id: true, title: true, startAt: true, endAt: true, status: true, organizerUserId: true, conferenceMode: true, revision: true, participants: { where: { organizationId, userId: session.userId }, select: { responseStatus: true, role: true } } }, orderBy: [{ startAt: "desc" }, { id: "desc" }], skip: (page - 1) * 10, take: 10 }),
      prisma.enterpriseMeeting.count({ where }),
    ]);
    const published = meetings.length ? await prisma.enterpriseMeetingMinutesVersion.groupBy({ by: ["meetingId"], where: { organizationId, meetingId: { in: meetings.map((meeting) => meeting.id) }, status: "PUBLISHED", publishedAt: { not: null } }, _max: { versionNumber: true } }) : [];
    const versions = new Map(published.map((version) => [version.meetingId, version._max.versionNumber]));
    await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, domain: "group-meetings", page } });
    return NextResponse.json({ meetings: meetings.map(({ organizerUserId, participants, ...meeting }) => ({ ...meeting, ownResponseStatus: participants[0]?.responseStatus ?? null, canUseLobby: organizerUserId === session.userId || Boolean(participants[0] && participants[0].responseStatus !== "DECLINED"), publishedVersion: versions.get(meeting.id) ?? null, canCoordinate: access.capabilities.canSubmit && (organizerUserId === session.userId || (participants[0]?.role === "SECRETARY" && participants[0]?.responseStatus === "ACCEPTED")) && meeting.status !== "CANCELLED" })), page, pageCount: Math.max(1, Math.ceil(total / 10)), canSchedule });
  }
  const page = Math.max(1, Math.min(10000, Math.floor(Number(url.searchParams.get("page")) || 1)));
  const pageSize = Math.min(50, Math.max(5, Math.floor(Number(url.searchParams.get("pageSize")) || 20)));
  const view = url.searchParams.get("view") || "upcoming";
  const status = url.searchParams.get("status")?.trim() || "";
  if (status && !new Set<string>(MEETING_STATUSES).has(status)) return NextResponse.json({ error: "INVALID_STATUS", message: "Ce statut de réunion est inconnu." }, { status: 400 });
  const participant = url.searchParams.get("participant")?.trim() || "";
  const department = url.searchParams.get("department")?.trim() || "";
  const search = url.searchParams.get("search")?.trim() || "";
  const date = url.searchParams.get("date")?.trim() || "";
  const now = new Date();
  const filters: Prisma.EnterpriseMeetingWhereInput[] = [];
  const civilRange = financeBusinessDateRange(req);
  if (!civilRange.ok) return civilRange.response;
  // A day begins when the company says so, not at midnight in London.
  const { timezone } = await companyClock(organizationId, now);
  const period = dayRange(url.searchParams, timezone);
  if (period) filters.push({ startAt: period });

  const views = meetingViews(organizationId, session.userId, now);
  const held = views[view] || views.all;
  if (participant) filters.push({ participants: { some: { userId: participant } } });
  if (department) filters.push({ departmentId: department });
  if (search) filters.push({ OR: [{ title: { contains: search, mode: "insensitive" } }, { agenda: { contains: search, mode: "insensitive" } }, { physicalLocation: { contains: search, mode: "insensitive" } }] });
  if (date) {
    if (!isValidEnterpriseActivityCivilDate(date)) return NextResponse.json({ error: "FINANCE_DATE_RANGE_INVALID", message: "Cette date n’existe pas." }, { status: 400 });
    filters.push({ startAt: dayRange(new URLSearchParams({ dateFrom: date, dateTo: date }), timezone)! });
  }
  const visible = enterpriseMeetingVisibilityWhere({ organizationId, userId: session.userId, canSeeAll: access.canSeeAll });
  const organizedByMe: Prisma.EnterpriseMeetingWhereInput = { organizerUserId: session.userId };
  const kept: Prisma.EnterpriseMeetingWhereInput[] = [visible, held, ...filters];
  const where: Prisma.EnterpriseMeetingWhereInput = { AND: [...kept, ...(status ? [{ status }] : []), ...(url.searchParams.get("scope") === "MINE" ? [organizedByMe] : [])] };
  const count = (...parts: Prisma.EnterpriseMeetingWhereInput[]) => prisma.enterpriseMeeting.count({ where: { AND: parts } });
  const [items, total, statusCounts, mine, inTabs] = await Promise.all([
    prisma.enterpriseMeeting.findMany({ where, include: { participants: true, decisions: { orderBy: { decidedAt: "desc" }, take: 5 } }, orderBy: [{ startAt: view === "past" ? "desc" : "asc" }, { id: "asc" }], skip: (page - 1) * pageSize, take: pageSize }),
    prisma.enterpriseMeeting.count({ where }),
    prisma.enterpriseMeeting.groupBy({ by: ["status"], where: { AND: kept }, _count: { _all: true } }),
    count(...kept, organizedByMe),
    url.searchParams.get("counts") ? Promise.all(MEETING_TABS.map(async (id) => [id, await count(visible, views[id])] as const)) : [],
  ]);
  const metrics = Object.fromEntries(statusCounts.map((row) => [row.status, row._count._all]));
  await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, domain: "meetings", view, page, pageSize } });
  const rights = meetingRights(access);
  return NextResponse.json({ items: await presentMeetings(organizationId, await withPublishedMeetingMinutes(organizationId, items), session.userId, rights, now), metrics, statusTotals: { ...metrics, MINE: mine }, ...(inTabs.length ? { lists: Object.fromEntries(inTabs) } : {}), canWrite: access.canCreate, pagination: { page, pageSize, total, pageCount: Math.max(1, Math.ceil(total / pageSize)) }, canManage: access.canManage, currentUserId: session.userId });
}

export async function POST(req: Request, { params }: Params) {
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const limited = await rateLimit(getRateLimitKey(req, `enterprise-meetings:${session.userId}`), 80, 60 * 60 * 1000);
  if (!limited.ok) return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  const { organizationId } = await params;
  const access = await getEnterpriseCoreV2Access({ session, organizationId, moduleCode: "MEETINGS", action: "submit" });
  if (!access?.canCreate) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  if(new URL(req.url).searchParams.get("draft")==="1"){
    const headers={"Cache-Control":"private, no-store"};
    const parsed=meetingDraftCommandSchema.safeParse(await req.json().catch(()=>null));
    if(!parsed.success)return NextResponse.json({error:"MEETING_DRAFT_INVALID"},{status:400,headers});
    try{const result=await operateMeetingDraft({organizationId,session},parsed.data);await writeAuditLog({userId:session.userId,action:parsed.data.action==="SAVE"?"ENTERPRISE_MEETING_DRAFT_SAVED":"ENTERPRISE_MEETING_DRAFT_DISCARDED",entity:"EnterpriseMeetingDraft",entityId:result.draft?.id||parsed.data.reference?.id||session.userId,request:req,metadata:{organizationId}});return NextResponse.json(result,{headers});}catch(error){const normalized=normalizeEnterpriseCoreV2Error(error);return NextResponse.json({error:normalized.code,message:normalized.message},{status:normalized.status,headers});}
  }
  const parsed = enterpriseMeetingCreateSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "ENTERPRISE_INPUT_INVALID", message: parsed.error.issues[0]?.message || "Vérifiez les informations de la réunion." }, { status: 400 });
  try {
    const data = parsed.data;
    if (data.collaborationGroupId || data.newGroupName) {
      const feature = await canUseFeature(organizationId, "collaborators");
      if (!feature.allowed) return NextResponse.json({ error: feature.code, message: feature.message }, { status: 403 });
    }
    const input = {
      title: data.title,
      reminderMinutes:data.reminderMinutes,
      collaborationGroupId: data.collaborationGroupId,
      newGroupName: data.newGroupName,
      agenda: data.agenda || undefined,
      startAt: data.startAt,
      endAt: data.endAt,
      locationMode: data.locationMode,
      conferenceMode: data.conferenceMode,
      physicalLocation: data.physicalLocation || undefined,
      meetingLink: data.meetingLink || undefined,
      departmentId: data.departmentId || undefined,
      participants: data.participants.map(({ userId, role }) => ({ userId, role, responseStatus: "INVITED" })),
      sourceModule: data.sourceModule || undefined,
      sourceEntityType: data.sourceEntityType || undefined,
      sourceEntityId: data.sourceEntityId || undefined,
    };
    const {meeting,replayed,occurrenceCount} = data.recurrence && data.requestKey ? await createRecurringEnterpriseMeetings(organizationId,session.userId,input,data.recurrence,data.requestKey,data.draftReference) : {...await createEnterpriseMeeting(organizationId,session.userId,input,data.requestKey,data.draftReference),occurrenceCount:1};
    // A replay must not resend invitations or duplicate the creation audit.
    if (replayed) {
      const [publishedMeeting] = await withPublishedMeetingMinutes(organizationId, [meeting]);
      await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, domain: "meetings", replayed: true } });
      return NextResponse.json({ ok: true, meeting: publishedMeeting, replayed: true, occurrenceCount });
    }
    const participantIds = meeting.participants.map((participantItem) => participantItem.userId).filter((userId) => userId !== session.userId);
    await writeAuditLog({ userId: session.userId, action: "ENTERPRISE_MEETING_CREATED", entity: "EnterpriseMeeting", entityId: meeting.id, request: req, metadata: { organizationId, participants: participantIds.length, startAt: meeting.startAt.toISOString(), occurrenceCount } });
    await writeApiLog({ request: req, statusCode: 201, userId: session.userId, startedAt, metadata: { organizationId, domain: "meetings" } });
    return NextResponse.json({ ok: true, meeting, occurrenceCount }, { status: 201 });
  } catch (error) {
    const normalized = normalizeEnterpriseCoreV2Error(error);
    await writeApiLog({ request: req, statusCode: normalized.status, userId: session.userId, startedAt, metadata: { organizationId, domain: "meetings", error: normalized.code } });
    return NextResponse.json({ error: normalized.code, message: normalized.message }, { status: normalized.status });
  }
}
