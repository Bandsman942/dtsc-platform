import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { canReadUserAvatar } from "@/lib/avatar-access";
import { readSharedProfileMedia } from "@/lib/profile/media-read";
import { prisma } from "@/lib/prisma";
import { downloadProfileAvatarFromSupabase } from "@/lib/supabase-storage";

export const runtime = "nodejs";

type Params = {
  params: Promise<{ id: string }>;
};

export async function GET(req: Request, { params }: Params) {
  const { id } = await params;
  const kind = new URL(req.url).searchParams.get("kind");
  if (kind === "cover" || kind === "shared-avatar") return readSharedProfileMedia(id, kind);
  if (kind !== null) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404, headers: { "Cache-Control": "private, no-store" } });
  const session = await getSession();
  const user = await prisma.user.findUnique({
    where: { id },
    select: {
      avatarStoragePath: true,
      status: true,
      publicProfileConsent: true,
    },
  });

  if (!user?.avatarStoragePath || user.status !== "ACTIVE" || !user.avatarStoragePath.startsWith("avatars/" + id + "/")) {
    return NextResponse.json({ error: "Avatar not found" }, { status: 404 });
  }

  const canRead = await canReadUserAvatar({
    viewerUserId: session?.userId,
    targetUserId: id,
    publicProfileConsent: user.publicProfileConsent,
  });
  if (!canRead) {
    return NextResponse.json({ error: "Avatar not found" }, { status: 404 });
  }

  try {
    const avatar = await downloadProfileAvatarFromSupabase(user.avatarStoragePath);
    if (!["image/jpeg", "image/png", "image/webp"].includes(avatar.type) || avatar.size > 850 * 1024) return NextResponse.json({ error: "Avatar unavailable" }, { status: 404 });
    return new Response(avatar, {
      headers: {
        "Content-Type": avatar.type || "image/webp",
        "Cache-Control": "private, no-store",
        "Vary": "Cookie",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return NextResponse.json({ error: "Avatar unavailable" }, { status: 404 });
  }
}
