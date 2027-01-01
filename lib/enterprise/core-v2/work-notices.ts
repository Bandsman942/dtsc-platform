import { Prisma } from "@prisma/client";
import { enterpriseApprovalTargetLabel } from "@/lib/enterprise/approval-targets";
import { resolveEnterpriseModuleCapabilities } from "@/lib/enterprise/module-access";
import { deterministicNotificationId } from "@/lib/notifications";
import { prisma } from "@/lib/prisma";
import { buildWebPushDomainEventData } from "@/lib/push/queue";
import { workCoordinationDeepLink } from "@/lib/standard-work-coordination/deep-links";

/**
 * What happens to a task, a request, an approval, a document, a report or a workflow, told once to each person it concerns, in their language, with a link to
 * the record itself. A reason is never written here: a notice shows on a locked phone, the record keeps the reason.
 */
const SAID = {
  "task.assigned": ["Une tâche vous est confiée", "A task is now yours"],
  "task.withdrawn": ["Une tâche ne vous est plus confiée", "A task is no longer yours"],
  "task.blocked": ["Tâche bloquée", "Task blocked"],
  "task.blocker": ["Un blocage vous est confié", "A blocker is now yours to solve"],
  "task.resumed": ["Tâche reprise", "Task resumed"],
  "task.done": ["Tâche terminée", "Task done"],
  "task.cancelled": ["Tâche annulée", "Task cancelled"],
  "task.reopened": ["Tâche rouverte", "Task reopened"],
  "request.received": ["Nouvelle demande interne", "New internal request"],
  "request.assigned": ["Une demande vous est confiée", "A request is now yours"],
  "request.taken": ["Demande prise en charge", "Request taken on"],
  "request.asked": ["Une précision vous est demandée", "More information is needed"],
  "request.answered": ["Réponse reçue sur une demande", "A request was answered"],
  "request.done": ["Demande traitée", "Request handled"],
  "request.cancelled": ["Demande annulée", "Request cancelled"],
  "request.reopened": ["Demande rouverte", "Request reopened"],
  "approval.asked": ["À valider", "To approve"],
  "approval.delegated": ["Une validation vous est confiée", "An approval is now yours"],
  "approval.approved": ["Approuvé", "Approved"],
  "approval.refused": ["Refusé", "Rejected"],
  "approval.changes": ["Correction demandée", "Changes requested"],
  "approval.resent": ["Correction à relire", "Corrected, to review"],
  "approval.cancelled": ["Validation annulée", "Approval cancelled"],
  "document.shared": ["Un document est partagé avec vous", "A document was shared with you"],
  "document.owner": ["Un document vous est confié", "A document is now in your charge"],
  "report.published": ["Rapport publié", "Report published"],
  "report.ready": ["Votre rapport programmé est prêt", "Your scheduled report is ready"],
  "report.failed": ["Un rapport programmé n’a pas pu être préparé", "A scheduled report could not be prepared"],
  "workflow.stopped": ["Un workflow s’est arrêté", "A workflow has stopped"],
} as const satisfies Record<string, readonly [string, string]>;
export type WorkNotice = keyof typeof SAID;

const TYPE = { task: "ENTERPRISE_TASK", request: "ENTERPRISE_REQUEST", approval: "ENTERPRISE_APPROVAL", document: "ENTERPRISE_DOCUMENT", report: "ENTERPRISE_REPORT", workflow: "WORKFLOW" } as const;
const LINK = { task: "TASK", request: "REQUEST", approval: "APPROVAL", document: "DOCUMENT", report: "REPORT", workflow: "WORKFLOW_RUN" } as const;

/** The title of a document, or what a meeting decided, can say too much on a locked phone. */
const UNNAMED = ["Ouvrez la fiche pour la consulter.", "Open it to read it."] as const;

type Told = {
  organizationId: string; actorUserId: string; notice: WorkNotice; people: Array<string | null | undefined>;
  /** The record it opens, and the version it was at: the same step is told once. */
  id: string; revision: number;
  /** The name of a task or of a request. An approval says its kind instead. */ name?: string; targetEntityType?: string; targetUrl?: string;
};
export async function tellWork(tx: Prisma.TransactionClient, told: Told) {
  const people = [...new Set(told.people.filter((person): person is string => Boolean(person) && person !== told.actorUserId))];
  if (!people.length) return;
  const members = await tx.organizationMember.findMany({ where: { organizationId: told.organizationId, userId: { in: people }, status: "ACTIVE", removedAt: null }, select: { userId: true, user: { select: { locale: true } } } });
  const domain = told.notice.split(".")[0] as keyof typeof TYPE;
  const notices = members.map(({ userId, user }) => {
    const en = Boolean(user.locale?.toLowerCase().startsWith("en"));
    return {
      id: deterministicNotificationId(`work:${told.notice}:${told.id}:${told.revision}:${userId}`), userId, organizationId: told.organizationId, type: TYPE[domain],
      title: SAID[told.notice][en ? 1 : 0], body: told.targetEntityType ? enterpriseApprovalTargetLabel(told.targetEntityType, en ? "en" : "fr") : told.name || UNNAMED[en ? 1 : 0],
      targetUrl: told.targetUrl || workCoordinationDeepLink(LINK[domain], told.id),
    };
  });
  if (!notices.length) return;
  await tx.notification.createMany({ data: notices, skipDuplicates: true });
  await tx.enterpriseDomainEvent.createMany({ data: notices.map((notice) => buildWebPushDomainEventData({ notificationId: notice.id, organizationId: told.organizationId })), skipDuplicates: true });
}

const ADMINISTRATORS = ["OWNER", "ADMIN_ENTREPRISE", "ADMIN_ENTERPRISE"];
/** Who answers for what nobody was named on: the head of the department, else the administrators, if they can open the module. */
export async function whoAnswers(organizationId: string, moduleCode: string, departmentId?: string | null, db: Prisma.TransactionClient = prisma) {
  const canRead = async (userId: string) => (await resolveEnterpriseModuleCapabilities({ userId, organizationId, moduleCode, db })).canRead;
  const head = departmentId ? (await db.enterpriseDepartment.findFirst({ where: { id: departmentId, organizationId, isActive: true }, select: { responsibleUserId: true } }))?.responsibleUserId : null;
  if (head && await canRead(head)) return [head];
  const members = await db.organizationMember.findMany({ where: { organizationId, status: "ACTIVE", removedAt: null, role: { in: ADMINISTRATORS } }, select: { userId: true }, orderBy: { createdAt: "asc" }, take: 20 });
  const readers = await Promise.all(members.map(async ({ userId }) => await canRead(userId) ? userId : null));
  return readers.filter((userId): userId is string => Boolean(userId));
}
