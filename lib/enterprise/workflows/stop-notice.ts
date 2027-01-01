import { canReadMeetingSource } from "@/lib/enterprise/core-v2/meeting-source-access";
import { membersWhoCan } from "@/lib/enterprise/core-v2/member-rights";
import { tellWork } from "@/lib/enterprise/core-v2/work-notices";
import { resolveEnterpriseModuleAccess } from "@/lib/enterprise/module-access";
import { resolveWorkflowRights } from "@/lib/enterprise/workflows/access";
import { workflowSourceModule } from "@/lib/enterprise/workflows/runtime-utils";
import { prisma } from "@/lib/prisma";
import { workCoordinationDeepLink } from "@/lib/standard-work-coordination/deep-links";

type Stopped = { id: string; organizationId: string; revision: number; sourceEntityType: string; sourceEntityId: string; startedByUserId: string | null; definition: { name: string } };

/** Whoever can start it again: they see every run, they may retry it, and the module of its record is open to them. */
async function whoCanAct(run: Stopped) {
  const moduleCode = workflowSourceModule(run.sourceEntityType);
  return membersWhoCan(run.organizationId, async (userId) => {
    const rights = await resolveWorkflowRights(userId, run.organizationId);
    if (!rights?.canRetry || !rights.canViewAllRuns) return false;
    if (!(await resolveEnterpriseModuleAccess({ userId, organizationId: run.organizationId, moduleCode, action: "write" })).allowed) return false;
    return run.sourceEntityType !== "EnterpriseMeeting" || canReadMeetingSource({ organizationId: run.organizationId, userId, meetingId: run.sourceEntityId });
  });
}

/**
 * A workflow that stops waits for someone who does not know it. They are told once for each stop, with a link to what happened.
 * The name of the workflow is said, never the record nor the reason: a notice shows on a locked phone. A notice that cannot be
 * written changes nothing to the run, whose state is already kept.
 */
export async function tellWorkflowStopped(run: Stopped) {
  try {
    const told = { organizationId: run.organizationId, actorUserId: "", notice: "workflow.stopped" as const, id: run.id, revision: run.revision, name: run.definition.name };
    if (run.sourceEntityType !== "EnterpriseMeetingMinutesVersion") return await tellWork(prisma, { ...told, people: await whoCanAct(run) });
    // The review of a private draft is not listed with the other runs: whoever sent it takes it up from its meeting.
    const draft = await prisma.enterpriseMeetingMinutesVersion.findFirst({ where: { organizationId: run.organizationId, id: run.sourceEntityId }, select: { meetingId: true } });
    if (draft) await tellWork(prisma, { ...told, people: [run.startedByUserId], targetUrl: workCoordinationDeepLink("MEETING", draft.meetingId) });
  } catch { /* said above */ }
}
