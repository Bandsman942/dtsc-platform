import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import { writeAuditLog } from "@/lib/audit";
import { getSession } from "@/lib/auth";
import { FINANCE_OWNER_ROLES } from "@/lib/enterprise/finance-member-scope";
import { requireEnterpriseGovernanceAccess } from "@/lib/enterprise/governance/access";
import { listEnterpriseModuleDefinitions } from "@/lib/enterprise/module-registry";
import { resolveEnterpriseModuleCapabilities } from "@/lib/enterprise/module-access";
import { retailStaffIsolationIsEnabled } from "@/lib/enterprise/retail/site-access";
import { prisma } from "@/lib/prisma";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";

type Params = { params: Promise<{ organizationId: string }> };
const MEMBER_LIMIT = 500;
const id = z.string().trim().min(1).max(191);
const choiceSchema = z.object({
  /** Everyone who sees every shop and the central accounts. The other collaborators of Finance keep to their shops. */
  globalUserIds: z.array(id).max(MEMBER_LIMIT),
  /** What the screen showed when the choice was made: another administrator may have changed it since. */
  version: z.string().max(64).nullable(),
}).strict();

/** Only an administrator of the company itself: a delegated right on the administration screen is not enough. */
async function authorize(req: Request, organizationId: string, mutation: boolean) {
  if (mutation && !isSameOriginRequest(req)) return { ok: false as const, response: NextResponse.json({ error: "FORBIDDEN" }, { status: 403 }) };
  const session = await getSession();
  if (!session) return { ok: false as const, response: NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 }) };
  const limited = await rateLimit(getRateLimitKey(req, `enterprise-finance-access:${session.userId}`), 120, 60 * 60 * 1000);
  if (!limited.ok) return { ok: false as const, response: NextResponse.json({ error: "RATE_LIMITED" }, { status: 429 }) };
  const [governance, owner] = await Promise.all([
    requireEnterpriseGovernanceAccess(session.userId, organizationId),
    prisma.organizationMember.findFirst({ where: { organizationId, userId: session.userId, status: "ACTIVE", removedAt: null, role: { in: FINANCE_OWNER_ROLES } }, select: { id: true } }),
  ]);
  if (!governance || !owner) return { ok: false as const, response: NextResponse.json({ error: "FORBIDDEN" }, { status: 403 }) };
  return { ok: true as const, session };
}

const versionOf = (rows: Array<{ updatedAt: Date }>) => rows.length ? `${rows.length}:${Math.max(...rows.map((row) => row.updatedAt.getTime()))}` : null;

/** The collaborators who can open at least one Finance module: the choice bears on them only. */
async function financeCollaborators(organizationId: string) {
  const members = await prisma.organizationMember.findMany({
    where: { organizationId, status: "ACTIVE", removedAt: null }, orderBy: { createdAt: "asc" }, take: MEMBER_LIMIT,
    select: { userId: true, role: true, positionTitle: true, user: { select: { name: true, email: true } } },
  });
  const modules = listEnterpriseModuleDefinitions({ statuses: ["ACTIVE", "BETA"] }).filter((definition) => definition.code.startsWith("FINANCE_")).map((definition) => definition.code);
  const rows: typeof members = [];
  // Small groups: the access of a person is resolved from the same source as the menu and the requests.
  for (let start = 0; start < members.length; start += 20) {
    const group = members.slice(start, start + 20);
    const allowed = await Promise.all(group.map(async (member) => {
      if (FINANCE_OWNER_ROLES.includes(member.role)) return true;
      for (const moduleCode of modules) if ((await resolveEnterpriseModuleCapabilities({ userId: member.userId, organizationId, moduleCode })).canRead) return true;
      return false;
    }));
    rows.push(...group.filter((_, index) => allowed[index]));
  }
  return rows;
}

