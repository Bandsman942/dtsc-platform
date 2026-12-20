import { Prisma } from "@prisma/client";
import { RELATIONSHIP_ACCOUNT_STATUSES, type RelationshipAccountView } from "./contracts";

// Queries use the same "link" alias. Expiry is effective even before the event worker runs.
export function accountLinkStatus(now: Date) {
  return Prisma.sql`CASE WHEN link."status" IN (${Prisma.join([...RELATIONSHIP_ACCOUNT_STATUSES.ACTION])})
    AND link."expiresAt" <= ${now} THEN 'EXPIRED' ELSE link."status" END`;
}

export function accountLinkView(view: RelationshipAccountView, now: Date) {
  return Prisma.sql`(${accountLinkStatus(now)} IN (${Prisma.join([...RELATIONSHIP_ACCOUNT_STATUSES[view]])})
    ${view === "REQUESTS" ? Prisma.sql`AND link."origin" = 'USER'` : Prisma.empty})`;
}
