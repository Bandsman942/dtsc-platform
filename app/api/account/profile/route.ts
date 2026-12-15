import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { profileUpdateSchema } from "@/lib/validators";
import { isSameOriginRequest } from "@/lib/request-security";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { writeApiLog } from "@/lib/audit";
import { mutateProfileCover } from "@/lib/profile/cover-mutation";

export const runtime = "nodejs";
export async function POST(req: Request) { return mutateProfileCover(req, false); }
export async function DELETE(req: Request) { return mutateProfileCover(req, true); }

export async function PATCH(req: Request) {
  const startedAt = Date.now();
  const session = await getSession();
  const reply = async (status: number, code: string) => {
    await writeApiLog({ request: req, statusCode: status, userId: session?.userId, startedAt, metadata: { action: "profile_update", code } });
    return NextResponse.json(status === 200 ? { ok: true, user: { id: session?.userId } } : { error: code }, { status, headers: { "Cache-Control": "private, no-store" } });
  };
  if (!isSameOriginRequest(req)) return reply(403, "FORBIDDEN");
  if (!session) return reply(401, "UNAUTHENTICATED");
  const limited = await rateLimit(getRateLimitKey(req, "account:profile:" + session.userId), 30, 60 * 60 * 1000, { failureMode: "closed" });
  if (!limited.ok) return reply(429, "RATE_LIMITED");
  const raw: unknown = await req.json().catch(() => null);
  const body = profileUpdateSchema.safeParse(raw);
  if (!body.success || !raw || typeof raw !== "object" || !("publicProfileConsent" in raw) || typeof raw.publicProfileConsent !== "boolean" || body.data.name.trim().length < 2) return reply(400, "INVALID_PROFILE");
  const input = body.data;
  if (input.website) {
    try { const url = new URL(input.website); if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) return reply(400, "INVALID_PROFILE"); }
    catch { return reply(400, "INVALID_PROFILE"); }
  }
  try {
    const result = await prisma.$transaction(async tx => {
      const current = await tx.user.findFirst({ where: { id: session.userId, status: "ACTIVE" }, select: { avatarUrl: true, publicProfileConsent: true, profileSharedFields: true } });
      if (!current) return 401;
      // Photo ownership is exclusively managed by the upload endpoint. Accept an
      // unchanged legacy value from older clients, never a supplied foreign URL.
      if (input.avatarUrl !== undefined && (input.avatarUrl || null) !== current.avatarUrl) return 409;
      const changed = await tx.user.updateMany({
        where: { id: session.userId, status: "ACTIVE", avatarUrl: current.avatarUrl, publicProfileConsent: current.publicProfileConsent, profileSharedFields: { equals: current.profileSharedFields } },
        data: { name: input.name.trim(), companyName: input.companyName || null, phone: input.phone || null, jobTitle: input.jobTitle || null, bio: input.bio || null, location: input.location || null, website: input.website || null, publicProfileConsent: input.publicProfileConsent, ...(input.profileSharedFields !== undefined ? { profileSharedFields: [...new Set(input.profileSharedFields)] } : {}) },
      });
      if (changed.count !== 1) return 409;
      await tx.auditLog.create({ data: { userId: session.userId, action: "ACCOUNT_PROFILE_UPDATED", entity: "User", entityId: session.userId, metadata: { publicConsentChanged: current.publicProfileConsent !== input.publicProfileConsent, sharingUpdated: input.profileSharedFields !== undefined }, requestId: req.headers.get("x-request-id") || req.headers.get("x-vercel-id") } });
      return 200;
    });
    return reply(result, result === 200 ? "OK" : result === 401 ? "UNAUTHENTICATED" : "PROFILE_CONFLICT");
  } catch { return reply(503, "PROFILE_UNAVAILABLE"); }
}
