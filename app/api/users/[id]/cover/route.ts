import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { mayViewSharedProfile } from "@/lib/profile/visibility";
import { downloadProfileAvatarFromSupabase } from "@/lib/supabase-storage";

export const runtime = "nodejs";
const headers = { "Cache-Control": "private, no-store", "Vary": "Cookie", "X-Content-Type-Options": "nosniff" };
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const missing = () => NextResponse.json({ error: "NOT_FOUND" }, { status: 404, headers });
  const session = await getSession();
  if (!session || !(await mayViewSharedProfile(session, id))) return missing();
  const target = await prisma.user.findFirst({ where: { id, status: "ACTIVE" }, select: { profileCoverStoragePath: true, profileSharedFields: true } });
  if (!target?.profileCoverStoragePath?.startsWith("profile-covers/" + id + "/")) return missing();
  if (session.userId !== id && (!target.profileSharedFields.includes("name") || !target.profileSharedFields.includes("cover"))) return missing();
  try {
    const image = await downloadProfileAvatarFromSupabase(target.profileCoverStoragePath);
    if (!["image/jpeg","image/png","image/webp"].includes(image.type) || image.size > 1_600_000) return missing();
    return new Response(image, { headers: { ...headers, "Content-Type": image.type } });
  } catch { return missing(); }
}
