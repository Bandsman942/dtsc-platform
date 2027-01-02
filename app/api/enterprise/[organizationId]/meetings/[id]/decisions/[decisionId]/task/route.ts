import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { enterpriseMeetingVisibilityWhere, getEnterpriseCoreV2Access } from "@/lib/enterprise/core-v2/access";
import { normalizeEnterpriseCoreV2Error } from "@/lib/enterprise/core-v2/errors";
import { createTaskFromMeetingDecision, createRequestFromMeetingDecision } from "@/lib/enterprise/core-v2/service";
import { enterpriseMeetingDecisionTaskSchema, enterpriseMeetingDecisionRequestSchema } from "@/lib/enterprise/core-v2/validators";
import { tellWork, whoAnswers } from "@/lib/enterprise/core-v2/work-notices";
import { companyClock, dueInstant } from "@/lib/enterprise/core-v2/work-record";
import { prisma } from "@/lib/prisma";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";

type Params = { params: Promise<{ organizationId: string; id: string; decisionId: string }> };

export async function POST(req: Request, { params }: Params) {
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const limited = await rateLimit(getRateLimitKey(req, `enterprise-meeting-decision-task:${session.userId}`), 80, 60 * 60 * 1000);
  if (!limited.ok) return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  const { organizationId, id, decisionId } = await params;
  /** The day that was written, for the company that writes it. */
  const dueOf = async (data: { dueOn?: string | null; dueAt?: unknown }) => data.dueOn ? dueInstant(data.dueOn, (await companyClock(organizationId)).timezone) || undefined : data.dueAt instanceof Date ? data.dueAt : undefined;
  const meetingAccess = await getEnterpriseCoreV2Access({ session, organizationId, moduleCode: "MEETINGS", action: "submit" });
  const kind=new URL(req.url).searchParams.get("kind");
  if(kind&&kind!=="request"&&kind!=="task")return NextResponse.json({error:"ENTERPRISE_INPUT_INVALID"},{status:400});
  if(kind==="request"){
    const requestAccess=await getEnterpriseCoreV2Access({session,organizationId,moduleCode:"INTERNAL_REQUESTS",action:"submit"});
    if(!meetingAccess||!requestAccess?.canCreate)return NextResponse.json({error:"Forbidden"},{status:403});
    const parsed=enterpriseMeetingDecisionRequestSchema.safeParse(await req.json().catch(()=>null));
    if(!parsed.success)return NextResponse.json({error:"ENTERPRISE_INPUT_INVALID",message:parsed.error.issues[0]?.message},{status:400});
    try{
      const data=parsed.data;
      const request=await createRequestFromMeetingDecision({organizationId,meetingId:id,decisionId,actorUserId:session.userId,input:{requestType:data.requestType,title:data.title,description:data.description,priority:data.priority,assignedToUserId:data.assignedToUserId||undefined,departmentId:data.departmentId||undefined,dueAt:await dueOf(data),submit:data.submit===true}});
      // Sent at once, it reaches whoever answers it. Kept as a draft, it is told to nobody.
      if(request.status!=="DRAFT")await tellWork(prisma,{organizationId,actorUserId:session.userId,notice:"request.received",people:request.assignedToUserId?[request.assignedToUserId]:await whoAnswers(organizationId,"INTERNAL_REQUESTS",request.departmentId),id:request.id,revision:request.revision});
      await writeAuditLog({userId:session.userId,action:"ENTERPRISE_MEETING_DECISION_REQUEST_CREATED",entity:"EnterpriseRequest",entityId:request.id,request:req,metadata:{organizationId,meetingId:id,decisionId}});
      await writeApiLog({request:req,statusCode:201,userId:session.userId,startedAt,metadata:{organizationId,domain:"meetings",meetingId:id,decisionId}});
      return NextResponse.json({ok:true,request},{status:201,headers:{"Cache-Control":"private, no-store"}});
    }catch(error){const normalized=normalizeEnterpriseCoreV2Error(error);return NextResponse.json({error:normalized.code,message:normalized.message},{status:normalized.status});}
  }
  const taskAccess = await getEnterpriseCoreV2Access({ session, organizationId, moduleCode: "TASKS_OPERATIONS", action: "submit" });
  if (!meetingAccess || !taskAccess?.canCreate) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const meeting = await prisma.enterpriseMeeting.findFirst({ where: { id, ...enterpriseMeetingVisibilityWhere({ organizationId, userId: session.userId, canSeeAll: meetingAccess.canSeeAll }) }, select: { organizerUserId: true, collaborationGroupId: true } });
  if (!meeting) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if ((meeting.collaborationGroupId || !meetingAccess.canManage) && meeting.organizerUserId !== session.userId) return NextResponse.json({ error: "Forbidden", message: "Seul l’organisateur ou un responsable peut créer une tâche depuis une décision." }, { status: 403 });
  const parsed = enterpriseMeetingDecisionTaskSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "ENTERPRISE_INPUT_INVALID", message: parsed.error.issues[0]?.message || "Tâche invalide." }, { status: 400 });
  const decision = await prisma.enterpriseMeetingDecision.findFirst({ where: { id: decisionId, meetingId: id, organizationId }, select: { title: true } });
  if (!decision) return NextResponse.json({ error: "Not found", message: "Décision de réunion introuvable." }, { status: 404 });
  try {
    const data = parsed.data;
    const task = await createTaskFromMeetingDecision({
      organizationId,
      meetingId: id,
      decisionId,
      actorUserId: session.userId,
      input: {
        taskType: "ACTION",
        title: data.title || decision.title,
        description: data.description || undefined,
        priority: data.priority,
        assignedToUserId: data.assignedToUserId || undefined,
        departmentId: data.departmentId || undefined,
        dueAt: await dueOf(data),
      },
    });
    // What a meeting decides can be private: the notice says that a task is waiting, not which one.
    await tellWork(prisma, { organizationId, actorUserId: session.userId, notice: "task.assigned", people: [task.assignedToUserId], id: task.id, revision: task.revision });
    await writeAuditLog({ userId: session.userId, action: "ENTERPRISE_MEETING_DECISION_TASK_CREATED", entity: "EnterpriseTask", entityId: task.id, request: req, metadata: { organizationId, meetingId: id, decisionId, meetingActionLinked: true } });
    await writeApiLog({ request: req, statusCode: 201, userId: session.userId, startedAt, metadata: { organizationId, domain: "meetings", meetingId: id, decisionId, taskId: task.id } });
    return NextResponse.json({ ok: true, task });
  } catch (error) {
    const normalized = normalizeEnterpriseCoreV2Error(error);
    return NextResponse.json({ error: normalized.code, message: normalized.message }, { status: normalized.status });
  }
}
