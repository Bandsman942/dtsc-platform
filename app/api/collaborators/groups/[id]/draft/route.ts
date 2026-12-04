import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { assertGroupMemberForSession } from "@/lib/collaboration";
import { prisma } from "@/lib/prisma";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";
import { COLLABORATION_TEXT_LIMIT } from "@/lib/collaboration-text-format";

type Params = { params: Promise<{ id: string }> };
const schema = z.object({ revision: z.string().uuid().nullable(), content: z.string().max(COLLABORATION_TEXT_LIMIT) }).strict();
const select = { content: true, revision: true, updatedAt: true } as const;
function reply(body: object, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

export async function GET(req: Request, { params }: Params) {
  const session = await getSession();
  if (!session) return reply({ error: "Unauthorized" }, 401);
  const limited = await rateLimit(getRateLimitKey(req, "collaboration-private-draft:" + session.userId), 120, 60 * 60 * 1000);
  if (!limited.ok) return reply({ error: "Too many requests" }, 429);
  const { id } = await params;
  const member = await assertGroupMemberForSession(id, session);
  if (!member || member.group.status !== "ACTIVE") return reply({ error: "Forbidden" }, 403);
  const draft = await prisma.collaborationPrivateDraft.findUnique({ where: { memberId: member.id }, select });
  return reply({ draft });
}

// Empty content explicitly deletes the draft. A revision comparison prevents
// stale tabs/devices from overwriting or deleting a newer private draft.
export async function PUT(req: Request, { params }: Params) {
  if (!isSameOriginRequest(req)) return reply({ error: "Forbidden" }, 403);
  const session = await getSession();
  if (!session) return reply({ error: "Unauthorized" }, 401);
  const limited = await rateLimit(getRateLimitKey(req, "collaboration-private-draft:" + session.userId), 120, 60 * 60 * 1000);
  if (!limited.ok) return reply({ error: "Too many requests" }, 429);
  const { id } = await params;
  const member = await assertGroupMemberForSession(id, session);
  if (!member || member.group.status !== "ACTIVE") return reply({ error: "Forbidden" }, 403);
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return reply({ error: "Invalid draft" }, 400);
  const { content, revision } = parsed.data;
  const nextRevision = crypto.randomUUID();
  try {
    if (!revision) {
      if (!content.trim()) return reply({ error: "DRAFT_CONFLICT" }, 409);
      const draft = await prisma.collaborationPrivateDraft.create({ data: { memberId: member.id, content, revision: nextRevision }, select });
      return reply({ draft });
    }
    if (!content.trim()) {
      const result = await prisma.collaborationPrivateDraft.deleteMany({ where: { memberId: member.id, revision } });
      return result.count === 1 ? reply({ draft: null }) : reply({ error: "DRAFT_CONFLICT" }, 409);
    }
    const result = await prisma.collaborationPrivateDraft.updateMany({ where: { memberId: member.id, revision }, data: { content, revision: nextRevision } });
    if (result.count !== 1) return reply({ error: "DRAFT_CONFLICT" }, 409);
    return reply({ draft: { content, revision: nextRevision } });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return reply({ error: "DRAFT_CONFLICT" }, 409);
    throw error;
  }
}
