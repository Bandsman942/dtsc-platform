import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  ADMIN_BROADCAST_EMAIL_DELIVERY_ENTITY_TYPE,
  ADMIN_BROADCAST_EMAIL_PAYLOAD_ENTITY_TYPE,
  ADMIN_BROADCAST_PLATFORM_ORGANIZATION_ID,
  type BroadcastKind,
} from "@/lib/mail/broadcast-constants";

export const BROADCAST_QUEUED_ACTION = "CONSOLE_BROADCAST_QUEUED";
export const NEWSLETTER_QUEUED_ACTION = "CONSOLE_NEWSLETTER_QUEUED";

export type BroadcastSummary = {
  id: string; kind: BroadcastKind; subject: string | null; sentAt: string; author: string | null;
  /** `null`: broadcast older than the summary, whose number of people was not kept. */
  recipients: number | null;
  state: "SENT" | "SENDING" | "FAILED";
  sent: number; failed: number; retryable: boolean;
};

type DeliveryRow = { broadcastId: string; grouped: boolean; status: string; count: bigint; people: bigint; withContent: bigint };

/** The last broadcasts and what became of their e-mails. Reads numbers and subjects, never an address. */
export async function listRecentBroadcasts(take = 5): Promise<BroadcastSummary[]> {
  const masters = await prisma.enterpriseDomainEvent.findMany({
    where: { organizationId: ADMIN_BROADCAST_PLATFORM_ORGANIZATION_ID, entityType: ADMIN_BROADCAST_EMAIL_PAYLOAD_ENTITY_TYPE },
    orderBy: { occurredAt: "desc" }, take, select: { entityId: true, occurredAt: true, payloadJson: true },
  });
  if (!masters.length) return [];
  const ids = masters.map(({ entityId }) => entityId);
  const [rows, proofs] = await Promise.all([
    prisma.$queryRaw<DeliveryRow[]>(Prisma.sql`
      SELECT split_part("entityId", ':', 1) AS "broadcastId", split_part("entityId", ':', 2) = 'group' AS "grouped",
        "processingStatus" AS "status", COUNT(*) AS "count", SUM(COALESCE(NULLIF(split_part("entityId", ':', 4), '')::int, 0)) AS "people", COUNT("payloadJson") AS "withContent"
      FROM "EnterpriseDomainEvent"
      WHERE "organizationId" = ${ADMIN_BROADCAST_PLATFORM_ORGANIZATION_ID}
        AND "entityType" = ${ADMIN_BROADCAST_EMAIL_DELIVERY_ENTITY_TYPE}
        AND split_part("entityId", ':', 1) IN (${Prisma.join(ids)})
      GROUP BY 1, 2, 3`),
    prisma.auditLog.findMany({ where: { action: { in: [BROADCAST_QUEUED_ACTION, NEWSLETTER_QUEUED_ACTION] }, entity: "Broadcast", entityId: { in: ids } }, select: { entityId: true, user: { select: { name: true } } } }),
  ]);
  return masters.map(({ entityId: id, occurredAt, payloadJson }) => {
    const master = payloadJson && typeof payloadJson === "object" && !Array.isArray(payloadJson) ? payloadJson : {};
    const own = rows.filter((row) => row.broadcastId === id);
    const count = (...statuses: string[]) => own.filter((row) => statuses.includes(row.status)).reduce((total, row) => total + Number(row.count), 0);
    const total = own.reduce((sum, row) => sum + Number(row.count), 0);
    // An e-mail in hidden copy carries a group: its state is the state of each person in it.
    const grouped = own.some((row) => row.grouped);
    const recipients = typeof master.recipients === "number" ? master.recipients : grouped ? null : total;
    const people = (status: string) => {
      if (!grouped) return count(status);
      const inGroups = own.filter((row) => row.status === status).reduce((sum, row) => sum + Number(row.people), 0);
      // Before #1508 a single e-mail carried everyone, and its key did not say how many.
      return inGroups || (count(status) ? recipients ?? 0 : 0);
    };
    const dead = own.filter((row) => row.status === "DEAD");
    return {
      id, kind: master.kind === "NEWSLETTER" ? "NEWSLETTER" : "BROADCAST", sentAt: occurredAt.toISOString(), recipients,
      subject: typeof master.subject === "string" ? master.subject : null,
      author: proofs.find((proof) => proof.entityId === id)?.user?.name ?? null,
      state: count("PENDING", "PROCESSING", "FAILED") ? "SENDING" : dead.length ? "FAILED" : "SENT",
      sent: people("PROCESSED"), failed: people("DEAD"),
      retryable: dead.some((row) => Number(row.withContent) > 0),
    };
  });
}

/** Queues again what never left, and nothing else. Returns the number of e-mails queued. */
export async function retryFailedBroadcast(broadcastId: string) {
  return prisma.$executeRaw(Prisma.sql`
    UPDATE "EnterpriseDomainEvent"
    SET "processingStatus" = 'PENDING', "attemptCount" = 0, "availableAt" = NOW(), "lastError" = NULL, "updatedAt" = NOW()
    WHERE "organizationId" = ${ADMIN_BROADCAST_PLATFORM_ORGANIZATION_ID}
      AND "entityType" = ${ADMIN_BROADCAST_EMAIL_DELIVERY_ENTITY_TYPE}
      AND split_part("entityId", ':', 1) = ${broadcastId}
      AND "processingStatus" = 'DEAD' AND "payloadJson" IS NOT NULL`);
}
