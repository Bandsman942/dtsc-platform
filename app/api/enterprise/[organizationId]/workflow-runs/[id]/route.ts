import type { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { writeApiLog } from "@/lib/audit";
import { getEnterpriseWorkflowAccess } from "@/lib/enterprise/workflows/access";
import { peopleNames } from "@/lib/enterprise/core-v2/work-record";
import { presentRuns, readableRuns, RUN_ROW } from "@/lib/enterprise/workflows/run-record";
import { isStopped, wayFrom } from "@/lib/enterprise/workflows/run-rules";
import { prisma } from "@/lib/prisma";
import { canUseFeature } from "@/lib/billing/entitlements";

type Params = { params: Promise<{ organizationId: string; id: string }> };

const object = (value: unknown) => value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
/** What a step answered, as the engine wrote it down: yes or no, approved or refused. */
function outcomeOf(events: Array<{ stepRunId: string | null; eventType: string; status: string | null; metadataJson: Prisma.JsonValue }>, stepRunId: string) {
  const mine = events.filter((event) => event.stepRunId === stepRunId);
  const decided = mine.find((event) => event.eventType === "ENTERPRISE_WORKFLOW_APPROVAL_DECIDED")?.status;
  const outcome = decided || object(mine.find((event) => event.eventType === "ENTERPRISE_WORKFLOW_STEP_SUCCEEDED")?.metadataJson).outcome;
  return typeof outcome === "string" && outcome !== "DEFAULT" ? outcome : null;
}
function assignmentOf(configuration: unknown) {
  const step = object(configuration);
  const strategy = object(step.assignment || step.recipient).strategy;
  return typeof strategy === "string" ? strategy : null;
}

export async function GET(req: Request, { params }: Params) {
  const startedAt = Date.now(); const session = await getSession(); if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { organizationId, id } = await params; const access = await getEnterpriseWorkflowAccess(session, organizationId); if (!access?.canRead) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const readable = await readableRuns(organizationId, session.userId, access);
  if (!readable) return NextResponse.json({ error: "MEETING_SOURCE_SCOPE_UNAVAILABLE" }, { status: 409 });
  const run = await prisma.enterpriseWorkflowRun.findFirst({ where: { AND: [readable, { id }] }, include: {
    ...RUN_ROW, events: { orderBy: { createdAt: "asc" } },
    version: { select: { id: true, versionNumber: true, status: true, steps: { orderBy: { position: "asc" }, select: { id: true, code: true, name: true, stepType: true, position: true, configurationJson: true } }, transitions: { orderBy: { priority: "asc" }, select: { outcome: true, priority: true, fromStep: { select: { code: true } }, toStep: { select: { code: true } } } } } },
  } });
  if (!run) return NextResponse.json({ error: "WORKFLOW_RUN_NOT_FOUND" }, { status: 404 });
  await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, domain: "workflow-run", runId: id } });
  // Assignment grants participation, not access to every decision, actor and audit event.
  const whole = access.canViewAllRuns || run.startedByUserId === session.userId;
  const [item] = await presentRuns(organizationId, [run], session.userId, access);
  const person = await peopleNames(run.stepRuns.map((step) => step.assignedUserId));
  const done = run.stepRuns.filter((step) => whole || step.assignedUserId === session.userId).map((step) => ({ code: step.step.code, name: step.step.name, stepType: step.step.stepType, status: step.status, at: step.completedAt || step.failedAt || step.startedAt, by: person(step.assignedUserId), outcome: outcomeOf(run.events, step.id) }));
  const routes = run.version.transitions.map((route) => ({ from: route.fromStep.code, to: route.toStep.code, outcome: route.outcome, priority: route.priority }));
  const current = run.version.steps.find((step) => step.id === run.currentStepId);
  // What is left is told as it goes when everything goes well. A run that is over has nothing left.
  const ahead = whole && current && !["COMPLETED", "REJECTED", "CANCELLED"].includes(run.status) ? wayFrom(run.version.steps, routes, current.code).slice(1).map(({ code, name, stepType }) => ({ code, name, stepType })) : [];
  // The rule that finds who decides: it is what has to be corrected when nobody was found.
  const assignment = whole && isStopped(run.status) ? assignmentOf(current?.configurationJson) : null;
  // Authorized reverse navigation to Activities, without revealing another
  // member's activity form to workflow step participants.
  let sourceActivityId: string | null = null;
  if (run.sourceEntityType === "EnterpriseRequest" && (await canUseFeature(organizationId, "enterprise-activities")).allowed) {
    const origin = await prisma.enterpriseRequest.findFirst({
      where: { organizationId, id: run.sourceEntityId, sourceModule: "ENTERPRISE_ACTIVITIES",
        sourceEntityType: "EnterpriseActivityRequest", archivedAt: null },
      select: { sourceEntityId: true },
    });
    if (origin?.sourceEntityId) {
      const canSeeAllActivities = ["OWNER", "ADMIN_ENTREPRISE", "ADMIN_ENTERPRISE", "MANAGER"].includes(access.membership.role);
      const activity = await prisma.enterpriseActivityRequest.findFirst({
        where: {
          id: origin.sourceEntityId, organizationId,
          ...(canSeeAllActivities ? {} : { OR: [{ createdById: session.userId }, { assignedToUserId: session.userId }] }),
        },
        select: { id: true },
      });
      sourceActivityId = activity?.id || null;
    }
  }
  return NextResponse.json({ run: { ...item, done, ahead, assignment, events: whole ? run.events.map(({ id: eventId, eventType, status, summary, createdAt }) => ({ id: eventId, eventType, status, summary, createdAt })) : [], sourceActivityId }, permissions: access });
}
