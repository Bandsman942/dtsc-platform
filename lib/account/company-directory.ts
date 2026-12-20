import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { accountLinkStatus, accountLinkView } from "@/lib/enterprise/identity-links/account-status";
import {
  ENTERPRISE_IDENTITY_RELATION_TYPES, getEnterpriseIdentityRelationLabel,
  type EnterpriseIdentityLinkStatus,
} from "@/lib/enterprise/identity-links/contracts";

export const roleNames: Record<string, [string, string]> = {
  ADMIN: ["Administrateur", "Administrator"], OWNER: ["Propriétaire", "Owner"],
  ORGANIZATION_ADMIN: ["Administrateur", "Administrator"], MANAGER: ["Responsable", "Manager"],
  MEMBER: ["Membre", "Member"], EMPLOYEE: ["Employé", "Employee"],
  COLLABORATOR: ["Collaborateur", "Collaborator"], FINANCE: ["Finances", "Finance"],
  SUPPORT: ["Assistance", "Support"], VIEWER: ["Lecteur", "Viewer"],
};
export type DirectoryEntry = {
  id: string; name: string; sector: string | null; logo: string | null; access: string | null;
  role: string | null; position: string | null; joined: Date | null; active: number; decisions: number;
  sent: number; past: number; firstLink: string | null; lastChange: Date | null;
};
export type AccountRelation = {
  id: string; kind: string; status: EnterpriseIdentityLinkStatus; purpose: string;
  revision: number; created: Date; changed: Date; expires: Date | null;
};
type Totals = { members: number; invitations: number; active: number; decisions: number; sent: number; matches: number };

export function searchLike(value: string) {
  return "%" + value.replace(/[\\%_]/g, "\\$&") + "%";
}

