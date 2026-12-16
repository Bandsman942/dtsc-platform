import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { mayViewSharedProfile } from "@/lib/profile/visibility";
import { downloadProfileAvatarFromSupabase } from "@/lib/supabase-storage";

const headers = { "Cache-Control": "private, no-store", "Vary": "Cookie", "X-Content-Type-Options": "nosniff" };
export async function readSharedProfileMedia(id: string, kind: "cover" | "shared-avatar") {
  const missing = () => NextResponse.json({ error: "NOT_FOUND" }, { status: 404, headers });
  const session = await getSession();
  if (!session || !(await mayViewSharedProfile(session, id))) return missing();
  const target = await prisma.user.findFirst({ where: { id, status: "ACTIVE" }, select: { avatarStoragePath: true, profileCoverStoragePath: true, profileSharedFields: true } });
  if (!target) return missing();
  const field = kind === "cover" ? "cover" : "avatar";
  const path = kind === "cover" ? target.profileCoverStoragePath : target.avatarStoragePath;
  const prefix = kind === "cover" ? "profile-covers/" : "avatars/";
  if (!path?.startsWith(prefix + id + "/")) return missing();
  if (session.userId !== id && (!target.profileSharedFields.includes("name") || !target.profileSharedFields.includes(field))) return missing();
  try {
    const image = await downloadProfileAvatarFromSupabase(path);
    if (!["image/jpeg","image/png","image/webp"].includes(image.type) || image.size > (kind === "cover" ? 1_600_000 : 850 * 1024)) return missing();
    return new Response(image, { headers: { ...headers, "Content-Type": image.type } });
  } catch { return missing(); }
}
