import type { Prisma } from "@prisma/client";
import { visibleMeetingSourceIds } from "@/lib/enterprise/core-v2/meeting-source-access";
import { departmentNames, peopleNames } from "@/lib/enterprise/core-v2/work-record";
import type { getEnterpriseWorkflowAccess } from "@/lib/enterprise/workflows/access";
import { WORKFLOW_LIMITS } from "@/lib/enterprise/workflows/constants";
import { runActions, STOPPED_DAYS } from "@/lib/enterprise/workflows/run-rules";
import { listReadableWorkflowEntityTypes } from "@/lib/enterprise/workflows/source-access";
import { workflowSourceNames } from "@/lib/enterprise/workflows/source-names";
import { prisma } from "@/lib/prisma";

type Where = Prisma.EnterpriseWorkflowRunWhereInput;
type Access = NonNullable<Awaited<ReturnType<typeof getEnterpriseWorkflowAccess>>>;

/** The runs this person may read: those of the modules open to them, all of them or the ones they take part in. `null`: their meetings could not be read, and nothing is shown rather than too much. */
export async function readableRuns(organizationId: string, userId: string, access: Access): Promise<Where | null> {
  const permittedEntityTypes = await listReadableWorkflowEntityTypes(userId, organizationId);
  const meetingIds = await visibleMeetingSourceIds(organizationId, userId).catch(() => null);
  if (meetingIds === null) return null;
  return { AND: [
    { organizationId, sourceEntityType: { in: permittedEntityTypes } },
    { OR: [{ sourceEntityType: { not: "EnterpriseMeeting" } }, { sourceEntityType: "EnterpriseMeeting", sourceEntityId: { in: meetingIds } }] },
    ...(access.canViewAllRuns ? [] : [{ OR: [{ startedByUserId: userId }, { stepRuns: { some: { assignedUserId: userId } } }] }]),
  ] };
}

const LIMIT = 500;
/** What waits for someone: stopped, recent enough to matter, and not gone through again since. */
export async function stoppedRunIds(readable: Where, now = new Date()) {
  const stopped = await prisma.enterpriseWorkflowRun.findMany({
    where: { AND: [readable, { OR: [{ status: "BLOCKED" }, { status: "FAILED", updatedAt: { gte: new Date(now.getTime() - STOPPED_DAYS * 86_400_000) } }] }] },
    orderBy: { updatedAt: "desc" }, take: LIMIT, select: { id: true, organizationId: true, workflowDefinitionId: true, sourceEntityType: true, sourceEntityId: true, startedAt: true },
  });
  if (!stopped.length) return [];
  const later = await prisma.enterpriseWorkflowRun.findMany({
    where: { organizationId: stopped[0].organizationId, sourceEntityId: { in: [...new Set(stopped.map((run) => run.sourceEntityId))] }, startedAt: { gt: stopped.reduce((first, run) => run.startedAt < first ? run.startedAt : first, stopped[0].startedAt) } },
    select: { workflowDefinitionId: true, sourceEntityType: true, sourceEntityId: true, startedAt: true }, take: LIMIT * 4,
  });
  return stopped.filter((run) => !later.some((next) => next.workflowDefinitionId === run.workflowDefinitionId && next.sourceEntityType === run.sourceEntityType && next.sourceEntityId === run.sourceEntityId && next.startedAt > run.startedAt)).map((run) => run.id);
}

export const RUN_ROW = {
  definition: { select: { id: true, code: true, name: true, status: true, allowManualStart: true } }, version: { select: { versionNumber: true } },
  stepRuns: { orderBy: { createdAt: "asc" }, select: { id: true, workflowStepId: true, status: true, failureCode: true, attemptCount: true, assignedUserId: true, startedAt: true, completedAt: true, failedAt: true, step: { select: { code: true, name: true, stepType: true, position: true } } } },
} as const satisfies Prisma.EnterpriseWorkflowRunInclude;
type Row = Prisma.EnterpriseWorkflowRunGetPayload<{ include: typeof RUN_ROW }>;

/** A run as it is read: the record it is about, where it stands, and what this person may do. What belongs to the engine stays in it. */
export async function presentRuns(organizationId: string, rows: Row[], userId: string, access: Access) {
  const nameOf = await workflowSourceNames(organizationId, userId, rows);
  const sources = rows.map((row) => nameOf(row));
  const [person, departments] = await Promise.all([
    peopleNames(rows.flatMap((row) => [row.startedByUserId, ...row.stepRuns.map((step) => step.assignedUserId)])),
    departmentNames(organizationId, sources.map((source) => source?.departmentId)),
  ]);
  return rows.map((row, index) => {
    const current = row.stepRuns.find((step) => step.workflowStepId === row.currentStepId);
    // Taking part in one step is not reading the others.
    const whole = access.canViewAllRuns || row.startedByUserId === userId;
    const waitsFor = ["WAITING_APPROVAL"].includes(row.status) && current?.assignedUserId ? person(current.assignedUserId) : null;
    const source = sources[index];
    return {
      id: row.id, revision: row.revision, status: row.status, sourceEntityType: row.sourceEntityType, sourceEntityId: row.sourceEntityId, triggerType: row.triggerType,
      title: source?.title ?? null, reference: source?.reference ?? null, url: source?.url ?? null, department: source?.departmentId ? departments.get(source.departmentId) ?? null : null,
      startedAt: row.startedAt, updatedAt: row.updatedAt, completedAt: row.completedAt, resumeAt: row.resumeAt, startedByName: person(row.startedByUserId),
      // Once its tries are spent, the reason of the last one is still what has to be corrected.
      failureCode: row.failureCode === "WORKFLOW_MAX_ATTEMPTS_REACHED" ? current?.failureCode || row.failureCode : row.failureCode, definition: { id: row.definition.id, code: row.definition.code, name: row.definition.name }, version: row.version,
      stepName: whole || current?.assignedUserId === userId ? current?.step.name ?? null : null, stepNumber: current ? row.stepRuns.indexOf(current) + 1 : null, waitsFor: whole ? waitsFor : null,
      actions: runActions({ status: row.status, attemptsLeft: Boolean(current && current.attemptCount < WORKFLOW_LIMITS.maxAttempts), restartable: row.definition.allowManualStart && row.definition.status === "ACTIVE" }, access),
    };
  });
}
