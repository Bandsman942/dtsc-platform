import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { isSameOriginRequest } from "@/lib/request-security";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { writeApiLog } from "@/lib/audit";
import { uploadProfileAvatarToSupabase } from "@/lib/supabase-storage";

export const runtime = "nodejs";
const maxBytes = 1_600_000;

async function mutate(req: Request, remove: boolean) {
  const startedAt = Date.now();
  const session = await getSession();
  const reply = async (status: number, code: string) => {
    await writeApiLog({ request: req, statusCode: status, userId: session?.userId, startedAt, metadata: { action: "profile_cover", code } });
    return NextResponse.json(status === 200 ? { ok: true } : { error: code }, { status, headers: { "Cache-Control": "private, no-store" } });
  };
  if (!isSameOriginRequest(req)) return reply(403, "FORBIDDEN");
  if (!session) return reply(401, "UNAUTHENTICATED");
  const limited = await rateLimit(getRateLimitKey(req, "account:profile-cover:" + session.userId), 12, 3600000, { failureMode: "closed" });
  if (!limited.ok) return reply(429, "RATE_LIMITED");
  try {
    const current = await prisma.user.findFirst({ where: { id: session.userId, status: "ACTIVE" }, select: { profileCoverStoragePath: true } });
    if (!current) return reply(401, "UNAUTHENTICATED");
    let path: string | null = null;
    if (!remove) {
      const data = await req.formData().catch(() => null);
      const file = data?.get("cover");
      if (!(file instanceof File) || !["image/png", "image/jpeg", "image/webp"].includes(file.type) || !file.size) return reply(400, "INVALID_IMAGE");
      if (file.size > maxBytes) return reply(413, "IMAGE_TOO_LARGE");
      const bytes = Buffer.from(await file.arrayBuffer());
      const valid = file.type === "image/png" ? bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])) : file.type === "image/jpeg" ? bytes.length > 3 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255 : bytes.length >= 12 && bytes.toString("ascii",0,4) === "RIFF" && bytes.toString("ascii",8,12) === "WEBP";
      if (!valid) return reply(400, "INVALID_IMAGE");
      path = (await uploadProfileAvatarToSupabase({ userId: session.userId, file, kind: "cover" })).path;
    }
    const committed = await prisma.$transaction(async tx => {
      const updated = await tx.user.updateMany({ where: { id: session.userId, status: "ACTIVE", profileCoverStoragePath: current.profileCoverStoragePath }, data: { profileCoverStoragePath: path } });
      if (updated.count !== 1) return false;
      await tx.auditLog.create({ data: { userId: session.userId, action: remove ? "ACCOUNT_COVER_REMOVED" : "ACCOUNT_COVER_UPDATED", entity: "User", entityId: session.userId } });
      return true;
    });
    return reply(committed ? 200 : 409, committed ? "OK" : "COVER_CONFLICT");
  } catch { return reply(503, "COVER_UNAVAILABLE"); }
}
export async function POST(req: Request) { return mutate(req, false); }
export async function DELETE(req: Request) { return mutate(req, true); }