export async function GET(req: Request, { params }: Params) {
  const { organizationId } = await params;
  const auth = await authorize(req, organizationId, false);
  if (!auth.ok) return auth.response;
  const [collaborators, decisions, assignments, retail] = await Promise.all([
    financeCollaborators(organizationId),
    prisma.enterpriseFinanceMemberScope.findMany({ where: { organizationId }, select: { userId: true, scope: true, updatedAt: true } }),
    prisma.enterpriseRetailSiteAssignment.findMany({ where: { organizationId, isActive: true }, select: { userId: true, site: { select: { name: true } } } }),
    prisma.enterpriseRetailConfiguration.findUnique({ where: { organizationId }, select: { settingsJson: true } }),
  ]);
  const scopeOf = new Map(decisions.map((row) => [row.userId, row.scope]));
  return NextResponse.json({
    chosen: decisions.length > 0,
    version: versionOf(decisions),
    /** Before any choice, someone without a shop still sees everything, unless the shops are already kept apart. */
    openByDefault: !decisions.length && !retailStaffIsolationIsEnabled(retail?.settingsJson),
    members: collaborators.map((member) => ({
      userId: member.userId, name: member.user.name || member.user.email, position: member.positionTitle,
      always: FINANCE_OWNER_ROLES.includes(member.role),
      global: scopeOf.get(member.userId) === "GLOBAL",
      sites: [...new Set(assignments.filter((row) => row.userId === member.userId).map((row) => row.site.name))],
    })),
  }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function PUT(req: Request, { params }: Params) {
  const { organizationId } = await params;
  const auth = await authorize(req, organizationId, true);
  if (!auth.ok) return auth.response;
  const parsed = choiceSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "VALIDATION_ERROR" }, { status: 400 });
  const collaborators = (await financeCollaborators(organizationId)).filter((member) => !FINANCE_OWNER_ROLES.includes(member.role));
  const known = new Set(collaborators.map((member) => member.userId));
  const wanted = new Set(parsed.data.globalUserIds);
  if ([...wanted].some((userId) => !known.has(userId))) return NextResponse.json({ error: "FINANCE_ACCESS_MEMBER_INVALID" }, { status: 409 });
  if (!collaborators.length) return NextResponse.json({ error: "FINANCE_ACCESS_NOBODY" }, { status: 409 });
  try {
    const result = await prisma.$transaction(async (tx) => {
      const before = await tx.enterpriseFinanceMemberScope.findMany({ where: { organizationId }, select: { userId: true, scope: true, updatedAt: true } });
      if (versionOf(before) !== parsed.data.version) return null;
      const former = new Map(before.map((row) => [row.userId, row.scope]));
      const changed = collaborators.map((member) => ({ userId: member.userId, scope: wanted.has(member.userId) ? "GLOBAL" : "SITES" })).filter((row) => former.get(row.userId) !== row.scope);
      for (const row of changed) {
        await tx.enterpriseFinanceMemberScope.upsert({
          where: { organizationId_userId: { organizationId, userId: row.userId } },
          create: { organizationId, userId: row.userId, scope: row.scope, decidedByUserId: auth.session.userId },
          update: { scope: row.scope, decidedByUserId: auth.session.userId },
        });
      }
      return { changed, former };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    if (!result) return NextResponse.json({ error: "FINANCE_ACCESS_CONFLICT" }, { status: 409 });
    if (result.changed.length) await writeAuditLog({
      userId: auth.session.userId, organizationId, action: "ENTERPRISE_FINANCE_ACCESS_CHANGED", entity: "EnterpriseFinanceMemberScope", entityId: organizationId, request: req, riskLevel: "HIGH", reasonCode: "FINANCE_ACCESS_CHANGED",
      before: Object.fromEntries(result.changed.map((row) => [row.userId, result.former.get(row.userId) || null])),
      after: Object.fromEntries(result.changed.map((row) => [row.userId, row.scope])),
      metadata: { organizationId, changed: result.changed.length },
    });
    return NextResponse.json({ ok: true, changed: result.changed.length });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && ["P2034", "P2002"].includes(error.code)) return NextResponse.json({ error: "FINANCE_ACCESS_CONFLICT" }, { status: 409 });
    console.error("FINANCE_ACCESS_SAVE_FAILED", error);
    return NextResponse.json({ error: "FINANCE_ACCESS_SAVE_FAILED" }, { status: 500 });
  }
}
