import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { EnterpriseIdentityLinkError } from "@/lib/enterprise/identity-links/service";

export async function listIdentityLinkHistory(scope: { userId: string } | { organizationId: string }, linkId: string, requestedPage: number) {
  return prisma.$transaction(async (tx) => {
    const link = await tx.enterpriseIdentityLink.findFirst({
      where: { id: linkId, ...scope },
      select: { id: true, organizationId: true },
    });
    if (!link) throw new EnterpriseIdentityLinkError("IDENTITY_LINK_NOT_FOUND", "La relation est introuvable.", 404);
    const where = { organizationId: link.organizationId, identityLinkId: link.id };
    const total = await tx.enterpriseIdentityLinkEvent.count({ where });
    const pageCount = Math.max(1, Math.ceil(total / 20));
    const page = Math.min(Math.max(1, requestedPage), pageCount);
    const rows = await tx.enterpriseIdentityLinkEvent.findMany({
      where, orderBy: [{ createdAt: "desc" }, { id: "desc" }], skip: (page - 1) * 20, take: 20,
      select: { id: true, eventType: true, fromStatus: true, toStatus: true, createdAt: true },
    });
    return { linkId: link.id, events: rows.map(row => ({ ...row, createdAt: row.createdAt.toISOString() })), pagination: { total, page, pageCount } };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
}

export function parseIdentityHistoryPage(value: string | null) {
  return value && /^\d{1,9}$/.test(value) ? Math.max(1, Number(value)) : 1;
}
