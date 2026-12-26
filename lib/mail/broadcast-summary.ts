import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  ADMIN_BROADCAST_EMAIL_DELIVERY_ENTITY_TYPE,
  ADMIN_BROADCAST_EMAIL_PAYLOAD_ENTITY_TYPE,
  ADMIN_BROADCAST_PLATFORM_ORGANIZATION_ID,
} from "@/lib/mail/broadcast-constants";

export const BROADCAST_QUEUED_ACTION = "CONSOLE_BROADCAST_QUEUED";

export type BroadcastSummary = {
  id: string; subject: string | null; sentAt: string; author: string | null;
  /** `null`: broadcast older than the summary, whose number of people was not kept. */
  recipients: number | null;
  state: "SENT" | "SENDING" | "FAILED";
  sent: number; failed: number; retryable: boolean;
};

type DeliveryRow = { broadcastId: string; grouped: boolean; status: string; count: bigint; withContent: bigint };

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
        "processingStatus" AS "status", COUNT(*) AS "count", COUNT("payloadJson") AS "withContent"
      FROM "EnterpriseDomainEvent"
      WHERE "organizationId" = ${ADMIN_BROADCAST_PLATFORM_ORGANIZATION_ID}
        AND "entityType" = ${ADMIN_BROADCAST_EMAIL_DELIVERY_ENTITY_TYPE}
        AND split_part("entityId", ':', 1) IN (${Prisma.join(ids)})
      GROUP BY 1, 2, 3`),
    prisma.auditLog.findMany({ where: { action: BROADCAST_QUEUED_ACTION, entity: "Broadcast", entityId: { in: ids } }, select: { entityId: true, user: { select: { name: true } } } }),
  ]);
  return masters.map(({ entityId: id, occurredAt, payloadJson }) => {
    const master = payloadJson && typeof payloadJson === "object" && !Array.isArray(payloadJson) ? payloadJson : {};
    const own = rows.filter((row) => row.broadcastId === id);
    const count = (...statuses: string[]) => own.filter((row) => statuses.includes(row.status)).reduce((total, row) => total + Number(row.count), 0);
    const total = own.reduce((sum, row) => sum + Number(row.count), 0);
    // One hidden-copy e-mail carries every person: its state is the state of all of them.
    const grouped = own.some((row) => row.grouped);
    const recipients = typeof master.recipients === "number" ? master.recipients : grouped ? null : total;
    const people = (deliveries: number) => grouped && deliveries ? recipients ?? 0 : deliveries;
    const dead = own.filter((row) => row.status === "DEAD");
    return {
      id, sentAt: occurredAt.toISOString(), recipients,
      subject: typeof master.subject === "string" ? master.subject : null,
      author: proofs.find((proof) => proof.entityId === id)?.user?.name ?? null,
      state: count("PENDING", "PROCESSING", "FAILED") ? "SENDING" : dead.length ? "FAILED" : "SENT",
      sent: people(count("PROCESSED")), failed: people(count("DEAD")),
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