// Only an owned membership or an owned, non-draft relationship may contribute a row.
// Favorites and URL parameters narrow this set. Neither grants access.
export async function readDirectory(userId: string, input: {
  query: string; filter: string; org: string; page: number; favorites: string[]; relation: string;
}) {
  const now = new Date();
  const term = input.query.toLowerCase();
  const pattern = searchLike(term);
  const kinds = ENTERPRISE_IDENTITY_RELATION_TYPES.filter(kind =>
    ["fr", "en"].some(locale => getEnterpriseIdentityRelationLabel(kind, locale).toLowerCase().includes(term)));
  const roles = Object.keys(roleNames).filter(role => roleNames[role].some(label => label.toLowerCase().includes(term)));
  const base = Prisma.sql`
    WITH links AS (
      SELECT link."organizationId" AS org, link.id, link."requestedRelationType" AS kind,
        link."updatedAt" AS changed, ${accountLinkView("ACTIVE", now)} AS live,
        ${accountLinkView("ACTION", now)} AS decision, ${accountLinkView("REQUESTS", now)} AS sent,
        ${accountLinkView("HISTORY", now)} AS past
      FROM "EnterpriseIdentityLink" link
      WHERE link."userId" = ${userId} AND link.status <> 'DRAFT'
    ), grouped AS (
      SELECT org, count(*) FILTER (WHERE live)::int AS active,
        count(*) FILTER (WHERE decision)::int AS decisions, count(*) FILTER (WHERE sent)::int AS sent,
        count(*) FILTER (WHERE past)::int AS past, max(changed) AS "lastChange",
        (array_agg(id ORDER BY decision DESC, live DESC, changed DESC, id))[1] AS "firstLink",
        bool_or(kind ILIKE ${pattern} OR kind IN (${Prisma.join([...kinds, ""])})) AS found
      FROM links WHERE live OR decision OR sent OR past GROUP BY org
    ), memberships AS (
      SELECT m."organizationId" AS org, m.status, m.role, m."positionTitle", m."joinedAt"
      FROM "OrganizationMember" m JOIN "Organization" o ON o.id=m."organizationId"
      WHERE m."userId"=${userId} AND m."removedAt" IS NULL AND o.status='ACTIVE'
        AND (m.status='ACTIVE' OR (m.status='INVITED' AND o."organizationType"='CLIENT'))
    ), directory AS (
      SELECT o.id, o.name, o."logoUrl" AS logo, coalesce(o.sector,o."sectorCode") AS sector,
        m.status AS access, m.role, CASE WHEN m.status='ACTIVE' THEN m."positionTitle" END AS position,
        m."joinedAt" AS joined, coalesce(g.active,0) AS active, coalesce(g.decisions,0) AS decisions,
        coalesce(g.sent,0) AS sent, coalesce(g.past,0) AS past, g."firstLink", g."lastChange", g.found
      FROM memberships m FULL JOIN grouped g ON m.org=g.org
      JOIN "Organization" o ON o.id=coalesce(m.org,g.org) AND o."deletedAt" IS NULL
    )`;
  const filters: Record<string, Prisma.Sql> = {
    members: Prisma.sql`access='ACTIVE'`, invitations: Prisma.sql`access='INVITED'`,
    relations: Prisma.sql`active>0 AND access IS DISTINCT FROM 'ACTIVE'`,
    active: Prisma.sql`active>0`, sent: Prisma.sql`sent>0`, history: Prisma.sql`past>0`,
    action: Prisma.sql`(decisions>0 OR access='INVITED')`,
    favorites: Prisma.sql`id IN (${Prisma.join([...input.favorites, ""])})`,
  };
  const filter = Object.hasOwn(filters, input.filter) ? filters[input.filter] : Prisma.sql`TRUE`;
  const match = input.org ? Prisma.sql`id=${input.org}` : Prisma.sql`(${filter}) ${term ? Prisma.sql`AND
    (name ILIKE ${pattern} OR sector ILIKE ${pattern} OR position ILIKE ${pattern} OR found
    OR role ILIKE ${pattern} OR role IN (${Prisma.join([...roles, ""])}))` : Prisma.empty}`;
  return prisma.$transaction(async tx => {
    const [counts] = await tx.$queryRaw<Totals[]>`${base}
      SELECT count(*) FILTER (WHERE access='ACTIVE')::int AS members,
        count(*) FILTER (WHERE access='INVITED')::int AS invitations, coalesce(sum(active),0)::int AS active,
        coalesce(sum(decisions),0)::int AS decisions, coalesce(sum(sent),0)::int AS sent,
        count(*) FILTER (WHERE ${match})::int AS matches FROM directory`;
    const pages = Math.max(1, Math.ceil(counts.matches / 12));
    const page = Math.min(input.page, pages);
    const entries = await tx.$queryRaw<DirectoryEntry[]>`${base}
      SELECT * FROM directory WHERE ${match}
      ORDER BY (decisions>0 OR coalesce(access='INVITED',false)) DESC,lower(name),id
      LIMIT 12 OFFSET ${(page - 1) * 12}`;
    const selected = entries[0];
    const total = selected ? selected.active + selected.sent + selected.decisions + selected.past : 0;
    const detailPages = Math.max(1, Math.ceil(total / 12));
    const detailPage = Math.min(input.page, detailPages);
    const links = input.org && selected ? await tx.$queryRaw<AccountRelation[]>`
      SELECT link.id, link."requestedRelationType" AS kind, link.purpose, link.revision,
        ${accountLinkStatus(now)} AS status, link."createdAt" AS created,
        link."updatedAt" AS changed, link."expiresAt" AS expires
      FROM "EnterpriseIdentityLink" link WHERE link."userId"=${userId}
        AND link."organizationId"=${selected.id}
        AND (${accountLinkView("ACTION", now)} OR ${accountLinkView("ACTIVE", now)}
          OR ${accountLinkView("REQUESTS", now)} OR ${accountLinkView("HISTORY", now)})
      ORDER BY (link.id=${input.relation}) DESC, ${accountLinkView("ACTION", now)} DESC,
        link."updatedAt" DESC, link.id LIMIT 12 OFFSET ${(detailPage - 1) * 12}` : [];
    return { counts, entries, links, page: input.org ? detailPage : page, pages: input.org ? detailPages : pages };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
}
