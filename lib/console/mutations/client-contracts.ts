import type { Prisma } from "@prisma/client";
import { reconcileOrganizationModulesWithSubscription } from "@/lib/enterprise/module-subscription-reconciliation";
import { notifyUsers } from "@/lib/notifications";
import { prisma } from "@/lib/prisma";

type Db = Prisma.TransactionClient;
type ClientRow = { id: string; name: string; status: string; notes: string | null };

export function parseOptionalDate(value: string | undefined | null) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** False when the company is no longer in the status the person was looking at. */
export async function changeClientStatus(id: string, status: string, expectedStatus: string, db: Db = prisma) {
  const { count } = await db.organization.updateMany({ where: { id, deletedAt: null, status: expectedStatus }, data: { status } });
  return count > 0;
}

export async function tellClientAdministrators(organization: ClientRow, status: string, reason?: string | null) {
  const grants = await prisma.organizationAdminGrant.findMany({ where: { organizationId: organization.id, status: "ACTIVE", revokedAt: null }, select: { userId: true } });
  await notifyUsers({
    userIds: grants.map((grant) => grant.userId), title: `Statut de ${organization.name} modifié`,
    body: `${organization.status} → ${status}. ${reason || "Contactez le support DTSC pour toute précision."}`,
    type: "ORGANIZATION_STATUS", targetUrl: "/company", organizationId: organization.id,
  }).catch(() => null);
}

/** The company leaves the lists and its running contracts stop. Nothing is erased. */
export async function archiveClient(organization: ClientRow, reason: string | null, actorUserId: string, db: Db) {
  await db.organization.update({ where: { id: organization.id }, data: { status: "ARCHIVED", deletedAt: new Date(), notes: reason || organization.notes } });
  await db.organizationSubscription.updateMany({
    where: { organizationId: organization.id, status: { in: ["ACTIVE", "PENDING_PAYMENT", "PAST_DUE", "TRIAL", "SUSPENDED"] } },
    data: { status: "CANCELED", expiresAt: new Date(), updatedByDtscUserId: actorUserId },
  });
}

export type SubscriptionTerms = {
  planId: string;
  status?: string | null;
  startedAt?: string | null;
  expiresAt?: string | null;
  trialEndsAt?: string | null;
};

/** The contract written from the company record: the latest one, or a first one. */
export async function writeClientSubscription(organizationId: string, latestId: string | null, terms: SubscriptionTerms, actorUserId: string, db: Db = prisma) {
  const data = {
    planId: terms.planId,
    status: terms.status || "ACTIVE",
    startedAt: parseOptionalDate(terms.startedAt) || new Date(),
    expiresAt: parseOptionalDate(terms.expiresAt),
    trialEndsAt: parseOptionalDate(terms.trialEndsAt),
    updatedByDtscUserId: actorUserId,
  };
  return latestId
    ? db.organizationSubscription.update({ where: { id: latestId }, data })
    : db.organizationSubscription.create({ data: { organizationId, createdByDtscUserId: actorUserId, ...data } });
}

export type SubscriptionAction = "update" | "activate" | "start_trial" | "renew" | "suspend" | "mark_past_due" | "cancel" | "expire";
type CurrentSubscription = { id: string; organizationId: string; status: string; startedAt: Date | null };

/** One step in the life of the current contract. A renewal closes it and opens the next. */
export async function changeClientSubscription(current: CurrentSubscription, action: SubscriptionAction, terms: SubscriptionTerms, actorUserId: string, db: Db) {
  const now = new Date();
  const author = { updatedByDtscUserId: actorUserId };
  if (action === "renew") {
    await db.organizationSubscription.update({ where: { id: current.id }, data: { status: "EXPIRED", expiresAt: now, ...author } });
    const renewed = await db.organizationSubscription.create({
      data: {
        organizationId: current.organizationId, planId: terms.planId, status: terms.status || "ACTIVE",
        startedAt: parseOptionalDate(terms.startedAt) || now, expiresAt: parseOptionalDate(terms.expiresAt), trialEndsAt: parseOptionalDate(terms.trialEndsAt),
        createdByDtscUserId: actorUserId, ...author,
      },
    });
    return { id: renewed.id, auditAction: "ORGANIZATION_SUBSCRIPTION_RENEWED" };
  }
  const startedAt = current.startedAt || now;
  const steps: Record<Exclude<SubscriptionAction, "renew" | "update">, Prisma.OrganizationSubscriptionUncheckedUpdateInput> = {
    activate: { status: "ACTIVE", startedAt },
    start_trial: { status: "TRIAL", startedAt, trialEndsAt: parseOptionalDate(terms.trialEndsAt) },
    suspend: { status: "SUSPENDED" },
    mark_past_due: { status: "PAST_DUE" },
    cancel: { status: "CANCELED", expiresAt: now },
    expire: { status: "EXPIRED", expiresAt: now },
  };
  const data = action === "update"
    ? { planId: terms.planId, status: terms.status || current.status, startedAt: parseOptionalDate(terms.startedAt), expiresAt: parseOptionalDate(terms.expiresAt), trialEndsAt: parseOptionalDate(terms.trialEndsAt) }
    : steps[action];
  await db.organizationSubscription.update({ where: { id: current.id }, data: { ...data, ...author } });
  return { id: current.id, auditAction: `ORGANIZATION_SUBSCRIPTION_${action.toUpperCase()}` };
}

/** The status and the end date a step leads to, before anything is written. */
export function subscriptionOutcome(current: { status: string } | null, action: SubscriptionAction, terms: Pick<SubscriptionTerms, "status" | "expiresAt">) {
  const fixed: Partial<Record<SubscriptionAction, string>> = { activate: "ACTIVE", start_trial: "TRIAL", suspend: "SUSPENDED", mark_past_due: "PAST_DUE", cancel: "CANCELED", expire: "EXPIRED" };
  const status = fixed[action] || terms.status || (action === "renew" ? "ACTIVE" : current?.status || "ACTIVE");
  const expiresAt = action === "update" || action === "renew" ? parseOptionalDate(terms.expiresAt) : null;
  return { status, expiresAt };
}

const STOPPED = ["SUSPENDED", "CANCELED", "EXPIRED"];

/** A running contract that this change would stop, by its status or by an end date already passed. */
export function stopsSubscription(current: { status: string; expiresAt: Date | null } | null, next: { status: string; expiresAt: Date | null }, now = new Date()) {
  if (!current || STOPPED.includes(current.status) || (current.expiresAt && current.expiresAt <= now)) return false;
  return STOPPED.includes(next.status) || Boolean(next.expiresAt && next.expiresAt <= now);
}

export { reconcileOrganizationModulesWithSubscription };
