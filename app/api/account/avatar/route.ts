import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { uploadProfileAvatarToSupabase } from "@/lib/supabase-storage";
import { isSameOriginRequest } from "@/lib/request-security";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { writeApiLog } from "@/lib/audit";

export const runtime = "nodejs";
const allowedAvatarTypes = new Set(["image/jpeg", "image/png", "image/webp"]);
const maxAvatarBytes = 850 * 1024;

export async function POST(req: Request) {
  const startedAt = Date.now();
  const session = await getSession();
  const reply = async (status: number, code: string, avatarUrl?: string) => {
    await writeApiLog({ request: req, statusCode: status, userId: session?.userId, startedAt, metadata: { action: "avatar_upload", code } });
    return NextResponse.json(status === 200 ? { ok: true, avatarUrl } : { error: code }, { status, headers: { "Cache-Control": "private, no-store" } });
  };
  if (!isSameOriginRequest(req)) return reply(403, "FORBIDDEN");
  if (!session) return reply(401, "UNAUTHENTICATED");
  const limited = await rateLimit(getRateLimitKey(req, "account:avatar:" + session.userId), 12, 60 * 60 * 1000, { failureMode: "closed" });
  if (!limited.ok) return reply(429, "RATE_LIMITED");
  const formData = await req.formData().catch(() => null);
  const file = formData?.get("avatar");
  if (!(file instanceof File) || !allowedAvatarTypes.has(file.type) || !file.size) return reply(400, "INVALID_IMAGE");
  if (file.size > maxAvatarBytes) return reply(413, "IMAGE_TOO_LARGE");
  const bytes = Buffer.from(await file.arrayBuffer());
  const valid = file.type === "image/png" ? bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])) : file.type === "image/jpeg" ? bytes.length > 3 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255 : bytes.length >= 12 && bytes.toString("ascii",0,4) === "RIFF" && bytes.toString("ascii",8,12) === "WEBP";
  if (!valid) return reply(400, "INVALID_IMAGE");
  try {
    const current = await prisma.user.findFirst({ where: { id: session.userId, status: "ACTIVE" }, select: { avatarStoragePath: true, avatarUrl: true } });
    if (!current) return reply(401, "UNAUTHENTICATED");
    const avatar = await uploadProfileAvatarToSupabase({ userId: session.userId, file });
    const avatarUrl = "/api/users/" + session.userId + "/avatar?v=" + encodeURIComponent(avatar.path.split("/").pop() || "");
    const committed = await prisma.$transaction(async tx => {
      const changed = await tx.user.updateMany({ where: { id: session.userId, status: "ACTIVE", avatarStoragePath: current.avatarStoragePath, avatarUrl: current.avatarUrl }, data: { avatarUrl, avatarStoragePath: avatar.path } });
      if (changed.count !== 1) return false;
      await tx.auditLog.create({ data: { userId: session.userId, action: "ACCOUNT_AVATAR_UPDATED", entity: "User", entityId: session.userId, requestId: req.headers.get("x-request-id") || req.headers.get("x-vercel-id") } });
      return true;
    });
    // Unreferenced unique objects are retained for a separate, safe inventory.
    if (!committed) return reply(409, "AVATAR_CONFLICT");
    return reply(200, "OK", avatarUrl);
  } catch { return reply(503, "AVATAR_UNAVAILABLE"); }
}
