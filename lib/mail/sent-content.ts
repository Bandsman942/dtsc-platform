import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  ADMIN_BROADCAST_EMAIL_DELIVERY_ENTITY_TYPE,
  ADMIN_BROADCAST_EMAIL_PAYLOAD_ENTITY_TYPE,
  ADMIN_BROADCAST_PLATFORM_ORGANIZATION_ID,
  FAILED_BROADCAST_CONTENT_DAYS,
} from "@/lib/mail/broadcast-constants";

/**
 * What a broadcast leaves behind (#1428).
 * - A delivery loses its addresses in the same write that marks it sent (worker).
 * - The message leaves once no delivery can still need it. The subject and the number of people stay for the summary.
 * The rows and their keys stay: they are what prevents a second broadcast.
 */
export const MAIL_CONTENT_AUDIT_ACTION = "MAIL_CONTENT_ERASED";
const ABANDONED_SIGN_UP_MS = 86_400_000;

export async function emptyFinishedBroadcasts(db: Prisma.TransactionClient = prisma) {
  return db.$executeRaw(Prisma.sql`
    UPDATE "EnterpriseDomainEvent" p
    SET "payloadJson" = jsonb_strip_nulls(jsonb_build_object('subject', p."payloadJson"->'subject', 'recipients', p."payloadJson"->'recipients', 'kind', p."payloadJson"->'kind'))
    WHERE p."organizationId" = ${ADMIN_BROADCAST_PLATFORM_ORGANIZATION_ID}
      AND p."entityType" = ${ADMIN_BROADCAST_EMAIL_PAYLOAD_ENTITY_TYPE}
      AND jsonb_exists(p."payloadJson", 'message')
      AND NOT EXISTS (
        SELECT 1 FROM "EnterpriseDomainEvent" d
        WHERE d."organizationId" = p."organizationId"
          AND d."entityType" = ${ADMIN_BROADCAST_EMAIL_DELIVERY_ENTITY_TYPE}
          AND split_part(d."entityId", ':', 1) = p."entityId"
          AND d."processingStatus" <> 'PROCESSED'
          AND d."payloadJson" IS NOT NULL
      )`);
}

/** Nightly: broadcasts sent before #1428, failures nobody sent again, and sign-ups whose code was never entered. */
export async function eraseUsedMailContent(now = new Date()) {
  return prisma.$transaction(async (tx) => {
    const deliveries = await tx.$executeRaw(Prisma.sql`
      UPDATE "EnterpriseDomainEvent" SET "payloadJson" = NULL
      WHERE "organizationId" = ${ADMIN_BROADCAST_PLATFORM_ORGANIZATION_ID}
        AND "entityType" = ${ADMIN_BROADCAST_EMAIL_DELIVERY_ENTITY_TYPE}
        AND "payloadJson" IS NOT NULL
        AND ("processingStatus" = 'PROCESSED' OR ("processingStatus" = 'DEAD' AND "updatedAt" < ${new Date(now.getTime() - FAILED_BROADCAST_CONTENT_DAYS * 86_400_000)}::timestamp))`);
    const broadcasts = await emptyFinishedBroadcasts(tx);
    const { count: signUps } = await tx.pendingRegistration.deleteMany({ where: { expiresAt: { lt: new Date(now.getTime() - ABANDONED_SIGN_UP_MS) } } });
    // Numbers only: never an address, a name or a text.
    const erased = { deliveries, broadcasts, signUps };
    if (deliveries || broadcasts || signUps) await tx.auditLog.create({ data: { action: MAIL_CONTENT_AUDIT_ACTION, entity: "Mail", riskLevel: "MEDIUM", metadata: erased } });
    return erased;
  }, { timeout: 20_000 });
}
